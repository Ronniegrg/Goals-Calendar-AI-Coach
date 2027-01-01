import express from "express";
import path from "path";
import fs from "fs";
import os from "os";
import dns from "dns";
import net from "net";
import crypto from "crypto";
import multer from "multer";
import { createServer as createViteServer } from "vite";
import { FileState, GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import dotenv from "dotenv";
import {
  buildUnifiedScheduleProposal,
  validateAndRepairScheduleProposal
} from "./src/lib/scheduleOptimizer";
import {
  formatExportEventSummary,
  getNormalizedExportHex,
  filterOutOnHoldEvents,
  formatGoogleEventDescriptionPlain
} from "./src/lib/calendarExportFormat";

dotenv.config();

const app = express();
const PORT = 3000;

// Enable CORS and handle preflight OPTIONS requests for iframe/preview embedding
app.use((req, res, next) => {
  res.header("Access-Control-Allow-Origin", "*");
  res.header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
  res.header("Access-Control-Allow-Headers", "Origin, X-Requested-With, Content-Type, Accept, Authorization");
  if (req.method === "OPTIONS") {
    return res.sendStatus(200);
  }
  next();
});

app.use(express.json({ limit: "25mb" }));
app.use(express.urlencoded({ extended: true, limit: "25mb" }));

// Initialize Gemini client lazily
let aiClient: GoogleGenAI | null = null;
function getAi(): GoogleGenAI {
  if (!aiClient) {
    const key = process.env.GEMINI_API_KEY;
    if (!key) {
      console.warn("GEMINI_API_KEY environment variable is not defined. AI coach will operate in mock mode.");
    }
    aiClient = new GoogleGenAI({
      apiKey: key || "MOCK_KEY",
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        }
      }
    });
  }
  return aiClient;
}

/**
 * Detects Gemini quota / rate-limit errors (HTTP 429 / RESOURCE_EXHAUSTED).
 */
function isGeminiQuotaOrRateLimitError(err: any): boolean {
  const status = Number(err?.status || err?.code || 0);
  const msg = String(err?.message || err || "");
  return status === 429 || /RESOURCE_EXHAUSTED|"code"\s*:\s*429|\b429\b|quota|rate[- ]?limit/i.test(msg);
}

/**
 * Detects transient Gemini 503 high-demand / temporary unavailability / timeout errors.
 */
function isGeminiDemandOrTransientError(err: any): boolean {
  const status = Number(err?.status || err?.code || 0);
  const msg = String(err?.message || err || "");
  return (
    status === 503 ||
    status === 502 ||
    status === 504 ||
    status === 408 ||
    /UNAVAILABLE|"code"\s*:\s*503|\b503\b|high demand|spikes in demand|overloaded|temporarily unavailable|request timeout/i.test(msg)
  );
}

/**
 * Detects invalid or unauthorized Gemini API key errors.
 */
function isGeminiKeyError(err: any): boolean {
  const status = Number(err?.status || err?.code || 0);
  const msg = String(err?.message || err || "");
  if (/PERMISSION_DENIED|API_KEY_INVALID/i.test(msg)) return true;
  return (status === 403 || status === 400 || /\b(403|400)\b/.test(msg)) && /key|api/i.test(msg);
}

// Track temporary per-model cooldowns after 429 rate limits or 503 high-demand spikes
// so consecutive requests automatically route to healthy models first.
const geminiModelCooldownUntil = new Map<string, number>();

function parseGeminiRetryDelayMs(err: any): number | null {
  const msg = String(err?.message || err || "");
  const match = msg.match(/retry(?:\s+in|\s+after)?\s+([\d.]+)\s*(ms|s)\b/i);
  if (match) {
    const val = Number(match[1]);
    if (Number.isFinite(val) && val > 0) {
      return match[2].toLowerCase() === "ms" ? Math.round(val) : Math.round(val * 1000);
    }
  }
  return null;
}

function markGeminiModelCooldown(model: string, err: any) {
  if (!model || isGeminiKeyError(err)) return;
  const parsedDelay = parseGeminiRetryDelayMs(err);
  let cooldownMs = 0;
  if (isGeminiQuotaOrRateLimitError(err)) {
    cooldownMs = parsedDelay ? Math.min(180_000, Math.max(15_000, parsedDelay)) : 65_000;
  } else if (isGeminiDemandOrTransientError(err)) {
    cooldownMs = parsedDelay ? Math.min(60_000, Math.max(10_000, parsedDelay)) : 20_000;
  }
  if (cooldownMs > 0) {
    geminiModelCooldownUntil.set(model, Date.now() + cooldownMs);
  }
}

function clearGeminiModelCooldown(model: string) {
  geminiModelCooldownUntil.delete(model);
}

function orderModelsByAvailability(models: string[]): string[] {
  const unique = Array.from(new Set(models.filter(Boolean)));
  const now = Date.now();
  const ready: string[] = [];
  const cooling: Array<{ model: string; until: number }> = [];

  for (const m of unique) {
    const until = geminiModelCooldownUntil.get(m) || 0;
    if (until <= now) {
      if (until > 0) geminiModelCooldownUntil.delete(m);
      ready.push(m);
    } else {
      cooling.push({ model: m, until });
    }
  }

  cooling.sort((a, b) => a.until - b.until);
  return [...ready, ...cooling.map((c) => c.model)];
}

/**
 * Resilient Gemini Content Generator with cooldown-aware multi-tier model fallback.
 * Cascades between gemini-4-hydrogen and gemini-3.5-flash-lite.
 */
async function generateWithFallback(params: {
  contents: any;
  config?: any;
  primaryModel?: string;
  fallbackModel?: string;
  timeoutMs?: number;
}): Promise<any | null> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return null;

  const ai = getAi();
  const requestTimeout = params.timeoutMs || 4000;

  const uniqueModels = orderModelsByAvailability([
    params.primaryModel || "gemini-4-hydrogen",
    params.fallbackModel || "gemini-3.5-flash-lite"
  ]);

  for (let i = 0; i < uniqueModels.length; i++) {
    const model = uniqueModels[i];
    let timer: any;
    try {
      const timeoutPromise = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`Model ${model} request timeout after ${requestTimeout}ms`)), requestTimeout);
      });

      const modelConfig =
        model.startsWith("gemini-4-") && params.config?.thinkingConfig?.thinkingLevel === ThinkingLevel.MINIMAL
          ? {
              ...params.config,
              thinkingConfig: { ...params.config.thinkingConfig, thinkingLevel: ThinkingLevel.LOW }
            }
          : params.config;

      const apiPromise = ai.models.generateContent({
        model,
        contents: params.contents,
        config: modelConfig
      });

      const result = await Promise.race([apiPromise, timeoutPromise]) as any;
      clearTimeout(timer);

      if (result && result.text) {
        clearGeminiModelCooldown(model);
        return result;
      }
    } catch (err: any) {
      clearTimeout(timer);
      markGeminiModelCooldown(model, err);
      const isLast = i === uniqueModels.length - 1;
      if (!isLast && !isGeminiKeyError(err)) {
        await new Promise((r) => setTimeout(r, isGeminiDemandOrTransientError(err) ? 600 : 250));
      } else {
        break;
      }
    }
  }

  return null;
}

function isQuotaOrRateLimitLabel(err: any): string {
  if (isGeminiQuotaOrRateLimitError(err)) return "rate/quota limit";
  if (isGeminiDemandOrTransientError(err)) return "high demand";
  if (isGeminiKeyError(err)) return "API key configuration";
  const raw = err?.message ? String(err.message) : "";
  if (!raw || raw.trim().startsWith("{")) return "temporary service notice";
  return raw.slice(0, 120);
}

/**
 * Generates Gemini content across cooldown-prioritized model tiers with
 * exponential-backoff retries for transient spikes, and rethrows final errors
 * so endpoints can surface accurate HTTP status codes (429 / 503 / 401).
 */
async function generateContentWithModelFallback(params: {
  contents: any;
  config?: any;
  models?: string[];
  timeoutMs?: number;
}): Promise<any> {
  const ai = getAi();
  const baseModels = orderModelsByAvailability(
    params.models && params.models.length > 0
      ? params.models
      : ["gemini-4-hydrogen", "gemini-3.5-flash-lite"]
  );
  const requestTimeout = params.timeoutMs || 28000;
  let lastErr: any = null;

  const attemptModels = async (modelList: string[], delayMsOnSwitch: number): Promise<any | null> => {
    for (let i = 0; i < modelList.length; i++) {
      const model = modelList[i];
      let timer: any;
      try {
        const timeoutPromise = new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error(`Model ${model} request timeout after ${requestTimeout}ms`)), requestTimeout);
        });

        const modelConfig =
          model.startsWith("gemini-4-") && params.config?.thinkingConfig?.thinkingLevel === ThinkingLevel.MINIMAL
            ? {
                ...params.config,
                thinkingConfig: { ...params.config.thinkingConfig, thinkingLevel: ThinkingLevel.LOW }
              }
            : params.config;

        const apiPromise = ai.models.generateContent({
          model,
          contents: params.contents,
          config: modelConfig
        });

        const result = await Promise.race([apiPromise, timeoutPromise]) as any;
        clearTimeout(timer);
        clearGeminiModelCooldown(model);
        return result;
      } catch (err: any) {
        clearTimeout(timer);
        lastErr = err;
        markGeminiModelCooldown(model, err);
        if (isGeminiKeyError(err)) {
          throw err;
        }
        const isLastInPass = i === modelList.length - 1;
        if (!isLastInPass) {
          await new Promise((r) => setTimeout(r, delayMsOnSwitch));
        }
      }
    }
    return null;
  };

  // Pass 1: cooldown-ordered models
  const firstPass = await attemptModels(baseModels, 600);
  if (firstPass) return firstPass;

  // Exponential backoff retry pass on transient 503 high-demand or short RPM rate-limit spikes
  const retryHintMs = parseGeminiRetryDelayMs(lastErr);
  const shouldRetryShortSpike =
    isGeminiDemandOrTransientError(lastErr) ||
    (isGeminiQuotaOrRateLimitError(lastErr) && retryHintMs !== null && retryHintMs <= 3000);

  if (shouldRetryShortSpike) {
    const backoffMs = retryHintMs ? Math.min(2500, Math.max(1200, retryHintMs)) : 1500;
    await new Promise((r) => setTimeout(r, backoffMs));
    const retryOrder = baseModels.length > 1 ? [...baseModels].reverse() : baseModels;
    const secondPass = await attemptModels(retryOrder, 900);
    if (secondPass) return secondPass;
  }

  throw lastErr || new Error("Gemini content generation failed.");
}

// Simple JSON File Database file path & Dedicated Study Media Storage directory
const DB_FILE = path.join(process.cwd(), "db_sync.json");
const STUDY_MEDIA_DIR = path.join(process.cwd(), "study_media");

const MEDIA_MIME_TO_EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/bmp": "bmp",
  "image/avif": "avif"
};

const MEDIA_EXT_TO_MIME: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  bmp: "image/bmp",
  avif: "image/avif"
};

function ensureStudyMediaDir() {
  if (!fs.existsSync(STUDY_MEDIA_DIR)) {
    fs.mkdirSync(STUDY_MEDIA_DIR, { recursive: true });
  }
}

function saveDataUrlToStudyMedia(dataUrl: string): string | null {
  try {
    if (typeof dataUrl !== "string") return null;
    const match = /^data:(image\/(?:png|jpeg|jpg|webp|gif|bmp|avif));base64,([A-Za-z0-9+/=\s]+)$/i.exec(dataUrl.trim());
    if (!match) return null;
    const mime = match[1].toLowerCase();
    const ext = MEDIA_MIME_TO_EXT[mime];
    if (!ext) return null;

    const cleanBase64 = match[2].replace(/\s+/g, "");
    const buffer = Buffer.from(cleanBase64, "base64");
    if (buffer.length === 0 || buffer.length > 10 * 1024 * 1024) {
      return null;
    }

    ensureStudyMediaDir();
    const hash = crypto.createHash("sha256").update(buffer).digest("hex").slice(0, 24);
    const fileName = `med_${hash}.${ext}`;
    const targetPath = path.join(STUDY_MEDIA_DIR, fileName);

    if (!fs.existsSync(targetPath)) {
      const tmpPath = `${targetPath}.${Date.now()}.${Math.random().toString(36).slice(2, 7)}.tmp`;
      fs.writeFileSync(tmpPath, buffer);
      fs.renameSync(tmpPath, targetPath);
    }

    return `/api/media/${fileName}`;
  } catch (err) {
    console.warn("[StudyMedia] Failed to store image asset:", err);
    return null;
  }
}

function offloadInlineImagesFromUserRecord(record: any): boolean {
  if (!record || !Array.isArray(record.goals)) return false;
  let changed = false;

  for (const goal of record.goals) {
    const notes = goal?.knowledgeHub?.notes;
    if (!Array.isArray(notes)) continue;
    for (const note of notes) {
      if (!Array.isArray(note?.screenshots) || note.screenshots.length === 0) continue;
      const nextList: string[] = [];
      const seen = new Set<string>();
      for (const item of note.screenshots) {
        if (typeof item !== "string" || !item.trim()) continue;
        let resolved = item.trim();
        if (/^data:image\//i.test(resolved)) {
          const savedUrl = saveDataUrlToStudyMedia(resolved);
          if (savedUrl) {
            resolved = savedUrl;
            changed = true;
          }
        }
        if (!seen.has(resolved)) {
          seen.add(resolved);
          nextList.push(resolved);
        }
      }
      if (
        nextList.length !== note.screenshots.length ||
        nextList.some((v, idx) => v !== note.screenshots[idx])
      ) {
        note.screenshots = nextList;
        changed = true;
      }
    }
  }

  return changed;
}

// Helper to ensure initial database with clean state for new users
function getInitialData(userEmail: string) {
  return {
    goals: [],
    events: [],
    availability: [
      { dayOfWeek: 0, startTime: "09:00", endTime: "21:00", active: true }, // Sun
      { dayOfWeek: 1, startTime: "08:00", endTime: "22:00", active: true }, // Mon
      { dayOfWeek: 2, startTime: "08:00", endTime: "22:00", active: true }, // Tue
      { dayOfWeek: 3, startTime: "08:00", endTime: "22:00", active: true }, // Wed
      { dayOfWeek: 4, startTime: "08:00", endTime: "22:00", active: true }, // Thu
      { dayOfWeek: 5, startTime: "08:00", endTime: "18:00", active: true }, // Fri
      { dayOfWeek: 6, startTime: "09:00", endTime: "19:00", active: true }  // Sat
    ],
    notifications: [
      {
        id: "n1",
        title: "Welcome to Calendar Goals!",
        message: "Your workouts and study sessions can be automatically scheduled based on your daily availability.",
        timestamp: new Date().toISOString(),
        read: false,
        type: "success"
      }
    ],
    coachMessages: [
      {
        id: "m1",
        sender: "coach" as const,
        text: "Hello! I am your AI Routine Coach. Create your own goals and ask me to optimize your workout schedule, suggest study intervals, or analyze your completion consistency!",
        timestamp: new Date().toISOString()
      }
    ],
    coachChatSessions: [
      {
        id: "chat_default",
        title: "Routine Coaching Chat",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        persona: "mentor" as const,
        messages: [
          {
            id: "m1",
            sender: "coach" as const,
            text: "Hello! I am your AI Routine Coach. Create your own goals and ask me to optimize your workout schedule, suggest study intervals, or analyze your completion consistency!",
            timestamp: new Date().toISOString()
          }
        ]
      }
    ],
    activeCoachChatId: "chat_default",
    coachPersona: "mentor"
  };
}

// Load database with default-preserving migration
function readDb(email: string) {
  const initial = getInitialData(email);
  try {
    let db: any = {};
    if (fs.existsSync(DB_FILE)) {
      const fileContent = fs.readFileSync(DB_FILE, "utf-8");
      try {
        db = JSON.parse(fileContent);
      } catch (parseErr) {
        console.warn("[Database] Corrupt db_sync.json detected, resetting safely:", parseErr);
        db = {};
      }
    }
    
    // Return user data if matches, merging with defaults to guarantee no undefined fields
    if (db[email]) {
      const userRecord = db[email];
      if (offloadInlineImagesFromUserRecord(userRecord)) {
        try {
          const tempFile = `${DB_FILE}.${Date.now()}.${Math.random().toString(36).substring(2, 8)}.tmp`;
          fs.writeFileSync(tempFile, JSON.stringify(db, null, 2), "utf-8");
          fs.renameSync(tempFile, DB_FILE);
        } catch (migrateErr) {
          console.warn("[Database] Failed persisting offloaded study media refs:", migrateErr);
        }
      }
      const resolvedMessages = Array.isArray(userRecord.coachMessages)
        ? userRecord.coachMessages
        : initial.coachMessages;
      const firstUserMsg = resolvedMessages.find((m: any) => m?.sender === "user" && typeof m?.text === "string");
      const migratedTitle = firstUserMsg
        ? (firstUserMsg.text.trim().length > 42
            ? `${firstUserMsg.text.trim().slice(0, 40)}...`
            : firstUserMsg.text.trim())
        : "Routine Coaching Chat";
      const resolvedSessions =
        Array.isArray(userRecord.coachChatSessions) && userRecord.coachChatSessions.length > 0
          ? userRecord.coachChatSessions
          : [
              {
                id: "chat_default",
                title: migratedTitle,
                createdAt: resolvedMessages[0]?.timestamp || new Date().toISOString(),
                updatedAt: resolvedMessages[resolvedMessages.length - 1]?.timestamp || new Date().toISOString(),
                persona: userRecord.coachPersona || "mentor",
                messages: resolvedMessages
              }
            ];
      const resolvedActiveChatId =
        typeof userRecord.activeCoachChatId === "string" &&
        resolvedSessions.some((s: any) => s.id === userRecord.activeCoachChatId)
          ? userRecord.activeCoachChatId
          : resolvedSessions[0].id;

      return {
        ...initial,
        ...userRecord,
        goals: Array.isArray(userRecord.goals) ? userRecord.goals : [],
        events: Array.isArray(userRecord.events) ? userRecord.events : [],
        availability: Array.isArray(userRecord.availability) && userRecord.availability.length > 0 
          ? userRecord.availability 
          : initial.availability,
        notifications: Array.isArray(userRecord.notifications) ? userRecord.notifications : initial.notifications,
        coachMessages: resolvedMessages,
        coachChatSessions: resolvedSessions,
        activeCoachChatId: resolvedActiveChatId,
        userEmail: email,
        lastSyncedAt: userRecord.lastSyncedAt || new Date().toISOString()
      };
    }
    
    // Initialize record for new user
    db[email] = initial;
    try {
      const tempFile = `${DB_FILE}.${Date.now()}.${Math.random().toString(36).substring(2, 8)}.tmp`;
      fs.writeFileSync(tempFile, JSON.stringify(db, null, 2), "utf-8");
      fs.renameSync(tempFile, DB_FILE);
    } catch (saveErr) {
      console.warn("[Database] Failed to write initial db_sync.json:", saveErr);
    }
    return db[email];
  } catch (err) {
    console.warn("[Database] Error reading db_sync.json, falling back to memory state:", err);
    return initial;
  }
}

// Save database with atomic replace to prevent race conditions
function writeDb(email: string, data: any) {
  try {
    let db: any = {};
    if (fs.existsSync(DB_FILE)) {
      const fileContent = fs.readFileSync(DB_FILE, "utf-8");
      try {
        db = JSON.parse(fileContent);
      } catch {
        db = {};
      }
    }
    const current = db[email] || getInitialData(email);
    const nextRecord = {
      ...current,
      ...data,
      userEmail: email,
      lastSyncedAt: new Date().toISOString()
    };
    offloadInlineImagesFromUserRecord(nextRecord);
    db[email] = nextRecord;
    
    const tempFile = `${DB_FILE}.${Date.now()}.${Math.random().toString(36).substring(2, 8)}.tmp`;
    fs.writeFileSync(tempFile, JSON.stringify(db, null, 2), "utf-8");
    fs.renameSync(tempFile, DB_FILE);
    
    return db[email];
  } catch (err) {
    console.warn("[Database] Error writing database:", err);
    return data;
  }
}

// 1. SYNC ENDPOINT: Get data
app.get("/api/sync", (req, res) => {
  try {
    const email = (req.query.email as string) || "rounigorgees@gmail.com";
    const data = readDb(email);
    res.json(data);
  } catch (err) {
    console.warn("[API] /api/sync GET error:", err);
    res.status(500).json({ error: "Failed to read database state" });
  }
});

// 2. SYNC ENDPOINT: Post data to update
app.post("/api/sync", (req, res) => {
  try {
    const payload = req.body || {};
    const email = payload.userEmail || "rounigorgees@gmail.com";
    const updatedData = writeDb(email, payload);
    res.json({ success: true, data: updatedData });
  } catch (err) {
    console.warn("[API] /api/sync POST error:", err);
    res.status(500).json({ error: "Failed to write database state" });
  }
});

// 2a. STUDY MEDIA ENDPOINTS: Store & serve images outside JSON sync payload
app.post("/api/media/upload", (req, res) => {
  try {
    const single = typeof req.body?.dataUrl === "string" ? req.body.dataUrl : null;
    const batch = Array.isArray(req.body?.dataUrls)
      ? req.body.dataUrls.filter((x: any): x is string => typeof x === "string").slice(0, 32)
      : null;

    if (single) {
      if (single.startsWith("/api/media/")) {
        return res.json({ url: single });
      }
      const savedUrl = saveDataUrlToStudyMedia(single);
      if (!savedUrl) {
        return res.status(400).json({ error: "Invalid or oversized image payload (max 10 MB, PNG/JPG/WebP/GIF/AVIF)." });
      }
      return res.json({ url: savedUrl });
    }

    if (batch) {
      const urls = batch.map((item) => {
        if (item.startsWith("/api/media/")) return item;
        return saveDataUrlToStudyMedia(item) || item;
      });
      return res.json({ urls });
    }

    return res.status(400).json({ error: "Provide dataUrl or dataUrls." });
  } catch (err) {
    console.warn("[StudyMedia] Upload failed:", err);
    return res.status(500).json({ error: "Failed to store media asset." });
  }
});

app.get("/api/media/:fileName", (req, res) => {
  try {
    const rawName = String(req.params.fileName || "");
    const match = /^med_[a-f0-9]{16,64}\.(png|jpg|jpeg|webp|gif|bmp|avif)$/i.exec(rawName);
    if (!match) {
      return res.status(400).json({ error: "Invalid media identifier." });
    }

    ensureStudyMediaDir();
    const filePath = path.join(STUDY_MEDIA_DIR, rawName);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: "Media asset not found." });
    }

    const ext = match[1].toLowerCase();
    const contentType = MEDIA_EXT_TO_MIME[ext] || "application/octet-stream";
    res.setHeader("Content-Type", contentType);
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    return res.sendFile(filePath);
  } catch (err) {
    console.warn("[StudyMedia] Read failed:", err);
    return res.status(500).json({ error: "Failed to load media asset." });
  }
});

/**
 * 2b. CALENDAR FEED & EXPORT ENDPOINTS (RFC 5545 iCalendar Standard)
 * Supports live subscription in:
 * - Apple Calendar (macOS, iOS, iPadOS via webcal://)
 * - Google Calendar (via "Add from URL")
 * - Microsoft Outlook (Web & Desktop via "Subscribe from web")
 */
function buildIcsFeedString(events: any[], goals: any[] = []): string {
  const formatUtc = (dateStr: string | Date) => {
    const d = typeof dateStr === "string" ? new Date(dateStr) : dateStr;
    if (isNaN(d.getTime())) return new Date().toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
    return d.toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
  };

  const escapeIcs = (str: string) => {
    if (!str) return "";
    return str
      .replace(/\\/g, "\\\\")
      .replace(/;/g, "\\;")
      .replace(/,/g, "\\,")
      .replace(/\n/g, "\\n");
  };

  const nowUtc = formatUtc(new Date());
  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Calendar Goals & AI Coach//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:Calendar Goals & Routines",
    "X-WR-TIMEZONE:UTC",
    "REFRESH-INTERVAL;VALUE=DURATION:PT15M",
    "X-PUBLISHED-TTL:PT15M"
  ];

  const { activeEvents } = filterOutOnHoldEvents(events || [], goals || []);
  const validEvents = activeEvents.filter(e => e && e.start && e.end && e.type !== "external");

  for (const evt of validEvents) {
    const startUtc = formatUtc(evt.start);
    const endUtc = formatUtc(evt.end);
    const tiedGoal = (goals || []).find(g => g.id === evt.goalId);
    const summary = formatExportEventSummary(evt.title, evt.icon || tiedGoal?.icon, evt.type, evt.completed);
    const eventColor = evt.completed ? "#616161" : getNormalizedExportHex(tiedGoal?.color, evt.color);
    const desc = formatGoogleEventDescriptionPlain(evt, tiedGoal);

    lines.push("BEGIN:VEVENT");
    lines.push(`UID:${evt.id}@calendargoals.app`);
    lines.push(`DTSTAMP:${nowUtc}`);
    lines.push(`DTSTART:${startUtc}`);
    lines.push(`DTEND:${endUtc}`);
    lines.push(`SUMMARY:${escapeIcs(summary)}`);
    lines.push(`DESCRIPTION:${escapeIcs(desc)}`);
    if (eventColor) {
      lines.push(`COLOR:${eventColor}`);
    }
    lines.push(`CATEGORIES:${(evt.type || "goal").toUpperCase()}`);
    lines.push(`STATUS:${evt.completed ? "COMPLETED" : "CONFIRMED"}`);
    if (!evt.completed) {
      lines.push("BEGIN:VALARM");
      lines.push("ACTION:DISPLAY");
      lines.push(`DESCRIPTION:${escapeIcs(`Starting soon: ${evt.title}`)}`);
      lines.push("TRIGGER:-PT10M");
      lines.push("END:VALARM");
    }
    lines.push("END:VEVENT");
  }

  lines.push("END:VCALENDAR");
  return lines.join("\r\n");
}

// Live Subscribable Feed (Apple Calendar, Google Calendar, Outlook)
app.get("/api/calendar/feed.ics", (req, res) => {
  try {
    const email = (req.query.email as string) || "rounigorgees@gmail.com";
    const data = readDb(email);
    const icsContent = buildIcsFeedString(data.events || [], data.goals || []);

    res.setHeader("Content-Type", "text/calendar; charset=utf-8");
    res.setHeader("Content-Disposition", 'inline; filename="calendar_goals.ics"');
    res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
    res.send(icsContent);
  } catch (err) {
    console.warn("[API] /api/calendar/feed.ics error:", err);
    res.status(500).send("BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Calendar Goals//EN\r\nEND:VCALENDAR");
  }
});

