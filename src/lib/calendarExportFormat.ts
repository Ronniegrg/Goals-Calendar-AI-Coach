// Shared pure-TS formatting & sync helpers for calendar exports (Google Calendar API, Outlook, Apple/ICS).
// Zero React/DOM imports so both client components and server.ts can reuse it directly.

export const GOAL_ICON_EMOJI_MAP: Record<string, string> = {
  // Focus & General
  target: "🎯",
  rocket: "🚀",
  flame: "🔥",
  zap: "⚡",
  star: "⭐",
  trophy: "🏆",
  award: "🏅",
  crown: "👑",
  check: "✅",
  list_todo: "📋",
  timer: "⏱️",
  hourglass: "⏳",

  // Tech & Coding
  code: "💻",
  terminal: "⌨️",
  laptop: "💻",
  cpu: "🧠",
  server: "🖥️",
  shield: "🛡️",
  sparkles: "✨",
  key: "🔑",
  layers: "🗂️",

  // Fitness & Health
  dumbbell: "🏋️",
  activity: "🏃",
  bike: "🚴",
  footprints: "🚶",
  mountain: "⛰️",
  heart: "❤️",
  droplet: "💧",

  // Learning & Study
  book: "📚",
  graduation: "🎓",
  brain: "🧠",
  lightbulb: "💡",
  pencil: "✏️",
  bookmark: "🔖",
  glasses: "🤓",
  search: "🔍",

  // Career & Finance
  briefcase: "💼",
  trending_up: "📈",
  wallet: "💰",
  coins: "🪙",
  users: "👥",
  globe: "🌐",

  // Creativity & Media
  palette: "🎨",
  music: "🎵",
  headphones: "🎧",
  camera: "📷",
  film: "🎬",
  mic: "🎤",
  feather: "🪶",

  // Lifestyle & Daily Habits
  coffee: "☕",
  sun: "☀️",
  moon: "🌙",
  compass: "🧭",
  plane: "✈️",
  package: "📦",
  wrench: "🔧",
  tv: "📺",
  smile: "😊"
};

function getFallbackEmojiByType(type?: string): string {
  switch ((type || "").toLowerCase()) {
    case "workout":
      return "🏋️";
    case "study":
      return "📚";
    case "job_search":
      return "💼";
    case "side_project":
      return "💻";
    case "routine":
      return "🔄";
    case "personal":
      return "😊";
    default:
      return "🎯";
  }
}

export interface MinimalGoalLike {
  id: string;
  name?: string;
  icon?: string;
  color?: string;
  isPaused?: boolean;
  pauseUntil?: string;
  weeklyTarget?: number;
  completedCount?: number;
}

export interface MinimalSubStepLike {
  id: string;
  title: string;
  durationMinutes?: number;
  completed?: boolean;
  note?: string;
}

export interface MinimalEventLike {
  id: string;
  title: string;
  start: string;
  end: string;
  icon?: string;
  type?: string;
  goalId?: string;
  color?: string;
  notes?: string;
  completed?: boolean;
  energyLevel?: string;
  subSteps?: MinimalSubStepLike[];
}

export function isGoalOnHold(goal: MinimalGoalLike, nowMs: number = Date.now()): boolean {
  if (!goal?.isPaused) return false;
  if (!goal.pauseUntil) return true;
  const untilMs = new Date(goal.pauseUntil).getTime();
  return Number.isNaN(untilMs) ? true : untilMs > nowMs;
}

/**
 * Splits events into active (eligible for calendar display/export) and paused/on-hold
 * incomplete events (hidden from calendar and removed from Google Calendar during sync).
 * Completed historical sessions are always kept in activeEvents.
 */