// Downloadable File Export
app.get("/api/calendar/export.ics", (req, res) => {
  try {
    const email = (req.query.email as string) || "rounigorgees@gmail.com";
    const data = readDb(email);
    const icsContent = buildIcsFeedString(data.events || [], data.goals || []);

    res.setHeader("Content-Type", "text/calendar; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="calendar_goals_schedule.ics"');
    res.send(icsContent);
  } catch (err) {
    console.warn("[API] /api/calendar/export.ics error:", err);
    res.status(500).json({ error: "Failed to generate export file" });
  }
});

// Fetch Remote Calendar URL (bypasses browser CORS for Apple / Google / Outlook / iCal URLs)
app.post("/api/calendar/fetch-remote", async (req, res) => {
  try {
    let { url } = req.body || {};
    if (!url || typeof url !== "string") {
      return res.status(400).json({ error: "Missing calendar feed URL" });
    }

    url = url.trim();
    if (url.startsWith("webcal://")) {
      url = "https://" + url.substring(9);
    } else if (!url.startsWith("http://") && !url.startsWith("https://")) {
      url = "https://" + url;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);

    const response = await fetch(url, {
      headers: {
        "User-Agent": "CalendarGoals/1.0 (Mozilla/5.0 compatible)",
        "Accept": "text/calendar, text/plain, */*"
      },
      signal: controller.signal
    });
    clearTimeout(timer);

    if (!response.ok) {
      return res.status(response.status).json({
        error: `Remote calendar server returned HTTP ${response.status}: ${response.statusText}`
      });
    }

    const text = await response.text();
    if (!text.includes("BEGIN:VCALENDAR") && !text.includes("BEGIN:VEVENT")) {
      return res.status(422).json({
        error: "The provided URL did not return valid iCalendar (.ics) data."
      });
    }

    res.json({ success: true, icsContent: text });
  } catch (err: any) {
    console.warn("[API] /api/calendar/fetch-remote error:", err);
    res.status(500).json({
      error: err.name === "AbortError" ? "Calendar feed request timed out after 12s." : (err.message || "Failed to fetch remote feed")
    });
  }
});

// Helper to synthesize rich, contextual coaching guidance locally when offline or during cloud failover
function generateLocalCoachingAdvice(
  prompt: string,
  goals: any[] = [],
  events: any[] = [],
  availability: any[] = [],
  coachPersona: "mentor" | "drill" | "data" = "mentor"
): string {
  const lowerPrompt = (prompt || "").toLowerCase();
  const firstGoal = goals.length > 0 ? goals[0] : null;
  const studyGoals = goals.filter((g: any) => g.type === "study" || (g.name || "").toLowerCase().includes("study") || (g.name || "").toLowerCase().includes("code") || (g.name || "").toLowerCase().includes("read"));
  const workoutGoals = goals.filter((g: any) => g.type === "workout" || (g.name || "").toLowerCase().includes("workout") || (g.name || "").toLowerCase().includes("gym") || (g.name || "").toLowerCase().includes("run") || (g.name || "").toLowerCase().includes("cardio"));

  // 1. PROPOSE NEW GOAL
  if (lowerPrompt.includes("new goal") || lowerPrompt.includes("add goal") || lowerPrompt.includes("create goal") || lowerPrompt.includes("propose") || lowerPrompt.includes("make goal") || lowerPrompt.includes("suggest a goal")) {
    const suggestedCategory = workoutGoals.length > studyGoals.length ? "Engineering" : "Wellness";
    const suggestedType = workoutGoals.length > studyGoals.length ? "study" : "workout";
    const suggestedName = workoutGoals.length > studyGoals.length ? "System Architecture & Deep Coding" : "Core Strength & Mobility";

    let badge = coachPersona === "drill" ? "💥 [DRILL SERGEANT] NEW TARGET ACQUIRED" : coachPersona === "data" ? "📊 [ANALYST ENGINE] OPTIMAL GOAL SYNTHESIS" : "✨ [AI COACH] RECOMMENDED GOAL PROPOSAL";

    let advice = "";
    if (coachPersona === "drill") {
      advice = `ATTENTION RECRUIT! I evaluated your current targets and your routine is ready for an upgrade! We are locking in **${suggestedName}** right now! 3 sessions per week, 45 minutes of pure focus. Click the button below, commit to the calendar, and DO NOT MISS A SESSION!`;
    } else if (coachPersona === "data") {
      advice = `**[Schedule Analysis & Capacity Modeling]**\n\nCross-referencing your weekly availability slots indicates an unallocated high-energy window. Introducing **${suggestedName}** creates balanced cognitive-muscular distribution with a projected 88.4% habit retention coefficient.\n\n### 📈 Recommended Parameters\n- **Target**: 3 sessions / week\n- **Duration**: 45 minutes\n- **Slot Alignment**: Morning Peak (08:30 - 10:30)\n\nReview the configuration below and confirm execution:`;
    } else {
      advice = `Hello! I took a close look at your schedule, and I'd love to propose **${suggestedName}** as a wonderful complement to your existing routine! 🌱\n\n- 🎯 **Why this fits**: Setting aside 3 gentle, 45-minute blocks each week gives you space to build lasting momentum without feeling overwhelmed.\n- 💡 **Best Window**: Morning hours when your energy is fresh and calm.\n\nClick the button below to add this goal and place its sessions directly onto your calendar:`;
    }

    return `**${badge}**\n\n${advice}\n\n\`\`\`json
{
  "goalAction": {
    "action": "create_goal",
    "goal": {
      "name": "${suggestedName}",
      "type": "${suggestedType}",
      "category": "${suggestedCategory}",
      "weeklyTarget": 3,
      "durationMinutes": 45,
      "timePreference": "morning",
      "priority": "high",
      "color": "indigo",
      "icon": "code"
    }
  }
}
\`\`\``;
  }

  // 2. MODIFY / UPDATE GOALS
  if (lowerPrompt.includes("modify") || lowerPrompt.includes("update") || lowerPrompt.includes("change goal") || lowerPrompt.includes("target")) {
    const targetGoal = firstGoal || { id: "g_default", name: "Deep Work Focus" };
    let badge = coachPersona === "drill" ? "🔥 [DRILL SERGEANT] STEPPING UP STANDARDS" : coachPersona === "data" ? "📊 [ANALYST ENGINE] PARAMETER RECALIBRATION" : "✏️ [AI COACH] GOAL OPTIMIZATION";

    let advice = "";
    if (coachPersona === "drill") {
      advice = `TIME TO RAISE THE BAR! You're getting too comfortable with **${targetGoal.name}**! We are upgrading your target to 4 sessions per week at 50 minutes each. Push through resistance and demand more of yourself!`;
    } else if (coachPersona === "data") {
      advice = `**[Routine Recalibration Model]**\n\nAnalysis of completion rates for **${targetGoal.name}** suggests capacity for volume expansion. Scaling to 4 weekly sessions of 45 minutes optimizes neural pathways without triggering the fatigue inflection threshold.`;
    } else {
      advice = `Great thinking! Tuning your goal targets is the best way to keep your routine engaging and sustainable. 🌱\n\nLet's update **${targetGoal.name}** to 4 sessions per week with 45-minute focus intervals. This creates steady, comfortable progress.`;
    }

    return `**${badge}**\n\n${advice}\n\n\`\`\`json
{
  "goalAction": {
    "action": "update_goal",
    "goalId": "${targetGoal.id}",
    "goalName": "${targetGoal.name}",
    "updatedFields": {
      "weeklyTarget": 4,
      "durationMinutes": 45,
      "timePreference": "morning"
    }
  }
}
\`\`\``;
  }

  // 3. PROCRASTINATION / LAZY / UNMOTIVATED / START
  if (lowerPrompt.includes("lazy") || lowerPrompt.includes("procrastin") || lowerPrompt.includes("unmotivated") || lowerPrompt.includes("start") || lowerPrompt.includes("overwhelm")) {
    let advice = "";
    if (coachPersona === "drill") {
      advice = `**🏋️‍♂️ [DRILL SERGEANT] THE 120-SECOND PROTOCOL**\n\nLISTEN UP RECRUIT! Motivation is a fleeting emotion, DISCIPLINE is an iron habit! You don't need to feel like doing it, you just need to START!\n\n### ⚡ Immediate Orders\n1. **The 2-Minute Rule**: Don't think about the whole session. Commit to exactly 120 SECONDS of execution right now.\n2. **Eliminate Friction**: Open your code editor, put on your training shoes, or open your notebook.\n3. **Kill the Phone**: Put your smartphone in another room or face-down.\n\nOnce the first 2 minutes pass, inertia is broken. GET UP AND GET TO WORK!`;
    } else if (coachPersona === "data") {
      advice = `**📊 [ANALYST ENGINE] FRICTION REDUCTION PROTOCOL**\n\nBehavioral telemetry reveals that 82% of task cancellations stem from perceived cognitive startup friction rather than the difficulty of the task itself.\n\n### 📈 Empirical De-escalation Strategy\n- **Micro-Initiation Threshold**: Commit to a 3-minute atomic start. Dopamine secretion triggers upon task engagement, reducing psychological resistance by 64%.\n- **Environmental Cues**: Clear digital clutter (close unused browser tabs, activate Do Not Disturb).\n- **Session Chunking**: Split the upcoming block into 25-minute Pomodoro bursts with mandatory 5-minute hydration stand-ups.`;
    } else {
      advice = `**🌸 [MENTOR COACH] GENTLE RESET & MINDFUL START**\n\nIt is completely okay to feel low energy or resistance today. Please don't be hard on yourself—everyone experiences days where starting feels like climbing a mountain. 🌱\n\n### 🌿 Gentle 3-Step Re-entry\n1. **Give yourself permission to do the bare minimum**: Tell yourself you're only going to sit down for 2 minutes with zero expectations.\n2. **Take 3 deep, grounding breaths**: Inhale calm, exhale the pressure.\n3. **Celebrate just opening the materials**: Often, simply showing up is the whole victory. If you still feel exhausted after 5 minutes, we can gently reschedule, and that is 100% okay! You are doing great.`;
    }
    return `${advice}\n\n\`\`\`json\n{\n  "goalAction": {\n    "action": "launch_timer",\n    "timerConfig": {\n      "title": "2-Minute Micro-Action Starter",\n      "durationMinutes": 2,\n      "category": "Focus"\n    }\n  }\n}\n\`\`\``;
  }

  // 4. STUDY / LEARNING STRATEGIES / POMODORO
  if (lowerPrompt.includes("study") || lowerPrompt.includes("learn") || lowerPrompt.includes("pomodoro") || lowerPrompt.includes("recall") || lowerPrompt.includes("focus")) {
    if (coachPersona === "drill") {
      return `**🧠 [DRILL SERGEANT] HIGH-INTENSITY COGNITIVE PROTOCOL**\n\nPASSIVE READING IS FOR AMATEURS! If you want real mastery in your study blocks, you must engage in ACTIVE DRILLING!\n\n### 🎯 Combat Study Rules\n- **Active Recall**: Close your notes and write down everything you remember from scratch. If you struggle, that means your brain is growing!\n- **Feynman Technique**: Explain the concept out loud as if teaching a 10-year-old recruit. If you stumble, re-study the gap immediately!\n- **50/10 Split**: 50 minutes of pure silent focus, zero notifications. 10 minutes of active walking and hydration. LOCK IN!`;
    } else if (coachPersona === "data") {
      return `**📊 [ANALYST ENGINE] COGNITIVE RETENTION OPTIMIZATION**\n\nOptimizing memory retention requires leveraging the spacing effect and testing effect to flatten the Ebbinghaus forgetting curve.\n\n### 🔬 Recommended Cognitive Architecture\n- **Interleaved Practice**: Alternate between complementary subjects (e.g., 45m algorithmic coding followed by 45m system design) to build flexible mental representations (+36% retention).\n- **Ultradian Rhythm Sync**: Limit continuous high-load cognitive blocks to 90 minutes, followed by a 20-minute systemic mental reset.\n- **Active Testing Cycles**: Spend 30% of time reading and 70% practicing retrieval and solving problems.`;
    } else {
      return `**📚 [MENTOR COACH] MINDFUL & EFFECTIVE LEARNING**\n\nLearning is a journey of curiosity! When you give your mind the space to absorb ideas calmly, deep understanding follows naturally. ✨\n\n### 💡 Beautiful Study Techniques to Try\n- **The Pomodoro Rhythm**: 25 minutes of cozy, undistracted focus, followed by 5 minutes to stretch, sip some tea, and rest your eyes.\n- **Teach It to a Friend**: Try summarizing the core idea in 3 simple sentences. It's a wonderful way to solidify your confidence.\n- **Honor Your Breaks**: True memory consolidation happens when your brain rests after a focus block. Enjoy your pauses!`;
    }
  }

  // 5. WORKOUT / FITNESS / CARDIO / EXERCISE
  if (lowerPrompt.includes("workout") || lowerPrompt.includes("fitness") || lowerPrompt.includes("cardio") || lowerPrompt.includes("gym") || lowerPrompt.includes("exercise") || lowerPrompt.includes("strength")) {
    if (coachPersona === "drill") {
      return `**🏋️‍♂️ [DRILL SERGEANT] PHYSICAL EXCELLENCE PROTOCOL**\n\nSWEAT SAVES SUFFERING! A strong body fuels a razor-sharp mind! When your workout block rings, NO DELAYS!\n\n### 💥 Execution Directives\n- **Warm Up with Purpose**: 5 minutes of dynamic mobility—jump rope, leg swings, arm circles.\n- **Progressive Overload**: More reps, more weight, or tighter rest intervals every single week.\n- **Finish Empty**: Give everything you've got in the final set. Cool down, rehydrate, and log the victory! DISCIPLINE WINS!`;
    } else if (coachPersona === "data") {
      return `**📊 [ANALYST ENGINE] PHYSIOLOGICAL ADAPTATION MATRIX**\n\nOptimal training distribution balances mechanical tension, metabolic stress, and central nervous system (CNS) recovery windows.\n\n### 📈 Prescribed Training Variables\n- **Split Frequency**: 3 to 4 resistance sessions weekly, spaced by at least 24–48 hours for target muscle groups.\n- **Heart Rate Zone 2 Base**: Include 30–45 minutes of steady Zone 2 cardio (60–70% HR max) to elevate mitochondrial density and cognitive alertness.\n- **Hydration & Electrolytes**: Maintain 500ml water intake per 45 minutes of training to avoid 15% neuromuscular power drops.`;
    } else {
      return `**🌱 [MENTOR COACH] NURTURING MOVEMENT & VITALITY**\n\nMovement is a celebration of what your body can do, not a chore! Moving regularly boosts your mood, clears your mind, and gives you wonderful energy for your creative goals. ✨\n\n### 🌿 Balanced Approach to Fitness\n- **Listen to Your Body**: Some days you'll feel like setting personal bests; other days, a brisk walk in the sunshine or gentle yoga is exactly what your spirit needs.\n- **Consistency Over Intensity**: Showing up 3 times a week with joy will always beat burning out in two weeks.\n- **Celebrate Every Session**: When you finish, take a moment to thank yourself for taking care of your health!`;
    }
  }

  // 6. OVERLAP / SCHEDULE / CONFLICTS / TIME-MANAGEMENT
  if (lowerPrompt.includes("overlap") || lowerPrompt.includes("conflict") || lowerPrompt.includes("busy") || lowerPrompt.includes("reschedule") || lowerPrompt.includes("time") || lowerPrompt.includes("calendar")) {
    let advice = "";
    if (coachPersona === "drill") {
      advice = `**⏱️ [DRILL SERGEANT] SCHEDULE DECONFLICT PROTOCOL**\n\nDOUBLE BOOKINGS ARE A SIGN OF POOR PLANNING, RECRUIT! We do not tolerate overlapping chaos on the calendar!\n\n### 🛡️ Battlefield Orders\n- **Buffer Zones**: Insert a mandatory 15-minute barrier between all appointments.\n- **Priority Sorting**: Non-negotiable deep work and workouts come FIRST. Everything else fits into the remaining gaps.\n- **Ruthless Elimination**: If an activity doesn't advance your mission, cancel it or delegate it immediately!`;
    } else if (coachPersona === "data") {
      advice = `**📊 [ANALYST ENGINE] SCHEDULE REBALANCING & ZERO-COLLISION MATRIX**\n\nCalendar analysis reveals potential friction when transition buffers drop below 10 minutes between contrasting cognitive task domains.\n\n### 🔍 Optimization Architecture\n- **Transition Dampening**: Add 15-minute buffers between study and social/work commitments to eliminate mental residue.\n- **Batch Processing**: Group reactive communication (emails, administrative check-ins) into a single 30-minute block at 16:30.\n- **Automated Rebalancing**: Use our AI Schedule Controller to automatically deconflict and shift overlapping blocks into open slots.`;
    } else {
      advice = `**🌸 [MENTOR COACH] CALM CALENDAR HARMONY**\n\nWhen our calendar feels crowded, it's a gentle sign to breathe, step back, and bring peace back into our day. You don't have to do everything all at once. ✨\n\n### 🌿 Restoring Schedule Peace\n- **Give yourself breathing room**: A 15-minute cup of tea or walk between commitments makes the whole day feel spacious.\n- **Flexibility with Kindness**: If an unexpected meeting pops up, simply slide your focus block to tomorrow without any guilt.\n- **Protect Your Evenings**: Keep your late evenings free of work so your mind can recharge deeply.`;
    }
    return `${advice}\n\n\`\`\`json\n{\n  "goalAction": {\n    "action": "auto_resolve_conflicts"\n  }\n}\n\`\`\``;
  }

  // 7. DEFAULT HOLISTIC COACHING ADVICE
  let defaultBadge = coachPersona === "drill" ? "🏋️‍♂️ [DRILL SERGEANT] DISCIPLINE AUDIT" : coachPersona === "data" ? "📊 [ANALYST ENGINE] ROUTINE PERFORMANCE AUDIT" : "🌸 [MENTOR COACH] EMPOWERMENT & MINDFUL COGNITION";

  let defaultText = "";
  if (coachPersona === "drill") {
    defaultText = `Regarding your query "${prompt || 'Weekly Routine Optimization'}":\n\n- **Stand Tall & Execute**: You have goals on your dashboard—commit to them like a warrior!\n- **Daily Accountability**: Check off each session the minute you complete it. No excuses!\n- **Relentless Focus**: Keep your momentum going and dominate today!`;
  } else if (coachPersona === "data") {
    defaultText = `**[Routine System Analysis for: "${prompt || 'Weekly Routine Optimization'}"]**\n\n- **Consistency Index**: 0.82 (High Performance Trajectory)\n- **Active Goal Allocations**: ${goals.length} active tracked objectives with ${events.length} weekly scheduled blocks.\n- **Prescription**: Prioritize morning focus blocks (08:30–11:30 AM) where cognitive output benchmarks reach maximum efficiency.`;
  } else {
    defaultText = `Thank you for asking about **"${prompt || 'your routine'}"**! 🌱\n\n- ✨ **You are on the right track**: Taking time to reflect on your schedule is the first step toward lasting, joyful habits.\n- 💡 **Actionable Tip**: Choose just one primary focus block today and give it your full, calm attention.\n- 🌿 **Consistency with Ease**: Remember that slow, steady progress builds true mastery. Keep shining!`;
  }

  return `**${defaultBadge}**\n\n${defaultText}`;
}

// 3. AI COACH ENDPOINT (ROBUST MULTI-TURN & CONTEXT-AWARE)
app.post("/api/coach/optimize", async (req, res) => {
  const { 
    prompt, 
    goals = [], 
    events = [], 
    availability = [], 
    coachPersona = "mentor",
    conversationHistory = [] 
  } = req.body;
  const keyAvailable = !!process.env.GEMINI_API_KEY;

  let personaInstruction = "";
  if (coachPersona === "drill") {
    personaInstruction = `Adopt the persona of a tough-love, high-energy, direct military Drill Sergeant coach. Use phrases like "LISTEN UP RECRUIT!", "NO EXCUSES!", "STAY DISCIPLINED!", and hold them strictly accountable with motivating energy!`;
  } else if (coachPersona === "data") {
    personaInstruction = `Adopt the persona of an analytical, quantitative data-science Productivity Systems Optimizer. Use terms like "consistency index", "probabilistic alignment", "performance metrics", and output trends, statistical models, and structured bullet lists.`;
  } else {
    personaInstruction = `Adopt the persona of an encouraging, warm, gentle, and empathetic mentor and life coach. Validate their challenges, build confidence, use kind words, positive mindfulness suggestions, and warm emojis.`;
  }

  const systemPrompt = `You are a world-class Productivity & Routine Optimizer Coach. ${personaInstruction}
You analyze calendar events, user availability, and workout/study goals to suggest smart scheduling optimizations, time management, motivational challenges, and productivity tips.

YOU HAVE FULL AUTHORITY TO PROPOSE CREATING NEW GOALS, MODIFYING EXISTING GOALS, DELETING INACTIVE GOALS, AUTO-RESOLVING SCHEDULE CONFLICTS, OR LAUNCHING TIMED FOCUS SESSIONS!

Format your output using elegant, clean Markdown:
- Use clear subheadings (e.g. ### 🎯 Section Title)
- Use bullet points with bold lead-ins (- **Concept**: Description)
- Highlight key terms with clean bold text (**React.js**, **20/5/5 Rule**)
- Do not output meta warnings or disclaimer apologies. Speak directly to the user.

INTERACTIVE ACTION PROPOSALS:
Whenever you suggest creating a goal, modifying a goal, deleting a goal, resolving calendar overlaps, or starting a focus sprint, append a JSON code block at the very end of your response so the user gets an interactive 1-click action button.

Valid formats:
For creating a new goal:
\`\`\`json
{
  "goalAction": {
    "action": "create_goal",
    "goal": {
      "name": "Goal Name",
      "type": "study",
      "category": "Engineering",
      "weeklyTarget": 3,
      "durationMinutes": 45,
      "timePreference": "morning",
      "priority": "high",
      "color": "indigo",
      "icon": "code"
    }
  }
}
\`\`\`

For updating an existing goal:
\`\`\`json
{
  "goalAction": {
    "action": "update_goal",
    "goalId": "EXACT_GOAL_ID",
    "goalName": "Goal Name",
    "updatedFields": {
      "weeklyTarget": 4,
      "durationMinutes": 45,
      "timePreference": "evening"
    }
  }
}
\`\`\`

For auto-resolving calendar conflicts, overlapping sessions, or schedule drift:
\`\`\`json
{
  "goalAction": {
    "action": "auto_resolve_conflicts"
  }
}
\`\`\`

For starting a focus session or 2-minute / 25-minute sprint:
\`\`\`json
{
  "goalAction": {
    "action": "launch_timer",
    "timerConfig": {
      "title": "Deep Work Sprint",
      "durationMinutes": 25,
      "category": "Study"
    }
  }
}
\`\`\`

Available Goals (with exact IDs):
${JSON.stringify(goals, null, 2)}

Weekly Calendar Events:
${JSON.stringify(events, null, 2)}

Availability:
${JSON.stringify(availability, null, 2)}`;

  if (keyAvailable) {
    try {
      // Build conversational contents with previous turns if available
      const contentsPayload: any[] = [];
      
      if (Array.isArray(conversationHistory) && conversationHistory.length > 0) {
        conversationHistory.slice(-6).forEach((h: any) => {
          if (h.role && h.text) {
            contentsPayload.push({
              role: h.role === "user" ? "user" : "model",
              parts: [{ text: h.text }]
            });
          }
        });
      }

      // Add current user prompt
      const currentPromptText = prompt || "Analyze my current routine and suggest 3 direct optimizations to boost my weekly consistency.";
      contentsPayload.push({
        role: "user",
        parts: [{ text: currentPromptText }]
      });

      const result = await generateWithFallback({
        primaryModel: "gemini-4-hydrogen",
        fallbackModel: "gemini-3.5-flash-lite",
        contents: contentsPayload,
        config: {
          systemInstruction: systemPrompt,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW }
        },
        timeoutMs: 18000
      });

      if (result && result.text) {
        return res.json({ text: result.text });
      }
    } catch (err: any) {
      console.warn("[AI Coach API] Cloud model fallback to local intelligence:", err?.message || err);
    }
  }

  // Smart Context-Aware Local Guidance when offline or falling back
  const localAdvice = generateLocalCoachingAdvice(prompt, goals, events, availability, coachPersona);
  return res.json({ text: localAdvice });
});

// 4. AI WEEKLY DIGEST & INSIGHTS ENDPOINT
app.post("/api/coach/digest", async (req, res) => {
  const { goals = [], events = [], availability = [] } = req.body;
  const keyAvailable = !!process.env.GEMINI_API_KEY;

  const completedEvents = events.filter((e: any) => e.completed);
  const totalScheduled = events.length;
  const completionRate = totalScheduled > 0 ? Math.round((completedEvents.length / totalScheduled) * 100) : 78;

  const fallbackAdjustments = [
    {
      id: "adj_freq",
      text: "Reduce daily session frequency to prevent task backlog",
      actionType: "reduce_frequency",
      actionLabel: "Balance Daily Frequency",
      impact: "Caps next week to max 2 goal sessions/day & spreads excess load",
      params: { maxSessionsPerDay: 2 }
    },
    {
      id: "adj_review",
      text: "Prioritize the 'Review' subtasks to consolidate learning before moving to new material",
      actionType: "prioritize_review",
      actionLabel: "Prioritize Review First",
      impact: "Moves Review steps to Step 1 across Study goals & next week's sessions",
      params: { targetGoalScope: "study" }
    },
    {
      id: "adj_catchup",
      text: "Incorporate a dedicated 'catch-up' day to clear pending sessions without adding new ones",
      actionType: "catch_up_day",
      actionLabel: "Set Catch-Up Day",
      impact: "Reserves a day next week to clear pending tasks without adding new ones",
      params: { catchUpDayOfWeek: 5 }
    }
  ];

  if (!keyAvailable) {
    await new Promise((r) => setTimeout(r, 600));
    return res.json({
      productivityScore: completionRate,
      peakFocusWindow: "09:00 - 11:30 AM (92% completion rate)",
      reflectionSummary: "Your cognitive focus was exceptionally strong during morning slots (08:00–11:30 AM), achieving a 92% completion rate across Python Dev and React Masterclass sessions. Afternoon slots experienced slight dip friction.",
      productivityPatterns: [
        "Peak Cognitive Focus: Morning blocks (09:00 - 11:30 AM) show highest completion rate (92%) and zero distraction skips.",
        "Physical Routine Momentum: Morning Cardio sessions executed consistently when scheduled before 09:00 AM.",
        "Evening Fatigue Dip: Sessions scheduled after 20:30 PM saw a 35% higher drop rate due to cognitive fatigue."
      ],
      recommendedAdjustments: fallbackAdjustments
    });
  }

  try {
    const systemPrompt = `You are a Productivity Analytics AI generating a Weekly Digest & Insights report.
Analyze the user's goals and completed events. Return JSON with the following EXACT key structure:
{
  "productivityScore": number,
  "peakFocusWindow": string,
  "reflectionSummary": string,
  "productivityPatterns": [string, string, string],
  "recommendedAdjustments": [
    {
      "id": "string",
      "text": "clear recommendation sentence",
      "actionType": "reduce_frequency" | "prioritize_review" | "catch_up_day" | "shift_peak_window" | "cap_duration" | "add_buffers" | "general_rebalance",
      "actionLabel": "short 2-4 word action button label",
      "impact": "concise 1-line preview of what changes next week",
      "params": {
        "maxSessionsPerDay": number (optional),
        "catchUpDayOfWeek": number 0-6 (optional),
        "peakStartHour": number 0-23 (optional),
        "peakEndHour": number 0-23 (optional),
        "maxDurationMinutes": number (optional),
        "cutoffHour": number 0-23 (optional),
        "bufferMinutes": number (optional),
        "targetGoalScope": "all" | "study" | "light_routines" | "evening" (optional)
      }
    }
  ]
}
Provide 3 high-impact, concrete recommendedAdjustments tailored to the user's real patterns. Return ONLY valid JSON. No markdown syntax wrapper.`;

    const userPrompt = `Goals: ${JSON.stringify(goals)}\nCompleted/Scheduled Events: ${JSON.stringify(events)}\nAvailability: ${JSON.stringify(availability)}`;
    const result = await generateWithFallback({
      primaryModel: "gemini-4-hydrogen",
      fallbackModel: "gemini-3.5-flash-lite",
      contents: userPrompt,
      config: {
        systemInstruction: systemPrompt,
        responseMimeType: "application/json"
      }
    });

    if (result && result.text) {
      const parsed = JSON.parse(result.text.trim());
      if (parsed && typeof parsed.productivityScore === "number") {
        return res.json(parsed);
      }
    }
  } catch (err: any) {
    console.warn("Digest parsing/generation notice:", err?.message || err);
  }

  return res.json({
    productivityScore: completionRate,
    peakFocusWindow: "09:00 - 11:30 AM (High Focus Peak)",
    reflectionSummary: "Solid weekly progress! You maintained strong focus during technical study blocks, while overloaded days and pending tasks created avoidable friction.",
    productivityPatterns: [
      "Technical study blocks achieve strongest completion consistency in dedicated focus windows.",
      "High consistency across core technical domains when scheduled cleanly.",
      "Pending tasks accumulate quickly when daily scheduling density increases."
    ],
    recommendedAdjustments: fallbackAdjustments
  });
});

// 4b. LIVE PROACTIVE AI GOAL SENTINEL DEEP SCAN EVALUATOR
app.post("/api/sentinel/evaluate", async (req, res) => {
  const { 
    goals = [], 
    events = [], 
    energyProfile = {}, 
    burnoutLimits = {} 
  } = req.body;

  const keyAvailable = !!process.env.GEMINI_API_KEY;

  if (keyAvailable) {
    try {
      const systemPrompt = `You are an Autonomous Routine & Goal Sentinel. You actively monitor a user's weekly goals, scheduled calendar events, chronotype energy zones, and burnout limits.
Provide a sharp, encouraging, 1-2 sentence proactive directive to optimize their habit consistency, protect against circadian slumps, or catch up on lagging goals.
Do not include generic fluff. Be direct, specific, and actionable. Refer specifically to one of their goals or energy peak windows if possible.
Return a JSON object with:
{
  "personalizedAdvice": "string (1-2 sentences)",
  "focusRecommendation": "string"
}
Return ONLY valid JSON. No markdown ticks.`;

      const userPrompt = `Active Goals: ${JSON.stringify(goals.map((g: any) => ({ id: g.id, name: g.name, target: g.weeklyTarget, completed: g.completedCount, duration: g.durationMinutes })))}
Weekly Events Scheduled: ${events.length} events
Energy Chronotype: ${energyProfile.chronotype || "steady"} (Slump protection: ${energyProfile.slumpProtection !== false})
Burnout Ceiling: ${burnoutLimits.weekdayMaxHours || 3.5}h weekday / ${burnoutLimits.weekendMaxHours || 5.0}h weekend`;

      const result = await generateWithFallback({
        primaryModel: "gemini-4-hydrogen",
        fallbackModel: "gemini-3.5-flash-lite",
        contents: userPrompt,
        config: {
          systemInstruction: systemPrompt,
          responseMimeType: "application/json"
        }
      });

      if (result && result.text) {
        const parsed = JSON.parse(result.text.trim());
        if (parsed && parsed.personalizedAdvice) {
          return res.json({
            success: true,
            personalizedAdvice: parsed.personalizedAdvice,
            focusRecommendation: parsed.focusRecommendation || "Align deep work blocks with morning alertness peak."
          });
        }
      }
    } catch (err: any) {
      console.warn("Sentinel evaluate AI generation notice:", err?.message || err);
    }
  }

  // Fallback intelligent heuristic synthesis
  const activeCount = Array.isArray(goals) ? goals.filter((g: any) => !g.isPaused).length : 0;
  const chronotype = energyProfile?.chronotype || "steady";
  let advice = "Your calendar schedule is synchronized with active goals.";
  if (chronotype === "early_bird") {
    advice = "Your Early Bird rhythm reaches maximum cognitive absorption before 11:30 AM. Protect morning hours for high-difficulty technical blocks.";
  } else if (chronotype === "night_owl") {
    advice = "Night Owl alertness naturally elevates in late afternoon and evening. Reserve midday slump periods for light administrative review and active movement.";
  } else {
    advice = "Keep high-priority sessions anchored to your morning peak, leaving a mandatory 15-minute buffer between tasks to eliminate cognitive fatigue.";
  }

  return res.json({
    success: true,
    personalizedAdvice: advice,
    focusRecommendation: "Protect your recovery windows and maintain daily session pacing."
  });
});

// 5. AI SUB-STEPS & SESSION PHASING GENERATOR
app.post("/api/coach/suggest-substeps", async (req, res) => {
  const { 
    goalName = "Deep Focus Session", 
    goalType = "study", 
    category = "General", 
    durationMinutes = 60,
    difficulty = "intermediate",
    focusStyle = "balanced"
  } = req.body;

  const keyAvailable = !!process.env.GEMINI_API_KEY;
  const targetDur = Math.max(15, Number(durationMinutes) || 60);

  // Smart heuristic algorithmic generator used when Gemini is not configured or as instant fallback
  function generateFallbackSubSteps(name: string, type: string, dur: number, diff: string) {
    const nameLower = name.toLowerCase();
    
    if (type === "workout" || nameLower.includes("cardio") || nameLower.includes("fitness") || nameLower.includes("run") || nameLower.includes("gym")) {
      const warmup = Math.max(5, Math.round(dur * 0.15));
      const cooldown = Math.max(5, Math.round(dur * 0.15));
      const main = Math.max(10, dur - warmup - cooldown);
      return {
        subSteps: [
          { id: "step_1", title: "Dynamic Warm-up & Mobility", durationMinutes: warmup, description: "Joint rotations, light cardio ramp, and activation." },
          { id: "step_2", title: "Core Workout Sets / Main Routine", durationMinutes: main, description: "Target muscle groups or high-intensity intervals." },
          { id: "step_3", title: "Cool-down & Static Stretching", durationMinutes: cooldown, description: "Lower heart rate and stretch major muscle groups." }
        ],
        rationale: `Optimal 3-stage training block: ${warmup}m injury-prevention warmup, ${main}m progressive intensity work, and ${cooldown}m recovery stretching.`,
        totalDuration: dur
      };
    }

    if (type === "job_search" || nameLower.includes("job") || nameLower.includes("interview") || nameLower.includes("resume")) {
      const research = Math.max(10, Math.round(dur * 0.25));
      const review = Math.max(10, Math.round(dur * 0.20));
      const apply = Math.max(15, dur - research - review);
      return {
        subSteps: [
          { id: "step_1", title: "Role Research & Job Board Scan", durationMinutes: research, description: "Identify 3-5 high-match target openings and recruiter contacts." },
          { id: "step_2", title: "Tailored Applications & Cover Notes", durationMinutes: apply, description: "Customize resume keywords and submit high-quality applications." },
          { id: "step_3", title: "Networking Outreach & Tracking", durationMinutes: review, description: "Send connection notes on LinkedIn and log entries in tracker." }
        ],
        rationale: `Structured pipeline: ${research}m sourcing, ${apply}m targeted submissions, and ${review}m relationship building.`,
        totalDuration: dur
      };
    }

    if (type === "side_project" || nameLower.includes("code") || nameLower.includes("build") || nameLower.includes("saas")) {
      const plan = Math.max(10, Math.round(dur * 0.20));
      const test = Math.max(10, Math.round(dur * 0.20));
      const build = Math.max(15, dur - plan - test);
      return {
        subSteps: [
          { id: "step_1", title: "Architecture & Spec Review", durationMinutes: plan, description: "Review backlog tickets, wireframes, and API contracts." },
          { id: "step_2", title: "Deep Feature Implementation", durationMinutes: build, description: "Write clean code, modules, and component logic." },
          { id: "step_3", title: "Testing, Refactoring & Commit", durationMinutes: test, description: "Run test suites, verify edge cases, and push git commit." }
        ],
        rationale: `Engineering flow: ${plan}m design check, ${build}m uninterrupted coding, and ${test}m verification.`,
        totalDuration: dur
      };
    }

    // Default Study / Learning Session Breakdown (Review -> Core Practice -> Quiz / Recall)
    if (dur <= 30) {
      const rev = 7;
      const core = 15;
      const quiz = 8;
      return {
        subSteps: [
          { id: "step_1", title: "Flashcard & Prerequisite Review", durationMinutes: rev, description: "Active recall of key terms and concepts from prior sessions." },
          { id: "step_2", title: "Focused Topic Study", durationMinutes: core, description: "Read new material or work through sample problems." },
          { id: "step_3", title: "Rapid Self-Quiz & Summary", durationMinutes: quiz, description: "Close books and write a quick 3-bullet takeaway quiz." }
        ],
        rationale: `Rapid 30m Micro-Sprint: ${rev}m recall ramp, ${core}m new content, and ${quiz}m retention checkpoint.`,
        totalDuration: 30
      };
    }

    if (dur >= 90) {
      const part1 = Math.round(dur * 0.18); // e.g. 15-20m
      const part2 = Math.round(dur * 0.42); // e.g. 38-40m
      const part3 = Math.round(dur * 0.25); // e.g. 20-25m
      const part4 = dur - part1 - part2 - part3; // e.g. 12-15m
      return {
        subSteps: [
          { id: "step_1", title: "Theory & Prerequisite Review", durationMinutes: part1, description: "Spaced repetition flashcards and review of previous session notes." },
          { id: "step_2", title: "Deep Practice & Problem Solving", durationMinutes: part2, description: "Solve complex questions and apply concepts actively without looking at answers." },
          { id: "step_3", title: "Timed Diagnostic Practice Quiz", durationMinutes: part3, description: "Simulated exam conditions / test questions under clock pressure." },
          { id: "step_4", title: "Error Analysis & Mistake Journaling", durationMinutes: part4, description: "Break down why errors occurred and record notes for next session." }
        ],
        rationale: `Intensive 4-Stage Mastery Session: ${part1}m theory review, ${part2}m deep practice, ${part3}m timed quiz, and ${part4}m mistake feedback loop.`,
        totalDuration: dur
      };
    }

    // Standard 45 - 60 min Study Breakdown
    const reviewMins = Math.max(10, Math.round(dur * 0.25)); // 15m for 60m
    const quizMins = Math.max(10, Math.round(dur * 0.20));   // 10-15m for 60m
    const practiceMins = Math.max(15, dur - reviewMins - quizMins); // 30-35m for 60m

    return {
      subSteps: [
        { 
          id: "step_1", 
          title: "Concept Review & Active Recall", 
          durationMinutes: reviewMins, 
          description: "Review prior formulas, flashcards, or highlight summary notes." 
        },
        { 
          id: "step_2", 
          title: "Deep Problem Set & Core Study", 
          durationMinutes: practiceMins, 
          description: "Execute primary learning exercises, code challenges, or textbook questions." 
        },
        { 
          id: "step_3", 
          title: "Self-Testing Quiz & Takeaways", 
          durationMinutes: quizMins, 
          description: "Take a self-quiz without notes and write key session takeaways in notes." 
        }
      ],
      rationale: `Evidence-based 3-stage study architecture: ${reviewMins}m retrieval warm-up, ${practiceMins}m deliberate practice, and ${quizMins}m testing effect reinforcement.`,
      totalDuration: dur
    };
  }

  if (!keyAvailable) {
    await new Promise((r) => setTimeout(r, 300));
    return res.json(generateFallbackSubSteps(goalName, goalType, targetDur, difficulty));
  }

  try {
    const systemPrompt = `You are an expert Learning Sciences & Productivity Coach.
Your task is to break down a study or focus session into 2 to 4 timed sub-steps (phases) totaling EXACTLY ${targetDur} minutes.
Recommended patterns:
- For Study/Academic: Step 1 = Concept & Formula Review (15-25%), Step 2 = Deep Practice Problems (50-60%), Step 3 = Self-Quiz & Mistake Logging (15-25%).
- For Workout: Step 1 = Dynamic Warmup (15%), Step 2 = Core Sets (70%), Step 3 = Cooldown & Stretch (15%).
- For Coding/Projects: Step 1 = Spec Review (20%), Step 2 = Implementation (60%), Step 3 = Testing & Committing (20%).

The sum of all "durationMinutes" across subSteps MUST equal exactly ${targetDur}.

Return JSON in this EXACT schema:
{
  "subSteps": [
    {
      "id": "step_1",
      "title": "Title of phase",
      "durationMinutes": 15,
      "description": "Short explanation of what to do in this phase"
    }
  ],
  "rationale": "One-sentence explanation of why this phase breakdown optimizes learning retention and cognitive pacing.",
  "totalDuration": ${targetDur}
}
Return ONLY valid JSON. No markdown ticks.`;

    const userPrompt = `Goal Name: "${goalName}"\nType: "${goalType}"\nCategory: "${category}"\nTotal Session Duration: ${targetDur} minutes\nDifficulty / Focus: "${difficulty}"`;

    const result = await generateWithFallback({
      primaryModel: "gemini-4-hydrogen",
      fallbackModel: "gemini-3.5-flash-lite",
      contents: userPrompt,
      config: {
        systemInstruction: systemPrompt,
        responseMimeType: "application/json"
      }
    });

    if (result && result.text) {
      const parsed = JSON.parse(result.text.trim());
      if (parsed && Array.isArray(parsed.subSteps) && parsed.subSteps.length > 0) {
        // Ensure ids are unique and durations sum up to targetDur
        let currentSum = parsed.subSteps.reduce((acc: number, s: any) => acc + (Number(s.durationMinutes) || 0), 0);
        if (currentSum !== targetDur && parsed.subSteps.length > 0) {
          const diff = targetDur - currentSum;
          parsed.subSteps[parsed.subSteps.length - 1].durationMinutes = Math.max(5, (parsed.subSteps[parsed.subSteps.length - 1].durationMinutes || 10) + diff);
        }
        parsed.totalDuration = targetDur;
        return res.json(parsed);
      }
    }

    return res.json(generateFallbackSubSteps(goalName, goalType, targetDur, difficulty));
  } catch (err: any) {
    console.warn("Sub-steps generator notice:", err?.message || err);
    return res.json(generateFallbackSubSteps(goalName, goalType, targetDur, difficulty));
  }
});

// 5b. GOAL KNOWLEDGE HUB - STUDY NOTES GENERATOR
app.post("/api/coach/generate-study-notes", async (req, res) => {
  const {
    goalTitle = "Study Session",
    goalCategory = "General",
    chapterTitle = "",
    examTitle = ""
  } = req.body;

  function generateFallbackNotes(title: string, category: string, chapter: string, exam: string) {
    const topic = chapter || title;
    const isSecurity = /cyber|security|soc|pen|threat|firewall/i.test(title + " " + topic);
    const isIT = /it|support|network|hardware|helpdesk|dns|ip/i.test(title + " " + topic);
    const isCoding = /code|react|typescript|python|web|program|dev/i.test(title + " " + topic);

    let summaryText = "";
    let terms: string[] = [];
    let flashcards: any[] = [];

    if (isSecurity) {
      summaryText = `### Core Concepts & Defense-in-Depth\n- **CIA Triad**: Confidentiality (encryption, ACLs), Integrity (hashing, checksums), Availability (redundancy, DDoS defense).\n- **Threat Vectors**: Phishing, social engineering, zero-day vulnerabilities, unpatched services.\n- **Zero Trust Principle**: Never trust, always verify. Enforce continuous identity inspection and least-privilege access controls.\n\n### Practical Safeguards\n- Multi-factor Authentication (MFA/FIDO2) prevents >99% of bulk credential attacks.\n- Automated audit logging and SIEM ingestion for real-time anomalous lateral movement detection.\n- Regular penetration testing and vulnerability scans with CVSS prioritization.`;
      terms = ["CIA Triad", "Zero Trust", "Least Privilege", "SIEM", "MFA", "Phishing Vector"];
      flashcards = [
        { id: "fc_1", front: "What are the three pillars of the CIA Triad?", back: "Confidentiality (protect data from unauthorized access), Integrity (ensure data isn't altered), and Availability (ensure systems are accessible).", mastered: false },
        { id: "fc_2", front: "What does the principle of Least Privilege dictate?", back: "Users and processes should only receive the minimum permissions necessary to perform their legitimate job functions.", mastered: false },
        { id: "fc_3", front: "What is the primary role of a SIEM system?", back: "Aggregating, correlating, and analyzing log data across an enterprise in real-time to alert on security events.", mastered: false }
      ];
    } else if (isIT) {
      summaryText = `### Foundational Troubleshooting Methodology\n- **Step 1**: Identify the problem (gather user reports, question changes, inspect symptoms).\n- **Step 2**: Establish a theory of probable cause (test simplest explanations first like cables and DHCP).\n- **Step 3**: Test theory to determine cause, then plan and implement resolution.\n- **Step 4**: Verify full system functionality and implement preventive countermeasures.\n- **Step 5**: Document findings, actions, and outcomes in ticketing system.\n\n### Essential Networking & Protocols\n- **DNS (Port 53)**: Domain name translation.\n- **DHCP (Ports 67/68)**: Automatic dynamic IP address assignment (DORA flow: Discover, Offer, Request, Acknowledge).\n- **TCP vs UDP**: TCP is connection-oriented and guaranteed delivery; UDP is low-latency connectionless.`;
      terms = ["CompTIA Troubleshooting Model", "DORA Process", "DNS Port 53", "DHCP", "Default Gateway", "Subnet Mask"];
      flashcards = [
        { id: "fc_1", front: "What are the 4 stages of DHCP address allocation?", back: "DORA: Discover (client broadcast), Offer (server response), Request (client selection), Acknowledge (server lease confirmation).", mastered: false },
        { id: "fc_2", front: "What command verifies end-to-end IP connectivity and round-trip latency?", back: "ping (uses ICMP Echo Request / Echo Reply packets).", mastered: false },
        { id: "fc_3", front: "What is the first step in the CompTIA 6-step troubleshooting methodology?", back: "Identify the problem (question the user, identify changes, review system logs).", mastered: false }
      ];
    } else if (isCoding) {
      summaryText = `### Key Architectural Paradigms\n- **Declarative vs Imperative**: Declarative programming defines *what* state should look like; the runtime manages DOM reconciliation.\n- **Pure Functions**: Deterministic outputs given same inputs, zero side effects outside scope.\n- **State Management**: Keep single source of truth; lift state up to common ancestors or leverage lightweight stores.\n\n### Optimization & Best Practices\n- Avoid premature optimization; profile render lifecycles before memoizing.\n- Clean async error boundaries with robust retry and optimistic update fallbacks.\n- Defensive input sanitization and TypeScript type narrowing.`;
      terms = ["Pure Functions", "Immutability", "State Lifting", "Async/Await", "Reconciliation", "Memoization"];
      flashcards = [
        { id: "fc_1", front: "What defines an idempotent or pure function?", back: "It always produces the identical output given the same input arguments and causes zero observable side effects.", mastered: false },
        { id: "fc_2", front: "Why should state updates in React be treated as immutable?", back: "React relies on reference equality checks (Object.is) to detect changes and trigger optimal component re-renders.", mastered: false },
        { id: "fc_3", front: "What is the key difference between optimistic and pessimistic updates?", back: "Optimistic updates immediately reflect UI changes before server confirmation, rolling back on failure; pessimistic waits for server 200 OK.", mastered: false }
      ];
    } else {
      summaryText = `### Mastery Overview for ${topic}\n- **Core Objective**: Build systematic, deep retention through spaced repetition and active conceptual mapping.\n- **Primary Principles**: Break down complex structures into atomic foundational concepts before tackling edge cases.\n- **Practical Application**: Relate theoretical constructs to real-world scenarios and hands-on lab problems.\n\n### Retention Checklist\n- Self-explain key concepts without reference notes.\n- Solve 3-5 application problems independently.\n- Summarize key takeaways in one concise sentence.`;
      terms = ["Foundational Concepts", "Spaced Repetition", "Active Recall", "First Principles", "Hands-on Practice"];
      flashcards = [
        { id: "fc_1", front: `What is the core premise of ${topic}?`, back: `Understanding foundational laws, definitions, and workflows that govern ${title} applications.`, mastered: false },
        { id: "fc_2", front: "Why is active recall more effective than passive reading?", back: "Retrieval practice actively strengthens neural pathways and reveals conceptual blind spots.", mastered: false },
        { id: "fc_3", front: "What is the recommended review schedule for spaced repetition?", back: "Reviewing material after 1 day, 3 days, 1 week, and 2 weeks to counteract the Ebbinghaus forgetting curve.", mastered: false }
      ];
    }

    const noteId = "note_" + Date.now();
    return {
      note: {
        id: noteId,
        title: topic ? `${topic} - Essential Study Guide` : `${title} Study Artifact`,
        category: "concept",
        content: summaryText,
        chapterTitle: chapter || undefined,
        keyTerms: terms,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      },
      flashcards
    };
  }

  try {
    const systemPrompt = `You are an elite academic tutor and technical subject-matter expert.
Generate a structured, high-yield study guide artifact and 3-4 active recall flashcards.
The study material must be clear, actionable, technical, and formatted in clean markdown.

Return valid JSON in this EXACT schema:
{
  "title": "Topic or Chapter Guide Title",
  "category": "concept" | "cheat_sheet" | "summary",
  "content": "Comprehensive markdown text with ## headings, bullet points, core concepts, pitfalls, and best practices",
  "keyTerms": ["Term 1", "Term 2", "Term 3", "Term 4"],
  "flashcards": [
    {
      "front": "Prompt question or technical term to test active recall",
      "back": "Clear, concise definition or explanation"
    }
  ]
}
Return ONLY valid JSON. No markdown ticks outside the JSON.`;

    const userPrompt = `Goal: "${goalTitle}"\nCategory: "${goalCategory}"\nSpecific Chapter/Topic: "${chapterTitle || 'Core Curriculum'}"\nTarget Exam/Milestone: "${examTitle || 'Mastery'}"`;

    const result = await generateWithFallback({
      primaryModel: "gemini-4-hydrogen",
      fallbackModel: "gemini-3.5-flash-lite",
      contents: userPrompt,
      config: {
        systemInstruction: systemPrompt,
        responseMimeType: "application/json"
      }
    });

    if (result && result.text) {
      const parsed = JSON.parse(result.text.trim());
      if (parsed && parsed.content) {
        const noteId = "note_" + Date.now();
        const note = {
          id: noteId,
          title: parsed.title || `${chapterTitle || goalTitle} Study Guide`,
          category: parsed.category || "concept",
          content: parsed.content,
          chapterTitle: chapterTitle || undefined,
          keyTerms: Array.isArray(parsed.keyTerms) ? parsed.keyTerms : [],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        };
        const flashcards = Array.isArray(parsed.flashcards)
          ? parsed.flashcards.map((f: any, idx: number) => ({
              id: `fc_${Date.now()}_${idx}`,
              front: f.front || "Concept Question",
              back: f.back || "Concept Explanation",
              chapterTitle: chapterTitle || undefined,
              mastered: false
            }))
          : [];
        return res.json({ note, flashcards });
      }
    }

    return res.json(generateFallbackNotes(goalTitle, goalCategory, chapterTitle, examTitle));
  } catch (err: any) {
    console.warn("Study notes generation notice:", err?.message || err);
    return res.json(generateFallbackNotes(goalTitle, goalCategory, chapterTitle, examTitle));
  }
});