export function filterOutOnHoldEvents<T extends MinimalEventLike, G extends MinimalGoalLike>(
  events: T[],
  goals: G[],
  nowMs: number = Date.now()
): { activeGoals: G[]; pausedGoals: G[]; activeEvents: T[]; pausedEvents: T[] } {
  const activeGoals = (goals || []).filter((g) => !isGoalOnHold(g, nowMs));
  const pausedGoals = (goals || []).filter((g) => isGoalOnHold(g, nowMs));

  if (pausedGoals.length === 0) {
    return { activeGoals, pausedGoals, activeEvents: events || [], pausedEvents: [] };
  }

  const pausedIds = new Set(pausedGoals.map((g) => g.id));
  const activeIds = new Set(activeGoals.map((g) => g.id));
  const pausedNames = pausedGoals
    .map((g) => (g.name || "").trim().toLowerCase())
    .filter((n) => n.length >= 2);
  const activeExactNames = new Set(
    activeGoals.map((g) => (g.name || "").trim().toLowerCase()).filter(Boolean)
  );

  const activeEvents: T[] = [];
  const pausedEvents: T[] = [];

  for (const evt of events || []) {
    if (evt.completed || evt.type === "external") {
      activeEvents.push(evt);
      continue;
    }
    if (evt.goalId) {
      if (pausedIds.has(evt.goalId)) {
        pausedEvents.push(evt);
        continue;
      }
      if (activeIds.has(evt.goalId)) {
        activeEvents.push(evt);
        continue;
      }
    }
    const titleLower = (evt.title || "").trim().toLowerCase();
    if (titleLower && !activeExactNames.has(titleLower)) {
      if (pausedNames.some((name) => titleLower === name || titleLower.includes(name))) {
        pausedEvents.push(evt);
        continue;
      }
    }
    activeEvents.push(evt);
  }

  return { activeGoals, pausedGoals, activeEvents, pausedEvents };
}

/**
 * Converts an internal icon ID (e.g. "laptop", "server", "briefcase") into a Unicode emoji.
 * If an emoji or non-ID symbol is already stored, returns it directly.
 */
export function getGoalIconEmoji(iconId?: string, type?: string): string {
  if (iconId) {
    const trimmed = iconId.trim();
    const mapped = GOAL_ICON_EMOJI_MAP[trimmed.toLowerCase()];
    if (mapped) return mapped;
    if (trimmed && !/^[a-z0-9_-]+$/i.test(trimmed)) {
      return trimmed;
    }
  }
  return getFallbackEmojiByType(type);
}

/**
 * Formats an event title for external calendars with a real emoji prefix instead of raw icon ID words.
 * Completed sessions use a leading ✅ checkmark so they read clearly as Done in Google Calendar.
 */
export function formatExportEventSummary(
  title: string,
  iconId?: string,
  type?: string,
  completed?: boolean
): string {
  const cleanTitle = (title || "Session").trim();
  if (completed) {
    const stripped = cleanTitle.replace(/^(✅|✓|☑|\[x\]|\(done\)|done\s*[:\-–]?)\s*/i, "").trim();
    return `✅ ${stripped || cleanTitle}`;
  }
  const emoji = getGoalIconEmoji(iconId, type);
  return emoji ? `${emoji} ${cleanTitle}` : cleanTitle;
}

/**
 * Formats a Google Calendar description with direct-in-Google-Calendar Done instructions
 * and a copy/editable [ ] checklist of session sub-steps.
 */
export function formatGoogleEventDescriptionPlain(
  evt: MinimalEventLike,
  tiedGoal?: MinimalGoalLike
): string {
  const lines: string[] = [];

  lines.push(
    evt.completed
      ? "✅ STATUS: COMPLETED"
      : '✅ MARK DONE IN GOOGLE CALENDAR: Add "DONE" or ✅ to the event title (or change its color to Graphite gray), then sync.'
  );

  if (tiedGoal) {
    const targetText = tiedGoal.weeklyTarget ? ` • Target: ${tiedGoal.weeklyTarget} sessions/week` : "";
    lines.push(`\n📌 Goal: ${tiedGoal.name}${targetText}`);
  }

  if (evt.notes && evt.notes.trim()) {
    lines.push(`📝 Notes: ${evt.notes.trim()}`);
  }

  if (evt.energyLevel) {
    lines.push(`⚡ Energy: ${evt.energyLevel.replace(/_/g, " ").toUpperCase()}`);
  }

  if (evt.subSteps && evt.subSteps.length > 0) {
    lines.push(`\n📋 Session Steps (change [ ] to [x] when done, then sync):`);
    for (const s of evt.subSteps) {
      const box = evt.completed || s.completed ? "[x]" : "[ ]";
      const dur = s.durationMinutes ? ` (${s.durationMinutes} min)` : "";
      lines.push(`${box} ${s.title}${dur}`);
    }
  }

  return lines.join("\n");
}