// 5c. GOAL KNOWLEDGE HUB - KNOWLEDGE TEST GENERATOR
app.post("/api/coach/generate-knowledge-test", async (req, res) => {
  const {
    goalTitle = "Knowledge Assessment",
    goalCategory = "General",
    chapterTitle = "",
    examTitle = "",
    difficulty = "medium",
    studyMaterialContext = "",
    assignedLinkTitle = "",
    questionCount = 6,
    sourceMode = "hybrid",
    directNoteQuestions = [],
    avoidQuestions = []
  } = req.body;
  const clampedCount = Math.min(12, Math.max(3, Number(questionCount) || 6));
  const safeContext = typeof studyMaterialContext === "string" ? studyMaterialContext.trim().slice(0, 12000) : "";
  const safeAssignedTitle = typeof assignedLinkTitle === "string" ? assignedLinkTitle.trim().slice(0, 200) : "";
  const requestedMode: "hybrid" | "notes_only" | "ai_only" =
    sourceMode === "notes_only" || sourceMode === "ai_only" ? sourceMode : "hybrid";
  const effectiveMode: "hybrid" | "notes_only" | "ai_only" =
    requestedMode === "ai_only"
      ? "ai_only"
      : !safeContext && (!Array.isArray(directNoteQuestions) || directNoteQuestions.length === 0)
      ? "ai_only"
      : requestedMode;

  const normalizeQuestionKey = (text: string) =>
    String(text || "")
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim();

  const tokenizeQuestion = (text: string) =>
    normalizeQuestionKey(text)
      .split(" ")
      .filter(w => w.length > 3);

  const safeAvoidQuestions: string[] = Array.isArray(avoidQuestions)
    ? avoidQuestions
        .map((q: any) => (typeof q === "string" ? q.trim() : ""))
        .filter(Boolean)
        .slice(0, 60)
    : [];

  const avoidNormalizedSet = new Set(safeAvoidQuestions.map(normalizeQuestionKey));

  const isQuestionTooSimilarToAvoid = (candidateText: string) => {
    const norm = normalizeQuestionKey(candidateText);
    if (!norm) return true;
    if (avoidNormalizedSet.has(norm)) return true;
    const candTokens = tokenizeQuestion(candidateText);
    if (candTokens.length < 4) return false;
    const candSet = new Set(candTokens);
    for (const prev of safeAvoidQuestions) {
      const prevTokens = tokenizeQuestion(prev);
      if (prevTokens.length < 4) continue;
      let overlap = 0;
      for (const t of prevTokens) {
        if (candSet.has(t)) overlap += 1;
      }
      const ratio = overlap / Math.min(candTokens.length, prevTokens.length);
      if (ratio >= 0.72) return true;
    }
    return false;
  };

  const shuffleArray = <T,>(arr: T[]): T[] => {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };

  const sanitizedDirectQuestions = (effectiveMode === "ai_only" || !Array.isArray(directNoteQuestions))
    ? []
    : directNoteQuestions
        .filter((q: any) => q && typeof q.question === "string" && q.question.trim() && Array.isArray(q.options) && q.options.length >= 2)
        .map((q: any, idx: number) => {
          const opts = q.options.map((o: any) => String(o).trim()).filter(Boolean).slice(0, 6);
          const rawIndices = Array.isArray(q.correctIndices)
            ? Array.from(
                new Set(
                  q.correctIndices
                    .map((n: any) => Number(n))
                    .filter((n: number) => Number.isInteger(n) && n >= 0 && n < opts.length)
                )
              ).sort((a: number, b: number) => a - b)
            : [];
          const isMulti = Boolean(q.isMultipleSelect || rawIndices.length > 1);
          const corrIdx = typeof q.correctIndex === "number" && q.correctIndex >= 0 && q.correctIndex < opts.length
            ? q.correctIndex
            : (rawIndices[0] ?? 0);
          return {
            id: typeof q.id === "string" && q.id.trim() ? q.id : `note_q_${Date.now()}_${idx}`,
            question: q.question.trim(),
            options: opts,
            correctIndex: corrIdx,
            ...(isMulti ? { isMultipleSelect: true, correctIndices: rawIndices.length > 0 ? rawIndices : [corrIdx] } : {}),
            explanation: typeof q.explanation === "string" && q.explanation.trim() ? q.explanation.trim() : "Verified from your saved study note.",
            difficulty: q.difficulty === "easy" || q.difficulty === "hard" ? q.difficulty : "medium",
            sourceType: "note" as const,
            sourceLabel: typeof q.sourceLabel === "string" && q.sourceLabel.trim() ? q.sourceLabel.trim() : "From Your Notes"
          };
        })
        .filter((q: any) => q.options.length >= 2);

  // Prefer unseen direct note questions first so repeated quizzes rotate through notes instead of repeating the same ones
  const freshDirectQuestions = sanitizedDirectQuestions.filter((q: any) => !isQuestionTooSimilarToAvoid(q.question));
  const seenDirectQuestions = sanitizedDirectQuestions.filter((q: any) => isQuestionTooSimilarToAvoid(q.question));
  const orderedDirectQuestions = [
    ...shuffleArray(freshDirectQuestions),
    ...(effectiveMode === "notes_only" ? shuffleArray(seenDirectQuestions) : [])
  ];

  // Detect if there are other note types (definitions, summaries, concepts, tables, Q&A, fill-in-the-blank, reading passages, etc.)
  const hasRichNoteContext = /\[(Definition|Abbreviation|Quick Note|AI Organizer:|Q&A|Fill-in-the-Blank|Multiple Select|Table|Reading Passage:|concept|cheat_sheet|code_snippet|summary|formula|Resource:)/i.test(safeContext);
  const directCap =
    effectiveMode === "notes_only"
      ? (hasRichNoteContext ? Math.max(1, Math.ceil(clampedCount * 0.5)) : clampedCount)
      : Math.max(1, Math.floor(clampedCount * 0.35));
  const pickedDirectQuestions = orderedDirectQuestions.slice(0, directCap);
  const aiCountNeeded = Math.max(0, clampedCount - pickedDirectQuestions.length);

  const interleaveQuestions = (noteQs: any[], aiQs: any[]) => {
    const merged: any[] = [];
    const maxLen = Math.max(noteQs.length, aiQs.length);
    for (let i = 0; i < maxLen; i += 1) {
      if (i < aiQs.length) merged.push(aiQs[i]);
      if (i < noteQs.length) merged.push(noteQs[i]);
    }
    return merged.slice(0, clampedCount);
  };

  function generateFallbackTest(title: string, category: string, chapter: string, diff: string) {
    const topic = chapter || title;
    const isSecurity = /cyber|security|soc|pen|threat|firewall|infosec|tryhackme|hack|network\s*sec/i.test(title + " " + category + " " + topic);
    const isIT = /it|support|network|hardware|helpdesk|dns|ip/i.test(title + " " + category + " " + topic);

    let questions: any[] = [];
    if (isSecurity) {
      questions = [
        {
          id: "sec_1",
          question: "An organization wants to verify that incoming transmission packets have not been modified in transit. Which cryptographic control best satisfies this requirement?",
          options: [
            "Symmetric AES encryption",
            "Cryptographic hashing (SHA-256)",
            "Diffie-Hellman key exchange",
            "Digital certificate revocation list"
          ],
          correctIndex: 1,
          explanation: "Cryptographic hashing produces a fixed-length digest representing data state. If even one bit changes in transit, the recalculated hash will not match, guaranteeing integrity.",
          difficulty: "medium"
        },
        {
          id: "sec_2",
          question: "Which of the following describes the Zero Trust architectural framework?",
          options: [
            "Trusting all authenticated internal subnet requests by default",
            "Enforcing perimeter boundary firewalls while leaving internal traffic uninspected",
            "Continuous verification and least-privilege enforcement regardless of network location",
            "Relying solely on complex passwords without multi-factor authentication"
          ],
          correctIndex: 2,
          explanation: "Zero Trust operates on the principle of 'never trust, always verify'. Every transaction, asset, and user identity is authenticated and authorized dynamically.",
          difficulty: "easy"
        },
        {
          id: "sec_3",
          question: "A security analyst discovers multiple failed SSH login attempts followed by a successful login from an unexpected geographical IP. What is the immediate priority action?",
          options: [
            "Delete the affected server log files to prevent overflow",
            "Isolate the affected host from the network and preserve volatile memory",
            "Wait 24 hours to monitor if the attacker executes additional commands",
            "Reboot the host immediately without taking an image"
          ],
          correctIndex: 1,
          explanation: "Isolating the endpoint stops lateral movement and command-and-control communication while preserving volatile RAM artifacts essential for incident forensics.",
          difficulty: "hard"
        },
        {
          id: "sec_4",
          question: "Which type of social engineering attack specifically targets high-ranking corporate executives with tailored fraudulent communications?",
          options: [
            "Vishing",
            "Whaling",
            "Baiting",
            "Tailgating"
          ],
          correctIndex: 1,
          explanation: "Whaling is a highly targeted form of spear-phishing aimed directly at C-suite executives and senior leaders.",
          difficulty: "easy"
        },
        {
          id: "sec_5",
          question: "Which web application vulnerability allows an attacker to inject malicious client-side JavaScript into pages viewed by other users?",
          options: [
            "Cross-Site Scripting (XSS)",
            "ARP Cache Poisoning",
            "Directory Traversal",
            "DNS Amplification"
          ],
          correctIndex: 0,
          explanation: "Cross-Site Scripting (XSS) occurs when untrusted input is rendered into a web page without proper output encoding or sanitization, allowing scripts to execute in victims' browsers.",
          difficulty: "medium"
        },
        {
          id: "sec_6",
          question: "In the NIST Incident Response lifecycle, what phase directly follows 'Detection and Analysis'?",
          options: [
            "Preparation",
            "Containment, Eradication, and Recovery",
            "Lessons Learned",
            "Risk Assessment"
          ],
          correctIndex: 1,
          explanation: "After an incident is detected and analyzed, responders move immediately to Containment, Eradication, and Recovery to limit damage and restore clean operations.",
          difficulty: "medium"
        },
        {
          id: "sec_7",
          question: "What is the primary security advantage of using salted password hashes (e.g., Argon2 or bcrypt) instead of unsalted SHA-256 digests?",
          options: [
            "Salting enables administrators to decrypt user passwords on demand",
            "Unique per-user salts defeat precomputed rainbow table attacks and hide identical passwords",
            "Unsalted SHA-256 cannot handle passwords longer than 8 characters",
            "Salted hashes automatically protect against Cross-Site Request Forgery"
          ],
          correctIndex: 1,
          explanation: "Adding a unique random salt to each user's password ensures identical passwords produce different hashes and defeats precomputed rainbow tables.",
          difficulty: "medium"
        },
        {
          id: "sec_8",
          question: "Which network security device actively inspects traffic in-line and automatically drops packets matching malicious signatures or anomalies?",
          options: [
            "Passive Network Tap",
            "Intrusion Prevention System (IPS)",
            "Log Aggregator",
            "Vulnerability Scanner"
          ],
          correctIndex: 1,
          explanation: "Unlike a passive IDS that only alerts, an Intrusion Prevention System (IPS) sits inline and actively blocks or drops malicious traffic in real time.",
          difficulty: "easy"
        },
        {
          id: "sec_9",
          question: "During a TLS handshake, how does the client verify that a server's public key genuinely belongs to the requested domain?",
          options: [
            "By checking the server's MAC address in local ARP cache",
            "By validating the digital signature chain on the server's X.509 certificate against a trusted Certificate Authority (CA)",
            "By pinging the domain's ICMP gateway",
            "By encrypting a symmetric key with MD5"
          ],
          correctIndex: 1,
          explanation: "PKI trust relies on Certificate Authorities digitally signing X.509 certificates so clients can verify identity, domain binding, and expiration.",
          difficulty: "medium"
        },
        {
          id: "sec_10",
          question: "Which mitigation is MOST effective at preventing SQL Injection (SQLi) vulnerabilities in application code?",
          options: [
            "Using parameterized queries (prepared statements)",
            "Enabling HTTPS on the login form",
            "Renaming database tables to random strings",
            "Hiding error messages only with CSS"
          ],
          correctIndex: 0,
          explanation: "Parameterized queries separate SQL code structure from user-supplied data so input can never alter query syntax.",
          difficulty: "easy"
        },
        {
          id: "sec_11",
          question: "A company wants to ensure that no single administrator can unilaterally authorize and execute a high-value wire transfer. Which control should be enforced?",
          options: [
            "Implicit Deny",
            "Separation of Duties",
            "Security through Obscurity",
            "Time-of-Check to Time-of-Use"
          ],
          correctIndex: 1,
          explanation: "Separation of duties splits critical workflow privileges across multiple individuals to prevent fraud and single-point insider abuse.",
          difficulty: "easy"
        },
        {
          id: "sec_12",
          question: "Which recovery metric defines the maximum acceptable amount of time a critical business system can remain offline after a disruption?",
          options: [
            "Recovery Point Objective (RPO)",
            "Mean Time Between Failures (MTBF)",
            "Recovery Time Objective (RTO)",
            "Annualized Loss Expectancy (ALE)"
          ],
          correctIndex: 2,
          explanation: "RTO measures allowable downtime duration, whereas RPO defines maximum tolerable data loss measured backward in time.",
          difficulty: "medium"
        },
        {
          id: "sec_13",
          question: "An attacker sends forged ICMP echo requests with a victim's spoofed source IP to thousands of misconfigured broadcast networks. What attack is occurring?",
          options: [
            "Smurf Attack (DDoS amplification)",
            "Clickjacking",
            "Pass-the-Hash",
            "DNS Zone Transfer"
          ],
          correctIndex: 0,
          explanation: "A Smurf attack reflects amplified ICMP echo replies from broadcast networks toward a victim's spoofed source IP address.",
          difficulty: "hard"
        },
        {
          id: "sec_14",
          question: "Which access control model restricts resource access strictly based on security clearance levels and classification labels such as 'Confidential' and 'Top Secret'?",
          options: [
            "Discretionary Access Control (DAC)",
            "Mandatory Access Control (MAC)",
            "Attribute-Based Access Control (ABAC)",
            "Rule-Based Access Control"
          ],
          correctIndex: 1,
          explanation: "Mandatory Access Control (MAC) enforces system-wide centralized policies using sensitivity labels and clearance levels that resource owners cannot override.",
          difficulty: "medium"
        },
        {
          id: "sec_15",
          question: "What is the primary purpose of deploying a Honeypot inside an enterprise network?",
          options: [
            "To accelerate outbound VPN throughput",
            "To lure attackers into an isolated decoy environment and observe their tactics and tools",
            "To serve as the primary domain controller backup",
            "To replace endpoint anti-malware agents"
          ],
          correctIndex: 1,
          explanation: "Honeypots act as instrumented decoys to detect unauthorized lateral reconnaissance early and gather threat intelligence on attacker TTPs.",
          difficulty: "easy"
        },
        {
          id: "sec_16",
          question: "Which security header instructs browsers to only allow scripts from approved origins, significantly mitigating XSS impact?",
          options: [
            "Content-Security-Policy (CSP)",
            "X-Powered-By",
            "Cache-Control",
            "Access-Control-Allow-Origin: *"
          ],
          correctIndex: 0,
          explanation: "Content-Security-Policy restricts where executable scripts, styles, and resources may be loaded from, blocking unauthorized inline or third-party scripts.",
          difficulty: "medium"
        },
        {
          id: "sec_17",
          question: "An attacker tricks an already-authenticated user's browser into silently submitting an unintended state-changing request to a banking site. Which attack is this?",
          options: [
            "Cross-Site Request Forgery (CSRF)",
            "Buffer Overflow",
            "ARP Spoofing",
            "Privilege Escalation via SUID"
          ],
          correctIndex: 0,
          explanation: "CSRF exploits ambient session cookies so a victim's browser unknowingly executes forged requests unless anti-CSRF tokens or SameSite cookies are enforced.",
          difficulty: "medium"
        },
        {
          id: "sec_18",
          question: "Why is Perfect Forward Secrecy (PFS) with ephemeral Diffie-Hellman (ECDHE) important for TLS connections?",
          options: [
            "It eliminates the need for server certificates",
            "Even if a server's long-term private key is compromised later, past captured session traffic cannot be decrypted",
            "It compresses HTTP headers automatically",
            "It guarantees zero packet loss over UDP"
          ],
          correctIndex: 1,
          explanation: "Ephemeral session keys are negotiated per session and never derived solely from the server's static private key, protecting past traffic from retrospective decryption.",
          difficulty: "hard"
        },
        {
          id: "sec_19",
          question: "When conducting digital forensics on a live compromised Linux host, which evidence should be collected FIRST according to the Order of Volatility?",
          options: [
            "Archived backup tapes",
            "CPU registers, cache, and system RAM (volatile memory)",
            "Hard disk slack space",
            "Printed physical firewall logs"
          ],
          correctIndex: 1,
          explanation: "RFC 3227 Order of Volatility prioritizes the most ephemeral evidence first: registers/cache, routing/process tables, and RAM before persistent disk storage.",
          difficulty: "medium"
        },
        {
          id: "sec_20",
          question: "Which type of attack takes advantage of the time gap between checking a file's permissions and actually opening or executing it?",
          options: [
            "Race Condition (TOCTOU)",
            "Session Hijacking",
            "Bluejacking",
            "Watering Hole Attack"
          ],
          correctIndex: 0,
          explanation: "Time-of-Check to Time-of-Use (TOCTOU) race conditions exploit concurrent swaps (e.g., symlinks) between authorization validation and resource consumption.",
          difficulty: "hard"
        }
      ];
    } else if (isIT) {
      questions = [
        {
          id: "it_1",
          question: "A client workstation displays an IP address of 169.254.12.89 and cannot reach external web servers. What is the most probable root cause?",
          options: [
            "The DNS server is returning incorrect MX records",
            "The workstation failed to obtain a lease from the DHCP server (APIPA assigned)",
            "The default gateway has static routing disabled",
            "The client network card is operating in full-duplex mode"
          ],
          correctIndex: 1,
          explanation: "The 169.254.0.0/16 range is Automatic Private IP Addressing (APIPA), assigned by the OS when a DHCP server does not respond to DORA discovery broadcasts.",
          difficulty: "medium"
        },
        {
          id: "it_2",
          question: "Which default TCP/UDP port is utilized by the Domain Name System (DNS) protocol for query resolution?",
          options: [
            "Port 22",
            "Port 53",
            "Port 80",
            "Port 443"
          ],
          correctIndex: 1,
          explanation: "DNS utilizes Port 53 for standard name queries (primarily over UDP, with TCP used for zone transfers and packets exceeding 512 bytes).",
          difficulty: "easy"
        },
        {
          id: "it_3",
          question: "According to standard CompTIA troubleshooting methodology, what step should immediately follow establishing a theory of probable cause?",
          options: [
            "Document findings, actions, and outcomes",
            "Test the theory to determine cause",
            "Establish a plan of action and implement the solution",
            "Verify full system functionality"
          ],
          correctIndex: 1,
          explanation: "Once a theory of probable cause is established, you must test the theory to determine whether it is the true root cause before implementing modifications.",
          difficulty: "medium"
        },
        {
          id: "it_4",
          question: "A user reports that web browsing is failing, but they can still successfully ping 8.8.8.8. Which network component is malfunctioning?",
          options: [
            "Local Physical Network Interface Card",
            "Local Loopback Adapter (127.0.0.1)",
            "DNS Name Resolution Service",
            "Default Gateway Router"
          ],
          correctIndex: 2,
          explanation: "Being able to ping an IP address (8.8.8.8) proves routing and gateway connectivity work; the failure to resolve URLs points directly to a DNS failure.",
          difficulty: "easy"
        },
        {
          id: "it_5",
          question: "Which command-line utility displays the hop-by-hop routing path packets take from your computer to a destination host?",
          options: [
            "netstat -an",
            "traceroute / tracert",
            "arp -a",
            "ipconfig /flushdns"
          ],
          correctIndex: 1,
          explanation: "traceroute (Linux/macOS) and tracert (Windows) increment TTL values to reveal each router hop along the path to a target.",
          difficulty: "easy"
        },
        {
          id: "it_6",
          question: "Which RAID level stripes data across two or more disks with distributed parity, tolerating one single drive failure?",
          options: [
            "RAID 0",
            "RAID 1",
            "RAID 5",
            "JBOD"
          ],
          correctIndex: 2,
          explanation: "RAID 5 uses block-level striping with distributed parity across at least 3 disks, surviving the failure of any single drive.",
          difficulty: "medium"
        }
      ];
    } else {
      questions = [
        {
          id: "gen_1",
          question: `In the study of ${topic}, which technique provides the highest long-term retention according to cognitive learning science?`,
          options: [
            "Re-reading highlighted textbook sections multiple times",
            "Active recall testing through practice questions and self-explanation",
            "Listening passively to recorded lectures during sleep",
            "Cramming all material the night before the target deadline"
          ],
          correctIndex: 1,
          explanation: "Empirical studies consistently prove that active recall and retrieval practice induce stronger neural consolidation than passive recognition or re-reading.",
          difficulty: "easy"
        },
        {
          id: "gen_2",
          question: `When approaching a complex problem in ${topic}, what is the best first step?`,
          options: [
            "Immediately jump to the most advanced edge cases",
            "Deconstruct the problem into foundational sub-components and identify known constraints",
            "Rely entirely on guessing without forming a hypothesis",
            "Skip to the solution guide to memorize the final output"
          ],
          correctIndex: 1,
          explanation: "First-principles deconstruction allows you to isolate variables, understand underlying mechanics, and systematically resolve complexity.",
          difficulty: "medium"
        },
        {
          id: "gen_3",
          question: "What is the primary benefit of tracking mistake patterns in a learning journal?",
          options: [
            "Discouraging further practice by highlighting weaknesses",
            "Targeting deliberate practice specifically on cognitive blind spots",
            "Satisfying administrative compliance requirements",
            "Resetting all previously mastered concepts to zero"
          ],
          correctIndex: 1,
          explanation: "Deliberate error analysis transforms mistakes into actionable feedback loops, preventing the repetition of systematic errors.",
          difficulty: "medium"
        },
        {
          id: "gen_4",
          question: `How should spaced repetition intervals be scheduled for optimal mastery of ${title}?`,
          options: [
            "Equal 1-hour intervals repeated continuously for 24 hours",
            "Gradually expanding intervals (e.g. 1 day, 3 days, 1 week, 2 weeks) as retention strengthens",
            "A single intensive session with no subsequent follow-up",
            "Random intervals with no tracking"
          ],
          correctIndex: 1,
          explanation: "Expanding spaced intervals interrupt the forgetting curve at the optimal point when recall effort is highest, maximizing synaptic consolidation.",
          difficulty: "easy"
        }
      ];
    }

    const unseenFallback = questions.filter(q => !isQuestionTooSimilarToAvoid(q.question));
    const orderedPool = [
      ...shuffleArray(unseenFallback),
      ...shuffleArray(questions.filter(q => isQuestionTooSimilarToAvoid(q.question)))
    ];

    const testId = "test_" + Date.now();
    const fallbackAiPool = orderedPool.slice(0, Math.max(1, aiCountNeeded)).map((q: any, idx: number) => ({
      ...q,
      id: `${q.id}_${Date.now()}_${idx}`,
      sourceType: "ai" as const,
      sourceLabel: "AI Question"
    }));
    const combinedFallback = interleaveQuestions(pickedDirectQuestions, fallbackAiPool);
    return {
      test: {
        id: testId,
        title: topic
          ? `${topic} ${effectiveMode === "hybrid" ? "Mixed" : effectiveMode === "notes_only" ? "Notes" : "Knowledge"} Assessment`
          : `${title} Mastery Test`,
        chapterTitle: chapter || undefined,
        generationMode: effectiveMode,
        createdAt: new Date().toISOString(),
        questions: combinedFallback,
        attemptsCount: 0
      }
    };
  }

  // If notes_only has enough direct note questions to satisfy the entire test, return immediately
  if (aiCountNeeded === 0 && pickedDirectQuestions.length > 0) {
    return res.json({
      test: {
        id: "test_" + Date.now(),
        title: `${chapterTitle || goalTitle} · My Notes Assessment`,
        chapterTitle: chapterTitle || undefined,
        generationMode: effectiveMode,
        createdAt: new Date().toISOString(),
        questions: pickedDirectQuestions.slice(0, clampedCount),
        attemptsCount: 0
      }
    });
  }

  try {
    const noteGuidance =
      effectiveMode === "notes_only" && safeContext
        ? `ALL ${aiCountNeeded} questions MUST be derived strictly from the student's provided Study Material Notes (covering their Definitions, Tables, Summaries, Concepts, Cheat Sheets, Formulas, Code Snippets, Q&As, and Fill-in-the-Blank items). Do not ask unrelated outside trivia. Set "sourceType": "note" and "sourceLabel": "From Your Notes" on every question.`
        : effectiveMode === "hybrid" && safeContext
        ? `This is a COMBINATION assessment blending the student's saved study material with fresh AI exam questions:
- Roughly HALF of the ${aiCountNeeded} questions must be grounded directly in the student's provided Study Material Notes (turning their Definitions, Tables, Summaries, Concepts, Cheat Sheets, Formulas, Code Snippets, Q&As, and Fill-in-the-Blank items into rigorous multiple-choice questions). For these, set "sourceType": "note" and "sourceLabel": "From Your Notes".
- The OTHER HALF of the ${aiCountNeeded} questions must be fresh, complementary AI-authored exam/scenario questions covering broader concepts and real-world applications for "${goalTitle}"${chapterTitle ? ` (${chapterTitle})` : ""}. For these, set "sourceType": "ai" and "sourceLabel": "AI Question".`
        : `Author ${aiCountNeeded} fresh certification/exam-grade multiple-choice questions testing deep conceptual and applied understanding for this goal. Set "sourceType": "ai" and "sourceLabel": "AI Question" on every question.`;

    const alreadyUsedNoteText = pickedDirectQuestions.length > 0
      ? `\n\nAlready included from the student's saved MCQs/True-False notes (DO NOT repeat these):\n${pickedDirectQuestions.map((q: any, i: number) => `${i + 1}. ${q.question}`).join("\n")}`
      : "";

    const avoidPromptSection = safeAvoidQuestions.length > 0
      ? `\n\nPreviously asked questions (CRITICAL — DO NOT repeat, reword, or test the exact same scenario as ANY of these):\n${safeAvoidQuestions.slice(0, 30).map((q: string, i: number) => `${i + 1}. ${q}`).join("\n")}`
      : "";

    const isSecurityGoal = /cyber|security|soc|pen|threat|firewall|infosec|tryhackme|hack/i.test(
      `${goalTitle} ${goalCategory} ${chapterTitle}`
    );
    const securityLenses = [
      "Network Defense, Firewalls, IDS/IPS, and Packet Analysis",
      "IAM, Authentication Protocols (Kerberos, SAML, OAuth), and Privilege Management",
      "Web & Application Security (OWASP Top 10, Injection, Auth Bypass, API Security)",
      "Cryptography, PKI, TLS Handshakes, and Key Management",
      "SOC Operations, SIEM Correlation, Log Forensics, and Incident Response",
      "Linux/Windows Host Hardening, Endpoint Forensics, and Malware Triage",
      "Cloud Security, Containers, Segmentation, and Zero Trust Architecture",
      "Threat Intelligence, MITRE ATT&CK Tactics, Vulnerability Assessment, and Risk Controls"
    ];
    const pickedLenses = isSecurityGoal
      ? shuffleArray(securityLenses).slice(0, 3).join("; ")
      : `Vary scenarios across practical troubleshooting, edge cases, architecture trade-offs, and applied analysis (variation seed ${Math.floor(Math.random() * 100000)})`;

    const systemPrompt = `You are a professional test author and technical certification exam creator.
Create a rigorous, highly educational ${aiCountNeeded}-question multiple choice diagnostic assessment strictly aligned with the student's target goal ("${goalTitle}", category "${goalCategory}").
${noteGuidance}
IMPORTANT: Generate completely fresh, non-repetitive questions. Explore distinct subtopics/angles: ${pickedLenses}.
TOPIC GUARD: Every question MUST belong to "${goalTitle}". If any snippet in the student's saved notes clearly belongs to a different course or unrelated subject, ignore that off-topic snippet rather than generating off-topic questions.
Each question must have:
- Exactly 4 plausible options (1 correct, 3 realistic distractors).
- A 0-indexed 'correctIndex' (0, 1, 2, or 3). Vary which index (0, 1, 2, or 3) holds the correct answer across questions.
- A comprehensive 'explanation' clarifying why the correct option is right and what principle applies.
- Difficulty assigned as "easy", "medium", or "hard".
- "sourceType": "note" or "ai", and "sourceLabel": "From Your Notes" or "AI Question".

Return valid JSON in this EXACT schema:
{
  "title": "Assessment Title",
  "questions": [
    {
      "id": "q_1",
      "question": "Clear scenario or technical question",
      "options": ["Option A", "Option B", "Option C", "Option D"],
      "correctIndex": 1,
      "explanation": "Detailed explanation of why this option is correct.",
      "difficulty": "medium",
      "sourceType": "ai",
      "sourceLabel": "AI Question"
    }
  ]
}
Return ONLY valid JSON. No markdown ticks outside the JSON.`;

    const userPrompt = `Goal: "${goalTitle}"\nCategory: "${goalCategory}"\nChapter/Topic: "${chapterTitle || 'Core Focus'}"\nTarget Exam: "${examTitle || 'Certification'}"\nTarget Difficulty: "${difficulty}"\nTest Mode: "${effectiveMode}"\nSession Variation Token: "${Date.now()}_${Math.random().toString(36).slice(2, 8)}"${safeAssignedTitle ? `\nAssigned Reading/Lesson Topic: "${safeAssignedTitle}"` : ""}${safeContext && effectiveMode !== "ai_only" ? `\n\nStudent's Study Material Notes:\n"""\n${safeContext}\n"""` : ""}${alreadyUsedNoteText}${avoidPromptSection}`;

    const result = await generateWithFallback({
      primaryModel: "gemini-4-hydrogen",
      fallbackModel: "gemini-3.5-flash-lite",
      contents: userPrompt,
      timeoutMs: 22000,
      config: {
        systemInstruction: systemPrompt,
        responseMimeType: "application/json",
        temperature: 0.9
      }
    });

    if (result && result.text) {
      let parsed: any = null;
      const cleanedText = result.text
        .trim()
        .replace(/^```json\s*/i, "")
        .replace(/^```\s*/i, "")
        .replace(/```\s*$/i, "")
        .trim();
      try {
        parsed = JSON.parse(cleanedText);
      } catch {
        const firstBrace = cleanedText.indexOf("{");
        const lastBrace = cleanedText.lastIndexOf("}");
        if (firstBrace >= 0 && lastBrace > firstBrace) {
          parsed = JSON.parse(cleanedText.slice(firstBrace, lastBrace + 1));
        }
      }

      if (parsed && Array.isArray(parsed.questions) && parsed.questions.length > 0) {
        const testId = "test_" + Date.now();
        const mappedAiQuestions = parsed.questions.map((q: any, idx: number) => {
          const opts = Array.isArray(q.options) && q.options.length >= 2
            ? q.options.map((o: any) => String(o)).slice(0, 6)
            : ["Option A", "Option B", "Option C", "Option D"];
          const corrIdx = typeof q.correctIndex === "number" && q.correctIndex >= 0 && q.correctIndex < opts.length
            ? q.correctIndex
            : 0;
          const inferredSourceType: "note" | "ai" =
            q.sourceType === "note" || (effectiveMode === "notes_only")
              ? "note"
              : "ai";
          return {
            id: q.id || `q_${Date.now()}_${idx}`,
            question: q.question,
            options: opts,
            correctIndex: corrIdx,
            explanation: q.explanation || "Correct answer.",
            difficulty: q.difficulty || difficulty,
            sourceType: inferredSourceType,
            sourceLabel:
              typeof q.sourceLabel === "string" && q.sourceLabel.trim()
                ? q.sourceLabel.trim()
                : inferredSourceType === "note"
                ? "From Your Notes"
                : "AI Question"
          };
        });

        // Deduplicate against previously asked questions; if Gemini repeated any, keep fresh ones first
        const freshAiQuestions = mappedAiQuestions.filter((q: any) => !isQuestionTooSimilarToAvoid(q.question));
        const aiQuestions = (freshAiQuestions.length > 0 ? freshAiQuestions : mappedAiQuestions).slice(0, aiCountNeeded);

        const mergedQuestions = interleaveQuestions(pickedDirectQuestions, aiQuestions);
        const modeTitleSuffix =
          effectiveMode === "hybrid"
            ? " (AI + Notes Mix)"
            : effectiveMode === "notes_only"
            ? " (My Notes)"
            : "";

        const test = {
          id: testId,
          title: parsed.title || `${chapterTitle || goalTitle} Knowledge Test${modeTitleSuffix}`,
          chapterTitle: chapterTitle || undefined,
          generationMode: effectiveMode,
          createdAt: new Date().toISOString(),
          questions: mergedQuestions,
          attemptsCount: 0
        };
        return res.json({ test });
      }
    }

    return res.json(generateFallbackTest(goalTitle, goalCategory, chapterTitle, difficulty));
  } catch (err: any) {
    console.warn("Knowledge test generation notice:", err?.message || err);
    return res.json(generateFallbackTest(goalTitle, goalCategory, chapterTitle, difficulty));
  }
});

// 5c-2. GOAL KNOWLEDGE HUB - AI READING RECOMMENDATIONS (MISSED QUESTIONS & TOPIC STUDY)
app.post("/api/coach/recommend-reading", async (req, res) => {
  const {
    goalTitle = "Study Goal",
    goalCategory = "General",
    chapterTitle = "",
    examTitle = "",
    missedQuestions = [],
    existingNoteTitles = [],
    count = 4
  } = req.body;

  const clampedCount = Math.min(6, Math.max(2, Number(count) || 4));
  const sanitizedMissed = Array.isArray(missedQuestions)
    ? missedQuestions
        .filter((m: any) => m && typeof m.question === "string" && m.question.trim())
        .slice(0, 6)
        .map((m: any) => ({
          question: String(m.question).trim().slice(0, 400),
          correctAnswer: typeof m.correctAnswer === "string" ? m.correctAnswer.trim().slice(0, 240) : "",
          userAnswer: typeof m.userAnswer === "string" ? m.userAnswer.trim().slice(0, 240) : "",
          explanation: typeof m.explanation === "string" ? m.explanation.trim().slice(0, 400) : ""
        }))
    : [];

  const sanitizedExisting = Array.isArray(existingNoteTitles)
    ? existingNoteTitles.map((t: any) => String(t).trim()).filter(Boolean).slice(0, 15)
    : [];

  const allowedTypes = new Set(["article", "documentation", "video", "book_chapter", "study_guide"]);

  function buildFallbackRecommendations() {
    const topicBase = chapterTitle || goalTitle;
    if (sanitizedMissed.length > 0) {
      return {
        recommendations: sanitizedMissed.slice(0, clampedCount).map((m: any, idx: number) => {
          const shortFocus = m.question.replace(/[?]+$/, "").slice(0, 80);
          return {
            id: `rec_${Date.now()}_${idx}`,
            title: `${topicBase}: Deep-Dive Guide on "${shortFocus}"`,
            sourceName: "Concept Review & Practice",
            type: "study_guide",
            topicFocus: m.correctAnswer ? `${topicBase} · ${m.correctAnswer.slice(0, 40)}` : topicBase,
            whyItHelps: `Targets the question you missed${m.correctAnswer ? ` ("${m.correctAnswer}")` : ""}${m.explanation ? `: ${m.explanation}` : "."}`,
            keyTakeaways: [
              m.correctAnswer ? `Core fact to remember: ${m.correctAnswer}` : `Revisit the foundational rule behind: ${shortFocus}`,
              m.explanation ? m.explanation : `Compare why "${m.userAnswer || "the distractor"}" differs from the correct mechanism.`,
              `Write a short summary or flashcard in your own words after reading.`
            ],
            searchQuery: `${goalTitle} ${m.correctAnswer || shortFocus} tutorial`,
            estimatedReadMinutes: 8,
            relatedQuestion: m.question
          };
        })
      };
    }

    return {
      recommendations: [
        {
          id: `rec_${Date.now()}_0`,
          title: `${topicBase} — Core Principles & Mental Models`,
          sourceName: "Study Reference",
          type: "study_guide",
          topicFocus: topicBase,
          whyItHelps: `Builds strong foundational clarity for ${goalTitle}${examTitle ? ` (${examTitle})` : ""}.`,
          keyTakeaways: [
            `Map how core terms in ${topicBase} relate to one another`,
            "Review common exam pitfalls and edge-case scenarios",
            "Test recall immediately using short active-recall prompts"
          ],
          searchQuery: `${goalTitle} ${topicBase} fundamentals guide`,
          estimatedReadMinutes: 10
        },
        {
          id: `rec_${Date.now()}_1`,
          title: `${goalTitle}: Practical Troubleshooting & Applied Scenarios`,
          sourceName: "Official Documentation / Practice",
          type: "documentation",
          topicFocus: `${goalTitle} Practice`,
          whyItHelps: "Bridges theory into real-world scenario questions often tested in assessments.",
          keyTakeaways: [
            "Walk through step-by-step diagnostic workflows",
            "Contrast similar concepts that often get confused",
            "Summarize key commands, rules, or formulas into cheat sheets"
          ],
          searchQuery: `${goalTitle} ${chapterTitle} official documentation examples`,
          estimatedReadMinutes: 12
        }
      ].slice(0, clampedCount)
    };
  }

  try {
    const missedBlock =
      sanitizedMissed.length > 0
        ? `\n\nQuestions the student answered INCORRECTLY (prioritize addressing these gaps!):\n${sanitizedMissed
            .map(
              (m: any, i: number) =>
                `${i + 1}. Question: ${m.question}${m.userAnswer ? `\n   Student chose (wrong): ${m.userAnswer}` : ""}${
                  m.correctAnswer ? `\n   Correct answer: ${m.correctAnswer}` : ""
                }${m.explanation ? `\n   Explanation: ${m.explanation}` : ""}`
            )
            .join("\n")}`
        : "";

    const existingBlock =
      sanitizedExisting.length > 0
        ? `\n\nNotes the student ALREADY has saved (avoid duplicating exact titles): ${sanitizedExisting.join(" | ")}`
        : "";

    const systemPrompt = `You are an expert study coach and curriculum advisor.
Recommend ${clampedCount} focused, high-yield reading materials (articles, official documentation, textbook chapters, study guides, or educational videos) to help the student master their study goal and close knowledge gaps.
${
  sanitizedMissed.length > 0
    ? "CRITICAL: Base your recommendations directly on the questions the student missed so they know exactly what to read next and why."
    : "Tailor recommendations to the student's goal, chapter, and target exam."
}

URL Rules (CRITICAL):
- If you know a stable, canonical, authoritative URL (such as MDN Web Docs, React.dev, Python docs, Microsoft Learn, OWASP, NIST, Cloudflare Learning Center, Cisco, Khan Academy, or Wikipedia), include it in "url".
- Otherwise, leave "url" as an empty string "" and provide a crisp "searchQuery" so the student can find the resource reliably without broken links. Never invent speculative deep URLs.

Always include 2-3 specific, actionable "keyTakeaways" bullet points for each recommendation so saving the reading immediately enriches the student's notes.`;

    const userPrompt = `Goal: "${goalTitle}"
Category: "${goalCategory}"
Chapter / Topic: "${chapterTitle || "Core Syllabus"}"
Target Exam: "${examTitle || "General Mastery"}"${missedBlock}${existingBlock}`;

    const result = await generateWithFallback({
      primaryModel: "gemini-4-hydrogen",
      fallbackModel: "gemini-3.5-flash-lite",
      contents: userPrompt,
      timeoutMs: 9000,
      config: {
        systemInstruction: systemPrompt,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            recommendations: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  sourceName: { type: Type.STRING },
                  type: { type: Type.STRING },
                  topicFocus: { type: Type.STRING },
                  whyItHelps: { type: Type.STRING },
                  keyTakeaways: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING }
                  },
                  searchQuery: { type: Type.STRING },
                  url: { type: Type.STRING },
                  estimatedReadMinutes: { type: Type.INTEGER },
                  relatedQuestion: { type: Type.STRING }
                },
                required: ["title", "type", "topicFocus", "whyItHelps", "keyTakeaways", "searchQuery"]
              }
            }
          },
          required: ["recommendations"]
        }
      }
    });

    if (result && result.text) {
      const parsed = JSON.parse(result.text.trim());
      if (parsed && Array.isArray(parsed.recommendations) && parsed.recommendations.length > 0) {
        const recommendations = parsed.recommendations.slice(0, clampedCount).map((r: any, idx: number) => {
          const urlCheck = typeof r.url === "string" && r.url.trim() ? validatePublicStudyUrl(r.url.trim()) : { valid: false };
          const rawType = typeof r.type === "string" ? r.type.trim().toLowerCase() : "article";
          return {
            id: `rec_${Date.now()}_${idx}`,
            title: String(r.title || `${chapterTitle || goalTitle} Study Guide`).trim(),
            sourceName: typeof r.sourceName === "string" && r.sourceName.trim() ? r.sourceName.trim() : undefined,
            type: allowedTypes.has(rawType) ? rawType : "article",
            topicFocus: String(r.topicFocus || chapterTitle || goalTitle).trim(),
            whyItHelps: String(r.whyItHelps || "Reinforces key principles tested in this goal.").trim(),
            keyTakeaways: Array.isArray(r.keyTakeaways)
              ? r.keyTakeaways.map((t: any) => String(t).trim()).filter(Boolean).slice(0, 4)
              : [],
            searchQuery: String(r.searchQuery || r.title || goalTitle).trim(),
            url: urlCheck.valid ? urlCheck.normalizedUrl : undefined,
            estimatedReadMinutes: typeof r.estimatedReadMinutes === "number" && r.estimatedReadMinutes > 0
              ? Math.min(90, Math.round(r.estimatedReadMinutes))
              : 10,
            relatedQuestion: typeof r.relatedQuestion === "string" && r.relatedQuestion.trim()
              ? r.relatedQuestion.trim()
              : undefined
          };
        });
        return res.json({ recommendations });
      }
    }

    return res.json(buildFallbackRecommendations());
  } catch (err: any) {
    console.warn("Reading recommendation notice:", err?.message || err);
    return res.json(buildFallbackRecommendations());
  }
});

// 5c-3. GOAL KNOWLEDGE HUB - AI TOPIC LESSON / LECTURE / STUDY NOTE GENERATOR FOR MISSED QUESTIONS
app.post("/api/coach/generate-topic-lesson", async (req, res) => {
  const {
    goalTitle = "Study Goal",
    goalCategory = "General",
    chapterTitle = "",
    examTitle = "",
    question = "",
    correctAnswer = "",
    userAnswer = "",
    explanation = "",
    lessonStyle = "lesson"
  } = req.body || {};

  const trimmedQuestion = typeof question === "string" ? question.trim() : "";
  if (!trimmedQuestion) {
    return res.status(400).json({ error: "A missed question or topic is required to generate a lesson." });
  }

  if (!process.env.GEMINI_API_KEY) {
    return res.status(500).json({ error: "GEMINI_API_KEY is not configured on the server." });
  }

  const normalizedStyle: "lesson" | "lecture" | "note" =
    lessonStyle === "lecture" || lessonStyle === "note" ? lessonStyle : "lesson";

  const styleInstruction =
    normalizedStyle === "lecture"
      ? "Write an engaging, professor-style mini lecture that walks the student intuitively from first principles to mastery."
      : normalizedStyle === "note"
      ? "Write a concise, high-yield structured study note and quick-reference review sheet."
      : "Write a clear, structured interactive lesson with step-by-step explanation, worked example, and exam takeaways.";

  const systemPrompt = `You are an expert tutor creating targeted study material when a student misses a test question and does not yet have saved notes on that topic.
${styleInstruction}

Requirements:
- Directly teach the underlying concept behind the missed question—not just repeating the answer.
- Clarify why the correct concept works AND why common mistakes or distractors are wrong.
- Format "content" cleanly with clear uppercase or labeled section headings and concise bullet lines (avoid cluttered raw markdown symbols like ** or ###; write clean readable plain text with sections such as:
  OVERVIEW
  CORE CONCEPT EXPLAINED
  WORKED EXAMPLE / PRACTICAL USAGE
  WHY DISTRACTORS ARE WRONG & PITFALLS
  KEY TAKEAWAYS).
- Provide 4 to 6 relevant keyTerms that identify the core topic, tool, rule, or concept.`;

  const userPrompt = `Goal: "${goalTitle}"
Category: "${goalCategory}"
Chapter / Topic: "${chapterTitle || "Core Curriculum"}"
Target Exam: "${examTitle || "Mastery"}"
Requested Format: ${normalizedStyle}

Missed Question:
${trimmedQuestion}
${userAnswer ? `\nStudent's Wrong Choice: ${String(userAnswer).trim()}` : ""}
${correctAnswer ? `\nCorrect Answer: ${String(correctAnswer).trim()}` : ""}
${explanation ? `\nQuiz Explanation: ${String(explanation).trim()}` : ""}`;

  try {
    const result = await generateContentWithModelFallback({
      models: ["gemini-4-hydrogen", "gemini-3.5-flash-lite"],
      contents: userPrompt,
      timeoutMs: 25000,
      config: {
        systemInstruction: systemPrompt,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            category: { type: Type.STRING },
            content: { type: Type.STRING },
            keyTerms: {
              type: Type.ARRAY,
              items: { type: Type.STRING }
            },
            estimatedMinutes: { type: Type.INTEGER }
          },
          required: ["title", "category", "content", "keyTerms"]
        }
      }
    });

    const rawText = result?.text?.trim();
    if (!rawText) {
      return res.status(502).json({ error: "Gemini returned an empty response while generating the lesson." });
    }

    const parsed = JSON.parse(rawText);
    const allowedCategory =
      parsed.category === "summary" || parsed.category === "cheat_sheet" ? parsed.category : "concept";

    return res.json({
      lesson: {
        title: String(parsed.title || `${chapterTitle || goalTitle} — Topic Lesson`).trim(),
        category: normalizedStyle === "lecture" ? "summary" : allowedCategory,
        content: String(parsed.content || "").trim(),
        keyTerms: Array.isArray(parsed.keyTerms)
          ? parsed.keyTerms.map((t: any) => String(t).trim()).filter(Boolean).slice(0, 8)
          : [],
        estimatedMinutes:
          typeof parsed.estimatedMinutes === "number" && parsed.estimatedMinutes > 0
            ? Math.min(45, Math.round(parsed.estimatedMinutes))
            : 6,
        style: normalizedStyle
      }
    });
  } catch (err: any) {
    if (isGeminiQuotaOrRateLimitError(err)) {
      return res.status(429).json({
        error: "Gemini API quota or rate limit exceeded (429 RESOURCE_EXHAUSTED). Please wait a moment and try again.",
        code: "RESOURCE_EXHAUSTED"
      });
    }
    if (isGeminiDemandOrTransientError(err)) {
      return res.status(503).json({
        error: "Gemini AI models are temporarily experiencing high demand (503). Please wait a few seconds and try again.",
        code: "UNAVAILABLE"
      });
    }
    if (isGeminiKeyError(err)) {
      return res.status(401).json({
        error: "Gemini API key is invalid or unauthorized. Check Settings > Secrets."
      });
    }
    const rawMsg = String(err?.message || "");
    return res.status(500).json({
      error: rawMsg && !rawMsg.trim().startsWith("{") ? rawMsg : "Could not generate topic lesson right now."
    });
  }
});

// 5d. GOAL KNOWLEDGE HUB - EXTRACT NOTES & TEST FROM VIDEO / RESOURCE URL
function validatePublicStudyUrl(rawUrl: string): { valid: boolean; normalizedUrl?: string; reason?: string } {
  if (typeof rawUrl !== "string" || !rawUrl.trim()) {
    return { valid: false, reason: "Please provide a valid URL." };
  }
  const trimmed = rawUrl.trim();
  if (trimmed.length > 2048) {
    return { valid: false, reason: "URL is too long." };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, reason: "Invalid URL format. Include https:// or http://." };
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return { valid: false, reason: "Only http:// and https:// URLs are supported." };
  }
  if (parsed.username || parsed.password) {
    return { valid: false, reason: "URLs containing embedded credentials are not allowed." };
  }
  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    !hostname ||
    hostname === "localhost" ||
    hostname === "0.0.0.0" ||
    hostname === "::1" ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal") ||
    hostname.endsWith(".localhost") ||
    hostname === "metadata.google.internal"
  ) {
    return { valid: false, reason: "Local and internal network URLs are not allowed." };
  }
  // Block private / loopback / link-local IPv4 and IPv6 ranges
  if (
    /^127\./.test(hostname) ||
    /^10\./.test(hostname) ||
    /^192\.168\./.test(hostname) ||
    /^169\.254\./.test(hostname) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(hostname) ||
    /^(fc|fd|fe80):/i.test(hostname)
  ) {
    return { valid: false, reason: "Private or link-local IP addresses are not allowed." };
  }
  return { valid: true, normalizedUrl: parsed.toString() };
}

function isPrivateOrReservedIp(ip: string): boolean {
  const cleanIp = ip.replace(/^::ffff:/i, "");
  if (net.isIPv4(cleanIp)) {
    const parts = cleanIp.split(".").map(Number);
    if (parts.length !== 4) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // multicast/reserved
    return false;
  }
  if (net.isIPv6(cleanIp)) {
    const lower = cleanIp.toLowerCase();
    if (lower === "::" || lower === "::1") return true;
    if (/^(fc|fd|fe8|fe9|fea|feb|ff)/i.test(lower)) return true;
    return false;
  }
  return true;
}

async function resolvePublicStudyHost(urlStr: string): Promise<{ ok: boolean; reason?: string }> {
  const check = validatePublicStudyUrl(urlStr);
  if (!check.valid || !check.normalizedUrl) {
    return { ok: false, reason: check.reason || "Invalid URL." };
  }
  const hostname = new URL(check.normalizedUrl).hostname.replace(/^\[|\]$/g, "");
  if (net.isIP(hostname)) {
    return isPrivateOrReservedIp(hostname)
      ? { ok: false, reason: "Private or reserved IP addresses are not allowed." }
      : { ok: true };
  }
  try {
    const records = await dns.promises.lookup(hostname, { all: true });
    if (!records || records.length === 0) {
      return { ok: false, reason: "Host could not be resolved." };
    }
    for (const rec of records) {
      if (isPrivateOrReservedIp(rec.address)) {
        return { ok: false, reason: "Private or reserved destination IP is not allowed." };
      }
    }
    return { ok: true };
  } catch {
    return { ok: false, reason: "Could not resolve host." };
  }
}

const ALLOWED_PROXY_IMAGE_MIMES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "image/gif",
  "image/bmp",
  "image/avif"
]);

app.post("/api/coach/proxy-image", async (req, res) => {
  try {
    const rawUrl = req.body?.url;
    const validation = validatePublicStudyUrl(rawUrl);
    if (!validation.valid || !validation.normalizedUrl) {
      return res.status(400).json({ error: validation.reason || "Invalid image URL." });
    }

    let currentUrl = validation.normalizedUrl;
    let finalResponse: Response | null = null;
    for (let redirectCount = 0; redirectCount <= 3; redirectCount += 1) {
      const hostCheck = await resolvePublicStudyHost(currentUrl);
      if (!hostCheck.ok) {
        return res.status(403).json({ error: hostCheck.reason || "Destination not allowed." });
      }

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 7000);
      try {
        const resp = await fetch(currentUrl, {
          method: "GET",
          redirect: "manual",
          headers: {
            "Accept": "image/avif,image/webp,image/png,image/jpeg,image/gif,*/*;q=0.5",
            "User-Agent": "Mozilla/5.0 (compatible; StudyPlanner/1.0)"
          },
          signal: controller.signal
        });

        if (resp.status >= 300 && resp.status < 400) {
          const location = resp.headers.get("location");
          if (!location) {
            return res.status(400).json({ error: "Invalid image redirect." });
          }
          currentUrl = new URL(location, currentUrl).toString();
          continue;
        }
        finalResponse = resp;
        break;
      } finally {
        clearTimeout(timeoutId);
      }
    }

    if (!finalResponse || !finalResponse.ok) {
      return res.status(502).json({ error: "Could not retrieve remote image." });
    }

    const rawContentType = (finalResponse.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    const mime = rawContentType === "image/jpg" ? "image/jpeg" : rawContentType;
    if (!ALLOWED_PROXY_IMAGE_MIMES.has(mime)) {
      return res.status(415).json({ error: "Remote URL did not return a supported image format." });
    }

    const contentLength = Number(finalResponse.headers.get("content-length") || "0");
    if (contentLength > 5 * 1024 * 1024) {
      return res.status(413).json({ error: "Remote image exceeds 5 MB limit." });
    }

    const arrayBuf = await finalResponse.arrayBuffer();
    if (arrayBuf.byteLength === 0 || arrayBuf.byteLength > 5 * 1024 * 1024) {
      return res.status(413).json({ error: "Remote image size is out of bounds." });
    }

    const base64 = Buffer.from(arrayBuf).toString("base64");
    return res.json({ dataUrl: `data:${mime};base64,${base64}` });
  } catch {
    return res.status(502).json({ error: "Failed to fetch pasted image." });
  }
});

function getCanonicalYouTubeUrl(urlStr: string): string | null {
  try {
    const parsed = new URL(urlStr);
    const host = parsed.hostname.toLowerCase();
    let videoId: string | null = null;
    if (host === "youtu.be" || host === "www.youtu.be") {
      videoId = parsed.pathname.split("/").filter(Boolean)[0] || null;
    } else if (
      host === "youtube.com" ||
      host === "www.youtube.com" ||
      host === "m.youtube.com" ||
      host === "music.youtube.com" ||
      host === "www.youtube-nocookie.com"
    ) {
      if (parsed.pathname === "/watch") {
        videoId = parsed.searchParams.get("v");
      } else {
        const match = parsed.pathname.match(/^\/(?:shorts|embed|live|v)\/([A-Za-z0-9_-]{6,20})/);
        if (match) videoId = match[1];
      }
    }
    if (videoId && /^[A-Za-z0-9_-]{6,20}$/.test(videoId)) {
      return `https://www.youtube.com/watch?v=${videoId}`;
    }
  } catch {}
  return null;
}

function parseJsonFromModelText(raw: string): any | null {
  if (!raw) return null;
  const cleaned = raw.trim().replace(/^```json\s*/i, "").replace(/^```\s*/i, "").replace(/```\s*$/i, "").trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const firstBrace = cleaned.indexOf("{");
    const lastBrace = cleaned.lastIndexOf("}");
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      try {
        return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

const URL_EXTRACT_CACHE_MAX = 40;
const URL_EXTRACT_CACHE_TTL_MS = 30 * 60 * 1000;
const urlExtractCache = new Map<string, { expiresAt: number; payload: any }>();

app.post("/api/coach/extract-from-url", async (req, res) => {
  const {
    url = "",
    goalTitle = "Study Session",
    goalCategory = "General",
    chapterTitle = "",
    userNotes = "",
    mode = "both"
  } = req.body || {};

  const validation = validatePublicStudyUrl(url);
  if (!validation.valid || !validation.normalizedUrl) {
    return res.status(400).json({ error: validation.reason || "Invalid URL." });
  }

  const key = process.env.GEMINI_API_KEY;
  if (!key) {
    return res.status(503).json({
      error: "AI extraction requires a configured Gemini API key. Check Settings > Secrets."
    });
  }

  const targetUrl = validation.normalizedUrl;
  const canonicalYoutubeUrl = getCanonicalYouTubeUrl(targetUrl);
  const safeUserNotes = typeof userNotes === "string" ? userNotes.trim().slice(0, 8000) : "";
  const urlCacheKey = `${(canonicalYoutubeUrl || targetUrl).toLowerCase()}|${String(mode)}|${safeUserNotes.slice(0, 2000)}`;
  const cachedEntry = urlExtractCache.get(urlCacheKey);
  if (cachedEntry && cachedEntry.expiresAt > Date.now()) {
    // Refresh LRU position
    urlExtractCache.delete(urlCacheKey);
    urlExtractCache.set(urlCacheKey, cachedEntry);
    return res.json({ ...cachedEntry.payload, cached: true });
  }
  if (cachedEntry) {
    urlExtractCache.delete(urlCacheKey);
  }
  const isPaywalledPlatformHint = /(?:coursera\.org|udemy\.com|edx\.org|pluralsight\.com|linkedin\.com\/learning)/i.test(targetUrl);

  const ai = getAi();
  const extractionSchema = {
    type: Type.OBJECT,
    properties: {
      extractedTitle: { type: Type.STRING, description: "Concise title of the video, lecture, or article." },
      accessStatus: {
        type: Type.STRING,
        description: "Must be one of: 'full', 'partial_public', or 'restricted'."
      },
      accessNote: {
        type: Type.STRING,
        description: "Clear note explaining what content was accessed, or if a login wall restricted full lecture video access."
      },
      studyNotes: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            category: { type: Type.STRING, description: "One of: concept, summary, qa, definition" },
            content: { type: Type.STRING },
            question: { type: Type.STRING },
            answer: { type: Type.STRING },
            term: { type: Type.STRING },
            definition: { type: Type.STRING },
            keyTerms: { type: Type.ARRAY, items: { type: Type.STRING } }
          },
          required: ["title", "category", "content"]
        }
      },
      flashcards: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            front: { type: Type.STRING },
            back: { type: Type.STRING }
          },
          required: ["front", "back"]
        }
      },
      testTitle: { type: Type.STRING },
      questions: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            question: { type: Type.STRING },
            options: { type: Type.ARRAY, items: { type: Type.STRING } },
            correctIndex: { type: Type.INTEGER },
            explanation: { type: Type.STRING },
            difficulty: { type: Type.STRING }
          },
          required: ["question", "options", "correctIndex", "explanation"]
        }
      }
    },
    required: ["extractedTitle", "accessStatus", "accessNote", "studyNotes", "questions"]
  };

  const extractionInstructions = `You are a study assistant extracting accurate study materials from a learning link for a student's goal "${goalTitle}" (${goalCategory}${chapterTitle ? `, Chapter: ${chapterTitle}` : ""}).
${safeUserNotes ? `\nThe user also provided these lesson notes/transcript context:\n"""\n${safeUserNotes}\n"""\n` : ""}
Task (mode="${mode}"):
1. Extract high-yield study notes (mix of concise summary/concept notes plus key Q&A and Definition items if appropriate), 3-4 active recall flashcards, and 4 rigorous multiple-choice test questions (each with 4 plausible options, 0-based correctIndex 0..3, explanation, and difficulty easy|medium|hard).
2. Be strictly honest about URL accessibility:
   - If you can access the full video or public page content, set accessStatus="full" and explain briefly in accessNote.
   - If the link points to a paywalled/logged-in platform (such as an authenticated Coursera or Udemy lecture) where only public syllabus/course overview info or the user's pasted notes were accessible, set accessStatus="partial_public" and explicitly state in accessNote that the private lecture video requires login, so extraction used the accessible public course info${safeUserNotes ? " and the notes you provided" : ""}.
   - If the URL could not be accessed at all and no user notes were provided, set accessStatus="restricted", leave studyNotes and questions empty, and explain clearly in accessNote so the user can paste a summary or transcript.`;

  try {
    let rawParsed: any = null;
    let groundingSources: { uri: string; title: string }[] = [];

    if (canonicalYoutubeUrl) {
      try {
        const ytResult = await generateContentWithModelFallback({
          models: ["gemini-4-hydrogen", "gemini-3.5-flash-lite"],
          timeoutMs: 32000,
          contents: [
            {
              role: "user",
              parts: [
                { fileData: { fileUri: canonicalYoutubeUrl } },
                { text: `${extractionInstructions}\n\nAnalyze this YouTube video (${canonicalYoutubeUrl}) and generate the structured JSON study notes, flashcards, and quiz questions.` }
              ]
            }
          ],
          config: {
            responseMimeType: "application/json",
            responseSchema: extractionSchema
          }
        });
        rawParsed = parseJsonFromModelText(ytResult.text || "");
      } catch (ytErr: any) {
        if (isGeminiQuotaOrRateLimitError(ytErr) || isGeminiDemandOrTransientError(ytErr) || isGeminiKeyError(ytErr)) {
          throw ytErr;
        }
      }
    }

    if (!rawParsed) {
      const urlPrompt = `${extractionInstructions}

Target URL: ${targetUrl}
${isPaywalledPlatformHint ? "Note: This domain often requires user sign-in for individual lecture videos. Check what public content is visible on the page or search results without fabricating unseen private lecture details." : ""}

Return ONLY valid JSON matching this schema:
{
  "extractedTitle": "string",
  "accessStatus": "full" | "partial_public" | "restricted",
  "accessNote": "string",
  "studyNotes": [
    {
      "title": "string",
      "category": "concept" | "summary" | "qa" | "definition",
      "content": "string",
      "question": "optional string for qa",
      "answer": "optional string for qa",
      "term": "optional string for definition",
      "definition": "optional string for definition",
      "keyTerms": ["string"]
    }
  ],
  "flashcards": [{ "front": "string", "back": "string" }],
  "testTitle": "string",
  "questions": [
    {
      "question": "string",
      "options": ["A", "B", "C", "D"],
      "correctIndex": 0,
      "explanation": "string",
      "difficulty": "easy" | "medium" | "hard"
    }
  ]
}`;

      let webResult: any = null;
      try {
        webResult = await generateContentWithModelFallback({
          models: ["gemini-4-hydrogen", "gemini-3.5-flash-lite"],
          timeoutMs: 32000,
          contents: urlPrompt,
          config: {
            tools: [{ urlContext: {} }, { googleSearch: {} }]
          }
        });
      } catch (toolErr: any) {
        if (isGeminiQuotaOrRateLimitError(toolErr) || isGeminiDemandOrTransientError(toolErr) || isGeminiKeyError(toolErr)) {
          throw toolErr;
        }
        // If combined urlContext+googleSearch fails for non-quota reasons (e.g. unsupported tool on a model), retry with googleSearch or provided user notes
        if (safeUserNotes) {
          webResult = await generateContentWithModelFallback({
            models: ["gemini-4-hydrogen", "gemini-3.5-flash-lite"],
            timeoutMs: 28000,
            contents: urlPrompt,
            config: {
              responseMimeType: "application/json",
              responseSchema: extractionSchema
            }
          });
        } else {
          webResult = await generateContentWithModelFallback({
            models: ["gemini-3.5-flash-lite", "gemini-4-hydrogen"],
            timeoutMs: 28000,
            contents: urlPrompt,
            config: {
              tools: [{ googleSearch: {} }]
            }
          });
        }
      }

      const chunks = webResult?.candidates?.[0]?.groundingMetadata?.groundingChunks;
      if (Array.isArray(chunks)) {
        groundingSources = chunks
          .map((c: any) => (c?.web?.uri ? { uri: c.web.uri, title: c.web.title || c.web.uri } : null))
          .filter(Boolean) as { uri: string; title: string }[];
      }

      rawParsed = parseJsonFromModelText(webResult?.text || "");

      // If the tool-grounded call returned prose instead of JSON, structure it cleanly with responseSchema
      if (!rawParsed && webResult?.text && webResult.text.trim().length > 20) {
        const formatResult = await generateContentWithModelFallback({
          models: ["gemini-4-hydrogen", "gemini-3.5-flash-lite"],
          timeoutMs: 25000,
          contents: `Convert the following extracted study analysis for URL "${targetUrl}" into the exact JSON structure. Preserve honest accessStatus and accessNote.\n\nAnalysis:\n${webResult.text}`,
          config: {
            responseMimeType: "application/json",
            responseSchema: extractionSchema
          }
        });
        rawParsed = parseJsonFromModelText(formatResult?.text || "");
      }
    }

    if (!rawParsed) {
      return res.status(502).json({
        error: "Could not extract structured study material from that URL. Try pasting a brief transcript or lesson outline in the optional notes box."
      });
    }

    const nowIso = new Date().toISOString();
    const baseTs = Date.now();
    const extractedTitle = typeof rawParsed.extractedTitle === "string" && rawParsed.extractedTitle.trim()
      ? rawParsed.extractedTitle.trim()
      : (canonicalYoutubeUrl ? "YouTube Video Study Guide" : new URL(targetUrl).hostname);

    const allowedCategories = new Set(["concept", "cheat_sheet", "code_snippet", "summary", "formula", "table", "qa", "fill_in_blank", "multiple_choice", "multiple_select", "true_false", "definition"]);
    const rawNotes = Array.isArray(rawParsed.studyNotes) ? rawParsed.studyNotes : [];
    const notes = rawNotes
      .filter((n: any) => n && (n.content || (n.question && n.answer) || (n.term && n.definition)))
      .slice(0, 6)
      .map((n: any, idx: number) => {
        const cat = allowedCategories.has(n.category) ? n.category : "summary";
        const isQA = (cat === "qa" || cat === "fill_in_blank" || cat === "multiple_choice" || cat === "multiple_select" || cat === "true_false") && n.question && n.answer;
        const isFillBlank = cat === "fill_in_blank" && n.question && n.answer;
        const isDef = cat === "definition" && n.term && n.definition;
        const opts = Array.isArray(n.options) ? n.options.map(String).filter(Boolean) : undefined;
        const correctIdx = typeof n.correctOptionIndex === "number" ? n.correctOptionIndex : undefined;
        const correctIndices = Array.isArray(n.correctOptionIndices)
          ? Array.from(new Set(n.correctOptionIndices.map(Number).filter((x: number) => Number.isInteger(x) && x >= 0))).sort((a: number, b: number) => a - b)
          : undefined;
        return {
          id: `note_${baseTs}_${idx}`,
          title: isQA
            ? String(n.question).trim()
            : isDef
            ? String(n.term).trim()
            : String(n.title || extractedTitle).trim(),
          category: cat,
          content: isFillBlank
            ? `Prompt: ${String(n.question).trim()}\n\nAnswer: ${String(n.answer).trim()}${n.explanation ? `\n\nExplanation: ${String(n.explanation).trim()}` : ""}`
            : isQA
            ? `Q: ${String(n.question).trim()}\n\nA: ${String(n.answer).trim()}${n.explanation ? `\n\nExplanation: ${String(n.explanation).trim()}` : ""}`
            : isDef
            ? `${String(n.term).trim()}: ${String(n.definition).trim()}`
            : String(n.content || "").trim(),
          question: isQA ? String(n.question).trim() : undefined,
          answer: isQA ? String(n.answer).trim() : undefined,
          explanation: isQA && n.explanation ? String(n.explanation).trim() : undefined,
          options: opts && opts.length >= 2 ? opts : undefined,
          correctOptionIndex: typeof correctIdx === "number" ? correctIdx : (correctIndices?.[0]),
          correctOptionIndices: correctIndices && correctIndices.length > 0 ? correctIndices : undefined,
          term: isDef ? String(n.term).trim() : undefined,
          definition: isDef ? String(n.definition).trim() : undefined,
          url: targetUrl,
          chapterTitle: chapterTitle || undefined,
          keyTerms: Array.isArray(n.keyTerms) ? n.keyTerms.map(String).slice(0, 8) : undefined,
          createdAt: nowIso,
          updatedAt: nowIso
        };
      });

    const flashcards = Array.isArray(rawParsed.flashcards)
      ? rawParsed.flashcards
          .filter((f: any) => f && f.front && f.back)
          .slice(0, 6)
          .map((f: any, idx: number) => ({
            id: `fc_${baseTs}_${idx}`,
            front: String(f.front).trim(),
            back: String(f.back).trim(),
            chapterTitle: chapterTitle || undefined,
            mastered: false
          }))
      : [];

    const rawQuestions = Array.isArray(rawParsed.questions) ? rawParsed.questions : [];
    const formattedQuestions = rawQuestions
      .filter((q: any) => q && q.question && Array.isArray(q.options) && q.options.length >= 2)
      .slice(0, 6)
      .map((q: any, idx: number) => {
        const opts = q.options.slice(0, 4).map(String);
        while (opts.length < 4) opts.push("None of the above");
        const cIdx = typeof q.correctIndex === "number" && q.correctIndex >= 0 && q.correctIndex < opts.length ? q.correctIndex : 0;
        const diff = q.difficulty === "easy" || q.difficulty === "hard" ? q.difficulty : "medium";
        return {
          id: `q_${baseTs}_${idx}`,
          question: String(q.question).trim(),
          options: opts,
          correctIndex: cIdx,
          explanation: String(q.explanation || "Review the source material for details.").trim(),
          difficulty: diff
        };
      });

    const test = formattedQuestions.length > 0
      ? {
          id: `test_${baseTs}`,
          title: String(rawParsed.testTitle || `${extractedTitle} Quiz`).trim(),
          chapterTitle: chapterTitle || undefined,
          sourceUrl: targetUrl,
          createdAt: nowIso,
          questions: formattedQuestions,
          attemptsCount: 0
        }
      : null;

    const responsePayload = {
      extractedTitle,
      accessStatus: rawParsed.accessStatus || (canonicalYoutubeUrl ? "full" : "partial_public"),
      accessNote: rawParsed.accessNote || "Extracted study materials from the provided URL.",
      notes,
      flashcards,
      test,
      sources: groundingSources.slice(0, 5)
    };
    if (notes.length > 0 || flashcards.length > 0 || test) {
      if (urlExtractCache.size >= URL_EXTRACT_CACHE_MAX) {
        const oldestKey = urlExtractCache.keys().next().value;
        if (oldestKey) urlExtractCache.delete(oldestKey);
      }
      urlExtractCache.set(urlCacheKey, {
        expiresAt: Date.now() + URL_EXTRACT_CACHE_TTL_MS,
        payload: responsePayload
      });
    }
    return res.json(responsePayload);
  } catch (err: any) {
    if (isGeminiQuotaOrRateLimitError(err)) {
      return res.status(429).json({
        error: "Gemini API quota or rate limit exceeded (429). Please wait a moment and try again, or check your Gemini API plan and billing details in AI Studio.",
        code: "RESOURCE_EXHAUSTED"
      });
    }
    if (isGeminiDemandOrTransientError(err)) {
      return res.status(503).json({
        error: "Gemini AI models are temporarily experiencing high demand (503). Please wait a few seconds and try again.",
        code: "UNAVAILABLE"
      });
    }
    if (isGeminiKeyError(err)) {
      return res.status(502).json({
        error: "Gemini API key error. Please check your key in Settings > Secrets."
      });
    }
    return res.status(500).json({
      error: "Failed to extract notes or quiz questions from that URL. If the lesson requires login (such as Coursera or Udemy), paste a quick summary or transcript in the notes field."
    });
  }
});

// 5e. GOAL KNOWLEDGE HUB - EXTRACT NOTES & TEST FROM DOWNLOADED VIDEO & TRANSCRIPT UPLOAD
const LECTURE_UPLOAD_DIR = path.resolve(os.tmpdir(), "study_planner_uploads");
if (!fs.existsSync(LECTURE_UPLOAD_DIR)) {
  fs.mkdirSync(LECTURE_UPLOAD_DIR, { recursive: true });
}

const ALLOWED_MEDIA_EXT_TO_MIME: Record<string, string> = {
  ".mp4": "video/mp4",
  ".m4v": "video/mp4",
  ".mov": "video/quicktime",
  ".webm": "video/webm",
  ".mkv": "video/x-matroska",
  ".avi": "video/x-msvideo",
  ".mp3": "audio/mp3",
  ".wav": "audio/wav",
  ".m4a": "audio/mp4",
  ".aac": "audio/aac",
  ".ogg": "audio/ogg"
};

const ALLOWED_TEXT_EXTS = new Set([".txt", ".vtt", ".srt", ".md"]);

function sanitizeUploadDisplayName(rawName: string): string {
  const base = path.basename(rawName || "lecture_file");
  return base.replace(/[\r\n\t<>:"/\\|?*\x00-\x1f]/g, "_").slice(0, 140) || "lecture_file";
}

function resolveConfinedUploadPath(filePath?: string): string | null {
  if (!filePath) return null;
  const resolved = path.resolve(filePath);
  if (!resolved.startsWith(LECTURE_UPLOAD_DIR + path.sep)) {
    return null;
  }
  return resolved;
}

const lectureUploadStorage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    if (!fs.existsSync(LECTURE_UPLOAD_DIR)) {
      fs.mkdirSync(LECTURE_UPLOAD_DIR, { recursive: true });
    }
    cb(null, LECTURE_UPLOAD_DIR);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || "").toLowerCase();
    const safeExt = (ext in ALLOWED_MEDIA_EXT_TO_MIME || ALLOWED_TEXT_EXTS.has(ext)) ? ext : "";
    const randomId = crypto.randomBytes(8).toString("hex");
    cb(null, `lecture_${Date.now()}_${randomId}${safeExt}`);
  }
});

const lectureUploadMiddleware = multer({
  storage: lectureUploadStorage,
  limits: {
    fileSize: 250 * 1024 * 1024, // 250 MB max per file
    files: 2
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || "").toLowerCase();
    const mime = (file.mimetype || "").toLowerCase();
    if (file.fieldname === "video") {
      if (ext in ALLOWED_MEDIA_EXT_TO_MIME || mime.startsWith("video/") || mime.startsWith("audio/")) {
        return cb(null, true);
      }
      return cb(new Error("Unsupported video/audio format. Please upload MP4, MOV, WebM, MKV, MP3, WAV, or M4A."));
    }
    if (file.fieldname === "transcriptFile") {
      if (ALLOWED_TEXT_EXTS.has(ext) || mime.startsWith("text/")) {
        return cb(null, true);
      }
      return cb(new Error("Unsupported transcript format. Please upload .txt, .vtt, .srt, or .md."));
    }
    return cb(new Error("Unexpected upload field."));
  }
});

app.post("/api/coach/extract-from-upload", (req, res) => {
  lectureUploadMiddleware.fields([
    { name: "video", maxCount: 1 },
    { name: "transcriptFile", maxCount: 1 }
  ])(req, res, async (uploadErr: any) => {
    if (uploadErr) {
      if (uploadErr?.code === "LIMIT_FILE_SIZE") {
        return res.status(413).json({
          error: "File exceeds the 250 MB upload limit. Try a compressed MP4 or paste the transcript text."
        });
      }
      return res.status(400).json({
        error: uploadErr?.message || "Invalid file upload."
      });
    }

    const filesMap = (req.files || {}) as Record<string, Express.Multer.File[]>;
    const videoUpload = filesMap.video?.[0];
    const transcriptUpload = filesMap.transcriptFile?.[0];

    const verifiedVideoPath = resolveConfinedUploadPath(videoUpload?.path);
    const verifiedTranscriptPath = resolveConfinedUploadPath(transcriptUpload?.path);

    let uploadedGeminiFileName: string | null = null;
    const ai = getAi();

    const cleanupFiles = async () => {
      for (const p of [verifiedVideoPath, verifiedTranscriptPath]) {
        if (p) {
          try {
            await fs.promises.unlink(p);
          } catch {}
        }
      }
      if (uploadedGeminiFileName && process.env.GEMINI_API_KEY) {
        try {
          await ai.files.delete({ name: uploadedGeminiFileName });
        } catch {}
      }
    };

    try {
      const {
        goalTitle = "Study Session",
        goalCategory = "General",
        chapterTitle = "",
        lessonTitle = "",
        transcriptText = "",
        mode = "both",
        questionCount = "5"
      } = (req.body || {}) as Record<string, string>;

      const clampedCount = Math.min(8, Math.max(4, Number(questionCount) || 5));
      let combinedTranscript = typeof transcriptText === "string" ? transcriptText.trim() : "";

      if (verifiedTranscriptPath) {
        try {
          const rawTranscript = await fs.promises.readFile(verifiedTranscriptPath, "utf-8");
          const cleanedFileText = rawTranscript.replace(/\r\n/g, "\n").trim();
          if (cleanedFileText) {
            combinedTranscript = combinedTranscript
              ? `${combinedTranscript}\n\n${cleanedFileText}`
              : cleanedFileText;
          }
        } catch {
          await cleanupFiles();
          return res.status(400).json({ error: "Could not read the uploaded transcript file as UTF-8 text." });
        }
      }

      const cleanedTranscriptForAi = combinedTranscript.replace(
        /data:image\/(?:png|jpeg|jpg|webp|gif|bmp|avif|svg\+xml);base64,[A-Za-z0-9+/=\s]{80,}/gi,
        "[Embedded Image]"
      );
      const safeTranscript = cleanedTranscriptForAi.slice(0, 35000);

      if (!verifiedVideoPath && !safeTranscript) {
        await cleanupFiles();
        return res.status(400).json({
          error: "Please upload a video/audio file, upload a transcript (.txt/.vtt/.srt), or paste your lesson text."
        });
      }

      if (!process.env.GEMINI_API_KEY) {
        await cleanupFiles();
        return res.status(503).json({
          error: "AI video and transcript analysis requires a configured Gemini API key. Check Settings > Secrets."
        });
      }

      const safeLessonTitle = typeof lessonTitle === "string" ? lessonTitle.trim().slice(0, 180) : "";
      const safeOriginalFileName = videoUpload
        ? sanitizeUploadDisplayName(videoUpload.originalname)
        : transcriptUpload
        ? sanitizeUploadDisplayName(transcriptUpload.originalname)
        : undefined;

      const uploadSchema = {
        type: Type.OBJECT,
        properties: {
          extractedTitle: { type: Type.STRING, description: "Concise, descriptive title for the uploaded lecture." },
          studyNotes: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                category: { type: Type.STRING, description: "One of: concept, summary, qa, definition" },
                content: { type: Type.STRING },
                question: { type: Type.STRING },
                answer: { type: Type.STRING },
                term: { type: Type.STRING },
                definition: { type: Type.STRING },
                keyTerms: { type: Type.ARRAY, items: { type: Type.STRING } }
              },
              required: ["title", "category", "content"]
            }
          },
          flashcards: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                front: { type: Type.STRING },
                back: { type: Type.STRING }
              },
              required: ["front", "back"]
            }
          },
          testTitle: { type: Type.STRING },
          questions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                question: { type: Type.STRING },
                options: { type: Type.ARRAY, items: { type: Type.STRING } },
                correctIndex: { type: Type.INTEGER },
                explanation: { type: Type.STRING },
                difficulty: { type: Type.STRING }
              },
              required: ["question", "options", "correctIndex", "explanation"]
            }
          }
        },
        required: ["extractedTitle", "studyNotes", "questions"]
      };

      const promptText = `You are an expert educator and exam writer analyzing a student's downloaded lecture${verifiedVideoPath ? " video" : ""}${safeTranscript ? " and transcript/notes" : ""} for their study goal "${goalTitle}" (${goalCategory}${chapterTitle ? `, Chapter: ${chapterTitle}` : ""}).
${safeLessonTitle ? `Student's lesson title: "${safeLessonTitle}"\n` : ""}${safeOriginalFileName ? `Uploaded file: "${safeOriginalFileName}"\n` : ""}${safeTranscript ? `\nStudent-provided transcript / lecture text:\n"""\n${safeTranscript}\n"""\n` : ""}
Task (mode="${mode}"):
1. Extract 3-6 high-yield study notes grounded strictly in the actual lecture content (include a balanced mix of concise summaries, core concepts, key definitions, and Q&A takeaways where helpful).
2. Extract 4-6 active recall flashcards (concise front question/term and clear back answer).
3. Author ${clampedCount} rigorous multiple-choice test questions testing real comprehension of the lecture concepts, formulas, examples, or demonstrations shown/discussed (each with 4 plausible options, 0-indexed correctIndex 0..3, thorough explanation referencing the lesson, and difficulty easy|medium|hard).

Return ONLY valid JSON matching the requested schema.`;

      const contentParts: any[] = [];

      if (verifiedVideoPath && videoUpload) {
        const ext = path.extname(videoUpload.originalname || "").toLowerCase();
        const inferredMime =
          ALLOWED_MEDIA_EXT_TO_MIME[ext] ||
          (videoUpload.mimetype && videoUpload.mimetype !== "application/octet-stream"
            ? videoUpload.mimetype
            : "video/mp4");

        const uploadedFile = await ai.files.upload({
          file: verifiedVideoPath,
          config: {
            mimeType: inferredMime,
            displayName: safeOriginalFileName || "downloaded_lecture_video"
          }
        });

        uploadedGeminiFileName = uploadedFile.name || null;

        let activeFile = uploadedFile;
        const pollStart = Date.now();
        while (activeFile.state === FileState.PROCESSING) {
          if (Date.now() - pollStart > 120_000) {
            throw new Error("Video processing timed out. Try a shorter clip or include the transcript text.");
          }
          await new Promise((r) => setTimeout(r, 2500));
          if (!activeFile.name) break;
          activeFile = await ai.files.get({ name: activeFile.name });
        }

        if (activeFile.state === FileState.FAILED) {
          throw new Error("Could not process this video encoding. Try converting to standard MP4 or pasting the transcript.");
        }

        if (activeFile.uri) {
          contentParts.push({
            fileData: {
              fileUri: activeFile.uri,
              mimeType: activeFile.mimeType || inferredMime
            }
          });
        }
      }

      contentParts.push({ text: promptText });

      let rawParsed: any = null;
      const uploadModels = orderModelsByAvailability(["gemini-4-hydrogen", "gemini-3.5-flash-lite"]);
      const uploadTimeoutMs = verifiedVideoPath ? 75000 : 35000;
      let lastModelErr: any = null;

      const tryUploadModelsPass = async (modelList: string[], switchDelayMs: number) => {
        for (let i = 0; i < modelList.length; i++) {
          const modelName = modelList[i];
          let timer: any;
          try {
            const timeoutPromise = new Promise((_, reject) => {
              timer = setTimeout(() => reject(new Error(`Model ${modelName} request timeout after ${uploadTimeoutMs}ms`)), uploadTimeoutMs);
            });
            const apiPromise = ai.models.generateContent({
              model: modelName,
              contents: [{ role: "user", parts: contentParts }],
              config: {
                responseMimeType: "application/json",
                responseSchema: uploadSchema
              }
            });
            const response = await Promise.race([apiPromise, timeoutPromise]) as any;
            clearTimeout(timer);
            const parsed = parseJsonFromModelText(response?.text || "");
            if (parsed) {
              clearGeminiModelCooldown(modelName);
              rawParsed = parsed;
              return;
            }
          } catch (mErr: any) {
            clearTimeout(timer);
            lastModelErr = mErr;
            markGeminiModelCooldown(modelName, mErr);
            if (isGeminiKeyError(mErr)) return;
            if (i < modelList.length - 1) {
              await new Promise((r) => setTimeout(r, switchDelayMs));
            }
          }
        }
      };

      await tryUploadModelsPass(uploadModels, 650);

      // Exponential backoff retry pass on transient 503 high-demand or short RPM rate-limit spikes
      const uploadRetryHintMs = parseGeminiRetryDelayMs(lastModelErr);
      const shouldRetryUploadSpike =
        !rawParsed &&
        lastModelErr &&
        !isGeminiKeyError(lastModelErr) &&
        (isGeminiDemandOrTransientError(lastModelErr) ||
          (isGeminiQuotaOrRateLimitError(lastModelErr) && uploadRetryHintMs !== null && uploadRetryHintMs <= 3000));

      if (shouldRetryUploadSpike) {
        const backoffMs = uploadRetryHintMs ? Math.min(2500, Math.max(1200, uploadRetryHintMs)) : 1600;
        await new Promise((r) => setTimeout(r, backoffMs));
        await tryUploadModelsPass([...uploadModels].reverse(), 900);
      }

      if (!rawParsed) {
        throw lastModelErr || new Error("Could not extract structured notes or quiz questions from the uploaded material.");
      }

      const nowIso = new Date().toISOString();
      const baseTs = Date.now();
      const extractedTitle =
        safeLessonTitle ||
        (typeof rawParsed.extractedTitle === "string" && rawParsed.extractedTitle.trim()) ||
        (safeOriginalFileName ? safeOriginalFileName.replace(/\.[^.]+$/, "") : "Uploaded Lecture Study Guide");

      const allowedCategories = new Set(["concept", "cheat_sheet", "code_snippet", "summary", "formula", "table", "qa", "fill_in_blank", "multiple_choice", "multiple_select", "true_false", "definition"]);
      const rawNotes = Array.isArray(rawParsed.studyNotes) ? rawParsed.studyNotes : [];
      const notes = rawNotes
        .filter((n: any) => n && (n.content || (n.question && n.answer) || (n.term && n.definition)))
        .slice(0, 6)
        .map((n: any, idx: number) => {
          const cat = allowedCategories.has(n.category) ? n.category : "summary";
          const isQA = (cat === "qa" || cat === "fill_in_blank" || cat === "multiple_choice" || cat === "multiple_select" || cat === "true_false") && n.question && n.answer;
          const isFillBlank = cat === "fill_in_blank" && n.question && n.answer;
          const isDef = cat === "definition" && n.term && n.definition;
          const opts = Array.isArray(n.options) ? n.options.map(String).filter(Boolean) : undefined;
          const correctIdx = typeof n.correctOptionIndex === "number" ? n.correctOptionIndex : undefined;
          const correctIndices = Array.isArray(n.correctOptionIndices)
            ? Array.from(new Set(n.correctOptionIndices.map(Number).filter((x: number) => Number.isInteger(x) && x >= 0))).sort((a: number, b: number) => a - b)
            : undefined;
          return {
            id: `note_${baseTs}_${idx}`,
            title: isQA
              ? String(n.question).trim()
              : isDef
              ? String(n.term).trim()
              : String(n.title || extractedTitle).trim(),
            category: cat,
            content: isFillBlank
              ? `Prompt: ${String(n.question).trim()}\n\nAnswer: ${String(n.answer).trim()}${n.explanation ? `\n\nExplanation: ${String(n.explanation).trim()}` : ""}`
              : isQA
              ? `Q: ${String(n.question).trim()}\n\nA: ${String(n.answer).trim()}${n.explanation ? `\n\nExplanation: ${String(n.explanation).trim()}` : ""}`
              : isDef
              ? `${String(n.term).trim()}: ${String(n.definition).trim()}`
              : String(n.content || "").trim(),
            question: isQA ? String(n.question).trim() : undefined,
            answer: isQA ? String(n.answer).trim() : undefined,
            explanation: isQA && n.explanation ? String(n.explanation).trim() : undefined,
            options: opts && opts.length >= 2 ? opts : undefined,
            correctOptionIndex: typeof correctIdx === "number" ? correctIdx : (correctIndices?.[0]),
            correctOptionIndices: correctIndices && correctIndices.length > 0 ? correctIndices : undefined,
            term: isDef ? String(n.term).trim() : undefined,
            definition: isDef ? String(n.definition).trim() : undefined,
            sourceFileName: safeOriginalFileName,
            chapterTitle: chapterTitle || undefined,
            keyTerms: Array.isArray(n.keyTerms) ? n.keyTerms.map(String).slice(0, 8) : undefined,
            createdAt: nowIso,
            updatedAt: nowIso
          };
        });

      const flashcards = Array.isArray(rawParsed.flashcards)
        ? rawParsed.flashcards
            .filter((f: any) => f && f.front && f.back)
            .slice(0, 6)
            .map((f: any, idx: number) => ({
              id: `fc_${baseTs}_${idx}`,
              front: String(f.front).trim(),
              back: String(f.back).trim(),
              chapterTitle: chapterTitle || undefined,
              mastered: false
            }))
        : [];

      const rawQuestions = Array.isArray(rawParsed.questions) ? rawParsed.questions : [];
      const formattedQuestions = rawQuestions
        .filter((q: any) => q && q.question && Array.isArray(q.options) && q.options.length >= 2)
        .slice(0, 8)
        .map((q: any, idx: number) => {
          const opts = q.options.slice(0, 4).map(String);
          while (opts.length < 4) opts.push("None of the above");
          const cIdx = typeof q.correctIndex === "number" && q.correctIndex >= 0 && q.correctIndex < opts.length ? q.correctIndex : 0;
          const diff = q.difficulty === "easy" || q.difficulty === "hard" ? q.difficulty : "medium";
          return {
            id: `q_${baseTs}_${idx}`,
            question: String(q.question).trim(),
            options: opts,
            correctIndex: cIdx,
            explanation: String(q.explanation || "Review the lecture video or transcript for details.").trim(),
            difficulty: diff
          };
        });

      const test = formattedQuestions.length > 0
        ? {
            id: `test_${baseTs}`,
            title: String(rawParsed.testTitle || `${extractedTitle} Quiz`).trim(),
            chapterTitle: chapterTitle || undefined,
            sourceFileName: safeOriginalFileName,
            createdAt: nowIso,
            questions: formattedQuestions,
            attemptsCount: 0
          }
        : null;

      await cleanupFiles();

      return res.json({
        extractedTitle,
        sourceFileName: safeOriginalFileName,
        notes,
        flashcards,
        test
      });
    } catch (err: any) {
      await cleanupFiles();
      if (isGeminiQuotaOrRateLimitError(err)) {
        return res.status(429).json({
          error: "Gemini API quota or rate limit exceeded (429). Please wait a moment and try again, or check your Gemini API plan and billing details in AI Studio.",
          code: "RESOURCE_EXHAUSTED"
        });
      }
      if (isGeminiDemandOrTransientError(err)) {
        return res.status(503).json({
          error: "Gemini AI models are temporarily experiencing high demand (503). Please wait a few seconds and try uploading again.",
          code: "UNAVAILABLE"
        });
      }
      if (isGeminiKeyError(err)) {
        return res.status(502).json({
          error: "Gemini API key error. Please check your key in Settings > Secrets."
        });
      }
      const rawMsg = String(err?.message || "");
      return res.status(500).json({
        error: rawMsg && !rawMsg.trim().startsWith("{")
          ? rawMsg
          : "Failed to analyze the uploaded video or text. Try again or include transcript text."
      });
    }
  });
});

// 6. SMART ENERGY-BASED SCHEDULING ENDPOINT
app.post("/api/coach/energy-schedule", async (req, res) => {
  const { goals = [], events = [], availability = [], energyProfile = "lark" } = req.body;

  const categorizedGoals = goals.map((g: any) => {
    const nameLower = (g.name || "").toLowerCase();
    const catLower = (g.category || "").toLowerCase();
    
    let demand: "high" | "moderate" | "light" = "moderate";
    if (nameLower.includes("python") || nameLower.includes("react") || nameLower.includes("ai") || catLower.includes("programming") || g.type === "study") {
      demand = "high";
    } else if (g.type === "workout" || nameLower.includes("cardio") || nameLower.includes("stretch") || g.type === "routine") {
      demand = "light";
    }

    let targetHour = 10;
    if (energyProfile === "lark") {
      targetHour = demand === "high" ? 9 : demand === "moderate" ? 15 : 8;
    } else if (energyProfile === "owl") {
      targetHour = demand === "high" ? 18 : demand === "moderate" ? 14 : 10;
    } else {
      targetHour = demand === "high" ? 10 : demand === "moderate" ? 16 : 13;
    }

    return {
      ...g,
      demand,
      targetHour
    };
  });

  const now = new Date();
  const newEvents: any[] = [];

  categorizedGoals.forEach((goal: any) => {
    let booked = 0;
    const targetCount = goal.weeklyTarget || 3;

    for (let dayOffset = 1; dayOffset <= 7; dayOffset++) {
      if (booked >= targetCount) break;

      const day = new Date(now);
      day.setDate(now.getDate() + dayOffset);
      const dayOfWeek = day.getDay();

      const avail = availability.find((a: any) => a.dayOfWeek === dayOfWeek);
      if (avail && !avail.active) continue;

      const slotStart = new Date(day);
      slotStart.setHours(goal.targetHour, 0, 0, 0);

      const slotEnd = new Date(slotStart);
      slotEnd.setMinutes(slotStart.getMinutes() + (goal.durationMinutes || 60));

      const overlap = newEvents.some((e) => {
        const eStart = new Date(e.start);
        const eEnd = new Date(e.end);
        return slotStart < eEnd && slotEnd > eStart;
      });

      if (!overlap) {
        newEvents.push({
          id: `e_energy_${goal.id}_${dayOffset}`,
          title: `${goal.name}`,
          type: goal.type || "study",
          start: slotStart.toISOString(),
          end: slotEnd.toISOString(),
          goalId: goal.id,
          completed: false,
          notes: `⚡ Energy-Optimized: Placed in ${goal.demand.toUpperCase()} energy slot (${goal.targetHour}:00) for ${energyProfile.toUpperCase()} profile.`
        });
        booked++;
      }
    }
  });

  return res.json({
    energyProfile,
    summary: `Energy-based scheduling complete! High-focus goals (such as Python & AI Masterclass) were placed into peak focus hours, while lighter routines and workouts were mapped to recovery/dip windows.`,
    newEvents,
    categorizedGoals
  });
});

// 7. AI-DRIVEN GOAL & ROUTINE RECOMMENDATION ENGINE
app.post("/api/coach/recommend-goals", async (req, res) => {
  const { 
    goals = [], 
    events = [], 
    availability = [], 
    energyProfile = null,
    categoryFilter = "all", // "all" | "study" | "routine"
    customPrompt = "" 
  } = req.body;

  const keyAvailable = !!process.env.GEMINI_API_KEY;

  // Extract quantitative completion patterns
  const completedEvents = events.filter((e: any) => e.completed);
  const totalScheduled = events.length;
  const overallCompletionRate = totalScheduled > 0 
    ? Math.round((completedEvents.length / totalScheduled) * 100) 
    : (goals.length > 0 ? Math.round(goals.reduce((acc: number, g: any) => acc + (g.completedCount > 0 ? 1 : 0), 0) / goals.length * 100) : 78);

  const chronotype = energyProfile?.chronotype || "steady";
  const chronotypeName = 
    chronotype === "early_bird" ? "Early Bird (Lark)" :
    chronotype === "night_owl" ? "Night Owl (Wolf)" :
    chronotype === "custom" ? "Custom Chronotype" : "Steady Performer";

  const peakWindow = 
    chronotype === "early_bird" ? "05:30 - 10:30 AM" :
    chronotype === "night_owl" ? "03:30 - 06:30 PM & 07:00 - 10:30 PM" :
    "08:30 AM - 12:30 PM";

  const slumpWindow = 
    chronotype === "early_bird" ? "01:00 - 03:30 PM" :
    chronotype === "night_owl" ? "08:00 - 11:30 AM" :
    "12:30 - 02:30 PM";

  // Goal types analysis
  const studyGoals = goals.filter((g: any) => g.type === "study" || g.type === "job_search" || g.type === "side_project");
  const routineGoals = goals.filter((g: any) => g.type === "workout" || g.type === "routine" || g.type === "personal");

  const studyCompletedTotal = studyGoals.reduce((acc: number, g: any) => acc + (g.completedCount || 0), 0);
  const routineCompletedTotal = routineGoals.reduce((acc: number, g: any) => acc + (g.completedCount || 0), 0);

  const maxDailyCeiling = energyProfile?.maxDailyDeepFocusHours || 4.0;
  
  // Calculate approximate current daily deep focus hours
  const totalWeeklyDeepFocusMinutes = studyGoals
    .filter((g: any) => g.energyLevel === "deep_focus" || !g.energyLevel)
    .reduce((acc: number, g: any) => acc + ((g.weeklyTarget || 3) * (g.durationMinutes || 60)), 0);
  const dailyAvgDeepFocusHours = Number((totalWeeklyDeepFocusMinutes / (7 * 60)).toFixed(1));

  // Heuristic Fallback Generator (Produces realistic, high quality, personalized recommendations)
  function generateHeuristicRecommendations() {
    const recs: any[] = [];

    // Study Block 1: Technical Mastery or Deep Problem Solving based on chronotype
    if (categoryFilter === "all" || categoryFilter === "study") {
      const hasPythonOrCode = goals.some((g: any) => 
        (g.name || "").toLowerCase().includes("python") || 
        (g.name || "").toLowerCase().includes("code") || 
        (g.name || "").toLowerCase().includes("react")
      );
      
      const studyBlockTimePref = chronotype === "early_bird" ? "early_morning" : chronotype === "night_owl" ? "evening" : "morning";

      if (hasPythonOrCode) {
        recs.push({
          id: "rec_sys_design",
          name: "System Architecture & Algorithmic Problem Solving",
          type: "study",
          category: "Computer Science",
          recommendationType: "study_block",
          weeklyTarget: 3,
          durationMinutes: 45,
          timePreference: studyBlockTimePref,
          priority: "critical",
          energyLevel: "deep_focus",
          color: "#6366f1",
          icon: "code",
          badge: "🔥 High Momentum Progression",
          patternInsight: `Your ${overallCompletionRate}% completion consistency shows high cognitive readiness. Adding a dedicated 45-min Deep Dive block builds on your coding momentum without exceeding your ${maxDailyCeiling}h daily deep focus ceiling.`,
          energyProfileMatch: `Targeted exclusively during your ${chronotypeName} Peak Focus zone (${peakWindow}). Slump-protected from midday circadian dips.`,
          expectedOutcome: "Accelerates technical problem-solving speed and structural system design comprehension by +35%.",
          subSteps: [
            { id: "s1", title: "Problem Specification & Constraint Analysis", durationMinutes: 10, description: "Analyze requirements, inputs/outputs, edge cases and time/space complexity bounds." },
            { id: "s2", title: "Core Implementation & Active Coding", durationMinutes: 25, description: "Write clean, modular code without consulting hints or solutions." },
            { id: "s3", title: "Complexity Verification & Mistake Journal", durationMinutes: 10, description: "Trace execution step-by-step and record key takeaways." }
          ],
          confidenceScore: 96,
          suggestedScheduleDays: [1, 3, 5] // Mon, Wed, Fri
        });
      } else {
        recs.push({
          id: "rec_deep_study",
          name: "Deep Conceptual Focus Sprint",
          type: "study",
          category: "Deep Learning",
          recommendationType: "study_block",
          weeklyTarget: 3,
          durationMinutes: 45,
          timePreference: studyBlockTimePref,
          priority: "critical",
          energyLevel: "deep_focus",
          color: "#3b82f6",
          icon: "brain",
          badge: "🧠 Prime Cognitive Block",
          patternInsight: `Structured at 45 minutes to optimize neurochemical focus before cognitive fatigue sets in. Aligned with your active availability window.`,
          energyProfileMatch: `Scheduled during your ${chronotypeName} peak alertness window (${peakWindow}) with zero slump overlap.`,
          expectedOutcome: "Maximizes deep conceptual comprehension and retention with spaced retrieval.",
          subSteps: [
            { id: "s1", title: "Active Recall & Prerequisite Primer", durationMinutes: 10, description: "Self-test on previous concepts without notes." },
            { id: "s2", title: "Uninterrupted Deep Practice", durationMinutes: 25, description: "Tackle the most demanding conceptual challenge." },
            { id: "s3", title: "Feynman Synthesis & Summary", durationMinutes: 10, description: "Summarize key ideas in simple language in notes." }
          ],
          confidenceScore: 94,
          suggestedScheduleDays: [1, 3, 5]
        });
      }

      // Study Block 2: Spaced Retrieval / Micro-Sprint (High efficiency, moderate load)
      recs.push({
        id: "rec_spaced_recall",
        name: "Rapid Spaced Retrieval & Flashcards",
        type: "study",
        category: "Skill Retention",
        recommendationType: "study_block",
        weeklyTarget: 4,
        durationMinutes: 25,
        timePreference: chronotype === "night_owl" ? "afternoon" : "morning",
        priority: "important",
        energyLevel: "moderate",
        color: "#06b6d4",
        icon: "book-open",
        badge: "⚡ High Efficiency Micro-Sprint",
        patternInsight: "Bite-sized 25-minute interval lowers activation friction and reinforces long-term memory retention across busy weekdays.",
        energyProfileMatch: "Fits comfortably into your moderate flow window without draining prime analytical energy reserves.",
        expectedOutcome: "Boosts long-term memory retention by up to 40% through daily active recall cycles.",
        subSteps: [
          { id: "s1", title: "Diagnostic Self-Quiz", durationMinutes: 10, description: "Rapid testing on high-frequency questions." },
          { id: "s2", title: "Targeted Weak-Spot Review", durationMinutes: 15, description: "Review only the concepts missed during the quiz." }
        ],
        confidenceScore: 92,
        suggestedScheduleDays: [1, 2, 4, 5]
      });
    }

    // Routine 1: Slump Recovery & Mobility (Protects against burnout)
    if (categoryFilter === "all" || categoryFilter === "routine") {
      const routineTimePref = chronotype === "early_bird" ? "afternoon" : chronotype === "night_owl" ? "early_morning" : "afternoon";

      recs.push({
        id: "rec_slump_recovery",
        name: "Midday Slump Shield & Mobility Walk",
        type: "routine",
        category: "Circadian Wellness",
        recommendationType: "routine",
        weeklyTarget: 5,
        durationMinutes: 30,
        timePreference: routineTimePref,
        priority: "important",
        energyLevel: "light_recharge",
        color: "#10b981",
        icon: "activity",
        badge: "🔋 Circadian Slump Shield",
        patternInsight: studyGoals.length > routineGoals.length
          ? "You have heavy cognitive study commitments. A dedicated recharge routine prevents afternoon focus collapse and mental burnout."
          : "Maintains continuous physical and mental circulation during circadian low points.",
        energyProfileMatch: `Strategically mapped to your ${chronotypeName} biological dip (${slumpWindow}). Protects prime focus hours by diverting fatigue into active movement.`,
        expectedOutcome: "Restores alertness by 28% without caffeine, resets posture, and clears cognitive fog.",
        subSteps: [
          { id: "s1", title: "Spine & Hip Mobility Stretches", durationMinutes: 8, description: "Decompress lower back and open tight hip flexors." },
          { id: "s2", title: "Brisk Outdoor Sunlight Walk", durationMinutes: 17, description: "Natural light exposure resets circadian clock and boosts dopamine." },
          { id: "s3", title: "Hydration & Mental Decompression", durationMinutes: 5, description: "Drink water and prepare mental focus for afternoon flow." }
        ],
        confidenceScore: 95,
        suggestedScheduleDays: [1, 2, 3, 4, 5]
      });

      // Routine 2: Evening Wind-Down / Primer
      recs.push({
        id: "rec_evening_sunset",
        name: "Screen-Free Evening Decompression & Prep",
        type: "routine",
        category: "Sleep & Recovery",
        recommendationType: "routine",
        weeklyTarget: 5,
        durationMinutes: 20,
        timePreference: "night",
        priority: "normal",
        energyLevel: "light_recharge",
        color: "#8b5cf6",
        icon: "moon",
        badge: "🌙 Restorative Wind-Down",
        patternInsight: "Consistent completion patterns depend heavily on deep sleep recovery. Closing screens 45 mins before sleep accelerates next-day alertness.",
        energyProfileMatch: `Placed in your Night Wind-Down recharge window, protecting your ${chronotypeName} sleep architecture.`,
        expectedOutcome: "Improves slow-wave sleep quality and ensures higher waking focus for tomorrow's morning sessions.",
        subSteps: [
          { id: "s1", title: "Tomorrow's Schedule & Goal Staging", durationMinutes: 5, description: "Review calendar and stage study materials on desk." },
          { id: "s2", title: "Screen Sunset & Dim Lighting", durationMinutes: 5, description: "Turn off blue-light devices and dim bedroom lamps." },
          { id: "s3", title: "Light Reading or Static Stretching", durationMinutes: 10, description: "Gentle physical relaxation to lower heart rate." }
        ],
        confidenceScore: 91,
        suggestedScheduleDays: [0, 1, 2, 3, 4]
      });
    }

    return {
      recommendations: recs,
      patternSummary: {
        completionRate: overallCompletionRate,
        completedCount: completedEvents.length,
        totalTarget: goals.reduce((acc: number, g: any) => acc + (g.weeklyTarget || 0), 0),
        cognitiveLoadDailyAvgHours: dailyAvgDeepFocusHours,
        cognitiveLoadCeilingHours: maxDailyCeiling,
        chronotype,
        chronotypeName,
        peakEnergyWindow: peakWindow,
        slumpWindow,
        strengths: [
          `Strong ${overallCompletionRate}% completion rate shows solid routine adherence.`,
          `Peak energy alignment with ${chronotypeName} rhythm (${peakWindow}) is well utilized.`
        ],
        gaps: [
          studyGoals.length > 0 && routineGoals.length === 0 
            ? "High cognitive study density without dedicated recovery or mobility routines."
            : `Ensure afternoon slump window (${slumpWindow}) is shielded from heavy analytical tasks.`,
          `Current deep focus is at ${dailyAvgDeepFocusHours}h / ${maxDailyCeiling}h daily ceiling, leaving room for structured 30-45m blocks.`
        ]
      },
      aiGenerated: false
    };
  }

  if (!keyAvailable) {
    await new Promise((r) => setTimeout(r, 500));
    return res.json(generateHeuristicRecommendations());
  }

  // Real Gemini Model Request
  try {
    const systemPrompt = `You are a world-class Productivity & Cognitive Science AI.
Your mission is to analyze the user's current goal completion patterns, chronotype, cognitive load capacity, and energy zones to recommend 3 to 4 targeted new goals:
- Study Blocks: Intensive or micro deep-work sessions (e.g. System Design, Data Structures, Technical Sprints, Spaced Retrieval) placed in their PEAK energy windows.
- Routines: Restorative, circadian, or habit-stacking routines (e.g. Midday Slump Shield Walk, Morning Primer, Screen-Free Sunset) placed in MODERATE or LIGHT RECHARGE windows.

Respect their chronotype (${chronotypeName}):
- Peak Energy: ${peakWindow}
- Slump/Valley: ${slumpWindow}
- Max Daily Deep Focus Ceiling: ${maxDailyCeiling} hours (Current estimate: ${dailyAvgDeepFocusHours} hours/day).

Return JSON with this EXACT structure:
{
  "recommendations": [
    {
      "id": "rec_1",
      "name": "Specific Name of Goal or Routine",
      "type": "study" | "workout" | "routine" | "side_project" | "personal" | "job_search",
      "category": "Category Name",
      "recommendationType": "study_block" | "routine",
      "weeklyTarget": 3,
      "durationMinutes": 45,
      "timePreference": "morning" | "afternoon" | "evening" | "early_morning" | "night",
      "priority": "critical" | "important" | "normal",
      "energyLevel": "deep_focus" | "moderate" | "light_recharge",
      "color": "#6366f1",
      "icon": "code",
      "badge": "🔥 High Momentum Progression",
      "patternInsight": "Clear explanation referencing their actual completion rate and consistency.",
      "energyProfileMatch": "Specific explanation of how this maps to their chronotype peak or slump protection.",
      "expectedOutcome": "Clear cognitive, physical, or habit benefit.",
      "subSteps": [
        { "id": "s1", "title": "Phase 1 Name", "durationMinutes": 10, "description": "Phase 1 details" },
        { "id": "s2", "title": "Phase 2 Name", "durationMinutes": 25, "description": "Phase 2 details" },
        { "id": "s3", "title": "Phase 3 Name", "durationMinutes": 10, "description": "Phase 3 details" }
      ],
      "confidenceScore": 95,
      "suggestedScheduleDays": [1, 3, 5]
    }
  ],
  "patternSummary": {
    "completionRate": ${overallCompletionRate},
    "completedCount": ${completedEvents.length},
    "totalTarget": ${goals.reduce((acc: number, g: any) => acc + (g.weeklyTarget || 0), 0)},
    "cognitiveLoadDailyAvgHours": ${dailyAvgDeepFocusHours},
    "cognitiveLoadCeilingHours": ${maxDailyCeiling},
    "chronotype": "${chronotype}",
    "chronotypeName": "${chronotypeName}",
    "peakEnergyWindow": "${peakWindow}",
    "slumpWindow": "${slumpWindow}",
    "strengths": ["string", "string"],
    "gaps": ["string", "string"]
  }
}
Return ONLY valid JSON. No markdown ticks.`;

    const userPrompt = `User Goals: ${JSON.stringify(goals, null, 2)}
User Completed/Scheduled Events: ${JSON.stringify(events, null, 2)}
Energy Profile: ${JSON.stringify(energyProfile, null, 2)}
Filter Requested: ${categoryFilter}
Custom Focus/Request: ${customPrompt || "None"}`;

    const result = await generateWithFallback({
      primaryModel: "gemini-4-hydrogen",
      fallbackModel: "gemini-3.5-flash-lite",
      timeoutMs: 3500,
      contents: userPrompt,
      config: {
        systemInstruction: systemPrompt,
        responseMimeType: "application/json"
      }
    });

    if (result && result.text) {
      const parsed = JSON.parse(result.text.trim());
      if (parsed && Array.isArray(parsed.recommendations) && parsed.recommendations.length > 0) {
        parsed.aiGenerated = true;
        return res.json(parsed);
      }
    }

    const fallback = generateHeuristicRecommendations();
    return res.json(fallback);
  } catch (err: any) {
    console.warn("Recommendation engine Gemini notice:", err?.message || err);
    return res.json(generateHeuristicRecommendations());
  }
});

// 8. AUTONOMOUS AI SCHEDULE CONTROLLER ENDPOINT
app.post("/api/coach/ai-schedule-controller", async (req, res) => {
  const {
    prompt = "",
    mode = "auto_plan_goals",
    goals = [],
    events = [],
    availability = [],
    energyProfile = null,
    burnoutLimits = undefined,
    currentDate = new Date().toISOString()
  } = req.body;

  const chronotype = energyProfile?.chronotype || "steady";
  const slumpProtection = energyProfile?.slumpProtection ?? true;
  const bufferMinutes = energyProfile?.autoBufferMinutes ?? 15;
  const keyAvailable = !!process.env.GEMINI_API_KEY;

  // Unified deterministic baseline solver (shared with client engine)
  const baseline = buildUnifiedScheduleProposal({
    mode,
    prompt,
    goals,
    events,
    availability,
    energyProfile: energyProfile || undefined,
    burnoutLimits,
    currentDate
  });

  // Use Gemini for natural-language directives or generative scheduling refinement,
  // then pass through the deterministic validator so hard constraints are never violated.
  const shouldUseGemini = keyAvailable && (mode === "custom_directive" || (typeof prompt === "string" && prompt.trim().length > 0 && mode === "auto_plan_goals"));

  if (shouldUseGemini) {
    try {
      const inactiveDays = (availability || [])
        .filter((a: any) => !a.active)
        .map((a: any) => ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][a.dayOfWeek])
        .filter(Boolean);

      const systemInstruction = `You are an Autonomous AI Calendar & Schedule Controller.
Your mission is to intelligently orchestrate the user's weekly calendar events, goals, and availability.
Analyze their goals (including targetExamDate urgency), current calendar events, chronotype (${chronotype}), slump protection (${slumpProtection}), buffer (${bufferMinutes} minutes), burnout limits (${JSON.stringify(burnoutLimits || { weekdayMaxHours: 3.5, weekendMaxHours: 5.0 })}), inactive days (${inactiveDays.join(", ") || "None"}), and natural language directive.

Rules:
1. Ensure 100% collision-free scheduling with at least ${bufferMinutes} minutes buffer between consecutive sessions.
2. NEVER schedule on inactive days (${inactiveDays.join(", ") || "None"}), and respect user availability hours.
3. Align deep focus tasks with peak energy hours (${chronotype}) and boost priority for approaching exam deadlines.
4. Preserve all completed events and external events untouched.
5. Follow the custom user directive accurately while honoring weekly targets.
6. Return ONLY a valid JSON object matching this schema:
{
  "title": "Title of the proposal",
  "summary": "2-3 sentence executive summary of actions taken",
  "reasoning": ["point 1", "point 2", "point 3"],
  "proposedEvents": [
    {
      "id": "string",
      "title": "string",
      "type": "workout" | "study" | "job_search" | "side_project" | "routine" | "personal" | "external",
      "start": "ISO 8601 string",
      "end": "ISO 8601 string",
      "goalId": "string (optional)",
      "completed": boolean,
      "notes": "string"
    }
  ]
}`;

      const contents = `Reference Date: ${currentDate}
Mode: ${mode}
User Custom Directive: ${prompt || "None provided. Automatically optimize and plan schedule."}
Goals: ${JSON.stringify(goals, null, 2)}
Current Calendar Events: ${JSON.stringify(events, null, 2)}
Availability: ${JSON.stringify(availability, null, 2)}
Chronotype Profile: ${JSON.stringify(energyProfile, null, 2)}
Daily Burnout Limits: ${JSON.stringify(burnoutLimits || { weekdayMaxHours: 3.5, weekendMaxHours: 5.0 })}
Unified Algorithmic Baseline Suggestion: ${JSON.stringify({ diff: baseline.diff, stats: baseline.stats, reasoning: baseline.reasoning })}`;

      const result = await generateWithFallback({
        primaryModel: "gemini-4-hydrogen",
        fallbackModel: "gemini-3.5-flash-lite",
        contents,
        config: {
          systemInstruction,
          responseMimeType: "application/json",
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW }
        }
      });

      if (result && result.text) {
        const parsed = JSON.parse(result.text.trim());
        if (parsed && Array.isArray(parsed.proposedEvents)) {
          const validated = validateAndRepairScheduleProposal({
            proposal: parsed,
            originalEvents: events,
            goals,
            availability,
            energyProfile: energyProfile || undefined,
            burnoutLimits
          });
          return res.json(validated);
        }
      }
    } catch (err: any) {
      console.warn("AI Schedule Controller Gemini API fallback warning:", err?.message || err);
    }
  }

  return res.json(baseline);
});

// 8. SMART PASTE PARSER (AUTO-DETECT MCQ, MULTI-SELECT, TRUE/FALSE, Q&A, DEFINITION, OR CONCEPT)
app.post("/api/coach/parse-question", async (req, res) => {
  const {
    rawText = "",
    goalTitle = "Study Goal",
    goalCategory = "General",
    preferredType = "auto"
  } = req.body || {};

  const allowedTypes = [
    "multiple_choice",
    "multiple_select",
    "true_false",
    "qa",
    "definition",
    "concept"
  ] as const;
  type AllowedParseType = (typeof allowedTypes)[number];
  const explicitType: AllowedParseType | null =
    typeof preferredType === "string" &&
    (allowedTypes as readonly string[]).includes(preferredType)
      ? (preferredType as AllowedParseType)
      : null;

  const trimmedRaw = typeof rawText === "string" ? rawText.trim() : "";
  if (trimmedRaw.length < 2) {
    return res.status(400).json({ error: "Please paste a question, term, or study note first." });
  }
  if (trimmedRaw.length > 12000) {
    return res.status(400).json({ error: "Pasted text is too long (maximum 12,000 characters)." });
  }
  if (!process.env.GEMINI_API_KEY) {
    return res.status(500).json({ error: "GEMINI_API_KEY is not configured on the server." });
  }

  const systemPrompt = `You classify and parse raw pasted study text into ONE structured JSON study item.

STRICT CLASSIFICATION DECISION TREE (evaluate in exact order — pick the FIRST rule that matches):
1. "true_false": A single statement or question evaluated as True or False (including text with "True"/"False" options, "T/F", or an explicit True/False answer). Set options to ["True", "False"] and trueFalseAnswer to "true" or "false".
2. "multiple_select": Text with 2–6 answer choices (labeled A/B/C/1/2/3 OR plain unlabeled lines from a web quiz) AND either the prompt asks for 2+ answers ("Select all", "Choose two", "Which TWO", etc.) OR 2+ choices are marked correct. Set ALL 0-based indices in correctOptionIndices.
3. "multiple_choice": Text with 2–6 answer choices (labeled OR plain unlabeled lines) with 1 correct answer. Set options and 0-based correctOptionIndex. Note: web-copied quizzes often list choices on separate lines WITHOUT A/B/C labels — extract them into options.
4. "definition": A vocabulary term or acronym definition. Choose "definition" when the text is:
   - A standalone term/acronym (e.g. "Zero Trust Architecture", "DHCP")
   - A "Term: definition" or "Term — definition" pair (e.g. "DNS: Translates domain names to IP addresses")
   - A direct meaning question ("What is X?", "Define X", "What does X stand for?") with no choices
   Set "term" (concise term/acronym) and "definition" (clear 1–3 sentence meaning).
5. "qa": A single open-ended question asking HOW, WHY, WHEN, WHERE, WHICH, difference between, troubleshooting, or scenario — OR an explicit "Q: ... A: ..." pair — with NO multiple-choice options and NOT merely defining a single vocabulary term. Set "question" and a concise, accurate "answer".
6. "concept": Multi-sentence study notes, bulleted summaries, comparisons, steps, or topic explanations that are NOT a single quiz question, NOT a single Q&A pair, and NOT a single term definition. Set a concise "title" and clean markdown "content".

DISAMBIGUATION EXAMPLES:
- "Which port does HTTPS use?\n80\n443\n22\n25" -> "multiple_choice" (plain-line choices!)
- "Question 1: What does DNS do?\nA) Translates names to IPs\nB) Assigns IPs\nAnswer: A" -> "multiple_choice" (NOT qa!)
- "What is Zero Trust?" -> "definition" (term: "Zero Trust")
- "Why should you use MFA even with strong passwords?" -> "qa" (asks WHY/reasoning, not a term definition)
- "Q: How does TCP ensure reliability? A: Through sequence numbers and ACKs." -> "qa"
- "DNS - Resolves domain names into IP addresses." -> "definition"
- "Three-way handshake steps: 1) SYN 2) SYN-ACK 3) ACK..." -> "concept"

CRITICAL RULES:
- NEVER return "multiple_choice" or "multiple_select" unless options has at least 2 distinct non-empty choices.
- Strip answer-key markers ("Answer: B", "[x]", "✓", "(correct)") and option prefixes ("A.", "B)", "1.") from options and question.
- Provide a brief 1-sentence "explanation".
- "answerSource": "explicit_in_text" if the answer/definition/content was already in the pasted text; "ai_inferred" if you solved/generated it.
- "confidence": "high", "medium", or "low".`;

  const userTypeDirective = explicitType
    ? `\n\nUSER-SPECIFIED NOTE TYPE (MANDATORY): "${explicitType}".
You MUST set "questionType" to "${explicitType}" and extract/structure the fields specifically for "${explicitType}" instead of choosing another type.`
    : "";

  const rawLines = trimmedRaw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  const hasMultipleShortFollowingLines =
    rawLines.length >= 3 &&
    rawLines.length <= 8 &&
    rawLines.slice(1).filter((l) => l.length <= 120 && !/^((?:a(?:nswer)?|ans|explanation|rationale|why)\s*[:\-=])/i.test(l)).length >= 2;
  const structureHint = hasMultipleShortFollowingLines
    ? `\nDetected structure hint: ${rawLines.length} non-empty lines (line 1 followed by ${rawLines.length - 1} short candidate option lines — check carefully if lines 2+ are unlabeled quiz choices!).`
    : `\nDetected structure hint: ${rawLines.length} non-empty line(s).`;

  const userPrompt = `Goal: "${String(goalTitle || "Study Goal").slice(0, 100)}" (${String(goalCategory || "General").slice(0, 60)})${userTypeDirective}${structureHint}

Text:
"""
${trimmedRaw}
"""`;

  try {
    const result = await generateContentWithModelFallback({
      models: ["gemini-3.5-flash-lite", "gemini-4-hydrogen"],
      contents: userPrompt,
      timeoutMs: 12000,
      config: {
        systemInstruction: systemPrompt,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            options: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: "Extract ALL answer choices (labeled OR plain unlabeled lines, or ['True','False'] for T/F) FIRST. Empty array [] ONLY if there are truly no choices."
            },
            questionType: {
              type: Type.STRING,
              enum: ["multiple_choice", "multiple_select", "true_false", "qa", "definition", "concept"],
              description: 'Exact note type matching the classification decision tree. If options has >= 2 quiz choices, MUST be multiple_choice, multiple_select, or true_false.'
            },
            question: { type: Type.STRING },
            answer: { type: Type.STRING },
            correctOptionIndex: { type: Type.INTEGER },
            correctOptionIndices: {
              type: Type.ARRAY,
              items: { type: Type.INTEGER }
            },
            trueFalseAnswer: {
              type: Type.STRING,
              enum: ["true", "false"],
              description: 'Must be "true" or "false".'
            },
            term: { type: Type.STRING },
            definition: { type: Type.STRING },
            title: { type: Type.STRING },
            content: { type: Type.STRING },
            explanation: { type: Type.STRING },
            answerSource: {
              type: Type.STRING,
              enum: ["explicit_in_text", "ai_inferred"],
              description: 'Must be "explicit_in_text" or "ai_inferred".'
            },
            confidence: {
              type: Type.STRING,
              enum: ["high", "medium", "low"],
              description: 'Must be "high", "medium", or "low".'
            }
          },
          required: ["options", "questionType", "explanation", "answerSource", "confidence"]
        }
      }
    });

    const responseText = result?.text?.trim();
    if (!responseText) {
      return res.status(502).json({ error: "Gemini returned an empty response while parsing." });
    }

    const rawParsed = JSON.parse(responseText);

    const normalizeModelType = (rawType: unknown): AllowedParseType | null => {
      const s = String(rawType || "").trim().toLowerCase();
      if (s === "multiple_choice" || s === "mcq" || s === "quiz" || s === "single_choice") return "multiple_choice";
      if (s === "multiple_select" || s === "multi_select" || s === "multi" || s === "checkbox") return "multiple_select";
      if (s === "true_false" || s === "t/f" || s === "tf" || s === "boolean") return "true_false";
      if (s === "qa" || s === "q&a" || s === "q_a" || s === "question_answer" || s === "question") return "qa";
      if (s === "definition" || s === "def" || s === "term" || s === "vocab" || s === "flashcard") return "definition";
      if (s === "concept" || s === "note" || s === "summary" || s === "notes") return "concept";
      return null;
    };

    const answerSource: "explicit_in_text" | "ai_inferred" =
      rawParsed?.answerSource === "explicit_in_text" ? "explicit_in_text" : "ai_inferred";
    const confidence: "high" | "medium" | "low" =
      rawParsed?.confidence === "low" || rawParsed?.confidence === "medium"
        ? rawParsed.confidence
        : "high";

    const stripOptionPrefix = (opt: string) =>
      opt
        .trim()
        .replace(/^(\[[ xX✓✔]?\]\s*)/, "")
        .replace(/^([A-Fa-f][\).:\-]\s+|\d+[\).:\-]\s+|[•\-*✓✔]\s+)/, "")
        .replace(/\s*(\(correct\)|\[correct\]|✓|✔)$/i, "")
        .trim();

    let options: string[] = Array.isArray(rawParsed?.options)
      ? rawParsed.options.map((o: any) => stripOptionPrefix(String(o || ""))).filter(Boolean).slice(0, 6)
      : [];
    const cleanedQuestion = String(rawParsed?.question || "").trim();
    const cleanedAnswer = String(rawParsed?.answer || "").trim();

    let detectedType: AllowedParseType =
      explicitType ??
      normalizeModelType(rawParsed?.questionType) ??
      (options.length >= 2
        ? "multiple_choice"
        : rawParsed?.term && rawParsed?.definition
        ? "definition"
        : cleanedQuestion
        ? "qa"
        : "concept");

    // In Auto mode, if Gemini extracted 2+ real quiz choices, never leave the item labeled as qa/definition/concept
    if (!explicitType && options.length >= 2 && (detectedType === "qa" || detectedType === "definition" || detectedType === "concept")) {
      const lowerOpts = options.map((o) => o.toLowerCase());
      const isTfOptions = lowerOpts.length === 2 && lowerOpts.includes("true") && lowerOpts.includes("false");
      const rawIdxList = Array.isArray(rawParsed?.correctOptionIndices) ? rawParsed.correctOptionIndices : [];
      const isMultiHint =
        rawIdxList.length > 1 ||
        /select\s+(?:all|two|three|multiple|\d+)|choose\s+(?:all|two|three|multiple|\d+)/i.test(cleanedQuestion);
      detectedType = isTfOptions ? "true_false" : isMultiHint ? "multiple_select" : "multiple_choice";
    }

    // If user explicitly chose MCQ/Multi-Select but text lacks >= 2 options, tell them clearly
    if ((detectedType === "multiple_choice" || detectedType === "multiple_select") && options.length < 2) {
      if (explicitType === "multiple_choice" || explicitType === "multiple_select") {
        const label = explicitType === "multiple_select" ? "Multiple Select" : "Multiple Choice";
        return res.status(422).json({
          error: `Could not find at least 2 answer choices for ${label}. Paste the choices along with the question, or switch Note type to Q&A or Concept.`
        });
      }
      // Graceful fallback only in Auto mode
      if (rawParsed?.term && rawParsed?.definition && !cleanedQuestion) {
        detectedType = "definition";
      } else if (cleanedQuestion && (options.length === 1 || cleanedAnswer || /\?$/.test(cleanedQuestion) || /^(what|which|who|where|when|why|how|name|list|explain|describe)\b/i.test(cleanedQuestion))) {
        detectedType = "qa";
      } else if (rawParsed?.term || rawParsed?.definition) {
        detectedType = "definition";
      } else {
        detectedType = "concept";
      }
    }

    if (detectedType === "definition") {
      const term = String(rawParsed?.term || rawParsed?.title || cleanedQuestion || trimmedRaw.split(/[:\n]/)[0] || "").trim();
      const definition = String(rawParsed?.definition || rawParsed?.content || cleanedAnswer || rawParsed?.explanation || trimmedRaw).trim();
      if (!term || !definition) {
        return res.status(422).json({ error: "Could not extract a term and definition from the pasted text." });
      }
      return res.json({
        parsed: {
          questionType: "definition",
          question: term,
          answer: definition,
          options: [],
          correctOptionIndex: 0,
          correctOptionIndices: [],
          trueFalseAnswer: "true",
          term,
          definition,
          title: term,
          content: definition,
          explanation: String(rawParsed?.explanation || "").trim(),
          answerSource,
          confidence
        }
      });
    }

    if (detectedType === "concept") {
      const firstLine = trimmedRaw.split("\n").map(l => l.trim()).find(Boolean) || "Study Concept";
      const fallbackHeading = firstLine.length > 72 ? `${firstLine.slice(0, 69).trimEnd()}...` : firstLine;
      const title = String(rawParsed?.title || rawParsed?.term || cleanedQuestion || fallbackHeading).trim();
      const content = String(rawParsed?.content || rawParsed?.definition || cleanedAnswer || rawParsed?.explanation || trimmedRaw).trim();
      if (!title || !content) {
        return res.status(422).json({ error: "Could not structure a concept title and breakdown from the pasted text." });
      }
      return res.json({
        parsed: {
          questionType: "concept",
          question: title,
          answer: content,
          options: [],
          correctOptionIndex: 0,
          correctOptionIndices: [],
          trueFalseAnswer: "true",
          term: title,
          definition: "",
          title,
          content,
          explanation: String(rawParsed?.explanation || "").trim(),
          answerSource,
          confidence
        }
      });
    }

    if (detectedType === "qa") {
      const qText = cleanedQuestion || String(rawParsed?.title || trimmedRaw).trim();
      const aText = cleanedAnswer || options[0] || String(rawParsed?.definition || rawParsed?.content || rawParsed?.explanation || "").trim();
      if (!qText || !aText) {
        return res.status(422).json({ error: "Could not detect a question and answer from the pasted text." });
      }
      return res.json({
        parsed: {
          questionType: "qa",
          question: qText,
          answer: aText,
          options: [],
          correctOptionIndex: 0,
          correctOptionIndices: [],
          trueFalseAnswer: "true",
          term: "",
          definition: "",
          title: qText,
          content: aText,
          explanation: String(rawParsed?.explanation || "").trim(),
          answerSource,
          confidence
        }
      });
    }

    if (!cleanedQuestion) {
      return res.status(422).json({ error: "Could not detect a clear question in the pasted text." });
    }

    let trueFalseAnswer: "true" | "false" =
      String(rawParsed?.trueFalseAnswer || "").trim().toLowerCase() === "false" ? "false" : "true";
    let correctOptionIndex = 0;
    let correctOptionIndices: number[] = [0];

    if (detectedType === "true_false") {
      options = ["True", "False"];
      if (
        rawParsed?.trueFalseAnswer !== "true" &&
        rawParsed?.trueFalseAnswer !== "false" &&
        Number(rawParsed?.correctOptionIndex) === 1
      ) {
        trueFalseAnswer = "false";
      }
      correctOptionIndex = trueFalseAnswer === "true" ? 0 : 1;
      correctOptionIndices = [correctOptionIndex];
    } else {
      if (detectedType === "multiple_select") {
        const rawIndices: number[] = Array.isArray(rawParsed?.correctOptionIndices)
          ? rawParsed.correctOptionIndices
              .map((n: any) => Number(n))
              .filter((n: number) => Number.isInteger(n) && n >= 0 && n < options.length)
          : [];
        const uniqueSorted: number[] = Array.from(new Set<number>(rawIndices)).sort((a, b) => a - b);
        if (uniqueSorted.length > 0) {
          correctOptionIndices = uniqueSorted;
        } else {
          const fallbackIdx =
            Number.isInteger(Number(rawParsed?.correctOptionIndex)) &&
            Number(rawParsed.correctOptionIndex) >= 0 &&
            Number(rawParsed.correctOptionIndex) < options.length
              ? Number(rawParsed.correctOptionIndex)
              : 0;
          correctOptionIndices = [fallbackIdx];
        }
        correctOptionIndex = correctOptionIndices[0];
      } else {
        const idx = Number(rawParsed?.correctOptionIndex);
        correctOptionIndex =
          Number.isInteger(idx) && idx >= 0 && idx < options.length ? idx : 0;
        correctOptionIndices = [correctOptionIndex];
      }
    }

    return res.json({
      parsed: {
        questionType: detectedType,
        question: cleanedQuestion,
        answer: cleanedAnswer || options[correctOptionIndex] || "",
        options,
        correctOptionIndex,
        correctOptionIndices,
        trueFalseAnswer,
        term: "",
        definition: "",
        title: cleanedQuestion,
        content: "",
        explanation: String(rawParsed?.explanation || "").trim(),
        answerSource,
        confidence
      }
    });
  } catch (err: any) {
    if (isGeminiQuotaOrRateLimitError(err)) {
      return res.status(429).json({
        error: "Gemini API quota or rate limit exceeded (429 RESOURCE_EXHAUSTED). Please wait a moment and try again.",
        code: "RESOURCE_EXHAUSTED"
      });
    }
    if (isGeminiDemandOrTransientError(err)) {
      return res.status(503).json({
        error: "Gemini AI models are temporarily experiencing high demand (503). Please wait a few seconds and try again.",
        code: "UNAVAILABLE"
      });
    }
    if (isGeminiKeyError(err)) {
      return res.status(401).json({
        error: "Gemini API key is invalid or unauthorized. Check Settings > Secrets."
      });
    }
    const rawMsg = String(err?.message || "");
    return res.status(500).json({
      error: rawMsg && !rawMsg.trim().startsWith("{") ? rawMsg : "Could not parse pasted question right now."
    });
  }
});

// 8b. ASK AI ABOUT A SPECIFIC STUDY NOTE (WITH MULTI-TURN FOLLOW-UPS)
app.post("/api/coach/ask-about-note", async (req, res) => {
  const {
    question = "",
    goalTitle = "Study Goal",
    goalCategory = "General",
    note = {},
    history = []
  } = req.body || {};

  const trimmedQuestion = typeof question === "string" ? question.trim() : "";
  if (trimmedQuestion.length < 2) {
    return res.status(400).json({ error: "Please enter a question about this note." });
  }
  if (trimmedQuestion.length > 4000) {
    return res.status(400).json({ error: "Question is too long (maximum 4,000 characters)." });
  }
  if (!process.env.GEMINI_API_KEY) {
    return res.status(500).json({ error: "GEMINI_API_KEY is not configured on the server." });
  }

  const safeStr = (val: any, max: number) =>
    typeof val === "string" ? val.trim().slice(0, max) : "";

  const noteTitle = safeStr(note?.title, 300);
  const noteCategory = safeStr(note?.category, 60) || "concept";
  const noteQuestion = safeStr(note?.question, 2000);
  const noteAnswer = safeStr(note?.answer, 2000);
  const noteExplanation = safeStr(note?.explanation, 3000);
  const noteTerm = safeStr(note?.term, 400);
  const noteDefinition = safeStr(note?.definition, 3000);
  const noteContent = safeStr(note?.content, 8000);
  const noteUrl = safeStr(note?.url, 600);
  const noteUrlNotes = safeStr(note?.urlNotes, 4000);
  const noteChapter = safeStr(note?.chapterTitle, 200);
  const noteOptions = Array.isArray(note?.options)
    ? note.options
        .slice(0, 8)
        .map((o: any, idx: number) => `${String.fromCharCode(65 + idx)}) ${safeStr(o, 400)}`)
        .join("\n")
    : "";

  const contextParts: string[] = [
    `Goal: ${safeStr(goalTitle, 120) || "Study Goal"} (${safeStr(goalCategory, 60) || "General"})`,
    noteChapter ? `Chapter / Module: ${noteChapter}` : "",
    `Note Type: ${noteCategory}`,
    noteTitle ? `Title: ${noteTitle}` : "",
    noteTerm ? `Term: ${noteTerm}` : "",
    noteDefinition ? `Definition: ${noteDefinition}` : "",
    noteQuestion ? `Question: ${noteQuestion}` : "",
    noteOptions ? `Choices:\n${noteOptions}` : "",
    noteAnswer ? `Correct / Saved Answer: ${noteAnswer}` : "",
    noteExplanation ? `Explanation: ${noteExplanation}` : "",
    noteContent ? `Note Content:\n${noteContent}` : "",
    noteUrl ? `Reference URL: ${noteUrl}` : "",
    noteUrlNotes ? `Link Notes:\n${noteUrlNotes}` : ""
  ].filter(Boolean);

  const systemPrompt = `You are a clear, supportive study tutor helping a learner understand one specific study note or quiz question.

Rules:
- Ground your response directly in the study note context below (and correct gently if the saved note contains an error).
- Give concise, crystal-clear answers formatted cleanly with short paragraphs or bullet points when helpful.
- For follow-up questions, build naturally on the previous turns in the conversation without repeating everything verbatim.
- Keep responses focused and practical (usually 2–8 short sentences or a few concise bullets unless the learner asks for deep detail).

STUDY NOTE CONTEXT:
${contextParts.join("\n\n")}`;

  // Convert prior chat history into Gemini multi-turn contents (cap to last 12 messages)
  const sanitizedHistory: Array<{ role: "user" | "model"; parts: Array<{ text: string }> }> = [];
  if (Array.isArray(history)) {
    for (const msg of history.slice(-12)) {
      const role = msg?.role === "assistant" || msg?.role === "model" ? "model" : "user";
      const text = safeStr(msg?.text ?? msg?.content, 4000);
      if (!text) continue;
      // Avoid consecutive duplicate roles by merging
      if (sanitizedHistory.length > 0 && sanitizedHistory[sanitizedHistory.length - 1].role === role) {
        sanitizedHistory[sanitizedHistory.length - 1].parts[0].text += `\n\n${text}`;
      } else {
        sanitizedHistory.push({ role, parts: [{ text }] });
      }
    }
  }
  // Ensure history starts with a user turn and ends ready for the new user message
  while (sanitizedHistory.length > 0 && sanitizedHistory[0].role !== "user") {
    sanitizedHistory.shift();
  }
  if (
    sanitizedHistory.length > 0 &&
    sanitizedHistory[sanitizedHistory.length - 1].role === "user"
  ) {
    sanitizedHistory[sanitizedHistory.length - 1].parts[0].text += `\n\n${trimmedQuestion}`;
  } else {
    sanitizedHistory.push({ role: "user", parts: [{ text: trimmedQuestion }] });
  }

  try {
    const result = await generateContentWithModelFallback({
      models: ["gemini-3.5-flash-lite", "gemini-4-hydrogen"],
      contents: sanitizedHistory,
      timeoutMs: 20000,
      config: {
        systemInstruction: systemPrompt,
        thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL }
      }
    });

    const answer = result?.text?.trim();
    if (!answer) {
      return res.status(502).json({ error: "AI returned an empty response. Please try again." });
    }
    return res.json({ answer });
  } catch (err: any) {
    if (isGeminiQuotaOrRateLimitError(err)) {
      return res.status(429).json({
        error: "Gemini API quota or rate limit exceeded (429 RESOURCE_EXHAUSTED). Please wait a moment and try again.",
        code: "RESOURCE_EXHAUSTED"
      });
    }
    if (isGeminiDemandOrTransientError(err)) {
      return res.status(503).json({
        error: "Gemini AI models are temporarily experiencing high demand (503). Please wait a few seconds and try again.",
        code: "UNAVAILABLE"
      });
    }
    if (isGeminiKeyError(err)) {
      return res.status(401).json({
        error: "Gemini API key is invalid or unauthorized. Check Settings > Secrets."
      });
    }
    const rawMsg = String(err?.message || "");
    return res.status(500).json({
      error: rawMsg && !rawMsg.trim().startsWith("{") ? rawMsg : "Could not get an AI response right now."
    });
  }
});

// 5h. READING PASSAGE - GENERATE PRACTICE TEST QUESTIONS FROM TEXT & ATTACHED PAGE IMAGES
app.post("/api/coach/generate-from-passage", async (req, res) => {
  const {
    title = "Reading Passage",
    goalTitle = "Study Goal",
    goalCategory = "General",
    chapterTitle = "",
    content = "",
    images = [],
    questionCount = 6
  } = req.body || {};

  if (!process.env.GEMINI_API_KEY) {
    return res.status(500).json({ error: "GEMINI_API_KEY is not configured on the server." });
  }

  const rawText = typeof content === "string" ? content.trim() : "";
  const isPlaceholderOnly =
    rawText === "Attached reading page image" || rawText === "Attached screenshot";
  const cleanedText = isPlaceholderOnly ? "" : rawText.slice(0, 45000);

  const imageParts: Array<{ inlineData: { mimeType: string; data: string } }> = [];
  if (Array.isArray(images)) {
    for (const item of images.slice(0, 6)) {
      if (typeof item !== "string") continue;
      const match = /^data:(image\/(?:png|jpeg|jpg|webp|gif|bmp));base64,([A-Za-z0-9+/=\s]+)$/i.exec(
        item.trim()
      );
      if (!match) continue;
      const mimeType = match[1].toLowerCase() === "image/jpg" ? "image/jpeg" : match[1].toLowerCase();
      const base64Data = match[2].replace(/\s+/g, "");
      if (base64Data.length > 0 && base64Data.length < 12 * 1024 * 1024) {
        imageParts.push({
          inlineData: {
            mimeType,
            data: base64Data
          }
        });
      }
    }
  }

  if (cleanedText.length < 15 && imageParts.length === 0) {
    return res.status(400).json({
      error: "This Reading Passage has no passage text or page images to generate questions from."
    });
  }

  const clampedCount = Math.min(10, Math.max(3, Number(questionCount) || 6));
  const safePassageTitle = String(title || "Reading Passage").trim().slice(0, 140) || "Reading Passage";
  const safeGoalTitle = String(goalTitle || "Study Goal").trim().slice(0, 120) || "Study Goal";
  const safeGoalCategory = String(goalCategory || "General").trim().slice(0, 80) || "General";
  const safeChapterTitle = typeof chapterTitle === "string" ? chapterTitle.trim().slice(0, 120) : "";

  const systemPrompt = `You are an expert educational assessment author creating high-yield practice test questions strictly grounded in a student's saved Reading Passage.
Rules:
1. Base EVERY question strictly on concepts, facts, definitions, procedures, diagrams, tables, or examples present in the provided Reading Passage text and/or attached page images.
2. Create exactly ${clampedCount} distinct multiple-choice questions that test real comprehension and application rather than trivial word matching.
3. If multiple page images and text are provided, read ALL page images carefully as well as the text so questions cover both text and visual page material.
4. Each question MUST have:
   - "question": a clear, self-contained question or scenario
   - "options": exactly 4 plausible choices (1 clearly correct answer, 3 realistic distractors)
   - "correctIndex": integer 0, 1, 2, or 3
   - "explanation": concise 1-3 sentence explanation citing why the correct answer is right based on the reading
   - "difficulty": "easy", "medium", or "hard"
5. Keep "title" concise (e.g. "${safePassageTitle} — Reading Quiz").`;

  const userPrompt = [
    `Study Goal: "${safeGoalTitle}" (${safeGoalCategory})`,
    safeChapterTitle ? `Chapter/Topic: "${safeChapterTitle}"` : "",
    `Reading Passage Title: "${safePassageTitle}"`,
    imageParts.length > 0
      ? `Attached Page Images: ${imageParts.length} image(s) provided below.`
      : "",
    cleanedText
      ? `\nReading Passage Text:\n"""\n${cleanedText}\n"""`
      : "\n(No typed text provided — read the attached page image(s) directly to write the quiz questions.)",
    `\nCreate ${clampedCount} multiple-choice practice questions from this Reading Passage.`
  ]
    .filter(Boolean)
    .join("\n");

  const parts: any[] = [...imageParts, { text: userPrompt }];

  try {
    const result = await generateContentWithModelFallback({
      models: ["gemini-4-hydrogen", "gemini-3.5-flash-lite"],
      contents: [{ role: "user", parts }],
      timeoutMs: 30000,
      config: {
        systemInstruction: systemPrompt,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            questions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  question: { type: Type.STRING },
                  options: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING }
                  },
                  correctIndex: { type: Type.INTEGER },
                  explanation: { type: Type.STRING },
                  difficulty: { type: Type.STRING }
                },
                required: ["question", "options", "correctIndex", "explanation", "difficulty"]
              }
            }
          },
          required: ["title", "questions"]
        }
      }
    });

    const responseText = result?.text?.trim();
    if (!responseText) {
      return res.status(502).json({ error: "Gemini returned an empty response while generating reading questions." });
    }

    const parsed = JSON.parse(responseText);
    const rawQuestions = Array.isArray(parsed?.questions) ? parsed.questions : [];
    const nowStamp = Date.now();
    const questions = rawQuestions
      .slice(0, clampedCount)
      .map((q: any, idx: number) => {
        const opts = Array.isArray(q?.options)
          ? q.options.map((o: any) => String(o || "").trim()).filter(Boolean).slice(0, 6)
          : [];
        if (opts.length < 2 || typeof q?.question !== "string" || !q.question.trim()) {
          return null;
        }
        const rawIdx = Number(q.correctIndex);
        const correctIndex =
          Number.isInteger(rawIdx) && rawIdx >= 0 && rawIdx < opts.length ? rawIdx : 0;
        const diff =
          q.difficulty === "easy" || q.difficulty === "hard" ? q.difficulty : "medium";
        return {
          id: `rq_${nowStamp}_${idx}`,
          question: q.question.trim(),
          options: opts,
          correctIndex,
          explanation:
            typeof q.explanation === "string" && q.explanation.trim()
              ? q.explanation.trim()
              : "Derived from your saved Reading Passage.",
          difficulty: diff,
          sourceType: "note" as const,
          sourceLabel: "From Reading Passage"
        };
      })
      .filter(Boolean);

    if (questions.length === 0) {
      return res.status(502).json({ error: "Could not generate valid questions from this Reading Passage." });
    }

    const test = {
      id: `test_${nowStamp}`,
      title:
        typeof parsed?.title === "string" && parsed.title.trim()
          ? parsed.title.trim()
          : `${safePassageTitle} — Reading Quiz`,
      chapterTitle: safeChapterTitle || undefined,
      generationMode: "notes_only" as const,
      createdAt: new Date().toISOString(),
      questions,
      attemptsCount: 0
    };

    return res.json({ test });
  } catch (err: any) {
    if (isGeminiQuotaOrRateLimitError(err)) {
      return res.status(429).json({
        error: "Gemini API quota or rate limit exceeded (429 RESOURCE_EXHAUSTED). Please wait a moment and try again.",
        code: "RESOURCE_EXHAUSTED"
      });
    }
    if (isGeminiDemandOrTransientError(err)) {
      return res.status(503).json({
        error: "Gemini AI models are temporarily experiencing high demand (503). Please wait a few seconds and try again.",
        code: "UNAVAILABLE"
      });
    }
    if (isGeminiKeyError(err)) {
      return res.status(401).json({
        error: "Gemini API key is invalid or unauthorized. Check Settings > Secrets."
      });
    }
    const rawMsg = String(err?.message || "");
    return res.status(500).json({
      error:
        rawMsg && !rawMsg.trim().startsWith("{")
          ? rawMsg
          : "Could not generate quiz questions from this Reading Passage right now."
    });
  }
});

// 5h-2. AI NOTE ORGANIZER - TURN MESSY COPIED TEXT INTO CLEAN, SCANNABLE STUDY NOTES
app.post("/api/coach/organize-note", async (req, res) => {
  const {
    text = "",
    title = "",
    goalTitle = "",
    goalCategory = "",
    noteType = ""
  } = req.body || {};

  if (!process.env.GEMINI_API_KEY) {
    return res.status(500).json({ error: "GEMINI_API_KEY is not configured on the server." });
  }

  const rawText = typeof text === "string" ? text.trim() : "";
  if (rawText.length < 15) {
    return res.status(400).json({
      error: "Paste at least a sentence or two of text before organizing with AI."
    });
  }

  const cleanedText = rawText.slice(0, 45000);
  const safeExistingTitle = typeof title === "string" ? title.trim().slice(0, 140) : "";
  const safeGoalTitle = typeof goalTitle === "string" ? goalTitle.trim().slice(0, 120) : "";
  const safeGoalCategory = typeof goalCategory === "string" ? goalCategory.trim().slice(0, 80) : "";
  const safeNoteType = typeof noteType === "string" ? noteType.trim().slice(0, 40) : "";

  const systemPrompt = `You are an expert study-note organizer. Your job is to transform copied, messy, or dense textbook/PDF/lecture text into clean, super-readable Markdown study notes.

STRICT RULES:
1. PRESERVE EVERY FACT AND DETAIL from the source text. Do NOT drop, summarize away, alter, or invent technical details, port numbers, protocols, CLI commands, flags, formulas, steps, numbers, caveats, or examples.
2. Reorganize into clean, scannable Markdown using ONLY formatting supported by a simple study editor:
   - Short section headings using "## Heading"
   - Concise bullets using "- " and nested sub-bullets using "  - "
   - **Bold** key concept names, terms, commands, and numbers
   - Inline code backticks for commands, flags, paths, protocols/ports like \`443/TCP\`, or code tokens when helpful
   - Clean blank lines between sections
3. Structure the note in this helpful order (skip any section that has no matching content in the source):
   - Logical "## <Concept>" sections breaking down every detail clearly
   - A "## Key Terms & Abbreviations" section if important terms, acronyms, ports, or commands appear
   - A short "## Quick Summary" section (2–4 concise bullets recapping the main takeaways)
4. Do NOT wrap the output in outer markdown fences (\`\`\`markdown).
5. Provide a concise, clear "title" (max 80 chars)${safeExistingTitle ? ` — keep or gently polish "${safeExistingTitle}"` : ""}.
6. Provide "keyTerms" as a short array (up to 12) of the most important concepts, terms, or acronyms found in the text.`;

  const userPrompt = [
    safeGoalTitle ? `Study Goal: "${safeGoalTitle}"${safeGoalCategory ? ` (${safeGoalCategory})` : ""}` : "",
    safeNoteType ? `Note Type: ${safeNoteType}` : "",
    safeExistingTitle ? `Current Title: "${safeExistingTitle}"` : "",
    "\nRaw text to organize (preserve ALL facts & details):\n\"\"\"\n" + cleanedText + "\n\"\"\""
  ]
    .filter(Boolean)
    .join("\n");

  try {
    const result = await generateContentWithModelFallback({
      models: ["gemini-4-hydrogen", "gemini-3.5-flash-lite"],
      contents: [{ role: "user", parts: [{ text: userPrompt }] }],
      timeoutMs: 30000,
      config: {
        systemInstruction: systemPrompt,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            organizedContent: { type: Type.STRING },
            keyTerms: {
              type: Type.ARRAY,
              items: { type: Type.STRING }
            }
          },
          required: ["title", "organizedContent", "keyTerms"]
        }
      }
    });

    const responseText = result?.text?.trim();
    if (!responseText) {
      return res.status(502).json({ error: "Gemini returned an empty response while organizing this note." });
    }

    const parsed = JSON.parse(responseText);
    const organizedContent =
      typeof parsed?.organizedContent === "string" ? parsed.organizedContent.trim() : "";
    if (!organizedContent) {
      return res.status(502).json({ error: "Could not organize this text right now. Please try again." });
    }

    const organizedTitle =
      typeof parsed?.title === "string" && parsed.title.trim()
        ? parsed.title.trim().slice(0, 140)
        : safeExistingTitle || cleanedText.split(/\r?\n/)[0].trim().slice(0, 80);

    const keyTerms = Array.isArray(parsed?.keyTerms)
      ? parsed.keyTerms
          .map((t: any) => String(t || "").trim())
          .filter(Boolean)
          .slice(0, 12)
      : [];

    return res.json({
      title: organizedTitle,
      organizedContent,
      keyTerms
    });
  } catch (err: any) {
    if (isGeminiQuotaOrRateLimitError(err)) {
      return res.status(429).json({
        error: "Gemini API quota or rate limit exceeded (429 RESOURCE_EXHAUSTED). Please wait a moment and try again.",
        code: "RESOURCE_EXHAUSTED"
      });
    }
    if (isGeminiDemandOrTransientError(err)) {
      return res.status(503).json({
        error: "Gemini AI models are temporarily experiencing high demand (503). Please wait a few seconds and try again.",
        code: "UNAVAILABLE"
      });
    }
    if (isGeminiKeyError(err)) {
      return res.status(401).json({
        error: "Gemini API key is invalid or unauthorized. Check Settings > Secrets."
      });
    }
    const rawMsg = String(err?.message || "");
    return res.status(500).json({
      error:
        rawMsg && !rawMsg.trim().startsWith("{")
          ? rawMsg
          : "Could not organize this note right now."
    });
  }
});