function normalizeHex(hex?: string): string | undefined {
  if (!hex || typeof hex !== "string") return undefined;
  const raw = hex.trim();
  if (/^#[0-9a-f]{6}$/i.test(raw)) return raw.toLowerCase();
  if (/^#[0-9a-f]{3}$/i.test(raw)) {
    return `#${raw[1]}${raw[1]}${raw[2]}${raw[2]}${raw[3]}${raw[3]}`.toLowerCase();
  }
  return undefined;
}

function hexToHsl(hex: string): { h: number; s: number; l: number } {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;

  if (d !== 0) {
    s = d / (1 - Math.abs(2 * l - 1));
    switch (max) {
      case r:
        h = ((g - b) / d) % 6;
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      case b:
        h = (r - g) / d + 4;
        break;
    }
    h *= 60;
    if (h < 0) h += 360;
  }

  return { h, s, l };
}

/**
 * Maps a goal/event hex color to the closest Google Calendar API v3 event colorId ("1"–"11").
 */
export function hexToGoogleCalendarColorId(goalColor?: string, eventColor?: string): string | undefined {
  const hex = normalizeHex(goalColor) || normalizeHex(eventColor);
  if (!hex) return undefined;

  const { h, s, l } = hexToHsl(hex);

  if (s < 0.14 || l < 0.1 || l > 0.94) {
    return "8"; // Graphite
  }
  if (h >= 345 || h < 12) {
    return l > 0.62 ? "4" : "11"; // Flamingo vs Tomato
  }
  if (h >= 12 && h < 34) {
    return "6"; // Tangerine
  }
  if (h >= 34 && h < 66) {
    return "5"; // Banana
  }
  if (h >= 66 && h < 130) {
    return "10"; // Basil (lime / leaf green)
  }
  if (h >= 130 && h < 176) {
    return l < 0.34 ? "10" : "2"; // Dark forest -> Basil, emerald -> Sage
  }
  if (h >= 176 && h < 214) {
    return "7"; // Peacock (cyan / sky blue)
  }
  if (h >= 214 && h < 252) {
    return l > 0.62 ? "1" : "9"; // Lavender vs Blueberry
  }
  if (h >= 252 && h < 312) {
    return l > 0.68 ? "1" : "3"; // Lavender vs Grape
  }
  return l > 0.56 ? "4" : "3";
}

export function getNormalizedExportHex(goalColor?: string, eventColor?: string): string | undefined {
  return normalizeHex(goalColor) || normalizeHex(eventColor);
}

/**
 * Detects whether a Google Calendar event was marked DONE directly inside Google Calendar
 * (by adding DONE / ✅ / ✓ / [x] / #done to the title or notes, or switching color to Graphite gray "8").
 */
export function isGoogleEventMarkedDone(googleEvent: any): boolean {
  if (!googleEvent) return false;
  const summary = String(googleEvent.summary || "").trim();
  const description = String(googleEvent.description || "");

  if (googleEvent.colorId === "8") return true;
  if (/(✅|✓|☑|\[x\]|\(done\)|\[done\])/i.test(summary)) return true;
  if (/(^|[\s\-–:|(\[])done($|[\s\-–:|)\]!.,])/i.test(summary)) return true;
  if (/(^|\s)(#done|\[done\]|status:\s*(completed|done))(\s|$)/im.test(description)) return true;
  if (/^✅\s*STATUS:\s*COMPLETED/im.test(description)) return true;

  return false;
}

/**
 * Parses checklist lines like "[x] Read Chapter 1 (20 min)" or "☑ Lab setup" from Google Calendar description.
 */
export function parseCompletedStepTitlesFromDescription(description?: string): Set<string> {
  const doneTitles = new Set<string>();
  if (!description) return doneTitles;

  // Strip basic HTML tags Google Calendar may insert on edits
  const plain = description
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li)>/gi, "\n")
    .replace(/<[^>]+>/g, "");

  for (const rawLine of plain.split(/\r?\n/)) {
    const line = rawLine.trim();
    const match = line.match(/^(?:[-•*]\s*)?(?:\[x\]|☑|✅|✓)\s+(.+)$/i);
    if (!match) continue;
    let stepTitle = match[1].trim();
    // Ignore the instruction line itself
    if (/^(MARK DONE|STATUS:)/i.test(stepTitle)) continue;
    // Strip trailing "(20 min)" or "(20m)"
    stepTitle = stepTitle.replace(/\s*\(\d+\s*(?:min|mins|m)\)\s*$/i, "").trim().toLowerCase();
    if (stepTitle.length >= 2) {
      doneTitles.add(stepTitle);
    }
  }
  return doneTitles;
}

function buildTitleCandidates(
  localEvt: { title: string; icon?: string; type?: string },
  tiedGoalIcon?: string
): Set<string> {
  const cleanTitle = (localEvt.title || "").trim().toLowerCase();
  const rawIcon = (localEvt.icon || tiedGoalIcon || "").trim();
  const newEmoji = getGoalIconEmoji(rawIcon, localEvt.type);

  const candidates = new Set<string>([
    cleanTitle,
    `${newEmoji} ${cleanTitle}`.trim().toLowerCase(),
    `✅ ${cleanTitle}`.trim().toLowerCase()
  ]);
  if (rawIcon) {
    candidates.add(`${rawIcon} ${cleanTitle}`.trim().toLowerCase());
  }
  return candidates;
}

function stripKnownDecorations(summary: string, rawIcon?: string, type?: string): string {
  let s = (summary || "").trim();
  // Remove leading/trailing DONE markers and emojis
  s = s.replace(/^(✅|✓|☑|\[x\]|\[done\]|\(done\)|#done|done\s*[:\-–]?)\s*/i, "");
  s = s.replace(/\s*(✅|✓|☑|\[x\]|\[done\]|\(done\)|#done|[-–:|]\s*done)$/i, "");
  s = s.replace(/\s+done$/i, "");
  const emoji = getGoalIconEmoji(rawIcon, type);
  if (emoji && s.startsWith(emoji)) {
    s = s.slice(emoji.length).trim();
  }
  if (rawIcon && s.toLowerCase().startsWith(rawIcon.toLowerCase() + " ")) {
    s = s.slice(rawIcon.length + 1).trim();
  }
  return s.replace(/^[\p{Extended_Pictographic}\uFE0F\u200D\s]+/u, "").trim().toLowerCase();
}

/**
 * Matches an existing Google Calendar event to a local scheduled event so re-syncs
 * update the existing event in place (emoji + colorId) instead of creating duplicates.
 */
export function findMatchingGoogleEvent(
  existingGoogleEvents: any[],
  localEvt: { id: string; title: string; start: string; icon?: string; type?: string },
  tiedGoalIcon?: string
): any | undefined {
  if (!Array.isArray(existingGoogleEvents) || existingGoogleEvents.length === 0) return undefined;

  // 1. Exact ID match via extendedProperties (most reliable)
  const byId = existingGoogleEvents.find(
    (ge) => ge?.status !== "cancelled" && ge?.extendedProperties?.private?.goalCoachEventId === localEvt.id
  );
  if (byId) return byId;

  // 2. Fallback match: same start time (within 1 min) and known title format (with or without DONE/icon)
  const targetMs = new Date(localEvt.start).getTime();
  if (!Number.isFinite(targetMs)) return undefined;

  const cleanTitle = (localEvt.title || "").trim().toLowerCase();
  const candidates = buildTitleCandidates(localEvt, tiedGoalIcon);

  return existingGoogleEvents.find((ge) => {
    if (!ge?.id || ge?.status === "cancelled") return false;
    const geStartRaw = ge.start?.dateTime || ge.start?.date;
    if (!geStartRaw) return false;
    const geMs = new Date(geStartRaw).getTime();
    if (!Number.isFinite(geMs) || Math.abs(geMs - targetMs) > 60_000) return false;

    const geSummary = String(ge.summary || "").trim().toLowerCase();
    if (candidates.has(geSummary)) return true;

    const stripped = stripKnownDecorations(ge.summary || "", localEvt.icon || tiedGoalIcon, localEvt.type);
    return stripped.length > 0 && stripped === cleanTitle;
  });
}

export function findMatchingGoogleEventId(
  existingGoogleEvents: any[],
  localEvt: { id: string; title: string; start: string; icon?: string; type?: string },
  tiedGoalIcon?: string
): string | undefined {
  return findMatchingGoogleEvent(existingGoogleEvents, localEvt, tiedGoalIcon)?.id;
}

export function getCalendarReminderLeadMinutes(): number {
  const minLead = 10;
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      const saved = parseInt(window.localStorage.getItem("alert_lead_minutes") || "", 10);
      if (Number.isFinite(saved) && saved > minLead) {
        return Math.min(saved, 240);
      }
    }
  } catch {
    // Ignore storage errors
  }
  return minLead;
}

export function buildGoogleCalendarEventPayload(
  evt: MinimalEventLike,
  tiedGoal?: MinimalGoalLike,
  description?: string
) {
  const colorId = evt.completed ? "8" : hexToGoogleCalendarColorId(tiedGoal?.color, evt.color);
  const leadMinutes = getCalendarReminderLeadMinutes();
  const payload: Record<string, any> = {
    summary: formatExportEventSummary(evt.title, evt.icon || tiedGoal?.icon, evt.type, evt.completed),
    description: description ?? formatGoogleEventDescriptionPlain(evt, tiedGoal),
    start: { dateTime: evt.start },
    end: { dateTime: evt.end },
    reminders: evt.completed
      ? { useDefault: false, overrides: [] }
      : { useDefault: false, overrides: [{ method: "popup", minutes: leadMinutes }] },
    extendedProperties: {
      private: {
        goalCoachEventId: evt.id
      }
    }
  };
  if (colorId) {
    payload.colorId = colorId;
  }
  return payload;
}

export async function fetchExistingGoogleCalendarEvents(
  accessToken: string,
  eventsToSync: Array<{ start: string; end: string }> = []
): Promise<{ items: any[]; unauthorized: boolean; failed?: boolean }> {
  const dayMs = 24 * 60 * 60 * 1000;
  const timestamps = eventsToSync
    .flatMap((e) => [new Date(e.start).getTime(), new Date(e.end).getTime()])
    .filter((t) => Number.isFinite(t));

  const defaultMin = Date.now() - 30 * dayMs;
  const defaultMax = Date.now() + 60 * dayMs;
  const timeMin = new Date(
    timestamps.length > 0 ? Math.min(defaultMin, Math.min(...timestamps) - dayMs) : defaultMin
  ).toISOString();
  const timeMax = new Date(
    timestamps.length > 0 ? Math.max(defaultMax, Math.max(...timestamps) + dayMs) : defaultMax
  ).toISOString();

  const items: any[] = [];
  let pageToken: string | undefined;

  for (let page = 0; page < 4; page++) {
    const params = new URLSearchParams({
      timeMin,
      timeMax,
      singleEvents: "true",
      maxResults: "250"
    });
    if (pageToken) params.set("pageToken", pageToken);

    const res = await fetch(
      `https://www.googleapis.com/calendar/v3/calendars/primary/events?${params.toString()}`,
      {
        headers: { Authorization: `Bearer ${accessToken}` }
      }
    );

    if (res.status === 401) {
      return { items: [], unauthorized: true, failed: true };
    }
    if (!res.ok) {
      return { items, unauthorized: false, failed: true };
    }

    const data = await res.json();
    if (Array.isArray(data.items)) {
      items.push(...data.items);
    }
    pageToken = data.nextPageToken;
    if (!pageToken) break;
  }

  return { items, unauthorized: false, failed: false };
}

export async function deleteGoogleCalendarEvent(
  accessToken: string,
  googleEventId: string
): Promise<{ ok: boolean; status: number }> {
  const res = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(googleEventId)}`,
    {
      method: "DELETE",
      headers: { Authorization: `Bearer ${accessToken}` }
    }
  );
  if (res.ok || res.status === 404 || res.status === 410) {
    return { ok: true, status: res.status };
  }
  return { ok: false, status: res.status };
}

/**
 * Deletes stale incomplete events from Google Calendar that belong to on-hold/paused goals.
 */
export async function removePausedGoogleCalendarEvents(
  accessToken: string,
  existingGoogleEvents: any[],
  pausedEvents: MinimalEventLike[],
  goals: MinimalGoalLike[]
): Promise<{ removedCount: number; unauthorized: boolean }> {
  if (!pausedEvents.length || !existingGoogleEvents.length) {
    return { removedCount: 0, unauthorized: false };
  }

  const deletedGoogleIds = new Set<string>();
  let removedCount = 0;

  for (const pEvt of pausedEvents) {
    const tiedGoal = goals.find((g) => g.id === pEvt.goalId);
    const match = findMatchingGoogleEvent(existingGoogleEvents, pEvt, tiedGoal?.icon);
    if (!match?.id || deletedGoogleIds.has(match.id)) continue;

    // Never delete an event the user actually marked done in Google Calendar
    if (isGoogleEventMarkedDone(match)) continue;

    const del = await deleteGoogleCalendarEvent(accessToken, match.id);
    if (del.status === 401) {
      return { removedCount, unauthorized: true };
    }
    if (del.ok) {
      deletedGoogleIds.add(match.id);
      removedCount++;
    }
  }

  return { removedCount, unauthorized: false };
}

export interface GooglePullUpdates<T extends MinimalEventLike = MinimalEventLike> {
  completedEventIds: string[];
  updatedSubStepsEvents: Array<{ event: T; nextSubSteps: MinimalSubStepLike[] }>;
}

/**
 * Checks existing Google Calendar events for sessions marked DONE directly in Google Calendar
 * (DONE / ✅ / ✓ / [x] / #done / Graphite gray) and for checklist sub-steps marked [x] in notes.
 */
export function detectCompletionsFromGoogleCalendar<T extends MinimalEventLike>(
  existingGoogleEvents: any[],
  localEvents: T[],
  goals: MinimalGoalLike[]
): GooglePullUpdates<T> {
  const completedEventIds: string[] = [];
  const updatedSubStepsEvents: Array<{ event: T; nextSubSteps: MinimalSubStepLike[] }> = [];

  for (const evt of localEvents) {
    if (evt.type === "external") continue;
    const tiedGoal = goals.find((g) => g.id === evt.goalId);
    const match = findMatchingGoogleEvent(existingGoogleEvents, evt, tiedGoal?.icon);
    if (!match) continue;

    if (!evt.completed && isGoogleEventMarkedDone(match)) {
      completedEventIds.push(evt.id);
    }

    if (evt.subSteps && evt.subSteps.length > 0 && match.description) {
      const doneStepTitles = parseCompletedStepTitlesFromDescription(match.description);
      if (doneStepTitles.size > 0) {
        let changed = false;
        const nextSubSteps = evt.subSteps.map((s) => {
          const key = (s.title || "").trim().toLowerCase();
          if (!s.completed && doneStepTitles.has(key)) {
            changed = true;
            return { ...s, completed: true };
          }
          return s;
        });
        if (changed) {
          updatedSubStepsEvents.push({ event: evt, nextSubSteps });
        }
      }
    }
  }

  return { completedEventIds, updatedSubStepsEvents };
}

export async function upsertGoogleCalendarEvent(
  accessToken: string,
  existingGoogleEvents: any[],
  evt: MinimalEventLike,
  tiedGoal?: MinimalGoalLike,
  description?: string
): Promise<{ ok: boolean; status: number; mode: "updated" | "created"; errorText?: string }> {
  const payload = buildGoogleCalendarEventPayload(evt, tiedGoal, description);
  const existing = findMatchingGoogleEvent(existingGoogleEvents, evt, tiedGoal?.icon);
  const existingId = existing?.id;

  if (existingId) {
    const patchRes = await fetch(
      `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(existingId)}`,
      {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify(payload)
      }
    );
    if (patchRes.ok) {
      return { ok: true, status: patchRes.status, mode: "updated" };
    }
    if (patchRes.status === 401) {
      return { ok: false, status: 401, mode: "updated", errorText: await patchRes.text() };
    }
    if (patchRes.status !== 404) {
      return { ok: false, status: patchRes.status, mode: "updated", errorText: await patchRes.text() };
    }
  }

  const postRes = await fetch("https://www.googleapis.com/calendar/v3/calendars/primary/events", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(payload)
  });

  if (postRes.ok) {
    return { ok: true, status: postRes.status, mode: "created" };
  }
  return { ok: false, status: postRes.status, mode: "created", errorText: await postRes.text() };
}

export interface ExternalBusyEvent {
  id: string;
  title: string;
  type: "external";
  start: string;
  end: string;
  completed: false;
  notes: string;
}

/**
 * Extracts real timed busy events from Google Calendar so goal schedulers avoid conflicts.
 * Skips cancelled events, transparent/"Free" events, all-day events (holidays/birthdays),
 * and our own app-exported goal sessions (including legacy exports matched by title/time).
 */
export function extractExternalBusyEventsFromGoogle(
  existingGoogleEvents: any[],
  localGoalEvents: MinimalEventLike[],
  goals: MinimalGoalLike[]
): ExternalBusyEvent[] {
  if (!Array.isArray(existingGoogleEvents) || existingGoogleEvents.length === 0) {
    return [];
  }

  // Build set of Google event IDs that belong to our own local goal sessions
  const ownedGoogleIds = new Set<string>();
  for (const evt of localGoalEvents || []) {
    if (evt.type === "external") continue;
    const tiedGoal = (goals || []).find((g) => g.id === evt.goalId);
    const match = findMatchingGoogleEvent(existingGoogleEvents, evt, tiedGoal?.icon);
    if (match?.id) {
      ownedGoogleIds.add(match.id);
    }
  }

  const busyEvents: ExternalBusyEvent[] = [];
  for (const item of existingGoogleEvents) {
    if (!item?.id || item.status === "cancelled") continue;
    if (item.transparency === "transparent") continue; // "Free" events do not block time
    if (item?.extendedProperties?.private?.goalCoachEventId) continue; // App-owned goal session
    if (ownedGoogleIds.has(item.id)) continue; // Legacy app-owned goal session

    // Skip non-schedule Google auto-events (birthdays, working locations)
    const eventType = String(item.eventType || "").toLowerCase();
    if (eventType === "birthday" || eventType === "workinglocation") continue;

    // Skip events originating from Google holiday or birthday/contacts feeds
    const orgEmail = String(item.organizer?.email || item.creator?.email || "").toLowerCase();
    if (orgEmail.includes("#holiday@") || orgEmail.includes("#contacts@")) continue;

    // Only treat timed events (dateTime) as personal schedule events; skip all-day holidays/banners
    const startRaw = item.start?.dateTime;
    const endRaw = item.end?.dateTime;
    if (!startRaw || !endRaw) continue;

    const startDate = new Date(startRaw);
    const endDate = new Date(endRaw);
    const durationMs = endDate.getTime() - startDate.getTime();
    if (!Number.isFinite(startDate.getTime()) || !Number.isFinite(endDate.getTime())) continue;
    if (durationMs <= 0) continue;
    // Skip full-day holiday/banner events encoded as ~24h timed blocks
    if (durationMs >= 23.5 * 60 * 60 * 1000) continue;

    busyEvents.push({
      id: `gcal_${item.id}`,
      title: String(item.summary || "Google Calendar Event").trim() || "Google Calendar Event",
      type: "external",
      start: startDate.toISOString(),
      end: endDate.toISOString(),
      completed: false,
      notes: item.description ? String(item.description).slice(0, 1000) : "Synced from your Google Calendar."
    });
  }

  return busyEvents;
}

/**
 * Replaces previously synced `gcal_*` external busy blocks with the latest Google Calendar snapshot
 * while preserving all goal sessions, completed history, and non-Google external blocks.
 * Returns `changed: false` when nothing differs so callers avoid redundant Firestore writes.
 */
export function mergeExternalGoogleBusyEvents<T extends MinimalEventLike>(
  currentEvents: T[],
  incomingBusyEvents: ExternalBusyEvent[]
): { nextEvents: T[]; changed: boolean; addedOrUpdatedCount: number; removedCount: number } {
  const prevGcal = (currentEvents || []).filter((e) => e.type === "external" && String(e.id || "").startsWith("gcal_"));
  const nonGcal = (currentEvents || []).filter((e) => !(e.type === "external" && String(e.id || "").startsWith("gcal_")));

  const signature = (list: MinimalEventLike[]) =>
    list
      .map((e) => `${e.id}|${e.title}|${e.start}|${e.end}`)
      .sort()
      .join("\n");

  const prevSig = signature(prevGcal);
  const nextSig = signature(incomingBusyEvents);
  if (prevSig === nextSig) {
    return { nextEvents: currentEvents, changed: false, addedOrUpdatedCount: 0, removedCount: 0 };
  }

  const nextIds = new Set(incomingBusyEvents.map((e) => e.id));
  const removedCount = prevGcal.filter((e) => !nextIds.has(e.id)).length;

  return {
    nextEvents: [...(incomingBusyEvents as unknown as T[]), ...nonGcal],
    changed: true,
    addedOrUpdatedCount: incomingBusyEvents.length,
    removedCount
  };
}