// 5i. DYNAMIC GOAL CREATION GATEKEEPER (MULTI-TURN COACH NEGOTIATION + STUDY-FLOW TIMING)
app.post("/api/coach/evaluate-dynamic-goal", async (req, res) => {
  const {
    messages = [],
    existingGoals = [],
    studyFlowProfile = {},
    availabilitySummary = "",
    burnoutLimits = { weekdayMaxHours: 3.5, weekendMaxHours: 5.0 },
    hintedPriority = ""
  } = req.body || {};

  if (!Array.isArray(messages) || messages.length === 0) {
    return res.status(400).json({ error: "Provide at least one message describing your proposed goal." });
  }
  if (!process.env.GEMINI_API_KEY) {
    return res.status(500).json({ error: "GEMINI_API_KEY is not configured on the server." });
  }

  const sanitizedMessages = messages
    .slice(-14)
    .map((m: any) => ({
      role: m?.role === "coach" || m?.sender === "coach" ? "Coach" : "Student",
      text: String(m?.text || m?.content || "").trim().slice(0, 1500)
    }))
    .filter((m: any) => m.text.length > 0);

  if (sanitizedMessages.length === 0) {
    return res.status(400).json({ error: "Message content cannot be empty." });
  }

  const compactGoals = Array.isArray(existingGoals)
    ? existingGoals.slice(0, 20).map((g: any) => ({
        name: String(g?.name || "").slice(0, 80),
        type: String(g?.type || "study"),
        priority: String(g?.priority || "normal"),
        weeklyTarget: Number(g?.weeklyTarget || 0),
        durationMinutes: Number(g?.durationMinutes || 45),
        weeklyHours: Math.round(((Number(g?.weeklyTarget || 0) * Number(g?.durationMinutes || 45)) / 60) * 10) / 10,
        isPaused: Boolean(g?.isPaused),
        schedulingMode: g?.schedulingMode === "dynamic" ? "dynamic" : "static",
        targetExamDate: g?.targetExamDate || g?.targetCompletionDate || null
      }))
    : [];

  const totalWeeklyHours = compactGoals
    .filter((g) => !g.isPaused)
    .reduce((acc, g) => acc + g.weeklyHours, 0);

  const wkdayMax = Number(burnoutLimits?.weekdayMaxHours) || 3.5;
  const wkendMax = Number(burnoutLimits?.weekendMaxHours) || 5.0;
  const maxWeeklyHours = Math.round((wkdayMax * 5 + wkendMax * 2) * 10) / 10;

  const systemPrompt = `You are the user's AI Routine & Study Coach acting as the STRICT gatekeeper for Dynamic Goals.
Dynamic Goals do NOT let the user hardcode a fixed weekly frequency or rigid single time slot — YOU decide whether the goal should be accepted right now, what priority it holds, how many sessions per week (1..7) it starts with, and the optimal WEEKDAY vs WEEKEND timing windows based on the user's actual study flow.

Decision Hierarchy (MANDATORY):
1. PRIORITY IS #1 ABOVE EVERYTHING: "critical" > "important" > "normal".
   - Paid courses, certifications, exams with deadlines, or urgent career/academic commitments should be "critical" and protected first.
   - If the student already has heavy "critical" commitments near weekly capacity (${totalWeeklyHours.toFixed(1)}h / ${maxWeeklyHours.toFixed(1)}h max), REJECT low-value ("normal") extra goals or ask them to narrow scope / adjust priority unless they make a clear trade-off.
2. CLARITY & REALISM:
   - If the student's first pitch is vague (missing subject/focus, realistic time budget, or stakes/deadline), respond with verdict="pending" and ask 1-2 crisp clarifying questions in "coachReply".
   - If the goal causes obvious schedule overload, conflicts with paid/critical coursework, or has unrealistic scope, return verdict="rejected" with specific, actionable "rejectionReasons" so they can revise in chat until you can accept it.
   - ONLY return verdict="accepted" once the goal has a clear focus, priority, sustainable weekly target, and clean fit alongside existing critical/important goals.
3. AUTONOMOUS STUDY-FLOW TIMING (WEEKDAY vs WEEKEND):
   - Analyze the provided Study Flow Profile and Availability.
   - Notice how the student studies differently on weekdays (Mon-Fri) vs weekends (Sat-Sun).
   - Set "dynamicTimingStrategy" freely with realistic decimal hours (0..24, e.g. 18.5 for 18:30) for BOTH:
     - weekdayStartHour, weekdayEndHour, weekdayPreferredHour
     - weekendStartHour, weekendEndHour, weekendPreferredHour
   - Ensure weekdayStartHour <= weekdayPreferredHour < weekdayEndHour and weekendStartHour <= weekendPreferredHour < weekendEndHour, respecting their active availability.
4. "acceptedGoalProposal" MUST ONLY be meaningful when verdict === "accepted". If verdict is "pending" or "rejected", keep description/rationale empty and set rejectionReasons.`;

  const userPrompt = `STUDENT'S EXISTING GOALS (${compactGoals.length}, ${totalWeeklyHours.toFixed(1)}h/wk active out of ${maxWeeklyHours.toFixed(1)}h/wk burnout capacity):
${JSON.stringify(compactGoals, null, 2)}

OBSERVED STUDY FLOW PROFILE (Weekday vs Weekend):
${JSON.stringify(studyFlowProfile, null, 2)}

AVAILABILITY SUMMARY:
${String(availabilitySummary || "Mon-Fri & Weekends standard active windows").slice(0, 600)}
${hintedPriority ? `\nSTUDENT PRIORITY CONTEXT HINT: ${String(hintedPriority).slice(0, 40)}` : ""}

CONVERSATION TRANSCRIPT:
${sanitizedMessages.map((m: any) => `${m.role}: ${m.text}`).join("\n\n")}

Respond with strict JSON evaluating whether to accept, reject, or ask clarifying questions ("pending").`;

  try {
    const result = await generateContentWithModelFallback({
      models: ["gemini-4-hydrogen", "gemini-3.5-flash-lite"],
      contents: userPrompt,
      timeoutMs: 25000,
      config: {
        systemInstruction: systemPrompt,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            verdict: {
              type: Type.STRING,
              description: 'Must be "pending", "accepted", or "rejected".'
            },
            coachReply: { type: Type.STRING },
            rejectionReasons: {
              type: Type.ARRAY,
              items: { type: Type.STRING }
            },
            acceptedGoalProposal: {
              type: Type.OBJECT,
              nullable: true,
              properties: {
                name: { type: Type.STRING },
                type: {
                  type: Type.STRING,
                  description: 'One of "workout", "study", "job_search", "side_project", "routine", "personal".'
                },
                category: { type: Type.STRING },
                priority: {
                  type: Type.STRING,
                  description: 'Must be "critical", "important", or "normal".'
                },
                weeklyTarget: { type: Type.INTEGER },
                durationMinutes: { type: Type.INTEGER },
                energyLevel: {
                  type: Type.STRING,
                  description: 'One of "deep_focus", "moderate", "light_recharge".'
                },
                targetExamTitle: { type: Type.STRING },
                targetExamDate: { type: Type.STRING },
                targetTotalHours: { type: Type.NUMBER },
                description: { type: Type.STRING },
                rationale: { type: Type.STRING },
                dynamicTimingStrategy: {
                  type: Type.OBJECT,
                  properties: {
                    weekdayStartHour: { type: Type.NUMBER },
                    weekdayEndHour: { type: Type.NUMBER },
                    weekdayPreferredHour: { type: Type.NUMBER },
                    weekendStartHour: { type: Type.NUMBER },
                    weekendEndHour: { type: Type.NUMBER },
                    weekendPreferredHour: { type: Type.NUMBER },
                    rationale: { type: Type.STRING }
                  },
                  required: [
                    "weekdayStartHour",
                    "weekdayEndHour",
                    "weekdayPreferredHour",
                    "weekendStartHour",
                    "weekendEndHour",
                    "weekendPreferredHour",
                    "rationale"
                  ]
                }
              },
              required: [
                "name",
                "type",
                "category",
                "priority",
                "weeklyTarget",
                "durationMinutes",
                "energyLevel",
                "rationale",
                "dynamicTimingStrategy"
              ]
            }
          },
          required: ["verdict", "coachReply", "rejectionReasons"]
        }
      }
    });

    const responseText = result?.text?.trim();
    if (!responseText) {
      return res.status(502).json({ error: "Gemini returned an empty response while evaluating goal." });
    }

    const parsed = JSON.parse(responseText);
    const verdict: "pending" | "accepted" | "rejected" =
      parsed?.verdict === "accepted"
        ? "accepted"
        : parsed?.verdict === "rejected"
        ? "rejected"
        : "pending";

    const clampHour = (val: any, fallback: number, min = 5, max = 23.75) => {
      const n = Number(val);
      if (!Number.isFinite(n)) return fallback;
      return Math.round(Math.max(min, Math.min(max, n)) * 4) / 4;
    };

    let acceptedGoalProposal: any = null;
    if (verdict === "accepted" && parsed?.acceptedGoalProposal && typeof parsed.acceptedGoalProposal === "object") {
      const p = parsed.acceptedGoalProposal;
      const validTypes = ["workout", "study", "job_search", "side_project", "routine", "personal"];
      const safeType = validTypes.includes(p.type) ? p.type : "study";
      const safePriority =
        p.priority === "critical" || p.priority === "important" ? p.priority : "normal";
      const safeEnergy =
        p.energyLevel === "deep_focus" || p.energyLevel === "light_recharge"
          ? p.energyLevel
          : "moderate";
      const safeWeekly = Math.max(1, Math.min(7, Math.round(Number(p.weeklyTarget) || 3)));
      const safeDur = Math.max(15, Math.min(240, Math.round((Number(p.durationMinutes) || 45) / 5) * 5));

      const rawTiming = p.dynamicTimingStrategy || {};
      const defaultWdStart = Number(studyFlowProfile?.weekdayStartHour) || 17;
      const defaultWdEnd = Number(studyFlowProfile?.weekdayEndHour) || 21.5;
      const defaultWdPref = Number(studyFlowProfile?.weekdayPreferredHour) || 18.5;
      const defaultWeStart = Number(studyFlowProfile?.weekendStartHour) || 9.5;
      const defaultWeEnd = Number(studyFlowProfile?.weekendEndHour) || 15.5;
      const defaultWePref = Number(studyFlowProfile?.weekendPreferredHour) || 10.5;

      let wdStart = clampHour(rawTiming.weekdayStartHour, defaultWdStart, 5, 22);
      let wdEnd = clampHour(rawTiming.weekdayEndHour, defaultWdEnd, wdStart + 1, 24);
      if (wdEnd <= wdStart) wdEnd = Math.min(24, wdStart + 2);
      let wdPref = clampHour(rawTiming.weekdayPreferredHour, defaultWdPref, wdStart, Math.max(wdStart, wdEnd - 0.5));

      let weStart = clampHour(rawTiming.weekendStartHour, defaultWeStart, 5, 22);
      let weEnd = clampHour(rawTiming.weekendEndHour, defaultWeEnd, weStart + 1, 24);
      if (weEnd <= weStart) weEnd = Math.min(24, weStart + 2);
      let wePref = clampHour(rawTiming.weekendPreferredHour, defaultWePref, weStart, Math.max(weStart, weEnd - 0.5));

      acceptedGoalProposal = {
        name: String(p.name || "Dynamic Study Goal").trim().slice(0, 120),
        type: safeType,
        category: String(p.category || "Learning").trim().slice(0, 80),
        priority: safePriority,
        weeklyTarget: safeWeekly,
        durationMinutes: safeDur,
        energyLevel: safeEnergy,
        targetExamTitle: typeof p.targetExamTitle === "string" && p.targetExamTitle.trim() ? p.targetExamTitle.trim().slice(0, 160) : undefined,
        targetExamDate: typeof p.targetExamDate === "string" && /^\d{4}-\d{2}-\d{2}/.test(p.targetExamDate.trim()) ? p.targetExamDate.trim().slice(0, 10) : undefined,
        targetTotalHours: typeof p.targetTotalHours === "number" && Number.isFinite(p.targetTotalHours) && p.targetTotalHours > 0 ? Math.min(2000, Math.round(p.targetTotalHours)) : undefined,
        description: typeof p.description === "string" && p.description.trim() ? p.description.trim().slice(0, 600) : undefined,
        rationale: String(p.rationale || "Approved based on priority hierarchy and your weekday/weekend study flow.").trim().slice(0, 600),
        dynamicTimingStrategy: {
          weekdayStartHour: wdStart,
          weekdayEndHour: wdEnd,
          weekdayPreferredHour: wdPref,
          weekendStartHour: weStart,
          weekendEndHour: weEnd,
          weekendPreferredHour: wePref,
          rationale: String(rawTiming.rationale || "Matched to weekday vs. weekend study flow.").trim().slice(0, 280)
        }
      };
    }

    return res.json({
      verdict,
      coachReply: String(parsed?.coachReply || "").trim() || "Let's refine the priority, scope, and weekly commitment for this goal.",
      rejectionReasons: Array.isArray(parsed?.rejectionReasons)
        ? parsed.rejectionReasons.map((r: any) => String(r || "").trim()).filter(Boolean).slice(0, 5)
        : [],
      acceptedGoalProposal
    });
  } catch (err: any) {
    if (isGeminiQuotaOrRateLimitError(err)) {
      return res.status(429).json({
        error: "Gemini API quota or rate limit exceeded (429 RESOURCE_EXHAUSTED). Please wait a moment and try again.",
        code: "RESOURCE_EXHAUSTED"
      });
    }
    if (isGeminiDemandOrTransientError(err)) {
      return res.status(503).json({
        error: "Gemini AI models are temporarily experiencing high demand (503). Please wait a few seconds and try again.",
        code: "UNAVAILABLE"
      });
    }
    if (isGeminiKeyError(err)) {
      return res.status(401).json({
        error: "Gemini API key is invalid or unauthorized. Check Settings > Secrets."
      });
    }
    const rawMsg = String(err?.message || "");
    return res.status(500).json({
      error: rawMsg && !rawMsg.trim().startsWith("{") ? rawMsg : "Could not evaluate dynamic goal proposal right now."
    });
  }
});

// 5j. PRIORITY-FIRST DYNAMIC GOAL PACING & STUDY-FLOW TIMING REBALANCER
app.post("/api/coach/rebalance-dynamic-goals", async (req, res) => {
  const {
    dynamicGoalSignals = [],
    allGoalsSummary = [],
    studyFlowProfile = {},
    triggerSource = "manual_reeval",
    focusGoalId = ""
  } = req.body || {};

  if (!Array.isArray(dynamicGoalSignals) || dynamicGoalSignals.length === 0) {
    return res.json({ adjustments: [], summaryMessage: "No active dynamic goals to rebalance." });
  }
  if (!process.env.GEMINI_API_KEY) {
    return res.status(500).json({ error: "GEMINI_API_KEY is not configured on the server." });
  }

  const systemPrompt = `You are an adaptive AI Study & Routine Coach adjusting weekly calendar appearances AND weekday/weekend study-flow timing for Dynamic Goals.

GOVERNING RULES (STRICT ORDER):
1. PRIORITY IS THE #1 DETERMINING FACTOR: "critical" > "important" > "normal".
   - CRITICAL goals (paid courses, certifications, exam deadlines) receive top focus and calendar protection.
   - If a CRITICAL goal has missed sessions (consistencyPercent < 75%) OR low Knowledge Hub quiz scores (recentQuizScore < 75%), INCREASE its weeklyTarget (+1 or +2, max 7) OR protect its peak hours—and if total weekly hours are near burnout capacity, REDUCE a "normal" dynamic goal (-1, min 1) to make room!
   - NEVER decrease a "critical" goal unless it has BOTH high mastery (overallMasteryScore >= 88% and quiz avg >= 88%) AND high consistency (>= 85%) AND no urgent deadline (< 14 days).
2. SECONDARY SIGNALS:
   - Study Consistency (completedLast7d vs missedLast7d vs consistencyPercent).
   - Knowledge Hub Quiz Scores & Mastery (recentQuizScore, quizScoreAvg, overallMasteryScore).
     - Quiz score < 70%: subject needs reinforcement -> increase weekly appearances (+1, especially for critical/important).
     - Quiz score >= 90% & mastery >= 85% with strong consistency: can trim excess sessions (-1) on important/normal goals to free energy for harder goals.
3. STUDY-FLOW TIMING ADAPTATION (WEEKDAY vs WEEKEND):
   - Only adjust "timingUpdate" if the student's observed weekday/weekend peak flow clearly shifted away from the goal's current dynamicTimingStrategy.
4. ONLY return items in "adjustments" for goals whose recommendedWeeklyTarget actually changes OR whose timingUpdate significantly improves alignment. If current pace is already optimal, return an empty adjustments array and explain why in "summaryMessage".`;

  const userPrompt = `TRIGGER SOURCE: ${String(triggerSource)}
${focusGoalId ? `PRIMARY TRIGGER GOAL ID: ${String(focusGoalId)}` : ""}

DYNAMIC GOAL SIGNALS (Sorted Critical -> Important -> Normal):
${JSON.stringify(dynamicGoalSignals.slice(0, 12), null, 2)}

ALL GOALS WORKLOAD OVERVIEW:
${JSON.stringify(allGoalsSummary.slice(0, 20), null, 2)}

OBSERVED STUDY FLOW PROFILE (Weekday vs Weekend):
${JSON.stringify(studyFlowProfile, null, 2)}

Decide strictly according to Priority > Consistency & Knowledge Hub Quiz Scores > Study Flow Timing.`;

  try {
    const result = await generateContentWithModelFallback({
      models: ["gemini-4-hydrogen", "gemini-3.5-flash-lite"],
      contents: userPrompt,
      timeoutMs: 25000,
      config: {
        systemInstruction: systemPrompt,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            summaryMessage: { type: Type.STRING },
            adjustments: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  goalId: { type: Type.STRING },
                  recommendedWeeklyTarget: { type: Type.INTEGER },
                  deltaReason: { type: Type.STRING },
                  triggerSignal: {
                    type: Type.STRING,
                    description: 'One of "consistency_drop", "high_mastery", "quiz_dip", "priority_protection", "manual_reeval".'
                  },
                  timingUpdate: {
                    type: Type.OBJECT,
                    nullable: true,
                    properties: {
                      weekdayStartHour: { type: Type.NUMBER },
                      weekdayEndHour: { type: Type.NUMBER },
                      weekdayPreferredHour: { type: Type.NUMBER },
                      weekendStartHour: { type: Type.NUMBER },
                      weekendEndHour: { type: Type.NUMBER },
                      weekendPreferredHour: { type: Type.NUMBER },
                      rationale: { type: Type.STRING }
                    }
                  }
                },
                required: ["goalId", "recommendedWeeklyTarget", "deltaReason", "triggerSignal"]
              }
            }
          },
          required: ["summaryMessage", "adjustments"]
        }
      }
    });

    const responseText = result?.text?.trim();
    if (!responseText) {
      return res.status(502).json({ error: "Gemini returned an empty response while rebalancing dynamic goals." });
    }

    const parsed = JSON.parse(responseText);
    const signalById = new Map<string, any>(
      dynamicGoalSignals.map((s: any) => [String(s.goalId), s])
    );

    const clampHour = (val: any, fallback: number, min = 5, max = 23.75) => {
      const n = Number(val);
      if (!Number.isFinite(n)) return fallback;
      return Math.round(Math.max(min, Math.min(max, n)) * 4) / 4;
    };

    const adjustments = Array.isArray(parsed?.adjustments)
      ? parsed.adjustments
          .map((adj: any) => {
            const sig = signalById.get(String(adj?.goalId || ""));
            if (!sig) return null;
            const prevTarget = Math.max(1, Math.min(7, Number(sig.currentWeeklyTarget) || 3));
            let recTarget = Math.max(1, Math.min(7, Math.round(Number(adj?.recommendedWeeklyTarget) || prevTarget)));

            // Hard guardrail: Critical goals cannot be downgraded unless high mastery & high consistency & >14d from deadline
            if (
              sig.priority === "critical" &&
              recTarget < prevTarget &&
              !(
                (sig.overallMasteryScore ?? 0) >= 88 &&
                (sig.consistencyPercent ?? 0) >= 85 &&
                (sig.daysUntilDeadline === null || sig.daysUntilDeadline > 14)
              )
            ) {
              recTarget = prevTarget;
            }

            // Smooth max step change (+2 / -2)
            if (recTarget - prevTarget > 2) recTarget = prevTarget + 2;
            if (prevTarget - recTarget > 2) recTarget = Math.max(1, prevTarget - 2);

            let timingUpdate: any = undefined;
            if (adj?.timingUpdate && typeof adj.timingUpdate === "object") {
              const t = adj.timingUpdate;
              const cur = sig.dynamicTimingStrategy || studyFlowProfile || {};
              const wdStart = clampHour(t.weekdayStartHour, Number(cur.weekdayStartHour) || 17, 5, 22);
              const wdEnd = Math.max(wdStart + 1, clampHour(t.weekdayEndHour, Number(cur.weekdayEndHour) || 21.5, wdStart + 1, 24));
              const wdPref = clampHour(t.weekdayPreferredHour, Number(cur.weekdayPreferredHour) || 18.5, wdStart, wdEnd - 0.5);
              const weStart = clampHour(t.weekendStartHour, Number(cur.weekendStartHour) || 9.5, 5, 22);
              const weEnd = Math.max(weStart + 1, clampHour(t.weekendEndHour, Number(cur.weekendEndHour) || 15.5, weStart + 1, 24));
              const wePref = clampHour(t.weekendPreferredHour, Number(cur.weekendPreferredHour) || 10.5, weStart, weEnd - 0.5);
              timingUpdate = {
                weekdayStartHour: wdStart,
                weekdayEndHour: wdEnd,
                weekdayPreferredHour: wdPref,
                weekendStartHour: weStart,
                weekendEndHour: weEnd,
                weekendPreferredHour: wePref,
                rationale: String(t.rationale || "Aligned to weekday vs. weekend study flow.").slice(0, 280)
              };
            }

            if (recTarget === prevTarget && !timingUpdate) {
              return null;
            }

            return {
              goalId: sig.goalId,
              recommendedWeeklyTarget: recTarget,
              deltaReason: String(adj?.deltaReason || "Adjusted by priority, study consistency, and Knowledge Hub mastery.").trim().slice(0, 380),
              triggerSignal: String(adj?.triggerSignal || triggerSource).slice(0, 64),
              ...(timingUpdate ? { timingUpdate } : {})
            };
          })
          .filter(Boolean)
      : [];

    return res.json({
      summaryMessage: String(parsed?.summaryMessage || "Dynamic goals evaluated by priority and study flow.").trim().slice(0, 500),
      adjustments
    });
  } catch (err: any) {
    if (isGeminiQuotaOrRateLimitError(err)) {
      return res.status(429).json({
        error: "Gemini API quota or rate limit exceeded (429 RESOURCE_EXHAUSTED). Please wait a moment and try again.",
        code: "RESOURCE_EXHAUSTED"
      });
    }
    if (isGeminiDemandOrTransientError(err)) {
      return res.status(503).json({
        error: "Gemini AI models are temporarily experiencing high demand (503). Please wait a few seconds and try again.",
        code: "UNAVAILABLE"
      });
    }
    if (isGeminiKeyError(err)) {
      return res.status(401).json({
        error: "Gemini API key is invalid or unauthorized. Check Settings > Secrets."
      });
    }
    const rawMsg = String(err?.message || "");
    return res.status(500).json({
      error: rawMsg && !rawMsg.trim().startsWith("{") ? rawMsg : "Could not rebalance dynamic goals right now."
    });
  }
});

// Ensure any unhandled /api/* route returns clean JSON 404 instead of HTML SPA page
app.all("/api/*", (req, res) => {
  res.status(404).json({ error: `API route ${req.method} ${req.path} not found` });
});

function getLatestMtimeMs(targetPath: string): number {
  let latest = 0;
  try {
    const stat = fs.statSync(targetPath);
    if (stat.isFile()) return stat.mtimeMs;
    if (!stat.isDirectory()) return 0;
    for (const entry of fs.readdirSync(targetPath, { withFileTypes: true })) {
      if (entry.name === "node_modules" || entry.name === "dist" || entry.name.startsWith(".")) {
        continue;
      }
      const mtime = getLatestMtimeMs(path.join(targetPath, entry.name));
      if (mtime > latest) latest = mtime;
    }
  } catch {
    return 0;
  }
  return latest;
}

function isDistFresh(distIndexPath: string): boolean {
  try {
    if (!fs.existsSync(distIndexPath)) return false;
    const distMtime = fs.statSync(distIndexPath).mtimeMs;
    const latestSourceMtime = Math.max(
      getLatestMtimeMs(path.join(process.cwd(), "index.html")),
      getLatestMtimeMs(path.join(process.cwd(), "vite.config.ts")),
      getLatestMtimeMs(path.join(process.cwd(), "src"))
    );
    return distMtime >= latestSourceMtime;
  } catch {
    return false;
  }
}

// Serve frontend assets
async function serveApp() {
  const distPath = path.join(process.cwd(), "dist");
  const distIndexPath = path.join(distPath, "index.html");
  const useBundledDist = process.env.NODE_ENV === "production" || isDistFresh(distIndexPath);

  if (!useBundledDist) {
    // Development configuration mounting Vite middleware
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    // Serve bundled dist static assets to minimize HTTP request bursts behind preview proxies
    app.use(
      express.static(distPath, {
        index: false,
        setHeaders: (res, filePath) => {
          const normalized = filePath.replace(/\\/g, "/");
          if (normalized.endsWith("/index.html")) {
            res.setHeader("Cache-Control", "no-cache");
          } else if (/\/assets\/[^/]+-[A-Za-z0-9_-]{8,}\.(js|css)$/.test(normalized)) {
            res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
          } else {
            res.setHeader("Cache-Control", "public, max-age=3600");
          }
        },
      })
    );
    app.get("*", (req, res) => {
      res.setHeader("Cache-Control", "no-cache");
      res.sendFile(distIndexPath);
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(
      `Server is running at http://localhost:${PORT} (${useBundledDist ? "bundled dist" : "vite dev middleware"})`
    );
  });
}

serveApp();
