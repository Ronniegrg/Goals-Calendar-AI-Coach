import React, { useState, useEffect, useRef, useMemo } from "react";
import { createPortal } from "react-dom";
import { 
  Play, 
  Pause, 
  RotateCcw, 
  Plus, 
  Minus, 
  CheckCircle2, 
  X, 
  XCircle, 
  Sparkles, 
  Clock, 
  Flame, 
  VolumeX, 
  Volume1,
  Minimize2, 
  Maximize2,
  Bell,
  BellRing,
  Check,
  Radio,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  ListOrdered,
  Trash2,
  Sliders,
  Layers,
  Wand2,
  Loader2,
  CheckCircle,
  ArrowUp,
  ArrowDown,
  LayoutTemplate,
  BookmarkPlus,
  Save,
  Bookmark,
  Copy,
  Edit3,
  Info,
  Zap,
  Waves,
  CloudRain,
  Wind,
  ExternalLink,
  BookOpen,
  FileText,
  StickyNote,
  HelpCircle,
  Link2,
  ClipboardCheck,
  Award,
  RefreshCw,
  Upload,
  Video,
  Camera,
  ImagePlus,
  GripVertical,
  GripHorizontal,
  ArrowRight,
  MessageSquare,
  PictureInPicture2,
  Lock,
  History,
  Keyboard
} from "lucide-react";
import { LockItInRecallModal } from "./LockItInRecallModal";
import { RecentNotesHistoryModal, deriveQuickNoteTitle } from "./RecentNotesHistoryModal";
import NoteTypePickerModal from "./NoteTypePickerModal";
import {
  QUICK_TAB_CATEGORIES,
  matchAltNoteTypePickerKey,
  matchAltQuickTabKey,
  type NoteTypePickerValue
} from "../lib/keyboardShortcuts";
import { useFloatingWindow } from "../hooks/useFloatingWindow";
import { useDocumentPopout } from "../hooks/useDocumentPopout";
import { SessionSubStep, CustomSessionTemplate, Goal, CalendarEvent, GoalKnowledgeHub, StudyArtifactNote, KnowledgeTestArtifact, KnowledgeQuestion, GoalStepType, ReadingRecommendationItem, SrsRating } from "../types";
import { isStepActive, isKnowledgeTesterStep, isReviewStep, reorderSteps, subTaskToSessionSubStep } from "../lib/stepOrdering";
import {
  applySrsRatingToReadingLink,
  formatReadingDueBadge,
  isFlashcardDue,
  isReadingLinkDue,
  isTrackedReadingNote,
  previewSrsIntervals,
  removeNoteFromReadingQueue,
  sortReadingLinksForStudy,
  updateReadingLinkProgressNote
} from "../lib/spacedRepetition";
import { soundscapeEngine, SoundscapeType } from "../lib/soundscapes";
import { GoalKnowledgeHubModal } from "./GoalKnowledgeHubModal";
import {
  MAX_NOTE_IMAGES,
  captureClipboardPasteSnapshot,
  captureScreenScreenshot,
  extractImagesFromClipboardSnapshot,
  readImageFileAsDataUrl,
  stripInlineBase64ImagesFromText
} from "../lib/screenshotCapture";
import { persistImageAsset, persistImageAssets, resolveImageRefsToDataUrls } from "../lib/mediaStorage";
import { StudyMediaImage } from "./StudyMediaImage";
import { resolveFillInBlankDraft } from "../lib/fillInBlank";
import {
  extractDirectQuestionsFromNotes,
  formatQuestionCorrectAnswerText,
  formatQuestionUserAnswerText,
  formatStudyMaterialForPrompt,
  getQuestionCorrectIndices,
  isMultiSelectQuestion,
  isQuestionAnswerCorrect,
  TestSourceMode
} from "../lib/studyNotesContext";
import {
  buildGeneratedTopicLessonNote,
  buildSavedReadingNote,
  findMatchingNotesForQuestion,
  getRecommendationOpenUrl,
  isRecommendationSaved,
  isSafePublicHttpUrl,
  mergeMatchedNotesWithGenerated,
  TopicLessonStyle
} from "../lib/readingSuggestions";
import { TableNoteEditor } from "./TableNoteEditor";
import { FormattedStudyText, StudyNoteTextEditor } from "./StudyNoteTextEditor";
import {
  extractRichPasteFromClipboard,
  mergeRichSegmentsHtml,
  pruneRichSegmentsHtml
} from "../lib/richCodePaste";
import { findPotentialDuplicateNotes } from "../lib/noteDuplicateCheck";
import { DuplicateWarningBanner } from "./DuplicateWarningBanner";
import {
  SmartQuestionPastePanel,
  ParsedQuestionDraft,
  buildStudyArtifactNoteFromParsedQuestion
} from "./SmartQuestionPastePanel";
import { StudyNoteAskAIPanel } from "./StudyNoteAskAIPanel";
import { ReadingPassageReaderModal } from "./ReadingPassageReaderModal";
import {
  ReadingProgressNoteBar,
  ReadingProgressTriggerButton
} from "./ReadingProgressNoteBar";
import {
  createEmptyTableHeaders,
  createEmptyTableRows,
  formatTableAsMarkdown,
  normalizeTableDraft
} from "../lib/tableNote";
import { FocusSelfTestPanel } from "./focus-timer/FocusSelfTestPanel";
import { FocusAnkiReviewPanel } from "./focus-timer/FocusAnkiReviewPanel";

export interface ActiveTimerData {
  title: string;
  totalSec: number;
  timeRemaining: number;
  targetEndTime: number | null; // Wall-clock timestamp in ms
  startedAt?: number | null; // Exact timestamp in ms when the user started studying
  lastPausedAt?: number | null; // Exact timestamp in ms when user clicked pause
  isRunning: boolean;
  isCompleted: boolean;
  eventId?: string;
  goalId?: string;
  category?: string;
  color: string;
  previousSessionNote?: string;
  sessionTakeawayNote: string;
  isMinimized: boolean;
  isOpen: boolean;
  subSteps?: SessionSubStep[];
  sessionStartedAt?: number;
  savedNoteStepKeys?: string[];
  isCompletionLogged?: boolean;
}

export interface SavedSessionProgress {
  key: string;
  goalId?: string;
  eventId?: string;
  title: string;
  totalSec: number;
  timeRemaining: number;
  timeSpentSec: number;
  category?: string;
  color: string;
  previousSessionNote?: string;
  sessionTakeawayNote: string;
  updatedAt: number;
  subSteps?: SessionSubStep[];
  sessionStartedAt?: number;
  savedNoteStepKeys?: string[];
}

export type SoundType = "tibetan_bell" | "crystal_chime" | "zen_bowl" | "alert_bell";

export const STORAGE_KEY = "active_focus_timer_v2";
const PROGRESS_MAP_KEY = "saved_focus_goal_progress_map_v2";
const SOUND_PREF_KEY = "focus_timer_sound_choice_v2";
const VOLUME_PREF_KEY = "focus_timer_volume_v2";
const REPEAT_SOUND_KEY = "focus_timer_repeat_sound_v2";
const SOUND_ENABLED_KEY = "focus_timer_sound_enabled_v2";
const CUSTOM_TEMPLATES_KEY = "focus_timer_custom_templates_v2";

export const DEFAULT_CUSTOM_TEMPLATES: CustomSessionTemplate[] = [
  {
    id: "tmpl_study_trio_custom",
    name: "Study Trio",
    icon: "🎓",
    description: "Review • Core Practice • Quiz & Notes",
    steps: [
      { id: "step_st_1", title: "Concept & Notes Review", durationMinutes: 10, description: "Review foundations" },
      { id: "step_st_2", title: "Core Deep Practice", durationMinutes: 25, description: "Active problem solving" },
      { id: "step_st_3", title: "Self-Quiz & Key Takeaways", durationMinutes: 10, description: "Quiz & summarize" }
    ],
    createdAt: Date.now() - 86400000
  },
  {
    id: "tmpl_cyber_custom",
    name: "Cyber Drill",
    icon: "🛡️",
    description: "Scope & Recon • Exploit / Patch • Report",
    steps: [
      { id: "step_cb_1", title: "Lab Setup & Scope", durationMinutes: 10, description: "Verify environment and targets" },
      { id: "step_cb_2", title: "Active Hands-on Drill", durationMinutes: 25, description: "Execute drill or labs" },
      { id: "step_cb_3", title: "Log Findings & Takeaways", durationMinutes: 10, description: "Document lessons & fixes" }
    ],
    createdAt: Date.now() - 43200000
  }
];

export const TEMPLATE_EMOJI_PRESETS = ["🎯", "🛡️", "💻", "🧠", "⚡", "🎓", "📚", "🔬", "🏋️", "🚀", "⏱️", "📝", "☕", "🧘"];

export const SOUND_OPTIONS: { id: SoundType; name: string; desc: string; icon: string }[] = [
  { id: "tibetan_bell", name: "Tibetan Singing Bowl", desc: "Warm meditative metallic tone with deep harmonics", icon: "🔔" },
  { id: "crystal_chime", name: "Crystal Chime", desc: "Bright, sparkling chime with clear acoustic ring", icon: "✨" },
  { id: "zen_bowl", name: "Zen Temple Gong", desc: "Resonant low-frequency gong with smooth decay", icon: "🪷" },
  { id: "alert_bell", name: "Digital Brass Chime", desc: "Crisp multi-tonal alert bell that cuts through noise", icon: "⏰" }
];

// Audio Context Singleton & Synthesizer
let globalAudioCtx: AudioContext | null = null;
const wavBlobUrlCache = new Map<SoundType, string>();

function getAudioContext(): AudioContext | null {
  try {
    const AudioCtxClass = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtxClass) return null;
    if (!globalAudioCtx || globalAudioCtx.state === "closed") {
      globalAudioCtx = new AudioCtxClass();
    }
    return globalAudioCtx;
  } catch {
    return null;
  }
}

export function unlockAudioEngine() {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
    // Play a 1-sample silent buffer on user gesture so Safari/iOS fully unlocks playback
    const buffer = ctx.createBuffer(1, 1, 22050);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    source.start(0);
  } catch {}
}

function getCachedWavBellUrl(sound: SoundType): string {
  const cached = wavBlobUrlCache.get(sound);
  if (cached) return cached;
  const created = synthesizeWavBell(sound);
  wavBlobUrlCache.set(sound, created);
  return created;
}

function playWavFallback(sound: SoundType, normVol: number) {
  try {
    const wavUrl = getCachedWavBellUrl(sound);
    const audio = new Audio(wavUrl);
    audio.volume = normVol;
    audio.play().catch(() => {});
  } catch {}
}

function synthesizeWavBell(sound: SoundType): string {
  const sampleRate = 44100;
  const duration = 2.4;
  const totalSamples = Math.floor(sampleRate * duration);
  const buffer = new ArrayBuffer(44 + totalSamples * 2);
  const view = new DataView(buffer);

  const writeString = (offset: number, string: string) => {
    for (let i = 0; i < string.length; i++) {
      view.setUint8(offset + i, string.charCodeAt(i));
    }
  };

  writeString(0, "RIFF");
  view.setUint32(4, 36 + totalSamples * 2, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, "data");
  view.setUint32(40, totalSamples * 2, true);

  let partials: { freq: number; gain: number; decay: number }[] = [];
  if (sound === "tibetan_bell") {
    partials = [
      { freq: 440, gain: 0.5, decay: 1.8 },
      { freq: 880, gain: 0.3, decay: 1.4 },
      { freq: 1320, gain: 0.15, decay: 1.0 },
      { freq: 1760, gain: 0.05, decay: 0.6 }
    ];
  } else if (sound === "crystal_chime") {
    partials = [
      { freq: 1046.5, gain: 0.45, decay: 1.2 },
      { freq: 1567.98, gain: 0.3, decay: 1.0 },
      { freq: 2093.0, gain: 0.2, decay: 0.8 },
      { freq: 3135.96, gain: 0.1, decay: 0.5 }
    ];
  } else if (sound === "zen_bowl") {
    partials = [
      { freq: 220, gain: 0.6, decay: 2.2 },
      { freq: 440, gain: 0.25, decay: 1.8 },
      { freq: 660, gain: 0.15, decay: 1.2 }
    ];
  } else {
    partials = [
      { freq: 587.33, gain: 0.4, decay: 1.5 },
      { freq: 880.0, gain: 0.35, decay: 1.2 },
      { freq: 1174.66, gain: 0.25, decay: 0.9 }
    ];
  }

  let offset = 44;
  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    let sample = 0;
    for (const p of partials) {
      const envelope = Math.exp(-t / (p.decay * 0.5));
      sample += Math.sin(2 * Math.PI * p.freq * t) * p.gain * envelope;
    }
    sample = Math.max(-1, Math.min(1, sample));
    const intSample = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
    view.setInt16(offset, intSample, true);
    offset += 2;
  }

  const blob = new Blob([buffer], { type: "audio/wav" });
  return URL.createObjectURL(blob);
}

function scheduleBellOnContext(ctx: AudioContext, sound: SoundType, normVol: number) {
  const now = ctx.currentTime;
  const masterGain = ctx.createGain();
  masterGain.gain.setValueAtTime(normVol, now);
  masterGain.connect(ctx.destination);

  let freqs: number[] = [];
  let gains: number[] = [];
  let decay = 2.4;

  if (sound === "tibetan_bell") {
    freqs = [440, 880, 1320, 1760];
    gains = [0.5, 0.3, 0.15, 0.05];
    decay = 2.8;
  } else if (sound === "crystal_chime") {
    freqs = [1046.5, 1567.98, 2093.0, 3135.96];
    gains = [0.45, 0.3, 0.2, 0.1];
    decay = 1.8;
  } else if (sound === "zen_bowl") {
    freqs = [220, 440, 660, 880];
    gains = [0.6, 0.25, 0.15, 0.08];
    decay = 3.2;
  } else {
    freqs = [587.33, 880.0, 1174.66, 1760.0];
    gains = [0.4, 0.35, 0.25, 0.1];
    decay = 2.0;
  }

  freqs.forEach((freq, idx) => {
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, now);

    const peak = (gains[idx] || 0.2) * normVol;
    oscGain.gain.setValueAtTime(0.0001, now);
    oscGain.gain.exponentialRampToValueAtTime(peak, now + 0.015);
    oscGain.gain.exponentialRampToValueAtTime(0.0001, now + decay);

    osc.connect(oscGain);
    oscGain.connect(masterGain);

    osc.start(now);
    osc.stop(now + decay + 0.1);
  });
}

export function playBellSound(sound: SoundType = "tibetan_bell", volume: number = 90) {
  const normVol = Math.max(0.05, Math.min(1, volume / 100));

  try {
    const ctx = getAudioContext();
    if (!ctx) {
      playWavFallback(sound, normVol);
      return;
    }

    if (ctx.state === "running") {
      scheduleBellOnContext(ctx, sound, normVol);
      return;
    }

    let settled = false;
    const fallbackTimer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        playWavFallback(sound, normVol);
      }
    }, 250);

    ctx.resume()
      .then(() => {
        if (settled) return;
        settled = true;
        window.clearTimeout(fallbackTimer);
        if (ctx.state === "running") {
          scheduleBellOnContext(ctx, sound, normVol);
        } else {
          playWavFallback(sound, normVol);
        }
      })
      .catch(() => {
        if (settled) return;
        settled = true;
        window.clearTimeout(fallbackTimer);
        playWavFallback(sound, normVol);
      });
  } catch {
    playWavFallback(sound, normVol);
  }
}

const PHASE_SOUND_ENABLED_KEY = "focus_timer_phase_sound_enabled_v2";

function schedulePhaseChimeOnContext(ctx: AudioContext, normVol: number) {
  const now = ctx.currentTime;
  const masterGain = ctx.createGain();
  masterGain.gain.setValueAtTime(normVol, now);
  masterGain.connect(ctx.destination);

  // Distinct, melodic ascending chime (D5 -> A5 -> D6) indicating phase complete!
  const notes = [
    { freq: 587.33, start: 0.0, decay: 1.2, gain: 0.45 },
    { freq: 880.00, start: 0.16, decay: 1.5, gain: 0.50 },
    { freq: 1174.66, start: 0.32, decay: 2.2, gain: 0.40 }
  ];

  notes.forEach((note) => {
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(note.freq, now + note.start);

    const peak = note.gain * normVol;
    oscGain.gain.setValueAtTime(0.0001, now + note.start);
    oscGain.gain.exponentialRampToValueAtTime(peak, now + note.start + 0.015);
    oscGain.gain.exponentialRampToValueAtTime(0.0001, now + note.start + note.decay);

    osc.connect(oscGain);
    oscGain.connect(masterGain);

    osc.start(now + note.start);
    osc.stop(now + note.start + note.decay + 0.1);
  });
}

export function playPhaseEndChime(volume: number = 90) {
  const normVol = Math.max(0.05, Math.min(1, volume / 100));

  try {
    const ctx = getAudioContext();
    if (!ctx) {
      playWavFallback("crystal_chime", normVol);
      return;
    }

    if (ctx.state === "running") {
      schedulePhaseChimeOnContext(ctx, normVol);
      return;
    }

    let settled = false;
    const fallbackTimer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        playWavFallback("crystal_chime", normVol);
      }
    }, 250);

    ctx.resume()
      .then(() => {
        if (settled) return;
        settled = true;
        window.clearTimeout(fallbackTimer);
        if (ctx.state === "running") {
          schedulePhaseChimeOnContext(ctx, normVol);
        } else {
          playWavFallback("crystal_chime", normVol);
        }
      })
      .catch(() => {
        if (settled) return;
        settled = true;
        window.clearTimeout(fallbackTimer);
        playWavFallback("crystal_chime", normVol);
      });
  } catch {
    playWavFallback("crystal_chime", normVol);
  }
}

export function getProgressKey(goalId?: string, eventId?: string, title?: string): string {
  if (goalId) return `goal_${goalId}`;
  if (eventId) return `evt_${eventId}`;
  return `title_${(title || "focus").trim().toLowerCase()}`;
}

export function getSavedProgress(goalId?: string, eventId?: string, title?: string): SavedSessionProgress | null {
  try {
    const raw = localStorage.getItem(PROGRESS_MAP_KEY);
    if (!raw) return null;
    const map: Record<string, SavedSessionProgress> = JSON.parse(raw);
    const matchesGoal = (entry?: SavedSessionProgress | null): entry is SavedSessionProgress => {
      if (!entry) return false;
      if (goalId && entry.goalId && entry.goalId !== goalId) return false;
      return true;
    };
    const key = getProgressKey(goalId, eventId, title);
    if (matchesGoal(map[key])) return map[key];
    if (goalId && matchesGoal(map[`goal_${goalId}`])) return map[`goal_${goalId}`];
    if (eventId && matchesGoal(map[`evt_${eventId}`])) return map[`evt_${eventId}`];
    if (title && matchesGoal(map[`title_${title.trim().toLowerCase()}`])) {
      return map[`title_${title.trim().toLowerCase()}`];
    }
    return null;
  } catch {
    return null;
  }
}

export function saveProgressToMap(data: ActiveTimerData) {
  try {
    const key = getProgressKey(data.goalId, data.eventId, data.title);
    const raw = localStorage.getItem(PROGRESS_MAP_KEY);
    const map: Record<string, SavedSessionProgress> = raw ? JSON.parse(raw) : {};

    if (data.isCompleted || data.timeRemaining <= 0) {
      delete map[key];
      if (data.goalId) delete map[`goal_${data.goalId}`];
      if (data.eventId) delete map[`evt_${data.eventId}`];
      if (data.title) delete map[`title_${data.title.trim().toLowerCase()}`];
    } else if (data.timeRemaining < data.totalSec && data.timeRemaining > 0) {
      const timeSpentSec = Math.max(0, data.totalSec - data.timeRemaining);
      const entry: SavedSessionProgress = {
        key,
        goalId: data.goalId,
        eventId: data.eventId,
        title: data.title,
        totalSec: data.totalSec,
        timeRemaining: data.timeRemaining,
        timeSpentSec,
        category: data.category,
        color: data.color,
        previousSessionNote: data.previousSessionNote,
        sessionTakeawayNote: data.sessionTakeawayNote,
        updatedAt: Date.now(),
        subSteps: data.subSteps,
        sessionStartedAt: data.sessionStartedAt,
        savedNoteStepKeys: data.savedNoteStepKeys
      };
      map[key] = entry;
      if (data.goalId) map[`goal_${data.goalId}`] = entry;
      if (data.eventId) map[`evt_${data.eventId}`] = entry;
      if (data.title) map[`title_${data.title.trim().toLowerCase()}`] = entry;
    }

    localStorage.setItem(PROGRESS_MAP_KEY, JSON.stringify(map));
  } catch {}
}

export function clearSavedProgress(goalId?: string, eventId?: string, title?: string) {
  try {
    const raw = localStorage.getItem(PROGRESS_MAP_KEY);
    if (!raw) return;
    const map: Record<string, SavedSessionProgress> = JSON.parse(raw);
    const keys = [
      goalId ? `goal_${goalId}` : null,
      eventId ? `evt_${eventId}` : null,
      title ? `title_${title.trim().toLowerCase()}` : null
    ].filter(Boolean) as string[];

    keys.forEach(k => delete map[k]);
    localStorage.setItem(PROGRESS_MAP_KEY, JSON.stringify(map));
  } catch {}
}

export function triggerFocusTimer(params: {
  title: string;
  duration: number; // in minutes
  eventId?: string;
  goalId?: string;
  category?: string;
  color?: string;
  previousSessionNote?: string;
  subSteps?: SessionSubStep[];
  initialStepId?: string;
  initialSavedStepKeys?: string[];
  autoStart?: boolean;
  openModal?: boolean;
}) {
  unlockAudioEngine();
  window.dispatchEvent(new CustomEvent("open_focus_timer", { detail: params }));
}

export function pauseFocusTimer() {
  unlockAudioEngine();
  window.dispatchEvent(new CustomEvent("focus_timer_pause"));
}

export function resumeFocusTimer() {
  unlockAudioEngine();
  window.dispatchEvent(new CustomEvent("focus_timer_resume"));
}

export function finishFocusTimer() {
  window.dispatchEvent(new CustomEvent("focus_timer_finish"));
}

export function updateActiveTimerSubSteps(subSteps: SessionSubStep[]) {
  window.dispatchEvent(new CustomEvent("focus_timer_update_substeps", { detail: { subSteps } }));
}

export function setActiveTimerDuration(durationMinutes: number) {
  window.dispatchEvent(new CustomEvent("focus_timer_set_duration", { detail: { durationMinutes } }));
}

export function jumpFocusTimerToStep(stepId: string, autoStart?: boolean) {
  unlockAudioEngine();
  window.dispatchEvent(new CustomEvent("focus_timer_jump_step", { detail: { stepId, autoStart } }));
}

export function getActiveTimerSnapshot(): ActiveTimerData | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed: ActiveTimerData = JSON.parse(raw);
    if (parsed.isRunning && parsed.targetEndTime) {
      const remaining = Math.max(0, Math.round((parsed.targetEndTime - Date.now()) / 1000));
      return { ...parsed, timeRemaining: remaining };
    }
    return parsed;
  } catch {
    return null;
  }
}

interface FocusTimerModalProps {
  isOpen?: boolean;
  onClose?: () => void;
  sessionTitle?: string;
  initialDurationMinutes?: number;
  eventId?: string;
  goalId?: string;
  category?: string;
  color?: string;
  previousSessionNote?: string;
  subSteps?: SessionSubStep[];
  goals?: Goal[];
  onUpdateGoalChapters?: (goalId: string, chapters: { id: string; title: string; completed: boolean }[]) => void;
  onCompleteSession: (
    eventId?: string,
    goalId?: string,
    note?: string,
    title?: string,
    options?: { savedStepKeys?: string[]; sessionStartedAt?: number }
  ) => void;
  onExtendEventDuration?: (eventId: string, deltaMins: number) => void;
  onUpdateGoalKnowledgeHub?: (goalId: string, hub: GoalKnowledgeHub) => void;
  onSaveStepCarryoverNote?: (
    goalId: string,
    stepId: string,
    stepTitle: string,
    note: string,
    eventId?: string
  ) => void;
  popoutMode?: "notes" | "queue" | "focus" | null;
  popoutGoalId?: string | null;
}

function resolveAndBalanceSubSteps(
  rawSubSteps: SessionSubStep[] | undefined,
  goalId?: string,
  sessionTitle?: string,
  sessionMinutes: number = 60,
  goalsList?: Goal[]
): SessionSubStep[] | undefined {
  let targetGoal: Goal | undefined;
  if (goalsList && goalsList.length > 0) {
    targetGoal = (goalId ? goalsList.find(g => g.id === goalId) : undefined)
      || (sessionTitle ? goalsList.find(g => g.name.toLowerCase() === sessionTitle.toLowerCase()) : undefined);
  }
  if (!targetGoal) {
    try {
      const rawCached = localStorage.getItem("cached_goals");
      if (rawCached) {
        const parsedGoals: Goal[] = JSON.parse(rawCached);
        targetGoal = (goalId ? parsedGoals.find(g => g.id === goalId) : undefined)
          || (sessionTitle ? parsedGoals.find(g => g.name.toLowerCase() === sessionTitle.toLowerCase()) : undefined);
      }
    } catch {}
  }

  let steps: SessionSubStep[] | undefined = rawSubSteps && rawSubSteps.length > 0 ? [...rawSubSteps] : undefined;

  // Enrich rawSubSteps with carryover notes & step metadata stored on targetGoal if missing
  if (steps && targetGoal) {
    const goalPool = [...(targetGoal.subtasks || []), ...(targetGoal.subSteps || [])];
    steps = steps.map(s => {
      const match = goalPool.find(
        g => (g.id === s.id || g.title.trim().toLowerCase() === s.title.trim().toLowerCase())
      );
      if (!match) return s;
      return {
        ...s,
        enabled: s.enabled ?? match.enabled,
        stepType: s.stepType ?? match.stepType,
        assignedLinkNoteId: s.assignedLinkNoteId ?? match.assignedLinkNoteId,
        assignedLinkUrl: s.assignedLinkUrl ?? match.assignedLinkUrl,
        assignedLinkTitle: s.assignedLinkTitle ?? match.assignedLinkTitle,
        lastTestScore: s.lastTestScore ?? match.lastTestScore,
        carryoverNote: s.carryoverNote ?? match.carryoverNote,
        carryoverNoteDate: s.carryoverNoteDate ?? match.carryoverNoteDate
      };
    });
  }

  // If no explicit subSteps were provided, try to inherit from goal
  if (!steps && targetGoal) {
    if (targetGoal.subSteps && targetGoal.subSteps.length > 0) {
      steps = targetGoal.subSteps.map(s => {
        const matchTask = targetGoal?.subtasks?.find(
          t => t.id === s.id || t.title.trim().toLowerCase() === s.title.trim().toLowerCase()
        );
        return {
          ...s,
          enabled: s.enabled ?? matchTask?.enabled,
          stepType: s.stepType ?? matchTask?.stepType,
          assignedLinkNoteId: s.assignedLinkNoteId ?? matchTask?.assignedLinkNoteId,
          assignedLinkUrl: s.assignedLinkUrl ?? matchTask?.assignedLinkUrl,
          assignedLinkTitle: s.assignedLinkTitle ?? matchTask?.assignedLinkTitle,
          lastTestScore: s.lastTestScore ?? matchTask?.lastTestScore,
          carryoverNote: s.carryoverNote ?? matchTask?.carryoverNote,
          carryoverNoteDate: s.carryoverNoteDate ?? matchTask?.carryoverNoteDate
        };
      });
    } else if (targetGoal.subtasks && targetGoal.subtasks.length > 0) {
      steps = targetGoal.subtasks.map(subTaskToSessionSubStep);
    }
  }

  if (!steps || steps.length === 0) return undefined;

  // Check if active steps sum to less than total session minutes (e.g. 15m review for a 60m session)
  const totalAllocated = steps.reduce(
    (sum, s) => sum + (isStepActive(s) ? (Number(s.durationMinutes) || 10) : 0),
    0
  );
  if (sessionMinutes > totalAllocated && (sessionMinutes - totalAllocated) >= 5) {
    const remainderMins = sessionMinutes - totalAllocated;
    const remainderTitle = sessionTitle ? `${sessionTitle} Practice & Focus` : "Core Practice & Deep Focus";
    steps.push({
      id: `step_remainder_${Date.now()}`,
      title: remainderTitle,
      durationMinutes: remainderMins,
      completed: false
    });
  }

  return steps;
}

export default function FocusTimerModal({
  isOpen: propIsOpen,
  onClose: propOnClose,
  sessionTitle: propSessionTitle,
  initialDurationMinutes: propInitialDurationMinutes,
  eventId: propEventId,
  goalId: propGoalId,
  category: propCategory,
  color: propColor = "#6366f1",
  previousSessionNote: propPreviousSessionNote,
  subSteps: propSubSteps,
  goals,
  onUpdateGoalChapters,
  onCompleteSession,
  onExtendEventDuration,
  onUpdateGoalKnowledgeHub,
  onSaveStepCarryoverNote,
  popoutMode = null,
  popoutGoalId = null
}: FocusTimerModalProps) {
  const isPanelOnlyPopout = popoutMode === "notes" || popoutMode === "queue";
  // Live Study Notes & Scratchpad State
  const [showLiveNotes, setShowLiveNotes] = useState(popoutMode === "notes");
  const focusPopout = useDocumentPopout();
  const notesPopout = useDocumentPopout();
  const queuePopout = useDocumentPopout();
  useEffect(() => {
    if (!showLiveNotes && notesPopout.isPoppedOut) {
      notesPopout.closePopout();
    }
  }, [showLiveNotes, notesPopout.isPoppedOut, notesPopout.closePopout]);
  const [liveNoteTitle, setLiveNoteTitle] = useState("");
  const liveNoteAlreadyOrganizedRef = useRef(false);
  const [liveNoteContent, setLiveNoteContent] = useState("");
  const [liveNoteRichHtml, setLiveNoteRichHtml] = useState<string | undefined>(undefined);
  const latestLiveRichHtmlRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    latestLiveRichHtmlRef.current = liveNoteRichHtml;
  }, [liveNoteRichHtml]);
  const [liveNoteQuestion, setLiveNoteQuestion] = useState("");
  const [liveNoteAnswer, setLiveNoteAnswer] = useState("");
  const [liveNoteExplanation, setLiveNoteExplanation] = useState("");
  const [liveNoteMcqOptions, setLiveNoteMcqOptions] = useState<string[]>(["", "", "", ""]);
  const [liveNoteMcqCorrectIndex, setLiveNoteMcqCorrectIndex] = useState<number>(0);
  const [liveNoteMultiSelectIndices, setLiveNoteMultiSelectIndices] = useState<number[]>([0]);
  const [liveNoteTrueFalseAnswer, setLiveNoteTrueFalseAnswer] = useState<"true" | "false">("true");
  const [liveNoteTerm, setLiveNoteTerm] = useState("");
  const [liveNoteDefinition, setLiveNoteDefinition] = useState("");
  const [liveNoteTableHeaders, setLiveNoteTableHeaders] = useState<string[]>(() => createEmptyTableHeaders(3));
  const [liveNoteTableRows, setLiveNoteTableRows] = useState<string[][]>(() => createEmptyTableRows(3, 3));
  const [liveNoteUrl, setLiveNoteUrl] = useState("");
  const [liveNoteUrlContext, setLiveNoteUrlContext] = useState("");
  const [liveNoteRequiresLogin, setLiveNoteRequiresLogin] = useState(false);
  const [liveNoteAssignReading, setLiveNoteAssignReading] = useState(true);
  const [liveNoteCreatePassageQuiz, setLiveNoteCreatePassageQuiz] = useState(true);
  const [extractOnUrlSave, setExtractOnUrlSave] = useState(true);
  const [isExtractingLiveUrl, setIsExtractingLiveUrl] = useState(false);
  const [liveUploadVideoFile, setLiveUploadVideoFile] = useState<File | null>(null);
  const [liveUploadTranscriptFile, setLiveUploadTranscriptFile] = useState<File | null>(null);
  const [liveUploadTranscriptText, setLiveUploadTranscriptText] = useState("");
  const [isExtractingLiveUpload, setIsExtractingLiveUpload] = useState(false);
  const [liveUploadInputKey, setLiveUploadInputKey] = useState(0);
  const [liveNoteCategory, setLiveNoteCategory] = useState<StudyArtifactNote["category"] | "video_upload" | "reading_url">("concept");
  const liveNoteQuestionRef = useRef<HTMLTextAreaElement>(null);
  const liveNoteTermRef = useRef<HTMLInputElement>(null);
  const liveNoteUrlRef = useRef<HTMLInputElement>(null);
  const liveNoteTitleRef = useRef<HTMLInputElement>(null);
  const liveNoteQuickContentRef = useRef<HTMLTextAreaElement>(null);
  const liveNoteChoiceInputRefs = useRef<(HTMLInputElement | null)[]>([]);
  const pendingLiveChoiceFocusIdxRef = useRef<number | null>(null);
  const shouldFocusLiveNoteInputRef = useRef(false);
  const prevShowLiveNotesRef = useRef(false);
  const liveScreenshotFileInputRef = useRef<HTMLInputElement>(null);
  const [liveNoteScreenshots, setLiveNoteScreenshots] = useState<string[]>([]);
  const [isCapturingScreenshot, setIsCapturingScreenshot] = useState(false);
  const [isProcessingLivePasteImages, setIsProcessingLivePasteImages] = useState(false);
  const [showLiveAttachments, setShowLiveAttachments] = useState(false);
  const [screenshotFallbackNotice, setScreenshotFallbackNotice] = useState<string | null>(null);
  const [lightboxScreenshotUrl, setLightboxScreenshotUrl] = useState<string | null>(null);
  const [noteSavedFeedback, setNoteSavedFeedback] = useState<string | null>(null);
  const [allowDuplicateLiveNoteSave, setAllowDuplicateLiveNoteSave] = useState(false);
  const [blockedDuplicateLiveSave, setBlockedDuplicateLiveSave] = useState(false);
  const [showLiveSmartPaste, setShowLiveSmartPaste] = useState(false);
  const [showLiveAskAI, setShowLiveAskAI] = useState(false);
  const [showKnowledgeHubModal, setShowKnowledgeHubModal] = useState(false);
  const [knowledgeHubInitialTab, setKnowledgeHubInitialTab] = useState<"notes" | "tester" | "flashcards" | "overview">("notes");
  const [knowledgeHubInitialNoteId, setKnowledgeHubInitialNoteId] = useState<string | null>(null);
  const [knowledgeHubInitialTestId, setKnowledgeHubInitialTestId] = useState<string | null>(null);
  const [showAnkiQueue, setShowAnkiQueue] = useState(popoutMode === "queue");
  useEffect(() => {
    if (!showAnkiQueue && queuePopout.isPoppedOut) {
      queuePopout.closePopout();
    }
  }, [showAnkiQueue, queuePopout.isPoppedOut, queuePopout.closePopout]);
  const ankiQueueCardRef = useRef<HTMLDivElement>(null);
  const [activeReaderNoteId, setActiveReaderNoteId] = useState<string | null>(null);
  const [lockItInNote, setLockItInNote] = useState<StudyArtifactNote | null>(null);
  const [showLiveHistoryModal, setShowLiveHistoryModal] = useState(false);
  const [showLiveNoteTypePicker, setShowLiveNoteTypePicker] = useState(false);
  const [isGeneratingPassageTest, setIsGeneratingPassageTest] = useState(false);
  const [liveReaderQuizError, setLiveReaderQuizError] = useState<string | null>(null);

  // Embedded Self Test Panel State
  const [showSelfTestPanel, setShowSelfTestPanel] = useState(false);
  const [activeSelfTest, setActiveSelfTest] = useState<KnowledgeTestArtifact | null>(null);
  const [selfTestAnswers, setSelfTestAnswers] = useState<Record<string, number>>({});
  const [selfTestMultiAnswers, setSelfTestMultiAnswers] = useState<Record<string, number[]>>({});
  const [selfTestSubmitted, setSelfTestSubmitted] = useState(false);
  const [isGeneratingSelfTest, setIsGeneratingSelfTest] = useState(false);
  const [selfTestSourceMode, setSelfTestSourceMode] = useState<TestSourceMode>("hybrid");
  const [selfTestError, setSelfTestError] = useState<string | null>(null);
  const [selfTestReadingRecs, setSelfTestReadingRecs] = useState<ReadingRecommendationItem[]>([]);
  const [isGeneratingSelfTestReadings, setIsGeneratingSelfTestReadings] = useState(false);
  const [generatingSelfTestLessonTarget, setGeneratingSelfTestLessonTarget] = useState<{ qId: string; style: TopicLessonStyle } | null>(null);
  const [generatedSelfTestLessonNoteByQId, setGeneratedSelfTestLessonNoteByQId] = useState<Record<string, string>>({});
  const [standaloneGeneratedLessonsByQId, setStandaloneGeneratedLessonsByQId] = useState<Record<string, StudyArtifactNote>>({});
  const [selfTestLessonErrorByQId, setSelfTestLessonErrorByQId] = useState<Record<string, string>>({});
  const [reviewedCustomStepLinkIds, setReviewedCustomStepLinkIds] = useState<Record<string, boolean>>({});

  const [timerState, setTimerState] = useState<ActiveTimerData | null>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed: ActiveTimerData = JSON.parse(saved);
        if (parsed.isRunning && parsed.targetEndTime) {
          const remaining = Math.max(0, Math.round((parsed.targetEndTime - Date.now()) / 1000));
          if (remaining <= 0) {
            return {
              ...parsed,
              timeRemaining: 0,
              isRunning: false,
              isCompleted: true,
              isOpen: true,
              isMinimized: false
            };
          }
          return {
            ...parsed,
            timeRemaining: remaining
          };
        }
        return parsed;
      }
    } catch {}
    return null;
  });

  // Keep timer state synced live across browser tabs / monitor windows
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY) return;
      if (!e.newValue) {
        if (!popoutMode) setTimerState(null);
        return;
      }
      try {
        const parsed: ActiveTimerData = JSON.parse(e.newValue);
        setTimerState(parsed);
      } catch {}
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [popoutMode]);

  // Ensure ?popout=focus never renders a blank screen if localStorage has no active session
  useEffect(() => {
    if (popoutMode !== "focus") return;
    if (timerState && timerState.isOpen && !timerState.isMinimized) return;
    if (timerState && (!timerState.isOpen || timerState.isMinimized)) {
      setTimerState({ ...timerState, isOpen: true, isMinimized: false });
      return;
    }
    const targetGoal = (popoutGoalId ? goals?.find(g => g.id === popoutGoalId) : undefined) || goals?.[0];
    if (!targetGoal) return;
    const mins = Math.max(5, Number(targetGoal.durationMinutes) || 60);
    setTimerState({
      isOpen: true,
      isMinimized: false,
      title: targetGoal.name,
      category: targetGoal.category || "Focus",
      color: targetGoal.color || "#6366f1",
      goalId: targetGoal.id,
      totalSec: mins * 60,
      timeRemaining: mins * 60,
      isRunning: false,
      isCompleted: false,
      targetEndTime: null,
      sessionTakeawayNote: "",
      subSteps: resolveAndBalanceSubSteps(undefined, targetGoal.id, targetGoal.name, mins, goals)
    });
  }, [popoutMode, popoutGoalId, goals, timerState]);

  // Close OS floating window if main timer is closed or minimized
  useEffect(() => {
    if (focusPopout.isPoppedOut && (!timerState || !timerState.isOpen || timerState.isMinimized)) {
      focusPopout.closePopout();
    }
  }, [focusPopout.isPoppedOut, focusPopout.closePopout, timerState?.isOpen, timerState?.isMinimized]);

  const timerWindow = useFloatingWindow({
    id: "focus-timer",
    isOpen: Boolean(timerState?.isOpen && !timerState?.isMinimized),
    minWidth: 340,
    minHeight: 360,
    baseZIndex: 50,
    getDefaultRect: (vpW, vpH) => {
      const width = Math.min(520, Math.max(360, Math.round(vpW * 0.4)));
      const height = Math.min(vpH - 32, 860);
      return {
        x: Math.max(16, vpW - width - 20),
        y: 16,
        width,
        height,
      };
    },
  });

  // Sound Settings State
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    const saved = localStorage.getItem(SOUND_ENABLED_KEY);
    return saved !== null ? saved === "true" : true;
  });

  const [soundChoice, setSoundChoice] = useState<SoundType>(() => {
    const saved = localStorage.getItem(SOUND_PREF_KEY) as SoundType;
    return saved || "tibetan_bell";
  });

  const [soundVolume, setSoundVolume] = useState<number>(() => {
    const saved = localStorage.getItem(VOLUME_PREF_KEY);
    return saved ? Number(saved) : 90;
  });

  const [repeatSound, setRepeatSound] = useState<boolean>(() => {
    const saved = localStorage.getItem(REPEAT_SOUND_KEY);
    return saved !== null ? saved === "true" : true;
  });

  // Phase End Sound Enabled state
  const [phaseSoundEnabled, setPhaseSoundEnabled] = useState<boolean>(() => {
    const saved = localStorage.getItem(PHASE_SOUND_ENABLED_KEY);
    return saved !== null ? saved === "true" : true;
  });
  const [isTestingPhaseSound, setIsTestingPhaseSound] = useState<boolean>(false);

  const handleTestPhaseSound = () => {
    unlockAudioEngine();
    setIsTestingPhaseSound(true);
    playPhaseEndChime(soundVolume);
    setTimeout(() => setIsTestingPhaseSound(false), 2200);
  };

  // Ambient Focus Soundscape Generator State
  const [activeSoundscape, setActiveSoundscape] = useState<SoundscapeType>("none");
  const [soundscapeVolume, setSoundscapeVolume] = useState<number>(() => soundscapeEngine.getVolume());

  const handleToggleSoundscape = (type: SoundscapeType) => {
    if (activeSoundscape === type) {
      soundscapeEngine.stop();
      setActiveSoundscape("none");
    } else {
      soundscapeEngine.play(type);
      setActiveSoundscape(type);
    }
  };

  const handleSoundscapeVolumeChange = (newVol: number) => {
    setSoundscapeVolume(newVol);
    soundscapeEngine.setVolume(newVol);
  };

  const [showAudioSettings, setShowAudioSettings] = useState<boolean>(false);
  const [showSubStepsEditor, setShowSubStepsEditor] = useState<boolean>(false);
  const [showCustomBreakdownBuilder, setShowCustomBreakdownBuilder] = useState<boolean>(false);
  const [draftSubSteps, setDraftSubSteps] = useState<SessionSubStep[]>([]);
  const [draggedDraftIdx, setDraggedDraftIdx] = useState<number | null>(null);
  const [dragOverDraftIdx, setDragOverDraftIdx] = useState<number | null>(null);
  const [isTestingSound, setIsTestingSound] = useState<boolean>(false);
  const [isAlarmRinging, setIsAlarmRinging] = useState<boolean>(false);
  const [isGeneratingAiSteps, setIsGeneratingAiSteps] = useState<boolean>(false);
  
  // Custom Session Templates state
  const [customTemplates, setCustomTemplates] = useState<CustomSessionTemplate[]>(() => {
    try {
      const raw = localStorage.getItem(CUSTOM_TEMPLATES_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) {
      console.error("Error loading custom templates:", e);
    }
    return DEFAULT_CUSTOM_TEMPLATES;
  });

  const [templateTab, setTemplateTab] = useState<"presets" | "custom">("presets");
  const [templateFeedbackMessage, setTemplateFeedbackMessage] = useState<string | null>(null);

  const [templateEditorState, setTemplateEditorState] = useState<{
    isOpen: boolean;
    mode: "create_from_current" | "create_blank" | "edit";
    templateId?: string;
    name: string;
    icon: string;
    description: string;
    steps: { id: string; title: string; durationMinutes: number; description?: string }[];
  } | null>(null);
  
  // Phase transition notification banner state
  const [phaseTransitionNotice, setPhaseTransitionNotice] = useState<{
    phaseTitle: string;
    phaseNum: number;
    totalPhases: number;
    durationMins: number;
  } | null>(null);

  // Per-Step Carryover Note inline editing inside FocusTimerModal
  const [editingStepNoteId, setEditingStepNoteId] = useState<string | null>(null);
  const [editingStepNoteText, setEditingStepNoteText] = useState<string>("");
  const [bottomNoteTargetStepId, setBottomNoteTargetStepId] = useState<string>("");
  const [bottomStepSavedToast, setBottomStepSavedToast] = useState<string | null>(null);
  const [stepDonePrompt, setStepDonePrompt] = useState<{
    stepId: string;
    stepTitle: string;
    stepIndex: number;
    existingCarryoverNote?: string;
    nextStepIndex: number | null;
    nextStepTitle?: string;
    isLastStep: boolean;
    wasRunning: boolean;
    alreadyAtNextStep: boolean;
  } | null>(null);
  const [stepDoneNoteDraft, setStepDoneNoteDraft] = useState<string>("");

  const manualStepJumpRef = useRef<boolean>(false);

  const goalsRef = useRef(goals);
  goalsRef.current = goals;

  const onCompleteRef = useRef(onCompleteSession);
  onCompleteRef.current = onCompleteSession;

  const onExtendRef = useRef(onExtendEventDuration);
  onExtendRef.current = onExtendEventDuration;

  const onSaveStepNoteRef = useRef(onSaveStepCarryoverNote);
  onSaveStepNoteRef.current = onSaveStepCarryoverNote;

  const timerStateRef = useRef<ActiveTimerData | null>(timerState);
  timerStateRef.current = timerState;

  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;

  const soundChoiceRef = useRef(soundChoice);
  soundChoiceRef.current = soundChoice;

  const soundVolumeRef = useRef(soundVolume);
  soundVolumeRef.current = soundVolume;

  const repeatSoundRef = useRef(repeatSound);
  repeatSoundRef.current = repeatSound;

  const lastCompletedTargetRef = useRef<number | null>(null);
  const alarmTimeoutIdsRef = useRef<number[]>([]);
  const titleFlashIntervalRef = useRef<number | null>(null);
  const originalDocTitleRef = useRef<string | null>(null);

  const clearCompletionAlarmEffects = () => {
    alarmTimeoutIdsRef.current.forEach(id => window.clearTimeout(id));
    alarmTimeoutIdsRef.current = [];
    if (titleFlashIntervalRef.current !== null) {
      window.clearInterval(titleFlashIntervalRef.current);
      titleFlashIntervalRef.current = null;
    }
    if (originalDocTitleRef.current !== null) {
      document.title = originalDocTitleRef.current;
      originalDocTitleRef.current = null;
    }
  };

  // Persist sound settings
  useEffect(() => {
    localStorage.setItem(SOUND_ENABLED_KEY, String(soundEnabled));
    localStorage.setItem("sound_alerts_enabled", String(soundEnabled));
  }, [soundEnabled]);

  // Keep sound toggle in sync with SettingsView
  useEffect(() => {
    const handlePrefChanged = (e: Event) => {
      const detail = (e as CustomEvent<{ enabled?: boolean }>).detail;
      if (typeof detail?.enabled === "boolean") {
        setSoundEnabled(detail.enabled);
      }
    };
    window.addEventListener("focus_sound_pref_changed", handlePrefChanged as EventListener);
    return () => {
      window.removeEventListener("focus_sound_pref_changed", handlePrefChanged as EventListener);
    };
  }, []);

  // Unlock AudioContext on first interaction whenever a timer is active (handles page reloads)
  useEffect(() => {
    if (!timerState?.isRunning) return;
    const handleGestureUnlock = () => {
      if (!globalAudioCtx || globalAudioCtx.state !== "running") {
        unlockAudioEngine();
      }
    };
    window.addEventListener("pointerdown", handleGestureUnlock, { passive: true });
    window.addEventListener("keydown", handleGestureUnlock, { passive: true });
    return () => {
      window.removeEventListener("pointerdown", handleGestureUnlock);
      window.removeEventListener("keydown", handleGestureUnlock);
    };
  }, [timerState?.isRunning]);

  useEffect(() => {
    return () => {
      clearCompletionAlarmEffects();
    };
  }, []);

  useEffect(() => {
    localStorage.setItem(SOUND_PREF_KEY, soundChoice);
  }, [soundChoice]);

  useEffect(() => {
    localStorage.setItem(VOLUME_PREF_KEY, String(soundVolume));
  }, [soundVolume]);

  useEffect(() => {
    localStorage.setItem(REPEAT_SOUND_KEY, String(repeatSound));
  }, [repeatSound]);

  useEffect(() => {
    localStorage.setItem(PHASE_SOUND_ENABLED_KEY, String(phaseSoundEnabled));
  }, [phaseSoundEnabled]);

  const activeGoal = useMemo(() => {
    if (!goals || goals.length === 0) return null;
    if (popoutMode && popoutGoalId) {
      const byPopoutId = goals.find(g => g.id === popoutGoalId);
      if (byPopoutId) return byPopoutId;
    }
    if (!timerState) {
      return isPanelOnlyPopout ? goals[0] || null : null;
    }
    if (timerState.goalId) {
      const byId = goals.find(g => g.id === timerState.goalId);
      if (byId) return byId;
    }
    const normTitle = timerState.title.trim().toLowerCase();
    return goals.find(g => g.name.trim().toLowerCase() === normTitle) || null;
  }, [goals, timerState?.goalId, timerState?.title, popoutMode, popoutGoalId, isPanelOnlyPopout]);

  // Keep open/paused timer subSteps synchronized with latest activeGoal step carryover notes
  useEffect(() => {
    if (!activeGoal) return;
    const goalPool = [...(activeGoal.subtasks || []), ...(activeGoal.subSteps || [])];
    if (goalPool.length === 0) return;

    setTimerState((prev) => {
      if (!prev || !prev.subSteps || prev.subSteps.length === 0) return prev;
      let changed = false;
      const syncedSteps = prev.subSteps.map((s) => {
        const normTitle = s.title.trim().toLowerCase();
        const match = goalPool.find(
          g => g.id === s.id || (normTitle && g.title.trim().toLowerCase() === normTitle)
        );
        if (!match) return s;
        const nextNote = match.carryoverNote;
        const nextDate = match.carryoverNoteDate;
        if (nextNote !== s.carryoverNote || nextDate !== s.carryoverNoteDate) {
          changed = true;
          return {
            ...s,
            carryoverNote: nextNote,
            carryoverNoteDate: nextDate
          };
        }
        return s;
      });
      if (!changed) return prev;
      const nextState = { ...prev, subSteps: syncedSteps };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));
      } catch {}
      return nextState;
    });
  }, [activeGoal]);

  const incompleteChapters = useMemo(() => {
    return activeGoal?.chapters?.filter(c => !c.completed) || [];
  }, [activeGoal?.chapters]);

  const currentSectionChapter = incompleteChapters[0] || null;
  const nextSectionChapter = incompleteChapters[1] || null;

  const handleToggleChapter = (chapterId: string) => {
    if (!activeGoal || !activeGoal.chapters || !onUpdateGoalChapters) return;
    const updated = activeGoal.chapters.map(ch => ch.id === chapterId ? { ...ch, completed: !ch.completed } : ch);
    onUpdateGoalChapters(activeGoal.id, updated);
  };

  const isSafeHttpUrl = (raw?: string) => {
    if (!raw) return false;
    try {
      const parsed = new URL(raw.trim());
      return parsed.protocol === "http:" || parsed.protocol === "https:";
    } catch {
      return false;
    }
  };

  const isLikelyLoginProtectedUrl = (raw?: string) => {
    if (!raw) return false;
    return /(?:coursera\.org|udemy\.com|edx\.org|pluralsight\.com|linkedin\.com\/learning|skillshare\.com|codecademy\.com|datacamp\.com|frontendmasters\.com|egghead\.io|laracasts\.com|oreilly\.com)/i.test(raw);
  };

  const loginStudyLinks = useMemo(() => {
    if (!activeGoal?.knowledgeHub?.notes) return [];
    return sortReadingLinksForStudy(
      activeGoal.knowledgeHub.notes.filter(
        n => isTrackedReadingNote(n) && (n.category !== "url" || isSafeHttpUrl(n.url))
      )
    );
  }, [activeGoal?.knowledgeHub?.notes]);

  const activeReaderNote = useMemo(() => {
    if (!activeReaderNoteId || !activeGoal?.knowledgeHub?.notes) return null;
    return activeGoal.knowledgeHub.notes.find(n => n.id === activeReaderNoteId) || null;
  }, [activeReaderNoteId, activeGoal?.knowledgeHub?.notes]);

  const dueFlashcardsCount = useMemo(() => {
    const cards = activeGoal?.knowledgeHub?.flashcards || [];
    return cards.filter(c => isFlashcardDue(c)).length;
  }, [activeGoal?.knowledgeHub?.flashcards]);

  const persistGoalKnowledgeHub = (goalId: string, updatedHub: GoalKnowledgeHub) => {
    if (onUpdateGoalKnowledgeHub) {
      onUpdateGoalKnowledgeHub(goalId, updatedHub);
    }
    try {
      const raw = localStorage.getItem("cached_goals");
      if (raw) {
        const cached: Goal[] = JSON.parse(raw);
        const next = cached.map(g => g.id === goalId ? { ...g, knowledgeHub: updatedHub } : g);
        localStorage.setItem("cached_goals", JSON.stringify(next));
      }
    } catch {}
  };

  const handleRateLiveReadingLink = (noteId: string, rating: SrsRating) => {
    if (!activeGoal?.knowledgeHub) return;
    const updatedNotes = activeGoal.knowledgeHub.notes.map(n =>
      n.id === noteId ? applySrsRatingToReadingLink(n, rating) : n
    );
    persistGoalKnowledgeHub(activeGoal.id, {
      ...activeGoal.knowledgeHub,
      notes: updatedNotes
    });
  };

  const handleUndoLiveReadingLink = (previousSnapshot: StudyArtifactNote) => {
    if (!activeGoal?.knowledgeHub) return;
    const updatedNotes = activeGoal.knowledgeHub.notes.map(n =>
      n.id === previousSnapshot.id ? previousSnapshot : n
    );
    persistGoalKnowledgeHub(activeGoal.id, {
      ...activeGoal.knowledgeHub,
      notes: updatedNotes
    });
  };

  const handleSaveLiveReadingProgress = (noteId: string, progressText: string) => {
    if (!activeGoal?.knowledgeHub) return;
    const updatedNotes = activeGoal.knowledgeHub.notes.map(n =>
      n.id === noteId ? updateReadingLinkProgressNote(n, progressText) : n
    );
    persistGoalKnowledgeHub(activeGoal.id, {
      ...activeGoal.knowledgeHub,
      notes: updatedNotes
    });
  };

  const handleToggleLiveLinkAssignment = (noteId: string) => {
    if (!activeGoal?.knowledgeHub) return;
    const nowIso = new Date().toISOString();
    const updatedNotes = activeGoal.knowledgeHub.notes.map(n => {
      if (n.id !== noteId) return n;
      if (isReadingLinkDue(n)) {
        return applySrsRatingToReadingLink(n, "good");
      }
      return {
        ...n,
        reviewCompleted: false,
        nextReviewAt: nowIso,
        updatedAt: nowIso
      };
    });
    persistGoalKnowledgeHub(activeGoal.id, {
      ...activeGoal.knowledgeHub,
      notes: updatedNotes
    });
  };

  const handleRemoveLiveNoteFromQueue = (noteId: string) => {
    if (!activeGoal?.knowledgeHub) return;
    const target = activeGoal.knowledgeHub.notes.find(n => n.id === noteId);
    if (!target) return;
    if (activeReaderNoteId === noteId) setActiveReaderNoteId(null);
    persistGoalKnowledgeHub(activeGoal.id, {
      ...activeGoal.knowledgeHub,
      notes: activeGoal.knowledgeHub.notes.map(n =>
        n.id === noteId ? removeNoteFromReadingQueue(n) : n
      )
    });
    setNoteSavedFeedback(`Removed "${target.title}" from queue (still saved in Hub).`);
    setTimeout(() => setNoteSavedFeedback(null), 3500);
  };

  const handleDeleteLiveQueueNote = (noteId: string) => {
    if (!activeGoal?.knowledgeHub) return;
    const target = activeGoal.knowledgeHub.notes.find(n => n.id === noteId);
    if (activeReaderNoteId === noteId) setActiveReaderNoteId(null);
    persistGoalKnowledgeHub(activeGoal.id, {
      ...activeGoal.knowledgeHub,
      notes: activeGoal.knowledgeHub.notes.filter(n => n.id !== noteId)
    });
    setNoteSavedFeedback(
      target ? `Deleted "${target.title}" from your Study Hub.` : "Deleted card from your Study Hub."
    );
    setTimeout(() => setNoteSavedFeedback(null), 3500);
  };

  const handleGenerateLiveTestFromPassage = async (
    note: StudyArtifactNote,
    hubOverride?: GoalKnowledgeHub,
    options?: { openQuizAfter?: boolean }
  ) => {
    const shouldOpenQuizAfter = options?.openQuizAfter !== false;
    const targetGoalId = activeGoal?.id;
    if (!activeGoal || !targetGoalId || isGeneratingPassageTest) return;
    setIsGeneratingPassageTest(true);
    setLiveReaderQuizError(null);
    setNoteSavedFeedback(
      note.screenshots && note.screenshots.length > 0
        ? `Reading "${note.title}" (text + ${note.screenshots.length} page image${note.screenshots.length > 1 ? "s" : ""}) and creating quiz...`
        : `Reading "${note.title}" and creating quiz...`
    );

    try {
      const resolvedImages = note.screenshots?.length
        ? await resolveImageRefsToDataUrls(note.screenshots, 6)
        : [];

      const res = await fetch("/api/coach/generate-from-passage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: note.title || "Reading Passage",
          goalTitle: activeGoal.name,
          goalCategory: activeGoal.category || "General",
          chapterTitle:
            note.chapterTitle ||
            (activeGoal.chapters && activeGoal.chapters.find(c => !c.completed)?.title) ||
            (activeGoal.chapters && activeGoal.chapters[0]?.title) ||
            "",
          content: note.content || "",
          images: resolvedImages,
          questionCount: 6
        })
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.test) {
        const errMsg = data?.error || "Could not create practice questions from this Reading Passage.";
        setLiveReaderQuizError(errMsg);
        setNoteSavedFeedback(errMsg);
        setTimeout(() => setNoteSavedFeedback(null), res.status === 429 || res.status === 503 ? 8500 : 5500);
        return;
      }

      const newTest: KnowledgeTestArtifact = data.test;
      const latestGoalHub = goalsRef.current.find(g => g.id === targetGoalId)?.knowledgeHub;
      const workingHub = latestGoalHub || hubOverride || activeGoal.knowledgeHub || {
        notes: [],
        tests: [],
        flashcards: [],
        overallMasteryScore: 0
      };
      persistGoalKnowledgeHub(targetGoalId, {
        ...workingHub,
        tests: [newTest, ...workingHub.tests]
      });

      if (shouldOpenQuizAfter) {
        setActiveReaderNoteId(null);
        setKnowledgeHubInitialTab("tester");
        setKnowledgeHubInitialNoteId(null);
        setKnowledgeHubInitialTestId(newTest.id);
        setShowKnowledgeHubModal(true);
        setNoteSavedFeedback(`Created ${newTest.questions.length} quiz questions from "${note.title}"!`);
      } else {
        setNoteSavedFeedback(
          `Saved "${note.title}" & created ${newTest.questions.length} quiz questions in Study Hub (open Knowledge Tester when ready).`
        );
      }
      setTimeout(() => setNoteSavedFeedback(null), shouldOpenQuizAfter ? 5000 : 6500);
    } catch (err) {
      console.warn("Live reading passage quiz generation failed:", err);
      const errMsg = "Could not create practice questions from this Reading Passage. Please try again.";
      setLiveReaderQuizError(errMsg);
      setNoteSavedFeedback(errMsg);
      setTimeout(() => setNoteSavedFeedback(null), 5000);
    } finally {
      setIsGeneratingPassageTest(false);
    }
  };

  const goalLinkOptions = useMemo(() => {
    const notesLinks = (activeGoal?.knowledgeHub?.notes || [])
      .filter(n => n.category === "url" && n.url && isSafeHttpUrl(n.url))
      .map(n => ({
        id: n.id,
        title: n.title,
        url: n.url!,
        requiresLogin: Boolean(n.requiresLogin),
        reviewCompleted: !isReadingLinkDue(n),
        studyCount: n.studyCount || 0
      }));
    if (activeGoal?.resourceLink && isSafeHttpUrl(activeGoal.resourceLink)) {
      notesLinks.push({
        id: "goal_portal",
        title: activeGoal.resourceLabel || "Course Portal",
        url: activeGoal.resourceLink,
        requiresLogin: true,
        reviewCompleted: false,
        studyCount: 0
      });
    }
    return notesLinks;
  }, [activeGoal?.knowledgeHub?.notes, activeGoal?.resourceLink, activeGoal?.resourceLabel]);

  const buildStudyMaterialContext = () => {
    const notes = activeGoal?.knowledgeHub?.notes || [];
    return formatStudyMaterialForPrompt(notes, 18);
  };

  const handleLoadOrGenerateSelfTest = async (forceNew = false, modeOverride?: TestSourceMode) => {
    setSelfTestError(null);
    setSelfTestReadingRecs([]);
    const existingTests = activeGoal?.knowledgeHub?.tests || [];
    const selectedMode = modeOverride ?? selfTestSourceMode;
    const savedNotes = activeGoal?.knowledgeHub?.notes || [];

    const isUnattemptedTest = (t: KnowledgeTestArtifact) =>
      !t.attemptsCount && typeof t.lastScore !== "number" && !t.completedAt;
    const isReadingPassageQuiz = (t: KnowledgeTestArtifact) =>
      /\bReading Quiz\b/i.test(t.title || "") ||
      (Array.isArray(t.questions) &&
        t.questions.length > 0 &&
        t.questions.every(q => q.sourceLabel === "From Reading Passage"));

    if (!forceNew && existingTests.length > 0) {
      const assignedUrl = activeStepInfo?.assignedLinkUrl;
      const assignedTitleNorm = (activeStepInfo?.assignedLinkTitle || "").trim().toLowerCase();
      const matching = assignedUrl
        ? existingTests.find(t => t.sourceUrl === assignedUrl && isUnattemptedTest(t))
        : (assignedTitleNorm
            ? existingTests.find(
                t =>
                  isUnattemptedTest(t) &&
                  (t.title || "").toLowerCase().includes(assignedTitleNorm)
              )
            : undefined) ||
          existingTests.find(
            t => !t.sourceUrl && !isReadingPassageQuiz(t) && isUnattemptedTest(t)
          ) ||
          existingTests.find(t => !isReadingPassageQuiz(t) && isUnattemptedTest(t));
      if (matching && matching.questions && matching.questions.length > 0) {
        setActiveSelfTest({
          ...matching,
          questions: matching.questions.map(q => ({ ...q, userSelectedIndex: undefined, userSelectedIndices: undefined }))
        });
        setSelfTestAnswers({});
        setSelfTestMultiAnswers({});
        setSelfTestSubmitted(false);
        return;
      }
    }

    if (selectedMode === "notes_only" && savedNotes.length === 0) {
      setSelfTestError("No saved notes found for this goal yet. Add Study Notes first or switch to AI + Notes.");
      return;
    }

    setIsGeneratingSelfTest(true);
    try {
      const includeNotes = selectedMode !== "ai_only" && savedNotes.length > 0;
      const studyMaterialContext = includeNotes ? buildStudyMaterialContext() : "";
      const directNoteQuestions = includeNotes ? extractDirectQuestionsFromNotes(savedNotes) : [];
      const activeChapter = activeGoal?.chapters?.find(c => !c.completed)?.title || "";
      const avoidQuestions = Array.from(
        new Set(
          existingTests
            .slice(0, 10)
            .flatMap(t => (t.questions || []).map(q => q.question?.trim()).filter(Boolean))
        )
      ).slice(0, 50);

      const res = await fetch("/api/coach/generate-knowledge-test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          goalTitle: activeGoal?.name || timerState?.title || "Study Session",
          goalCategory: activeGoal?.category || timerState?.category || "Study",
          chapterTitle: activeChapter || activeStepInfo?.title || "",
          examTitle: activeGoal?.targetExamTitle || "",
          difficulty: "medium",
          assignedLinkTitle: activeStepInfo?.assignedLinkTitle || "",
          sourceMode: selectedMode,
          studyMaterialContext,
          directNoteQuestions,
          avoidQuestions,
          questionCount: 5
        })
      });
      const data = await res.json();
      if (!res.ok || !data?.test?.questions?.length) {
        setSelfTestError("Could not generate multiple-choice questions right now. Try again in a moment.");
        return;
      }
      const newTest: KnowledgeTestArtifact = {
        ...data.test,
        sourceUrl: activeStepInfo?.assignedLinkUrl || undefined
      };
      setActiveSelfTest(newTest);
      setSelfTestAnswers({});
      setSelfTestMultiAnswers({});
      setSelfTestSubmitted(false);

      if (activeGoal) {
        const currentHub: GoalKnowledgeHub = activeGoal.knowledgeHub || {
          notes: [],
          tests: [],
          flashcards: [],
          overallMasteryScore: 0
        };
        persistGoalKnowledgeHub(activeGoal.id, {
          ...currentHub,
          tests: [newTest, ...currentHub.tests]
        });
      }
    } catch {
      setSelfTestError("Network issue while creating your Self Test quiz.");
    } finally {
      setIsGeneratingSelfTest(false);
    }
  };

  const handleDeleteOrMoveActiveSelfTest = (targetGoalId?: string) => {
    if (!activeSelfTest || !activeGoal) return;
    const removedTest = activeSelfTest;
    const currentHub: GoalKnowledgeHub = activeGoal.knowledgeHub || {
      notes: [],
      tests: [],
      flashcards: [],
      overallMasteryScore: 0
    };
    const updatedSourceHub: GoalKnowledgeHub = {
      ...currentHub,
      tests: currentHub.tests.filter(t => t.id !== removedTest.id)
    };
    persistGoalKnowledgeHub(activeGoal.id, updatedSourceHub);

    if (targetGoalId && goals) {
      const destGoal = goals.find(g => g.id === targetGoalId);
      if (destGoal) {
        const destHub: GoalKnowledgeHub = destGoal.knowledgeHub || {
          notes: [],
          tests: [],
          flashcards: [],
          overallMasteryScore: 0
        };
        const alreadyInDest = destHub.tests.some(t => t.id === removedTest.id);
        persistGoalKnowledgeHub(destGoal.id, {
          ...destHub,
          tests: alreadyInDest ? destHub.tests : [removedTest, ...destHub.tests]
        });
        setNoteSavedFeedback(`Moved "${removedTest.title}" to ${destGoal.name}.`);
        setTimeout(() => setNoteSavedFeedback(null), 4000);
      }
    } else {
      setNoteSavedFeedback(`Removed "${removedTest.title}" from ${activeGoal.name}.`);
      setTimeout(() => setNoteSavedFeedback(null), 3500);
    }

    setActiveSelfTest(null);
    setSelfTestAnswers({});
    setSelfTestMultiAnswers({});
    setSelfTestSubmitted(false);
    void handleLoadOrGenerateSelfTest(true);
  };

  const handleGenerateSelfTestReadings = async () => {
    if (!activeSelfTest) return;
    setIsGeneratingSelfTestReadings(true);
    setSelfTestError(null);
    try {
      const missedPayload = activeSelfTest.questions
        .filter(q => !isQuestionAnswerCorrect(q, selfTestAnswers[q.id], selfTestMultiAnswers[q.id]))
        .map(q => ({
          question: q.question,
          correctAnswer: formatQuestionCorrectAnswerText(q),
          userAnswer: formatQuestionUserAnswerText(q, selfTestAnswers[q.id], selfTestMultiAnswers[q.id]),
          explanation: q.explanation || ""
        }));

      const activeChapter = activeGoal?.chapters?.find(c => !c.completed)?.title || activeStepInfo?.title || "";
      const res = await fetch("/api/coach/recommend-reading", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          goalTitle: activeGoal?.name || timerState?.title || "Study Session",
          goalCategory: activeGoal?.category || timerState?.category || "Study",
          chapterTitle: activeChapter,
          examTitle: activeGoal?.targetExamTitle || "",
          missedQuestions: missedPayload,
          existingNoteTitles: (activeGoal?.knowledgeHub?.notes || []).map(n => n.title).slice(0, 15),
          count: missedPayload.length > 0 ? Math.min(4, Math.max(2, missedPayload.length)) : 3
        })
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.recommendations)) {
          setSelfTestReadingRecs(data.recommendations);
        }
      } else {
        setSelfTestError("Could not generate reading recommendations right now.");
      }
    } catch {
      setSelfTestError("Network issue while fetching reading recommendations.");
    } finally {
      setIsGeneratingSelfTestReadings(false);
    }
  };

  const handleSaveSelfTestReading = (rec: ReadingRecommendationItem) => {
    if (!activeGoal) return;
    const currentHub: GoalKnowledgeHub = activeGoal.knowledgeHub || {
      notes: [],
      tests: [],
      flashcards: [],
      overallMasteryScore: 0
    };
    if (isRecommendationSaved(rec, currentHub.notes)) return;
    const activeChapter = activeGoal.chapters?.find(c => !c.completed)?.title || activeStepInfo?.title;
    const savedNote = buildSavedReadingNote(rec, activeChapter);
    persistGoalKnowledgeHub(activeGoal.id, {
      ...currentHub,
      notes: [savedNote, ...currentHub.notes]
    });
  };

  const handleOpenSavedNoteFromSelfTest = (noteId: string) => {
    setKnowledgeHubInitialTab("notes");
    setKnowledgeHubInitialNoteId(noteId);
    setShowKnowledgeHubModal(true);
  };

  const handleGenerateLessonForSelfTestQuestion = async (
    q: KnowledgeQuestion,
    pickedOptionText: string,
    style: TopicLessonStyle = "lesson"
  ) => {
    setGeneratingSelfTestLessonTarget({ qId: q.id, style });
    setSelfTestLessonErrorByQId(prev => {
      const next = { ...prev };
      delete next[q.id];
      return next;
    });
    try {
      const activeChapter = activeGoal?.chapters?.find(c => !c.completed)?.title || activeStepInfo?.title || "";
      const res = await fetch("/api/coach/generate-topic-lesson", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          goalTitle: activeGoal?.name || timerState?.title || "Study Session",
          goalCategory: activeGoal?.category || timerState?.category || "Study",
          chapterTitle: activeChapter,
          examTitle: activeGoal?.targetExamTitle || "",
          question: q.question,
          correctAnswer: formatQuestionCorrectAnswerText(q),
          userAnswer: pickedOptionText,
          explanation: q.explanation || "",
          lessonStyle: style
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.lesson?.content) {
        setSelfTestLessonErrorByQId(prev => ({
          ...prev,
          [q.id]: data?.error || "Could not generate study material for this topic right now."
        }));
        return;
      }

      const savedNote = buildGeneratedTopicLessonNote(data.lesson, activeChapter);
      if (activeGoal) {
        const currentHub: GoalKnowledgeHub = activeGoal.knowledgeHub || {
          notes: [],
          tests: [],
          flashcards: [],
          overallMasteryScore: 0
        };
        persistGoalKnowledgeHub(activeGoal.id, {
          ...currentHub,
          notes: [savedNote, ...currentHub.notes]
        });
        setGeneratedSelfTestLessonNoteByQId(prev => ({ ...prev, [q.id]: savedNote.id }));
      } else {
        setStandaloneGeneratedLessonsByQId(prev => ({ ...prev, [q.id]: savedNote }));
      }
    } catch {
      setSelfTestLessonErrorByQId(prev => ({
        ...prev,
        [q.id]: "Network error while generating topic lesson."
      }));
    } finally {
      setGeneratingSelfTestLessonTarget(null);
    }
  };

  const handleSubmitSelfTest = () => {
    if (!activeSelfTest || !activeSelfTest.questions.length) return;
    const total = activeSelfTest.questions.length;
    const correctCount = activeSelfTest.questions.filter(
      q => isQuestionAnswerCorrect(q, selfTestAnswers[q.id], selfTestMultiAnswers[q.id])
    ).length;
    const scorePct = Math.round((correctCount / total) * 100);
    const nowIso = new Date().toISOString();

    const completedTest: KnowledgeTestArtifact = {
      ...activeSelfTest,
      completedAt: nowIso,
      lastScore: scorePct,
      lastScoreFraction: `${correctCount}/${total}`,
      attemptsCount: (activeSelfTest.attemptsCount || 0) + 1,
      questions: activeSelfTest.questions.map(q => ({
        ...q,
        userSelectedIndex: isMultiSelectQuestion(q) ? undefined : selfTestAnswers[q.id],
        userSelectedIndices: isMultiSelectQuestion(q) ? (selfTestMultiAnswers[q.id] || []) : undefined
      }))
    };
    setActiveSelfTest(completedTest);
    setSelfTestSubmitted(true);

    if (activeStepInfo) {
      updateTimerState(prev => {
        if (!prev?.subSteps) return prev;
        return {
          ...prev,
          subSteps: prev.subSteps.map(s =>
            s.id === activeStepInfo.id ? { ...s, lastTestScore: scorePct } : s
          )
        };
      });
    }

    if (activeGoal) {
      const currentHub: GoalKnowledgeHub = activeGoal.knowledgeHub || {
        notes: [],
        tests: [],
        flashcards: [],
        overallMasteryScore: 0
      };
      const exists = currentHub.tests.some(t => t.id === completedTest.id);
      const nextTests = exists
        ? currentHub.tests.map(t => (t.id === completedTest.id ? completedTest : t))
        : [completedTest, ...currentHub.tests];
      const scored = nextTests.filter(t => typeof t.lastScore === "number");
      const avgScore = scored.length > 0
        ? Math.round(scored.reduce((sum, t) => sum + (t.lastScore || 0), 0) / scored.length)
        : scorePct;
      persistGoalKnowledgeHub(activeGoal.id, {
        ...currentHub,
        tests: nextTests,
        lastTestedAt: nowIso,
        overallMasteryScore: avgScore
      });
    }
  };

  const handleTakeLiveScreenshot = async () => {
    if (isCapturingScreenshot) return;
    if (liveNoteScreenshots.length >= MAX_NOTE_IMAGES) {
      setScreenshotFallbackNotice(`Maximum ${MAX_NOTE_IMAGES} images per note. Save or remove one first.`);
      setTimeout(() => setScreenshotFallbackNotice(null), 3500);
      return;
    }
    setIsCapturingScreenshot(true);
    setScreenshotFallbackNotice(null);
    const result = await captureScreenScreenshot();
    setIsCapturingScreenshot(false);
    if (result.dataUrl) {
      const persistedUrl = await persistImageAsset(result.dataUrl);
      setLiveNoteScreenshots(prev =>
        Array.from(new Set([...prev, persistedUrl])).slice(0, MAX_NOTE_IMAGES)
      );
      setNoteSavedFeedback("Screenshot attached! Save note whenever you're ready.");
      setTimeout(() => setNoteSavedFeedback(null), 3000);
    } else if (result.error) {
      setScreenshotFallbackNotice(result.error);
      setTimeout(() => setScreenshotFallbackNotice(null), 6000);
    }
  };

  const handleUploadLiveScreenshotFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setScreenshotFallbackNotice(null);
    const remaining = Math.max(0, MAX_NOTE_IMAGES - liveNoteScreenshots.length);
    if (remaining === 0) {
      setScreenshotFallbackNotice(`Maximum ${MAX_NOTE_IMAGES} images per note.`);
      setTimeout(() => setScreenshotFallbackNotice(null), 3500);
      return;
    }
    const added: string[] = [];
    const compact = files.length > 2;
    for (let i = 0; i < Math.min(files.length, remaining); i += 1) {
      try {
        const dataUrl = await readImageFileAsDataUrl(files[i], { compact });
        added.push(dataUrl);
      } catch {
        // Ignore invalid files
      }
    }
    if (added.length > 0) {
      const persistedAdded = await persistImageAssets(added);
      setLiveNoteScreenshots(prev =>
        Array.from(new Set([...prev, ...persistedAdded])).slice(0, MAX_NOTE_IMAGES)
      );
    }
  };

  const handleLiveNotesPaste = async (e: React.ClipboardEvent) => {
    // Read clipboard HTML/text/files synchronously before any await
    const snapshot = captureClipboardPasteSnapshot(e);
    if (!snapshot.hasPotentialImages) return;

    setScreenshotFallbackNotice(null);
    setIsProcessingLivePasteImages(true);
    try {
      const pastedImages = await extractImagesFromClipboardSnapshot(snapshot, MAX_NOTE_IMAGES);
      if (pastedImages.length > 0) {
        let addedCount = 0;
        let hitLimit = false;
        setLiveNoteScreenshots(prev => {
          const existingSet = new Set(prev);
          const uniqueNew = pastedImages.filter(src => !existingSet.has(src));
          const availableSlots = Math.max(0, MAX_NOTE_IMAGES - prev.length);
          addedCount = Math.min(uniqueNew.length, availableSlots);
          hitLimit = uniqueNew.length > availableSlots;
          return [...prev, ...uniqueNew].slice(0, MAX_NOTE_IMAGES);
        });
        if (addedCount > 0) {
          setNoteSavedFeedback(
            `Stored ${addedCount} image${addedCount === 1 ? "" : "s"} from pasted content${hitLimit ? ` (max ${MAX_NOTE_IMAGES})` : ""}!`
          );
          setTimeout(() => setNoteSavedFeedback(null), 4000);
        } else if (hitLimit) {
          setScreenshotFallbackNotice(`Maximum ${MAX_NOTE_IMAGES} images per note reached.`);
          setTimeout(() => setScreenshotFallbackNotice(null), 3500);
        }
      }
    } finally {
      setIsProcessingLivePasteImages(false);
    }
  };

  const focusFirstLiveNoteInput = (
    category: StudyArtifactNote["category"] | "video_upload" | "reading_url"
  ) => {
    requestAnimationFrame(() => {
      if (
        category === "qa" ||
        category === "fill_in_blank" ||
        category === "multiple_choice" ||
        category === "multiple_select" ||
        category === "true_false"
      ) {
        liveNoteQuestionRef.current?.focus();
      } else if (category === "definition" || category === "abbreviation") {
        liveNoteTermRef.current?.focus();
      } else if (category === "quick_note" || category === "ai_organized") {
        liveNoteQuickContentRef.current?.focus();
      } else {
        liveNoteTitleRef.current?.focus();
      }
    });
  };

  useEffect(() => {
    const justOpened = showLiveNotes && !prevShowLiveNotesRef.current;
    prevShowLiveNotesRef.current = showLiveNotes;
    if (!showLiveNotes) {
      shouldFocusLiveNoteInputRef.current = false;
      setShowLiveSmartPaste(false);
      return;
    }
    if (justOpened || shouldFocusLiveNoteInputRef.current) {
      shouldFocusLiveNoteInputRef.current = false;
      focusFirstLiveNoteInput(liveNoteCategory);
    }
  }, [showLiveNotes, liveNoteCategory]);

  const handleApplyLiveSmartPaste = (draft: ParsedQuestionDraft) => {
    if (draft.questionType === "definition") {
      setLiveNoteTerm(draft.term || draft.question || draft.title || "");
      setLiveNoteDefinition(draft.definition || draft.content || draft.answer || draft.explanation || "");
    } else if (draft.questionType === "concept") {
      setLiveNoteTitle(draft.title || draft.term || draft.question || "");
      setLiveNoteContent(draft.content || draft.definition || draft.answer || draft.explanation || "");
    } else if (draft.questionType === "qa") {
      setLiveNoteQuestion(draft.question);
      setLiveNoteAnswer(draft.answer || draft.content || draft.definition || draft.explanation || "");
    } else {
      setLiveNoteQuestion(draft.question);
      setLiveNoteExplanation(draft.explanation);
      setLiveNoteMcqOptions(draft.options.length >= 2 ? draft.options : ["", "", "", ""]);
      setLiveNoteMcqCorrectIndex(draft.correctOptionIndex);
      setLiveNoteMultiSelectIndices(
        draft.correctOptionIndices.length > 0 ? draft.correctOptionIndices : [0]
      );
      setLiveNoteTrueFalseAnswer(draft.trueFalseAnswer);
    }
    setAllowDuplicateLiveNoteSave(false);
    setBlockedDuplicateLiveSave(false);
    setShowLiveSmartPaste(false);
    shouldFocusLiveNoteInputRef.current = true;
    setLiveNoteCategory(draft.questionType);
  };

  const handleSaveLiveSmartPasteDirect = (draft: ParsedQuestionDraft): boolean => {
    if (!activeGoal) return false;
    const currentHub: GoalKnowledgeHub = activeGoal.knowledgeHub || {
      notes: [],
      tests: [],
      flashcards: [],
      overallMasteryScore: 0
    };
    const activeChapter = activeGoal.chapters?.find(c => !c.completed)?.title || undefined;
    const newNote = buildStudyArtifactNoteFromParsedQuestion(draft, activeChapter);
    persistGoalKnowledgeHub(activeGoal.id, {
      ...currentHub,
      notes: [newNote, ...currentHub.notes]
    });
    const label =
      draft.questionType === "definition"
        ? "Definition"
        : draft.questionType === "concept"
        ? "Concept Breakdown"
        : draft.questionType === "qa"
        ? "Question & Answer"
        : draft.questionType === "true_false"
        ? "True / False question"
        : draft.questionType === "multiple_select"
        ? "Multiple Select question"
        : "Multiple Choice question";
    setNoteSavedFeedback(`${label} saved to Goal Study Hub!`);
    setTimeout(() => setNoteSavedFeedback(null), 4000);
    return true;
  };

  const handleSaveLiveAskAiAsQa = (question: string, answer: string) => {
    if (!activeGoal) return;
    const q = question.trim();
    const a = answer.trim();
    if (!q || !a) return;
    const currentHub: GoalKnowledgeHub = activeGoal.knowledgeHub || {
      notes: [],
      tests: [],
      flashcards: [],
      overallMasteryScore: 0
    };
    const activeChapter = activeGoal.chapters?.find(c => !c.completed)?.title || undefined;
    const nowIso = new Date().toISOString();
    const newNote: StudyArtifactNote = {
      id: `note_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: q.length > 140 ? `${q.slice(0, 137).trimEnd()}...` : q,
      category: "qa",
      question: q,
      answer: a,
      content: `Q: ${q}\n\nA: ${a}`,
      chapterTitle: activeChapter,
      isReadingAssignment: liveNoteAssignReading || undefined,
      createdAt: nowIso,
      updatedAt: nowIso
    };
    persistGoalKnowledgeHub(activeGoal.id, {
      ...currentHub,
      notes: [newNote, ...currentHub.notes]
    });
    setNoteSavedFeedback(
      liveNoteAssignReading
        ? "AI Q&A saved to Study Hub & added to Anki Queue!"
        : "AI Q&A saved to Goal Study Hub!"
    );
    setTimeout(() => setNoteSavedFeedback(null), 4000);
  };

  const handleInsertLiveAskAiIntoDraft = (question: string, answer: string) => {
    const q = question.trim();
    const a = answer.trim();
    if (!q || !a) return;

    if (liveNoteCategory === "qa") {
      setLiveNoteQuestion(prev => (prev.trim() ? prev : q));
      setLiveNoteAnswer(prev => (prev.trim() ? `${prev.trim()}\n\n${a}` : a));
    } else if (liveNoteCategory === "definition" || liveNoteCategory === "abbreviation") {
      setLiveNoteTerm(prev => (prev.trim() ? prev : q));
      setLiveNoteDefinition(prev => (prev.trim() ? `${prev.trim()}\n\n${a}` : a));
    } else {
      const formattedBlock = `Q: ${q}\nA: ${a}`;
      setLiveNoteTitle(prev => (prev.trim() ? prev : q.length > 120 ? `${q.slice(0, 117).trimEnd()}...` : q));
      setLiveNoteContent(prev => (prev.trim() ? `${prev.trim()}\n\n${formattedBlock}` : formattedBlock));
    }
    setNoteSavedFeedback("Added AI answer to your note draft.");
    setTimeout(() => setNoteSavedFeedback(null), 3500);
  };

  useEffect(() => {
    const idx = pendingLiveChoiceFocusIdxRef.current;
    if (idx === null) return;
    requestAnimationFrame(() => {
      const target = liveNoteChoiceInputRefs.current[idx];
      if (target) {
        target.focus();
        pendingLiveChoiceFocusIdxRef.current = null;
      }
    });
  }, [liveNoteMcqOptions.length]);

  const insertBlankIntoLivePrompt = () => {
    const el = liveNoteQuestionRef.current;
    if (!el) {
      setLiveNoteQuestion(prev => (prev ? `${prev.trimEnd()} ___` : "___"));
      return;
    }
    const start = el.selectionStart ?? liveNoteQuestion.length;
    const end = el.selectionEnd ?? liveNoteQuestion.length;
    const before = liveNoteQuestion.slice(0, start);
    const after = liveNoteQuestion.slice(end);
    const needsLeadingSpace = before.length > 0 && !/\s$/.test(before);
    const needsTrailingSpace = after.length > 0 && !/^\s/.test(after);
    const insertion = `${needsLeadingSpace ? " " : ""}___${needsTrailingSpace ? " " : ""}`;
    const nextValue = `${before}${insertion}${after}`;
    const nextCursor = start + insertion.length;
    setLiveNoteQuestion(nextValue);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(nextCursor, nextCursor);
    });
  };

  const compactMcqDraft = (opts: string[], selectedIdx: number) => {
    const mapped: { text: string; isCorrect: boolean }[] = [];
    opts.forEach((raw, idx) => {
      const trimmed = raw.trim();
      if (trimmed) {
        mapped.push({ text: trimmed, isCorrect: idx === selectedIdx });
      }
    });
    return {
      cleanedOptions: mapped.map(m => m.text),
      correctIndex: mapped.findIndex(m => m.isCorrect)
    };
  };

  const compactMultiSelectDraft = (opts: string[], selectedIndices: number[]) => {
    const selectedSet = new Set(selectedIndices);
    const cleanedOptions: string[] = [];
    const correctIndices: number[] = [];
    opts.forEach((raw, idx) => {
      const trimmed = raw.trim();
      if (trimmed) {
        if (selectedSet.has(idx)) {
          correctIndices.push(cleanedOptions.length);
        }
        cleanedOptions.push(trimmed);
      }
    });
    return { cleanedOptions, correctIndices };
  };

  const handleSaveLiveStudyNote = async (options?: { openLockItIn?: boolean }) => {
    const shouldOpenLockItIn = Boolean(options?.openLockItIn);
    const isQA = liveNoteCategory === "qa";
    const isFillInBlank = liveNoteCategory === "fill_in_blank";
    const isMultipleChoice = liveNoteCategory === "multiple_choice";
    const isMultipleSelect = liveNoteCategory === "multiple_select";
    const isTrueFalse = liveNoteCategory === "true_false";
    const isDefinition = liveNoteCategory === "definition";
    const isAbbreviation = liveNoteCategory === "abbreviation";
    const isQuickNote = liveNoteCategory === "quick_note";
    const isAiOrganized = liveNoteCategory === "ai_organized";
    const isTermDef = isDefinition || isAbbreviation;
    const isTable = liveNoteCategory === "table";
    const isReadingPassage = liveNoteCategory === "reading_passage";
    const isReadingUrl = liveNoteCategory === "reading_url";
    const isUrl = liveNoteCategory === "url" || isReadingUrl;
    const isVideoUpload = liveNoteCategory === "video_upload";
    const hasScreenshots = liveNoteScreenshots.length > 0;
    if (!activeGoal) return;

    const currentHub: GoalKnowledgeHub = activeGoal.knowledgeHub || {
      notes: [],
      tests: [],
      flashcards: [],
      overallMasteryScore: 0
    };

    const activeChapter = activeGoal.chapters?.find(c => !c.completed)?.title || undefined;

    if (isVideoUpload) {
      const cleanedLiveTranscript = stripInlineBase64ImagesFromText(liveUploadTranscriptText).cleanedText.trim();
      if (!liveUploadVideoFile && !liveUploadTranscriptFile && !cleanedLiveTranscript) {
        if (hasScreenshots) {
          const persistedScreenshots = await persistImageAssets(liveNoteScreenshots);
          const screenshotNote: StudyArtifactNote = {
            id: `note_${Date.now()}`,
            title: liveNoteTitle.trim() || `${activeGoal.name} Lecture Images`,
            category: "summary",
            content: "Attached lecture images",
            screenshots: persistedScreenshots,
            chapterTitle: activeChapter,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString()
          };
          persistGoalKnowledgeHub(activeGoal.id, {
            ...currentHub,
            notes: [screenshotNote, ...currentHub.notes]
          });
          setNoteSavedFeedback(`Saved note with ${persistedScreenshots.length} stored image${persistedScreenshots.length === 1 ? "" : "s"}!`);
          setLiveNoteTitle("");
          setLiveNoteScreenshots([]);
          setShowLiveAttachments(false);
          setScreenshotFallbackNotice(null);
          setTimeout(() => setNoteSavedFeedback(null), 4000);
          return;
        }
        setNoteSavedFeedback("Please select a downloaded video/audio file, upload a transcript, paste text, or attach a screenshot.");
        setTimeout(() => setNoteSavedFeedback(null), 4000);
        return;
      }

      setIsExtractingLiveUpload(true);
      setNoteSavedFeedback(
        liveUploadVideoFile
          ? `Analyzing "${liveUploadVideoFile.name}"${cleanedLiveTranscript || liveUploadTranscriptFile ? " + text" : ""}... Larger videos may take 30–90s.`
          : "Extracting study notes & quiz questions from your lecture text..."
      );

      try {
        const formData = new FormData();
        if (liveUploadVideoFile) formData.append("video", liveUploadVideoFile);
        if (liveUploadTranscriptFile) formData.append("transcriptFile", liveUploadTranscriptFile);
        if (cleanedLiveTranscript) formData.append("transcriptText", cleanedLiveTranscript);
        if (liveNoteTitle.trim()) formData.append("lessonTitle", liveNoteTitle.trim());
        formData.append("goalTitle", activeGoal.name);
        formData.append("goalCategory", activeGoal.category || "General");
        formData.append("chapterTitle", activeChapter || "");
        formData.append("mode", "both");
        formData.append("questionCount", "5");

        const res = await fetch("/api/coach/extract-from-upload", {
          method: "POST",
          body: formData
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setNoteSavedFeedback(data?.error || "Could not extract study notes or quiz from that upload.");
          setTimeout(() => setNoteSavedFeedback(null), res.status === 429 || res.status === 503 ? 8500 : 5500);
          return;
        }

        const rawExtractedNotes: StudyArtifactNote[] = Array.isArray(data.notes) ? data.notes : [];
        let extractedNotes = rawExtractedNotes;
        if (hasScreenshots) {
          const persistedScreenshots = await persistImageAssets(liveNoteScreenshots);
          if (rawExtractedNotes.length > 0) {
            extractedNotes = rawExtractedNotes.map((n, idx) =>
              idx === 0
                ? {
                    ...n,
                    screenshots: Array.from(
                      new Set([...(n.screenshots || []), ...persistedScreenshots])
                    ).slice(0, MAX_NOTE_IMAGES)
                  }
                : n
            );
          } else {
            extractedNotes = [
              {
                id: `note_${Date.now()}`,
                title: liveNoteTitle.trim() || data.extractedTitle || `${activeGoal.name} Study Material`,
                category: "summary",
                content: cleanedLiveTranscript ? cleanedLiveTranscript.slice(0, 12000) : "Attached study images",
                screenshots: persistedScreenshots,
                chapterTitle: activeChapter,
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString()
              }
            ];
          }
        }
        const extractedCards = Array.isArray(data.flashcards) ? data.flashcards : [];
        const extractedTests = data.test ? [data.test, ...currentHub.tests] : currentHub.tests;

        persistGoalKnowledgeHub(activeGoal.id, {
          ...currentHub,
          notes: [...extractedNotes, ...currentHub.notes],
          flashcards: [...extractedCards, ...currentHub.flashcards],
          tests: extractedTests
        });

        const parts: string[] = [];
        if (extractedNotes.length > 0) parts.push(`${extractedNotes.length} notes`);
        if (extractedCards.length > 0) parts.push(`${extractedCards.length} flashcards`);
        if (data.test) parts.push(`${data.test.questions?.length || 0} quiz Qs`);
        setNoteSavedFeedback(
          `Extracted ${parts.join(", ") || "study material"} from "${data.extractedTitle || "your lecture"}"!`
        );
        setLiveUploadVideoFile(null);
        setLiveUploadTranscriptFile(null);
        setLiveUploadTranscriptText("");
        setLiveNoteTitle("");
        setLiveNoteScreenshots([]);
        setShowLiveAttachments(false);
        setScreenshotFallbackNotice(null);
        setLiveUploadInputKey(k => k + 1);
        setTimeout(() => setNoteSavedFeedback(null), 6000);
      } catch {
        setNoteSavedFeedback("Upload failed or timed out. Check file size (max 250 MB) or include transcript text.");
        setTimeout(() => setNoteSavedFeedback(null), 5000);
      } finally {
        setIsExtractingLiveUpload(false);
      }
      return;
    }

    if (isQA) {
      if ((!liveNoteQuestion.trim() || !liveNoteAnswer.trim()) && !hasScreenshots) return;
    } else if (isFillInBlank) {
      const resolvedFill = resolveFillInBlankDraft(liveNoteQuestion, liveNoteAnswer);
      if ((!resolvedFill.prompt || !resolvedFill.answer) && !hasScreenshots) return;
    } else if (isMultipleChoice) {
      const { cleanedOptions, correctIndex } = compactMcqDraft(liveNoteMcqOptions, liveNoteMcqCorrectIndex);
      if ((!liveNoteQuestion.trim() || cleanedOptions.length < 2 || correctIndex < 0) && !hasScreenshots) return;
    } else if (isMultipleSelect) {
      const { cleanedOptions, correctIndices } = compactMultiSelectDraft(liveNoteMcqOptions, liveNoteMultiSelectIndices);
      if ((!liveNoteQuestion.trim() || cleanedOptions.length < 2 || correctIndices.length < 1) && !hasScreenshots) return;
    } else if (isTrueFalse) {
      if (!liveNoteQuestion.trim() && !hasScreenshots) return;
    } else if (isTermDef) {
      if ((!liveNoteTerm.trim() || !liveNoteDefinition.trim()) && !hasScreenshots) return;
    } else if (isTable) {
      const checkTable = normalizeTableDraft(liveNoteTableHeaders, liveNoteTableRows);
      if (!checkTable.hasContent && !hasScreenshots) return;
    } else if (isUrl) {
      if (!liveNoteUrl.trim() || !isSafeHttpUrl(liveNoteUrl)) {
        setNoteSavedFeedback("Please enter a valid http:// or https:// URL.");
        setTimeout(() => setNoteSavedFeedback(null), 3500);
        return;
      }
    } else if (!liveNoteContent.trim() && !hasScreenshots) {
      return;
    }

    const existingGoalNotes = activeGoal?.knowledgeHub?.notes || [];
    const liveDupAnswer = isMultipleSelect
      ? liveNoteMultiSelectIndices.map(i => liveNoteMcqOptions[i]?.trim()).filter(Boolean).join(", ")
      : isMultipleChoice
      ? (liveNoteMcqOptions[liveNoteMcqCorrectIndex]?.trim() || liveNoteAnswer)
      : liveNoteAnswer;
    const liveDupMatches = findPotentialDuplicateNotes(
      {
        category: liveNoteCategory,
        title: liveNoteTitle,
        content: liveNoteContent,
        question: liveNoteQuestion,
        answer: liveDupAnswer,
        explanation: liveNoteExplanation,
        term: liveNoteTerm,
        definition: liveNoteDefinition,
        url: liveNoteUrl,
        urlNotes: liveNoteUrlContext,
        tableHeaders: liveNoteTableHeaders,
        tableRows: liveNoteTableRows
      },
      existingGoalNotes,
      3
    );

    if (liveDupMatches.length > 0 && !allowDuplicateLiveNoteSave) {
      setBlockedDuplicateLiveSave(true);
      setNoteSavedFeedback(
        `Already saved (${liveDupMatches[0].similarityPercent}% similar: "${liveDupMatches[0].note.title}"). Review the highlighted warning below before adding.`
      );
      setTimeout(() => setNoteSavedFeedback(null), 5000);
      return;
    }

    const resolvedFillBlank = isFillInBlank ? resolveFillInBlankDraft(liveNoteQuestion, liveNoteAnswer) : null;
    const resolvedMcq = isMultipleChoice ? compactMcqDraft(liveNoteMcqOptions, liveNoteMcqCorrectIndex) : null;
    const resolvedMulti = isMultipleSelect ? compactMultiSelectDraft(liveNoteMcqOptions, liveNoteMultiSelectIndices) : null;
    const resolvedTable = isTable ? normalizeTableDraft(liveNoteTableHeaders, liveNoteTableRows) : null;
    const trimmedQuestion = isFillInBlank
      ? (resolvedFillBlank?.prompt || (hasScreenshots ? "Screenshot Fill-in-the-Blank" : ""))
      : (liveNoteQuestion.trim() || (
          isMultipleSelect && hasScreenshots
            ? "Screenshot Multiple Select Question"
            : isMultipleChoice && hasScreenshots
            ? "Screenshot Multiple Choice Question"
            : isTrueFalse && hasScreenshots
            ? "Screenshot True / False Question"
            : isQA && hasScreenshots
            ? "Screenshot Question"
            : ""
        ));
    const trimmedAnswer = isFillInBlank
      ? (resolvedFillBlank?.answer || (hasScreenshots ? "See attached screenshot" : ""))
      : isMultipleSelect
      ? (resolvedMulti && resolvedMulti.correctIndices.length > 0
          ? resolvedMulti.correctIndices.map(i => resolvedMulti.cleanedOptions[i]).filter(Boolean).join(", ")
          : (hasScreenshots ? "See attached screenshot" : ""))
      : isMultipleChoice
      ? (resolvedMcq && resolvedMcq.correctIndex >= 0
          ? resolvedMcq.cleanedOptions[resolvedMcq.correctIndex]
          : (hasScreenshots ? "See attached screenshot" : ""))
      : isTrueFalse
      ? (liveNoteTrueFalseAnswer === "true" ? "True" : "False")
      : (liveNoteAnswer.trim() || (isQA && hasScreenshots ? "See attached screenshot" : ""));
    const trimmedExplanation = liveNoteExplanation.trim();
    const trimmedTerm = liveNoteTerm.trim() || (isTermDef && hasScreenshots ? (isAbbreviation ? "Screenshot Abbreviation" : "Screenshot Term") : "");
    const trimmedDefinition = liveNoteDefinition.trim() || (isTermDef && hasScreenshots ? "See attached screenshot" : "");
    const trimmedUrl = liveNoteUrl.trim();
    const trimmedUrlContext = liveNoteUrlContext.trim();

    let defaultUrlTitle = trimmedUrl;
    if (isUrl) {
      try {
        defaultUrlTitle = new URL(trimmedUrl).hostname.replace(/^www\./, "");
      } catch {}
    }

    const markLoginRequired = isUrl && !isReadingUrl && (liveNoteRequiresLogin || (isLikelyLoginProtectedUrl(trimmedUrl) && !trimmedUrlContext));
    const markReadingAssignment = (!isUrl || isReadingUrl) ? liveNoteAssignReading : false;

    const savedNoteId = `note_${Date.now()}`;
    const choiceSource = isMultipleSelect ? resolvedMulti?.cleanedOptions : resolvedMcq?.cleanedOptions;
    const mcqChoicesFormatted = choiceSource && choiceSource.length > 0
      ? choiceSource.map((opt, idx) => `${String.fromCharCode(65 + idx)}) ${opt}`).join("\n")
      : "";
    const mcqCorrectLabel = resolvedMcq && resolvedMcq.correctIndex >= 0
      ? `${String.fromCharCode(65 + resolvedMcq.correctIndex)}) ${resolvedMcq.cleanedOptions[resolvedMcq.correctIndex]}`
      : trimmedAnswer;
    const multiCorrectLabel = resolvedMulti && resolvedMulti.correctIndices.length > 0
      ? resolvedMulti.correctIndices
          .map(i => `${String.fromCharCode(65 + i)}) ${resolvedMulti.cleanedOptions[i]}`)
          .join(", ")
      : trimmedAnswer;

    const resolvedLiveContent = isTable
      ? (resolvedTable?.hasContent ? formatTableAsMarkdown(resolvedTable.headers, resolvedTable.rows) : "Attached table screenshot")
      : isMultipleSelect
      ? `Q: ${trimmedQuestion}${mcqChoicesFormatted ? `\n\n${mcqChoicesFormatted}` : ""}\n\nCorrect Answers: ${multiCorrectLabel}${trimmedExplanation ? `\n\nExplanation: ${trimmedExplanation}` : ""}`
      : isMultipleChoice
      ? `Q: ${trimmedQuestion}${mcqChoicesFormatted ? `\n\n${mcqChoicesFormatted}` : ""}\n\nCorrect Answer: ${mcqCorrectLabel}${trimmedExplanation ? `\n\nExplanation: ${trimmedExplanation}` : ""}`
      : isTrueFalse
      ? `Statement: ${trimmedQuestion}\n\nAnswer: ${trimmedAnswer}${trimmedExplanation ? `\n\nExplanation: ${trimmedExplanation}` : ""}`
      : isFillInBlank
      ? `Prompt: ${trimmedQuestion}\n\nAnswer: ${trimmedAnswer}${trimmedExplanation ? `\n\nExplanation: ${trimmedExplanation}` : ""}`
      : isQA
      ? `Q: ${trimmedQuestion}\n\nA: ${trimmedAnswer}${trimmedExplanation ? `\n\nExplanation: ${trimmedExplanation}` : ""}`
      : isTermDef
      ? `${trimmedTerm}: ${trimmedDefinition}`
      : isUrl
      ? (trimmedUrlContext ? `${trimmedUrl}\n\n${trimmedUrlContext}` : trimmedUrl)
      : isQuickNote
      ? (liveNoteContent.trim() || "Quick Screenshot Note")
      : isReadingPassage
      ? (liveNoteContent.trim() || "Attached reading page image")
      : (liveNoteContent.trim() || "Attached screenshot");

    const newNote: StudyArtifactNote = {
      id: savedNoteId,
      title: isQA || isFillInBlank || isMultipleChoice || isMultipleSelect || isTrueFalse
        ? trimmedQuestion
        : isTermDef
        ? trimmedTerm
        : isQuickNote
        ? deriveQuickNoteTitle(liveNoteContent, hasScreenshots)
        : isAiOrganized
        ? (liveNoteTitle.trim() || deriveQuickNoteTitle(liveNoteContent, hasScreenshots))
        : isTable
        ? (liveNoteTitle.trim() || `${activeGoal.name} Table (${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`)
        : isReadingPassage
        ? (liveNoteTitle.trim() || `Reading Passage (${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`)
        : isUrl
        ? (liveNoteTitle.trim() || defaultUrlTitle)
        : liveNoteTitle.trim() || `${activeGoal.name} Study Note (${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`,
      category: isUrl ? "url" : (liveNoteCategory as StudyArtifactNote["category"]),
      content: resolvedLiveContent,
      richContentHtml: pruneRichSegmentsHtml(latestLiveRichHtmlRef.current, resolvedLiveContent),
      tableHeaders: isTable && resolvedTable?.hasContent ? resolvedTable.headers : undefined,
      tableRows: isTable && resolvedTable?.hasContent ? resolvedTable.rows : undefined,
      question: isQA || isFillInBlank || isMultipleChoice || isMultipleSelect || isTrueFalse ? trimmedQuestion : undefined,
      answer: isQA || isFillInBlank || isMultipleChoice || isMultipleSelect || isTrueFalse ? trimmedAnswer : undefined,
      explanation: (isQA || isFillInBlank || isMultipleChoice || isMultipleSelect || isTrueFalse) && trimmedExplanation ? trimmedExplanation : undefined,
      options: isMultipleSelect
        ? (resolvedMulti?.cleanedOptions || [])
        : isMultipleChoice
        ? (resolvedMcq?.cleanedOptions || [])
        : isTrueFalse
        ? ["True", "False"]
        : undefined,
      correctOptionIndex: isMultipleSelect
        ? (resolvedMulti && resolvedMulti.correctIndices.length > 0 ? resolvedMulti.correctIndices[0] : undefined)
        : isMultipleChoice
        ? (resolvedMcq && resolvedMcq.correctIndex >= 0 ? resolvedMcq.correctIndex : undefined)
        : isTrueFalse
        ? (liveNoteTrueFalseAnswer === "true" ? 0 : 1)
        : undefined,
      correctOptionIndices: isMultipleSelect
        ? (resolvedMulti && resolvedMulti.correctIndices.length > 0 ? resolvedMulti.correctIndices : undefined)
        : undefined,
      term: isTermDef ? trimmedTerm : undefined,
      definition: isTermDef ? trimmedDefinition : undefined,
      url: isUrl ? trimmedUrl : undefined,
      urlNotes: isUrl && trimmedUrlContext ? trimmedUrlContext : undefined,
      linkSubtype: isReadingUrl ? "website_reading" : isUrl ? "video_resource" : undefined,
      isReadingAssignment: markReadingAssignment || undefined,
      screenshots: hasScreenshots ? await persistImageAssets(liveNoteScreenshots) : undefined,
      requiresLogin: isUrl ? markLoginRequired : undefined,
      urlAccessNote: markLoginRequired && !trimmedUrlContext
        ? "This link requires signing in. Open it directly to study and review."
        : undefined,
      chapterTitle: activeChapter,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    const shouldCreatePassageQuiz = (isReadingPassage || isAiOrganized) && liveNoteCreatePassageQuiz;
    const shouldAutoOrganize = isAiOrganized && !liveNoteAlreadyOrganizedRef.current && liveNoteContent.trim().length >= 15;
    const baseHub: GoalKnowledgeHub = {
      ...currentHub,
      notes: [newNote, ...currentHub.notes]
    };

    persistGoalKnowledgeHub(activeGoal.id, baseHub);
    liveNoteAlreadyOrganizedRef.current = false;

    if (shouldAutoOrganize) {
      const targetGoalId = activeGoal.id;
      const savedTitle = liveNoteTitle.trim();
      const rawContent = liveNoteContent.trim();
      setLiveNoteContent("");
      latestLiveRichHtmlRef.current = undefined;
      setLiveNoteRichHtml(undefined);
      setLiveNoteTitle("");
      setLiveNoteScreenshots([]);
      setShowLiveAttachments(false);
      setAllowDuplicateLiveNoteSave(false);
      setBlockedDuplicateLiveSave(false);
      setScreenshotFallbackNotice(null);
      setNoteSavedFeedback(`Saved "${newNote.title}" — organizing with AI in the background...`);
      if (shouldOpenLockItIn) {
        setLockItInNote(newNote);
      }
      requestAnimationFrame(() => {
        liveNoteQuickContentRef.current?.focus();
      });
      void (async () => {
        try {
          const res = await fetch("/api/coach/organize-note", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              text: rawContent,
              title: savedTitle,
              goalTitle: activeGoal.name,
              goalCategory: activeGoal.category || "General",
              noteType: "ai_organized"
            })
          });
          const data = await res.json().catch(() => ({}));
          if (res.ok && typeof data?.organizedContent === "string" && data.organizedContent.trim()) {
            const organizedNote: StudyArtifactNote = {
              ...newNote,
              title: savedTitle || (typeof data.title === "string" && data.title.trim() ? data.title.trim() : newNote.title),
              content: data.organizedContent.trim(),
              richContentHtml: undefined,
              keyTerms: Array.isArray(data.keyTerms) && data.keyTerms.length > 0 ? data.keyTerms : newNote.keyTerms,
              updatedAt: new Date().toISOString()
            };
            const latestHub = goalsRef.current.find(g => g.id === targetGoalId)?.knowledgeHub || baseHub;
            const mergedHub: GoalKnowledgeHub = {
              ...latestHub,
              notes: latestHub.notes.map(n => (n.id === newNote.id ? organizedNote : n))
            };
            persistGoalKnowledgeHub(targetGoalId, mergedHub);
            if (shouldCreatePassageQuiz) {
              await handleGenerateLiveTestFromPassage(organizedNote, mergedHub, { openQuizAfter: false });
            } else {
              setNoteSavedFeedback(`Organized "${organizedNote.title}" & saved to Study Hub!`);
              setTimeout(() => setNoteSavedFeedback(null), 5000);
            }
          } else {
            if (shouldCreatePassageQuiz) {
              await handleGenerateLiveTestFromPassage(newNote, baseHub, { openQuizAfter: false });
            } else {
              setNoteSavedFeedback(data?.error || `Saved "${newNote.title}" (could not auto-organize right now).`);
              setTimeout(() => setNoteSavedFeedback(null), 5000);
            }
          }
        } catch {
          if (shouldCreatePassageQuiz) {
            await handleGenerateLiveTestFromPassage(newNote, baseHub, { openQuizAfter: false });
          } else {
            setNoteSavedFeedback(`Saved "${newNote.title}" (raw text kept — AI organize unavailable).`);
            setTimeout(() => setNoteSavedFeedback(null), 5000);
          }
        }
      })();
      return;
    }

    if (shouldCreatePassageQuiz) {
      setLiveNoteContent("");
      latestLiveRichHtmlRef.current = undefined;
      setLiveNoteRichHtml(undefined);
      setLiveNoteTitle("");
      setLiveNoteScreenshots([]);
      setShowLiveAttachments(false);
      setAllowDuplicateLiveNoteSave(false);
      setBlockedDuplicateLiveSave(false);
      setScreenshotFallbackNotice(null);
      if (shouldOpenLockItIn) {
        setLockItInNote(newNote);
      }
      requestAnimationFrame(() => {
        if (isAiOrganized) {
          liveNoteQuickContentRef.current?.focus();
        } else {
          liveNoteTitleRef.current?.focus();
        }
      });
      void handleGenerateLiveTestFromPassage(newNote, baseHub, { openQuizAfter: false });
      return;
    }

    const shouldExtract = isUrl && extractOnUrlSave && (!markLoginRequired || trimmedUrlContext.length > 0);

    if (shouldExtract) {
      setIsExtractingLiveUrl(true);
      setNoteSavedFeedback("Link saved. Extracting study notes & quiz questions...");
      let feedbackTimeoutMs = 5000;
      try {
        const res = await fetch("/api/coach/extract-from-url", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            url: trimmedUrl,
            goalTitle: activeGoal.name,
            goalCategory: activeGoal.category || "General",
            chapterTitle: activeChapter || "",
            userNotes: trimmedUrlContext,
            mode: "both"
          })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (res.status === 429 || res.status === 503) feedbackTimeoutMs = 8500;
          setNoteSavedFeedback(
            data?.error
              ? `Link saved. ${data.error}`
              : "Link saved, but could not extract notes from this URL."
          );
        } else {
          const isRestricted = data.accessStatus === "restricted" || (data.accessStatus === "partial_public" && (!data.test || !data.notes?.length));
          const updatedNotesList = baseHub.notes.map(n =>
            n.id === savedNoteId
              ? {
                  ...n,
                  title: data.extractedTitle && !liveNoteTitle.trim() ? data.extractedTitle : n.title,
                  requiresLogin: isRestricted ? true : n.requiresLogin,
                  urlAccessNote: isRestricted ? (data.accessNote || "Login required — study this link directly.") : n.urlAccessNote
                }
              : n
          );
          const extractedNotes: StudyArtifactNote[] = Array.isArray(data.notes) ? data.notes : [];
          const extractedCards = Array.isArray(data.flashcards) ? data.flashcards : [];
          const extractedTests = data.test ? [data.test, ...baseHub.tests] : baseHub.tests;

          persistGoalKnowledgeHub(activeGoal.id, {
            ...baseHub,
            notes: [...extractedNotes, ...updatedNotesList],
            flashcards: [...extractedCards, ...baseHub.flashcards],
            tests: extractedTests
          });

          const summaryParts: string[] = [];
          if (extractedNotes.length > 0) summaryParts.push(`${extractedNotes.length} notes`);
          if (data.test) summaryParts.push(`${data.test.questions?.length || 0} quiz Qs`);
          const prefix = summaryParts.length > 0 ? `Extracted ${summaryParts.join(" & ")}! ` : "Link saved. ";
          setNoteSavedFeedback(`${prefix}${data.accessNote || ""}`.trim());
        }
      } catch {
        setNoteSavedFeedback("Link saved, but URL extraction failed. Open Hub to retry.");
      } finally {
        setIsExtractingLiveUrl(false);
        setLiveNoteUrl("");
        setLiveNoteUrlContext("");
        latestLiveRichHtmlRef.current = undefined;
        setLiveNoteRichHtml(undefined);
        setLiveNoteRequiresLogin(false);
        setLiveNoteTitle("");
        setLiveNoteScreenshots([]);
        setShowLiveAttachments(false);
        setScreenshotFallbackNotice(null);
        setTimeout(() => setNoteSavedFeedback(null), feedbackTimeoutMs);
        requestAnimationFrame(() => {
          liveNoteTitleRef.current?.focus();
        });
      }
      return;
    }

    setNoteSavedFeedback(
      isMultipleSelect
        ? "Multiple Select question saved to Goal Study Hub!"
        : isMultipleChoice
        ? "Multiple Choice question saved to Goal Study Hub!"
        : isTrueFalse
        ? "True / False question saved to Goal Study Hub!"
        : isFillInBlank
        ? "Fill-in-the-Blank note saved to Goal Study Hub!"
        : isQA
        ? "Q&A note saved to Goal Study Hub!"
        : isAbbreviation
        ? "Abbreviation saved to Goal Study Hub!"
        : isQuickNote
        ? "Quick Note saved to Goal Study Hub!"
        : isAiOrganized
        ? "Organized Note saved to Goal Study Hub!"
        : isDefinition
        ? "Definition saved to Goal Study Hub!"
        : isTable
        ? "Table note saved to Goal Study Hub!"
        : isReadingPassage && markReadingAssignment
        ? "Reading Passage saved & added to Anki Reading Queue!"
        : isReadingPassage
        ? "Reading Passage saved to Goal Study Hub!"
        : isReadingUrl && markReadingAssignment
        ? "Reading link saved! I'll remind you to read this website when studying, reviewing, or testing."
        : isUrl && markLoginRequired
        ? "Saved! I'll remind you to go study this link when you study, review, or test."
        : isUrl
        ? "URL saved to Goal Study Hub!"
        : "Note saved to Goal Study Hub!"
    );
    setLiveNoteContent("");
    latestLiveRichHtmlRef.current = undefined;
    setLiveNoteRichHtml(undefined);
    setLiveNoteQuestion("");
    setLiveNoteAnswer("");
    setLiveNoteExplanation("");
    setLiveNoteMcqOptions(["", "", "", ""]);
    setLiveNoteMcqCorrectIndex(0);
    setLiveNoteMultiSelectIndices([0]);
    setLiveNoteTrueFalseAnswer("true");
    setLiveNoteTerm("");
    setLiveNoteDefinition("");
    setLiveNoteTableHeaders(createEmptyTableHeaders(3));
    setLiveNoteTableRows(createEmptyTableRows(3, 3));
    setLiveNoteUrl("");
    setLiveNoteUrlContext("");
    setLiveNoteRequiresLogin(false);
    setLiveNoteTitle("");
    setLiveNoteScreenshots([]);
    setShowLiveAttachments(false);
    setAllowDuplicateLiveNoteSave(false);
    setBlockedDuplicateLiveSave(false);
    setScreenshotFallbackNotice(null);
    setTimeout(() => setNoteSavedFeedback(null), 4000);
    if (shouldOpenLockItIn) {
      setLockItInNote(newNote);
    }
    requestAnimationFrame(() => {
      if (isQA || isFillInBlank || isMultipleChoice || isMultipleSelect || isTrueFalse) {
        liveNoteQuestionRef.current?.focus();
      } else if (isTermDef) {
        liveNoteTermRef.current?.focus();
      } else if (isQuickNote) {
        liveNoteQuickContentRef.current?.focus();
      } else {
        liveNoteTitleRef.current?.focus();
      }
    });
  };

  const liveDraftDuplicateMatches = useMemo(() => {
    const notes = activeGoal?.knowledgeHub?.notes || [];
    if (notes.length === 0 || liveNoteCategory === "video_upload") return [];
    const draftAnswer =
      liveNoteCategory === "multiple_select"
        ? liveNoteMultiSelectIndices.map(i => liveNoteMcqOptions[i]?.trim()).filter(Boolean).join(", ")
        : liveNoteCategory === "multiple_choice"
        ? (liveNoteMcqOptions[liveNoteMcqCorrectIndex]?.trim() || liveNoteAnswer)
        : liveNoteAnswer;
    return findPotentialDuplicateNotes(
      {
        category: liveNoteCategory,
        title: liveNoteTitle,
        content: liveNoteContent,
        question: liveNoteQuestion,
        answer: draftAnswer,
        explanation: liveNoteExplanation,
        term: liveNoteTerm,
        definition: liveNoteDefinition,
        url: liveNoteUrl,
        urlNotes: liveNoteUrlContext,
        tableHeaders: liveNoteTableHeaders,
        tableRows: liveNoteTableRows
      },
      notes,
      3
    );
  }, [
    activeGoal?.knowledgeHub?.notes,
    liveNoteCategory,
    liveNoteTitle,
    liveNoteContent,
    liveNoteQuestion,
    liveNoteAnswer,
    liveNoteMcqOptions,
    liveNoteMcqCorrectIndex,
    liveNoteMultiSelectIndices,
    liveNoteExplanation,
    liveNoteTerm,
    liveNoteDefinition,
    liveNoteUrl,
    liveNoteUrlContext,
    liveNoteTableHeaders,
    liveNoteTableRows
  ]);

  const liveDupSignature = liveDraftDuplicateMatches
    .map(m => `${m.note.id}:${m.similarityPercent}`)
    .join("|");

  useEffect(() => {
    setAllowDuplicateLiveNoteSave(false);
    setBlockedDuplicateLiveSave(false);
  }, [liveDupSignature, liveNoteCategory]);

  const isLiveNoteSaveDisabled =
    isExtractingLiveUrl ||
    isExtractingLiveUpload ||
    isGeneratingPassageTest ||
    (liveNoteCategory === "qa"
      ? (!liveNoteQuestion.trim() || !liveNoteAnswer.trim()) && liveNoteScreenshots.length === 0
      : liveNoteCategory === "fill_in_blank"
      ? (() => {
          const resolvedFill = resolveFillInBlankDraft(liveNoteQuestion, liveNoteAnswer);
          return (!resolvedFill.prompt || !resolvedFill.answer) && liveNoteScreenshots.length === 0;
        })()
      : liveNoteCategory === "multiple_choice"
      ? (() => {
          const resolvedMcq = compactMcqDraft(liveNoteMcqOptions, liveNoteMcqCorrectIndex);
          return (!liveNoteQuestion.trim() || resolvedMcq.cleanedOptions.length < 2 || resolvedMcq.correctIndex < 0) && liveNoteScreenshots.length === 0;
        })()
      : liveNoteCategory === "multiple_select"
      ? (() => {
          const resolvedMulti = compactMultiSelectDraft(liveNoteMcqOptions, liveNoteMultiSelectIndices);
          return (!liveNoteQuestion.trim() || resolvedMulti.cleanedOptions.length < 2 || resolvedMulti.correctIndices.length < 1) && liveNoteScreenshots.length === 0;
        })()
      : liveNoteCategory === "true_false"
      ? !liveNoteQuestion.trim() && liveNoteScreenshots.length === 0
      : liveNoteCategory === "definition" || liveNoteCategory === "abbreviation"
      ? (!liveNoteTerm.trim() || !liveNoteDefinition.trim()) && liveNoteScreenshots.length === 0
      : liveNoteCategory === "table"
      ? !normalizeTableDraft(liveNoteTableHeaders, liveNoteTableRows).hasContent && liveNoteScreenshots.length === 0
      : liveNoteCategory === "url" || liveNoteCategory === "reading_url"
      ? !liveNoteUrl.trim()
      : liveNoteCategory === "video_upload"
      ? !liveUploadVideoFile && !liveUploadTranscriptFile && !liveUploadTranscriptText.trim() && liveNoteScreenshots.length === 0
      : !liveNoteContent.trim() && liveNoteScreenshots.length === 0);

  const hasLiveNoteDraftContent = Boolean(
    liveNoteTitle.trim() ||
    liveNoteContent.trim() ||
    liveNoteQuestion.trim() ||
    liveNoteAnswer.trim() ||
    liveNoteExplanation.trim() ||
    liveNoteTerm.trim() ||
    liveNoteDefinition.trim() ||
    liveNoteUrl.trim() ||
    liveNoteUrlContext.trim() ||
    liveUploadVideoFile ||
    liveUploadTranscriptFile ||
    liveUploadTranscriptText.trim() ||
    liveNoteScreenshots.length > 0 ||
    liveNoteMcqOptions.some((opt) => opt.trim().length > 0) ||
    liveNoteTableRows.some((row) => row.some((cell) => cell.trim().length > 0))
  );

  const handleClearLiveNoteFields = () => {
    setLiveNoteContent("");
    latestLiveRichHtmlRef.current = undefined;
    setLiveNoteRichHtml(undefined);
    setLiveNoteQuestion("");
    setLiveNoteAnswer("");
    setLiveNoteExplanation("");
    setLiveNoteMcqOptions(["", "", "", ""]);
    setLiveNoteMcqCorrectIndex(0);
    setLiveNoteMultiSelectIndices([0]);
    setLiveNoteTrueFalseAnswer("true");
    setLiveNoteTerm("");
    setLiveNoteDefinition("");
    setLiveNoteTableHeaders(createEmptyTableHeaders(3));
    setLiveNoteTableRows(createEmptyTableRows(3, 3));
    setLiveNoteUrl("");
    setLiveNoteUrlContext("");
    setLiveNoteRequiresLogin(false);
    setLiveNoteTitle("");
    setLiveNoteScreenshots([]);
    setLiveUploadVideoFile(null);
    setLiveUploadTranscriptFile(null);
    setLiveUploadTranscriptText("");
    setLiveUploadInputKey((k) => k + 1);
    setShowLiveAttachments(false);
    setAllowDuplicateLiveNoteSave(false);
    setBlockedDuplicateLiveSave(false);
    setScreenshotFallbackNotice(null);
    setNoteSavedFeedback("Fields cleared.");
    setTimeout(() => setNoteSavedFeedback(null), 2000);
    requestAnimationFrame(() => {
      if (
        liveNoteCategory === "qa" ||
        liveNoteCategory === "fill_in_blank" ||
        liveNoteCategory === "multiple_choice" ||
        liveNoteCategory === "multiple_select" ||
        liveNoteCategory === "true_false"
      ) {
        liveNoteQuestionRef.current?.focus();
      } else if (liveNoteCategory === "definition" || liveNoteCategory === "abbreviation") {
        liveNoteTermRef.current?.focus();
      } else if (liveNoteCategory === "url" || liveNoteCategory === "reading_url") {
        liveNoteUrlRef.current?.focus();
      } else if (liveNoteCategory === "quick_note" || liveNoteCategory === "ai_organized") {
        liveNoteQuickContentRef.current?.focus();
      } else {
        liveNoteTitleRef.current?.focus();
      }
    });
  };

  const handleSelectLiveNoteType = (nextCategory: NoteTypePickerValue) => {
    if (liveNoteCategory === nextCategory) {
      focusFirstLiveNoteInput(nextCategory);
    } else {
      shouldFocusLiveNoteInputRef.current = true;
      setLiveNoteCategory(nextCategory);
    }
  };

  const liveNoteSaveShortcutRef = useRef<{
    canTrigger: boolean;
    disabled: boolean;
    save: () => Promise<void>;
    canInsertBlank: boolean;
    insertBlank: () => void;
    clear: () => void;
    selectType: (category: NoteTypePickerValue) => void;
    openTypePicker: () => void;
  }>({
    canTrigger: false,
    disabled: true,
    save: handleSaveLiveStudyNote,
    canInsertBlank: false,
    insertBlank: insertBlankIntoLivePrompt,
    clear: handleClearLiveNoteFields,
    selectType: handleSelectLiveNoteType,
    openTypePicker: () => setShowLiveNoteTypePicker(true)
  });
  liveNoteSaveShortcutRef.current = {
    canTrigger: Boolean(showLiveNotes && !showKnowledgeHubModal && !showLiveNoteTypePicker),
    disabled: isLiveNoteSaveDisabled,
    save: handleSaveLiveStudyNote,
    canInsertBlank: Boolean(showLiveNotes && !showKnowledgeHubModal && !showLiveNoteTypePicker && liveNoteCategory === "fill_in_blank"),
    insertBlank: insertBlankIntoLivePrompt,
    clear: handleClearLiveNoteFields,
    selectType: handleSelectLiveNoteType,
    openTypePicker: () => setShowLiveNoteTypePicker(true)
  };

  // Request browser desktop notification permission on mount
  useEffect(() => {
    try {
      if (typeof window !== "undefined" && "Notification" in window && Notification.permission === "default") {
        Notification.requestPermission().catch(() => {});
      }
    } catch {}
  }, []);

  // Sync props if provided explicitly by parent
  useEffect(() => {
    if (propIsOpen && propSessionTitle && propInitialDurationMinutes) {
      unlockAudioEngine();
      const saved = getSavedProgress(propGoalId, propEventId, propSessionTitle);
      const initialSec = Math.max(1, propInitialDurationMinutes) * 60;

      const resolvedSteps = resolveAndBalanceSubSteps(
        propSubSteps,
        propGoalId,
        propSessionTitle,
        propInitialDurationMinutes,
        goals
      );

      if (saved && saved.timeRemaining > 0 && saved.timeRemaining < saved.totalSec) {
        const restoredTimer: ActiveTimerData = {
          title: saved.title || propSessionTitle,
          totalSec: saved.totalSec,
          timeRemaining: saved.timeRemaining,
          targetEndTime: null,
          isRunning: false,
          isCompleted: false,
          eventId: propEventId || saved.eventId,
          goalId: propGoalId || saved.goalId,
          category: propCategory || saved.category,
          color: saved.color || propColor,
          previousSessionNote: propPreviousSessionNote !== undefined ? propPreviousSessionNote : saved.previousSessionNote,
          sessionTakeawayNote: saved.sessionTakeawayNote || "",
          isMinimized: false,
          isOpen: true,
          subSteps: resolvedSteps || saved.subSteps || propSubSteps,
          sessionStartedAt: saved.sessionStartedAt || Date.now(),
          savedNoteStepKeys: saved.savedNoteStepKeys || []
        };
        setTimerState(restoredTimer);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(restoredTimer));
      } else {
        const newTimer: ActiveTimerData = {
          title: propSessionTitle,
          totalSec: initialSec,
          timeRemaining: initialSec,
          targetEndTime: null,
          isRunning: false,
          isCompleted: false,
          eventId: propEventId,
          goalId: propGoalId,
          category: propCategory,
          color: propColor,
          previousSessionNote: propPreviousSessionNote,
          sessionTakeawayNote: "",
          isMinimized: false,
          isOpen: true,
          subSteps: resolvedSteps || propSubSteps,
          sessionStartedAt: Date.now(),
          savedNoteStepKeys: []
        };
        setTimerState(newTimer);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(newTimer));
      }
    }
  }, [propIsOpen, propSessionTitle, propInitialDurationMinutes, propEventId, propGoalId, propCategory, propColor, propPreviousSessionNote, propSubSteps, goals]);

  // Global custom event listener
  useEffect(() => {
    const handleOpenTimerEvent = (e: any) => {
      const detail = e.detail;
      if (!detail) return;
      unlockAudioEngine();
      const openModal = detail.openModal !== false;
      const shouldAutoStart = detail.autoStart ?? false;

      const durationMinutes = Math.max(1, detail.duration || 60);
      const initialSec = durationMinutes * 60;
      const resolvedSteps = resolveAndBalanceSubSteps(
        detail.subSteps,
        detail.goalId,
        detail.title,
        durationMinutes,
        goalsRef.current
      );

      const computeStepJumpSec = (stepsList?: SessionSubStep[], targetStepId?: string): number => {
        if (!targetStepId || !stepsList || stepsList.length === 0) return 0;
        const activeOnly = stepsList.filter(s => isStepActive(s));
        let offset = 0;
        for (const st of activeOnly) {
          if (st.id === targetStepId) return offset;
          offset += Math.max(1, Number(st.durationMinutes) || 10) * 60;
        }
        return 0;
      };

      setBottomNoteTargetStepId(detail.initialStepId || "");
      setEditingStepNoteId(null);
      setBottomStepSavedToast(null);

      setTimerState((prev) => {
        const hasGoalConflict = Boolean(detail.goalId && prev?.goalId && detail.goalId !== prev.goalId);
        const matchesCurrent =
          !hasGoalConflict &&
          prev &&
          ((detail.goalId && prev.goalId === detail.goalId) ||
            (detail.eventId && prev.eventId === detail.eventId) ||
            (detail.title && prev.title?.toLowerCase() === detail.title?.toLowerCase()));

        const wantsExplicitFreshStart = Boolean(detail.forceNew);

        if (!wantsExplicitFreshStart && matchesCurrent && prev && prev.timeRemaining < prev.totalSec && !prev.isCompleted) {
          const now = Date.now();
          const isRunning = shouldAutoStart ? true : prev.isRunning;
          const nextSteps = resolvedSteps || detail.subSteps || prev.subSteps;
          const jumpSec = detail.initialStepId ? computeStepJumpSec(nextSteps, detail.initialStepId) : -1;
          const nextRemaining = jumpSec >= 0 ? Math.max(1, prev.totalSec - jumpSec) : prev.timeRemaining;
          const targetEndTime = isRunning
            ? (jumpSec >= 0 ? (now + nextRemaining * 1000) : (prev.targetEndTime || (now + nextRemaining * 1000)))
            : prev.targetEndTime;
          const startedAt = prev.startedAt || (isRunning ? now : null);

          const mergedSavedKeys = Array.from(new Set([
            ...(prev.savedNoteStepKeys || []),
            ...(Array.isArray(detail.initialSavedStepKeys) ? detail.initialSavedStepKeys : [])
          ]));

          const updated = {
            ...prev,
            isOpen: openModal ? true : prev.isOpen,
            isMinimized: openModal ? false : prev.isMinimized,
            isRunning,
            timeRemaining: nextRemaining,
            targetEndTime,
            startedAt,
            previousSessionNote: detail.previousSessionNote !== undefined ? detail.previousSessionNote : prev.previousSessionNote,
            subSteps: nextSteps,
            savedNoteStepKeys: mergedSavedKeys
          };
          localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
          return updated;
        }

        const saved = wantsExplicitFreshStart ? null : getSavedProgress(detail.goalId, detail.eventId, detail.title);
        const now = Date.now();

        if (saved && saved.timeRemaining > 0 && saved.timeRemaining < saved.totalSec) {
          const nextSteps = resolvedSteps || saved.subSteps || detail.subSteps;
          const jumpSec = detail.initialStepId ? computeStepJumpSec(nextSteps, detail.initialStepId) : -1;
          const remaining = jumpSec >= 0 ? Math.max(1, saved.totalSec - jumpSec) : saved.timeRemaining;
          const isRunning = shouldAutoStart;
          const targetEndTime = isRunning ? now + remaining * 1000 : null;
          const startedAt = isRunning ? now : null;

          const restoredTimer: ActiveTimerData = {
            title: saved.title || detail.title || "Focus Session",
            totalSec: saved.totalSec,
            timeRemaining: remaining,
            targetEndTime,
            startedAt,
            lastPausedAt: null,
            isRunning,
            isCompleted: false,
            eventId: detail.eventId || saved.eventId,
            goalId: detail.goalId || saved.goalId,
            category: detail.category || saved.category,
            color: saved.color || detail.color || "#6366f1",
            previousSessionNote: detail.previousSessionNote !== undefined ? detail.previousSessionNote : saved.previousSessionNote,
            sessionTakeawayNote: saved.sessionTakeawayNote || "",
            isMinimized: !openModal,
            isOpen: openModal,
            subSteps: nextSteps,
            sessionStartedAt: saved.sessionStartedAt || now,
            savedNoteStepKeys: Array.from(new Set([
              ...(saved.savedNoteStepKeys || []),
              ...(Array.isArray(detail.initialSavedStepKeys) ? detail.initialSavedStepKeys : [])
            ]))
          };
          localStorage.setItem(STORAGE_KEY, JSON.stringify(restoredTimer));
          return restoredTimer;
        }

        const isRunning = shouldAutoStart;
        const freshSteps = resolvedSteps || detail.subSteps;
        const jumpSec = computeStepJumpSec(freshSteps, detail.initialStepId);
        const startRemainingSec = jumpSec > 0 ? Math.max(1, initialSec - jumpSec) : initialSec;
        const targetEndTime = isRunning ? now + startRemainingSec * 1000 : null;
        const startedAt = isRunning ? now : null;

        // Auto-resolve eventId if not explicitly provided, but matching today's scheduled session
        let resolvedEventId = detail.eventId || saved?.eventId;
        if (!resolvedEventId) {
          try {
            const rawEvents = localStorage.getItem("cached_events");
            if (rawEvents) {
              const parsedEvts: CalendarEvent[] = JSON.parse(rawEvents);
              const todayStr = new Date().toDateString();
              const term = (detail.title || "").toLowerCase().trim();
              const found = parsedEvts.find(e => 
                !e.completed && 
                new Date(e.start).toDateString() === todayStr &&
                (
                  (detail.goalId && e.goalId === detail.goalId) ||
                  (term && (e.title.toLowerCase().includes(term) || term.includes(e.title.toLowerCase())))
                )
              );
              if (found) {
                resolvedEventId = found.id;
              }
            }
          } catch {}
        }

        // Suppress pre-session alert for this resolved event immediately
        if (resolvedEventId) {
          try {
            const existing: string[] = JSON.parse(localStorage.getItem("notified_event_alert_ids") || "[]");
            if (!existing.includes(resolvedEventId)) {
              localStorage.setItem("notified_event_alert_ids", JSON.stringify([...existing, resolvedEventId]));
            }
          } catch {}
        }

        const newTimer: ActiveTimerData = {
          title: detail.title || "Focus Session",
          totalSec: initialSec,
          timeRemaining: startRemainingSec,
          targetEndTime,
          startedAt,
          lastPausedAt: null,
          isRunning,
          isCompleted: false,
          eventId: resolvedEventId,
          goalId: detail.goalId,
          category: detail.category,
          color: detail.color || "#6366f1",
          previousSessionNote: detail.previousSessionNote,
          sessionTakeawayNote: "",
          isMinimized: !openModal,
          isOpen: openModal,
          subSteps: freshSteps,
          sessionStartedAt: now,
          savedNoteStepKeys: Array.isArray(detail.initialSavedStepKeys) ? Array.from(new Set(detail.initialSavedStepKeys)) : []
        };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(newTimer));
        return newTimer;
      });
    };

    const handleGlobalPause = () => {
      unlockAudioEngine();
      const now = Date.now();
      setTimerState((prev) => {
        if (!prev) return null;
        const next = {
          ...prev,
          isRunning: false,
          lastPausedAt: now,
          targetEndTime: null
        };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        saveProgressToMap(next);
        return next;
      });
    };

    const handleGlobalResume = () => {
      unlockAudioEngine();
      const now = Date.now();
      setTimerState((prev) => {
        if (!prev) return null;
        let remaining = prev.timeRemaining;
        if (remaining <= 0) remaining = prev.totalSec;
        const next = {
          ...prev,
          timeRemaining: remaining,
          startedAt: prev.startedAt || now,
          lastPausedAt: null,
          targetEndTime: now + remaining * 1000,
          isRunning: true,
          isCompleted: false
        };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        saveProgressToMap(next);
        return next;
      });
    };

    const handleGlobalFinish = () => {
      unlockAudioEngine();
      let finishedData: {
        eventId?: string;
        goalId?: string;
        note?: string;
        title: string;
        savedStepKeys?: string[];
        sessionStartedAt?: number;
      } | null = null;
      setTimerState((prev) => {
        if (!prev) return null;
        finishedData = {
          eventId: prev.eventId,
          goalId: prev.goalId,
          note: prev.sessionTakeawayNote?.trim() || undefined,
          title: prev.title,
          savedStepKeys: prev.savedNoteStepKeys || [],
          sessionStartedAt: prev.sessionStartedAt || prev.startedAt || undefined
        };
        clearSavedProgress(prev.goalId, prev.eventId, prev.title);
        localStorage.removeItem(STORAGE_KEY);
        return null;
      });

      if (finishedData) {
        const data = finishedData;
        triggerCompletionBell(data.title);
        queueMicrotask(() => {
          if (onCompleteRef.current) {
            onCompleteRef.current(data.eventId, data.goalId, data.note, data.title, {
              savedStepKeys: data.savedStepKeys,
              sessionStartedAt: data.sessionStartedAt
            });
          }
          try {
            window.dispatchEvent(new CustomEvent("focus_session_completed", {
              detail: data
            }));
          } catch {}
        });
      }
    };

    const handleGlobalStepNoteSaved = (e: any) => {
      const detail = e.detail;
      if (!detail) return;
      const stepId: string | undefined = detail.stepId;
      const stepTitle: string = (detail.stepTitle || "").trim().toLowerCase();
      const normKey = stepTitle ? `title:${stepTitle}` : "";
      const isSaved = Boolean(detail.saved);
      setTimerState((prev) => {
        if (!prev) return null;
        if (detail.goalId && prev.goalId && detail.goalId !== prev.goalId) return prev;
        const currentKeys = new Set(prev.savedNoteStepKeys || []);
        if (isSaved) {
          if (stepId) currentKeys.add(stepId);
          if (normKey) currentKeys.add(normKey);
        } else {
          if (stepId) currentKeys.delete(stepId);
          if (normKey) currentKeys.delete(normKey);
        }
        const next = { ...prev, savedNoteStepKeys: Array.from(currentKeys) };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        saveProgressToMap(next);
        return next;
      });
    };

    const handleGlobalUpdateSubsteps = (e: any) => {
      const steps = e.detail?.subSteps;
      if (!steps) return;
      setTimerState((prev) => {
        if (!prev) return null;
        const next = { ...prev, subSteps: steps };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        saveProgressToMap(next);
        return next;
      });
    };

    const handleGlobalSetDuration = (e: any) => {
      const newMins = e.detail?.durationMinutes;
      if (!newMins || newMins <= 0) return;
      setTimerState((prev) => {
        if (!prev) return null;
        const newTotalSec = newMins * 60;
        const spent = prev.totalSec - prev.timeRemaining;
        const newRemaining = Math.max(1, newTotalSec - spent);
        const next = {
          ...prev,
          totalSec: newTotalSec,
          timeRemaining: newRemaining,
          targetEndTime: prev.isRunning ? Date.now() + newRemaining * 1000 : null
        };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        saveProgressToMap(next);
        return next;
      });
    };

    const handleGlobalJumpStep = (e: any) => {
      const targetStepId: string | undefined = e.detail?.stepId;
      const autoStart: boolean | undefined = e.detail?.autoStart;
      if (!targetStepId) return;
      manualStepJumpRef.current = true;
      setTimerState((prev) => {
        if (!prev || !prev.subSteps || prev.subSteps.length === 0) return prev;
        const activeSteps = prev.subSteps.filter(s => isStepActive(s));
        let offsetSec = 0;
        let foundOffset = -1;
        for (const st of activeSteps) {
          if (st.id === targetStepId) {
            foundOffset = offsetSec;
            break;
          }
          offsetSec += Math.max(1, Number(st.durationMinutes) || 10) * 60;
        }
        if (foundOffset < 0) return prev;
        const newRemaining = Math.max(1, prev.totalSec - foundOffset);
        const shouldRun = autoStart !== undefined ? autoStart : prev.isRunning;
        const next: ActiveTimerData = {
          ...prev,
          timeRemaining: newRemaining,
          isRunning: shouldRun,
          lastPausedAt: shouldRun ? null : (prev.lastPausedAt || Date.now()),
          targetEndTime: shouldRun ? Date.now() + newRemaining * 1000 : null
        };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        saveProgressToMap(next);
        return next;
      });
    };

    window.addEventListener("open_focus_timer" as any, handleOpenTimerEvent);
    window.addEventListener("focus_timer_pause", handleGlobalPause);
    window.addEventListener("focus_timer_resume", handleGlobalResume);
    window.addEventListener("focus_timer_finish", handleGlobalFinish);
    window.addEventListener("focus_timer_update_substeps" as any, handleGlobalUpdateSubsteps);
    window.addEventListener("focus_timer_set_duration" as any, handleGlobalSetDuration);
    window.addEventListener("focus_timer_step_note_saved" as any, handleGlobalStepNoteSaved);
    window.addEventListener("focus_timer_jump_step" as any, handleGlobalJumpStep);
    return () => {
      window.removeEventListener("open_focus_timer" as any, handleOpenTimerEvent);
      window.removeEventListener("focus_timer_pause", handleGlobalPause);
      window.removeEventListener("focus_timer_resume", handleGlobalResume);
      window.removeEventListener("focus_timer_finish", handleGlobalFinish);
      window.removeEventListener("focus_timer_update_substeps" as any, handleGlobalUpdateSubsteps);
      window.removeEventListener("focus_timer_set_duration" as any, handleGlobalSetDuration);
      window.removeEventListener("focus_timer_step_note_saved" as any, handleGlobalStepNoteSaved);
      window.removeEventListener("focus_timer_jump_step" as any, handleGlobalJumpStep);
    };
  }, []);

  // Safely broadcast timer state changes to global listeners after React render commit
  useEffect(() => {
    try {
      window.dispatchEvent(new CustomEvent("focus_timer_state_change", { detail: timerState }));
    } catch {}
  }, [timerState]);

  // Save to localStorage and persistent progress map
  const updateTimerState = (updater: (prev: ActiveTimerData | null) => ActiveTimerData | null) => {
    setTimerState((prev) => {
      const next = updater(prev);
      timerStateRef.current = next;
      if (next) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        saveProgressToMap(next);
      } else {
        localStorage.removeItem(STORAGE_KEY);
      }
      return next;
    });
  };

  // Safe flush on visibility change and beforeunload
  useEffect(() => {
    const handleBeforeUnload = () => {
      if (timerState && timerState.isRunning && timerState.targetEndTime) {
        const remaining = Math.max(0, Math.round((timerState.targetEndTime - Date.now()) / 1000));
        const updated: ActiveTimerData = {
          ...timerState,
          timeRemaining: remaining
        };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
        saveProgressToMap(updated);
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden" && timerState && timerState.isRunning && timerState.targetEndTime) {
        const remaining = Math.max(0, Math.round((timerState.targetEndTime - Date.now()) / 1000));
        const updated: ActiveTimerData = {
          ...timerState,
          timeRemaining: remaining
        };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
        saveProgressToMap(updated);
      }
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [timerState]);

  // Sub-step calculations with cumulative offsets (excluding inactivated steps)
  const subStepsWithOffsets = useMemo(() => {
    const steps = timerState?.subSteps?.filter(step => isStepActive(step));
    if (!steps || steps.length === 0) return [];
    
    let currentOffsetSec = 0;
    return steps.map((step, index) => {
      const durSec = Math.max(1, Number(step.durationMinutes) || 10) * 60;
      const startSec = currentOffsetSec;
      const endSec = currentOffsetSec + durSec;
      currentOffsetSec = endSec;
      return {
        ...step,
        index,
        durSec,
        startSec,
        endSec
      };
    });
  }, [timerState?.subSteps]);

  const timeSpentSec = timerState ? Math.max(0, timerState.totalSec - timerState.timeRemaining) : 0;
  const timeSpentMins = Math.floor(timeSpentSec / 60);
  const remainingMins = timerState ? Math.ceil(timerState.timeRemaining / 60) : 0;
  const isPartialSession = timeSpentSec > 0 && timerState && timerState.timeRemaining > 0 && !timerState.isCompleted;

  // Active step calculation
  const activeStepInfo = useMemo(() => {
    if (subStepsWithOffsets.length === 0) return null;
    const spent = timeSpentSec;
    
    let found = subStepsWithOffsets.find(s => spent >= s.startSec && spent < s.endSec);
    if (!found) {
      if (spent >= (subStepsWithOffsets[subStepsWithOffsets.length - 1]?.endSec || 0)) {
        found = subStepsWithOffsets[subStepsWithOffsets.length - 1];
      } else {
        found = subStepsWithOffsets[0];
      }
    }
    
    if (!found) return null;

    const stepSpentSec = Math.max(0, spent - found.startSec);
    const stepRemainingSec = Math.max(0, found.endSec - spent);
    const stepProgressPercent = Math.min(100, Math.max(0, (stepSpentSec / found.durSec) * 100));

    return {
      ...found,
      stepSpentSec,
      stepRemainingSec,
      stepProgressPercent,
      isLastStep: found.index === subStepsWithOffsets.length - 1
    };
  }, [subStepsWithOffsets, timeSpentSec]);

  // Phase transition detection ref
  const previousStepIndexRef = useRef<number>(activeStepInfo ? activeStepInfo.index : 0);
  const currentSessionId = timerState
    ? `${activeGoal?.id || timerState.goalId || ""}_${timerState.eventId || ""}_${timerState.title}`
    : null;
  const previousSessionIdRef = useRef<string | null>(null);

  const previousActiveStepKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (currentSessionId !== previousSessionIdRef.current) {
      previousSessionIdRef.current = currentSessionId;
      previousStepIndexRef.current = activeStepInfo?.index ?? 0;
      setActiveSelfTest(null);
      setSelfTestAnswers({});
      setSelfTestMultiAnswers({});
      setSelfTestSubmitted(false);
      setSelfTestError(null);
      setSelfTestReadingRecs([]);
      setReviewedCustomStepLinkIds({});
      setStepDonePrompt(null);
      setStepDoneNoteDraft("");
      previousActiveStepKeyRef.current = null;
    }
  }, [currentSessionId, activeStepInfo?.index]);

  useEffect(() => {
    const stepKey = activeStepInfo ? `${currentSessionId || "no_session"}_${activeStepInfo.id}_${activeStepInfo.index}` : null;
    if (!stepKey || stepKey === previousActiveStepKeyRef.current) return;
    previousActiveStepKeyRef.current = stepKey;

    const isSelfTestStep = Boolean(
      activeStepInfo && isKnowledgeTesterStep(activeStepInfo)
    );
    const isReviewStepNow = Boolean(
      activeStepInfo && !isSelfTestStep && isReviewStep(activeStepInfo)
    );

    setActiveSelfTest(null);
    setSelfTestAnswers({});
    setSelfTestSubmitted(false);
    setSelfTestError(null);

    if (isSelfTestStep) {
      setShowSelfTestPanel(true);
      handleLoadOrGenerateSelfTest(false);
    } else if (isReviewStepNow) {
      setShowSelfTestPanel(false);
      if (loginStudyLinks.length > 0 || dueFlashcardsCount > 0) {
        setShowAnkiQueue(true);
      }
    } else {
      setShowSelfTestPanel(false);
    }
  }, [currentSessionId, activeStepInfo?.id, activeStepInfo?.index, activeStepInfo?.stepType, activeStepInfo?.title]);

  useEffect(() => {
    if (!activeStepInfo || !timerState?.isRunning) return;

    if (activeStepInfo.index > previousStepIndexRef.current) {
      const completedIdx = previousStepIndexRef.current;
      previousStepIndexRef.current = activeStepInfo.index;

      if (manualStepJumpRef.current) {
        manualStepJumpRef.current = false;
        return;
      }

      if (soundEnabled && phaseSoundEnabled) {
        playPhaseEndChime(soundVolume);
      }

      const completedStep = subStepsWithOffsets[completedIdx];
      if (completedStep) {
        updateTimerState((prev) => prev ? {
          ...prev,
          isRunning: false,
          lastPausedAt: Date.now(),
          targetEndTime: null
        } : null);
        setStepDoneNoteDraft("");
        setStepDonePrompt({
          stepId: completedStep.id,
          stepTitle: completedStep.title,
          stepIndex: completedIdx,
          existingCarryoverNote: completedStep.carryoverNote,
          nextStepIndex: activeStepInfo.index,
          nextStepTitle: activeStepInfo.title,
          isLastStep: false,
          wasRunning: true,
          alreadyAtNextStep: true
        });
      }

      // Standard non-blocking phase transition notice
      setPhaseTransitionNotice({
        phaseTitle: activeStepInfo.title,
        phaseNum: activeStepInfo.index + 1,
        totalPhases: subStepsWithOffsets.length,
        durationMins: activeStepInfo.durationMinutes
      });

      const timer = setTimeout(() => {
        setPhaseTransitionNotice(null);
      }, 5000);
      return () => clearTimeout(timer);
    } else if (activeStepInfo.index < previousStepIndexRef.current) {
      previousStepIndexRef.current = activeStepInfo.index;
    }
  }, [activeStepInfo?.index, timerState?.isRunning, soundEnabled, phaseSoundEnabled, soundVolume, subStepsWithOffsets]);

  // Audio completion trigger with 3-chime burst and tab notification
  const triggerCompletionBell = (sessionTitle: string) => {
    clearCompletionAlarmEffects();
    setIsAlarmRinging(true);

    const isSoundOn = soundEnabledRef.current;
    const choice = soundChoiceRef.current;
    const vol = soundVolumeRef.current;
    const shouldRepeat = repeatSoundRef.current;

    if (isSoundOn) {
      // Chime 1: Immediately
      playBellSound(choice, vol);

      // Chime 2 & 3: Repeated for maximum audibility
      if (shouldRepeat) {
        const t2 = window.setTimeout(() => {
          playBellSound(choice, vol);
        }, 1600);
        const t3 = window.setTimeout(() => {
          playBellSound(choice, vol);
          setIsAlarmRinging(false);
        }, 3200);
        alarmTimeoutIdsRef.current = [t2, t3];
      } else {
        const tEnd = window.setTimeout(() => setIsAlarmRinging(false), 2000);
        alarmTimeoutIdsRef.current = [tEnd];
      }
    } else {
      const tEnd = window.setTimeout(() => setIsAlarmRinging(false), 2000);
      alarmTimeoutIdsRef.current = [tEnd];
    }

    // Flash tab title
    originalDocTitleRef.current = document.title;
    let flashCount = 0;
    titleFlashIntervalRef.current = window.setInterval(() => {
      document.title = flashCount % 2 === 0 ? `🔔 Time's Up: ${sessionTitle}!` : `✨ Focus Goal Done!`;
      flashCount++;
      if (flashCount > 12) {
        if (titleFlashIntervalRef.current !== null) {
          window.clearInterval(titleFlashIntervalRef.current);
          titleFlashIntervalRef.current = null;
        }
        if (originalDocTitleRef.current !== null) {
          document.title = originalDocTitleRef.current;
          originalDocTitleRef.current = null;
        }
      }
    }, 750);

    // Desktop Browser Notification
    try {
      if (typeof window !== "undefined" && "Notification" in window && typeof Notification !== "undefined") {
        if (Notification.permission === "granted") {
          new Notification("🔔 Focus Session Finished!", {
            body: `Time is up! You finished your scheduled study session for "${sessionTitle}".`,
            icon: "/favicon.ico"
          });
        }
      }
    } catch {}
  };

  const handleTestBell = () => {
    unlockAudioEngine();
    setIsTestingSound(true);
    playBellSound(soundChoice, soundVolume);
    setTimeout(() => setIsTestingSound(false), 2200);
  };

  // Timer Tick Interval - Uses wall-clock timestamp calculations outside React's state updater
  useEffect(() => {
    if (!timerState?.isRunning) return;

    const tick = () => {
      const prev = timerStateRef.current;
      if (!prev || !prev.isRunning || !prev.targetEndTime) return;

      const now = Date.now();
      const diffSec = Math.max(0, Math.round((prev.targetEndTime - now) / 1000));

      if (diffSec <= 0) {
        if (lastCompletedTargetRef.current === prev.targetEndTime) return;
        lastCompletedTargetRef.current = prev.targetEndTime;

        const completedEventId = prev.eventId;
        const completedGoalId = prev.goalId;
        const completedNote = prev.sessionTakeawayNote.trim() || undefined;
        const completedSavedStepKeys = prev.savedNoteStepKeys || [];
        const completedSessionStartedAt = prev.sessionStartedAt || prev.startedAt || undefined;
        const finishedTitle = prev.title || "Focus Session";

        const completedState: ActiveTimerData = {
          ...prev,
          timeRemaining: 0,
          isRunning: false,
          isCompleted: true,
          isCompletionLogged: true,
          isOpen: true,
          isMinimized: false,
          subSteps: prev.subSteps
        };
        timerStateRef.current = completedState;
        localStorage.setItem(STORAGE_KEY, JSON.stringify(completedState));
        clearSavedProgress(prev.goalId, prev.eventId, prev.title);
        setTimerState(completedState);

        triggerCompletionBell(finishedTitle);

        queueMicrotask(() => {
          if (onCompleteRef.current) {
            onCompleteRef.current(completedEventId, completedGoalId, completedNote, finishedTitle, {
              savedStepKeys: completedSavedStepKeys,
              sessionStartedAt: completedSessionStartedAt
            });
          }
          try {
            window.dispatchEvent(new CustomEvent("focus_session_completed", {
              detail: {
                eventId: completedEventId,
                goalId: completedGoalId,
                title: finishedTitle,
                note: completedNote
              }
            }));
          } catch {}
        });
        return;
      }

      const updatedState = { ...prev, timeRemaining: diffSec };
      timerStateRef.current = updatedState;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(updatedState));
      saveProgressToMap(updatedState);
      setTimerState(updatedState);
    };

    const interval = window.setInterval(tick, 1000);
    const handleVisibilityResume = () => {
      if (document.visibilityState === "visible") {
        tick();
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityResume);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisibilityResume);
    };
  }, [timerState?.isRunning]);

  // Format time display (HH:MM:SS or MM:SS)
  const formatTime = (seconds: number) => {
    const hrs = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;

    if (hrs > 0) {
      return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
    }
    return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  };

  const handleAdjustMinutes = (deltaMins: number) => {
    unlockAudioEngine();
    const eventId = timerState.eventId;
    if (eventId) {
      queueMicrotask(() => {
        if (onExtendRef.current) {
          onExtendRef.current(eventId, deltaMins);
        }
      });
    }

    updateTimerState((prev) => {
      if (!prev) return null;
      const deltaSec = deltaMins * 60;
      const nextRemaining = Math.max(10, prev.timeRemaining + deltaSec);
      const nextTotal = Math.max(10, prev.totalSec + deltaSec);
      const isRunningNow = prev.isRunning;
      const nextTargetEnd = isRunningNow ? Date.now() + nextRemaining * 1000 : null;

      return {
        ...prev,
        totalSec: nextTotal,
        timeRemaining: nextRemaining,
        targetEndTime: nextTargetEnd,
        isRunning: isRunningNow,
        isCompleted: false
      };
    });
  };

  const handleStart = () => {
    unlockAudioEngine();
    clearCompletionAlarmEffects();
    lastCompletedTargetRef.current = null;
    const now = Date.now();
    updateTimerState((prev) => {
      if (!prev) return null;
      let remaining = prev.timeRemaining;
      if (remaining <= 0) {
        remaining = prev.totalSec;
      }
      return {
        ...prev,
        timeRemaining: remaining,
        startedAt: prev.isCompleted ? now : (prev.startedAt || now),
        sessionStartedAt: prev.isCompleted ? now : (prev.sessionStartedAt || now),
        savedNoteStepKeys: prev.isCompleted ? [] : (prev.savedNoteStepKeys || []),
        lastPausedAt: null,
        targetEndTime: now + remaining * 1000,
        isRunning: true,
        isCompleted: false,
        isCompletionLogged: false
      };
    });
  };

  const handlePause = () => {
    unlockAudioEngine();
    const now = Date.now();
    updateTimerState((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        isRunning: false,
        lastPausedAt: now,
        targetEndTime: null
      };
    });
  };

  const handleReset = () => {
    unlockAudioEngine();
    clearCompletionAlarmEffects();
    lastCompletedTargetRef.current = null;
    clearSavedProgress(timerState.goalId, timerState.eventId, timerState.title);
    updateTimerState((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        timeRemaining: prev.totalSec,
        isRunning: false,
        isCompleted: false,
        isCompletionLogged: false,
        targetEndTime: null
      };
    });
  };

  const handleMinimize = () => {
    updateTimerState((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        isMinimized: true,
        isOpen: false
      };
    });
    if (propOnClose) propOnClose();
  };

  // Keyboard Shortcuts: Ctrl/Cmd+Enter to Save Study Note, Space to Play/Pause, M for Ambient Soundscape toggle
  useEffect(() => {
    if (!timerState?.isOpen) return;

    const handleTimerHotkeys = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === "Enter" || e.code === "Enter")) {
        if (liveNoteSaveShortcutRef.current.canTrigger) {
          e.preventDefault();
          if (!liveNoteSaveShortcutRef.current.disabled) {
            void liveNoteSaveShortcutRef.current.save();
          }
          return;
        }
      }

      if (
        e.altKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.shiftKey &&
        (e.code === "KeyB" || e.key.toLowerCase() === "b")
      ) {
        if (liveNoteSaveShortcutRef.current.canInsertBlank) {
          e.preventDefault();
          liveNoteSaveShortcutRef.current.insertBlank();
          return;
        }
      }

      if (
        e.altKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.shiftKey &&
        (e.code === "KeyC" || e.key.toLowerCase() === "c")
      ) {
        if (liveNoteSaveShortcutRef.current.canTrigger) {
          e.preventDefault();
          liveNoteSaveShortcutRef.current.clear();
          return;
        }
      }

      if (
        e.altKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.shiftKey &&
        (e.code === "KeyX" || e.key.toLowerCase() === "x")
      ) {
        if (liveNoteSaveShortcutRef.current.canTrigger) {
          const active = document.activeElement;
          if (
            active instanceof HTMLInputElement ||
            active instanceof HTMLTextAreaElement
          ) {
            if (!active.disabled && !active.readOnly && active.type !== "checkbox" && active.type !== "radio" && active.type !== "file") {
              e.preventDefault();
              const proto =
                active instanceof HTMLInputElement
                  ? window.HTMLInputElement.prototype
                  : window.HTMLTextAreaElement.prototype;
              const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
              if (setter) setter.call(active, "");
              else active.value = "";
              active.dispatchEvent(new Event("input", { bubbles: true }));
              active.focus();
              return;
            }
          }
        }
      }

      if (liveNoteSaveShortcutRef.current.canTrigger) {
        const quickCategory = matchAltQuickTabKey(e);
        if (quickCategory) {
          e.preventDefault();
          liveNoteSaveShortcutRef.current.selectType(quickCategory);
          return;
        }
        if (matchAltNoteTypePickerKey(e)) {
          e.preventDefault();
          liveNoteSaveShortcutRef.current.openTypePicker();
          return;
        }
      }

      const activeTag = (document.activeElement?.tagName || "").toLowerCase();
      if (activeTag === "input" || activeTag === "textarea" || activeTag === "select") return;

      if (e.code === "Space") {
        e.preventDefault();
        if (timerState?.isRunning) {
          handlePause();
        } else {
          handleStart();
        }
      } else if (e.key === "m" || e.key === "M") {
        if (activeSoundscape !== "none") {
          soundscapeEngine.stop();
          setActiveSoundscape("none");
        } else {
          handleToggleSoundscape("brown_noise");
        }
      }
    };

    window.addEventListener("keydown", handleTimerHotkeys);
    return () => window.removeEventListener("keydown", handleTimerHotkeys);
  }, [timerState?.isOpen, timerState?.isRunning, activeSoundscape]);

  const handleExpand = () => {
    unlockAudioEngine();
    updateTimerState((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        isMinimized: false,
        isOpen: true
      };
    });
  };

  const handleClose = () => {
    if (timerState.isRunning) {
      handleMinimize();
      return;
    }

    if (isPartialSession) {
      let stateToPersist = timerState;

      // Save any open inline step note draft or checkpoint the active unfinished step before closing
      const targetGoalId = timerState.goalId || activeGoal?.id;
      const nowIso = new Date().toISOString();

      if (editingStepNoteId && editingStepNoteText.trim()) {
        const draftStep = subStepsWithOffsets.find((s) => s.id === editingStepNoteId) || activeStepInfo;
        const stepTitle = draftStep?.title || timerState.title;
        const trimmedDraft = editingStepNoteText.trim();
        const normTitle = stepTitle.trim().toLowerCase();
        const updatedSteps = timerState.subSteps?.map((s) =>
          s.id === editingStepNoteId || (normTitle && s.title.trim().toLowerCase() === normTitle)
            ? { ...s, carryoverNote: trimmedDraft, carryoverNoteDate: nowIso }
            : s
        );
        stateToPersist = { ...timerState, subSteps: updatedSteps };
        if (targetGoalId && onSaveStepNoteRef.current) {
          onSaveStepNoteRef.current(targetGoalId, editingStepNoteId, stepTitle, trimmedDraft, timerState.eventId);
        }
        setEditingStepNoteId(null);
        setEditingStepNoteText("");
      } else if (activeStepInfo && !activeStepInfo.carryoverNote?.trim() && timeSpentSec >= 60) {
        const totalMins = Math.max(1, Math.round(timerState.totalSec / 60));
        const checkpointNote = `Paused ${timeSpentMins}m / ${totalMins}m into "${activeStepInfo.title}" — resume from here.`;
        const normTitle = activeStepInfo.title.trim().toLowerCase();
        const updatedSteps = timerState.subSteps?.map((s) =>
          s.id === activeStepInfo.id || (normTitle && s.title.trim().toLowerCase() === normTitle)
            ? { ...s, carryoverNote: checkpointNote, carryoverNoteDate: nowIso }
            : s
        );
        stateToPersist = { ...timerState, subSteps: updatedSteps };
        if (targetGoalId && onSaveStepNoteRef.current) {
          onSaveStepNoteRef.current(targetGoalId, activeStepInfo.id, activeStepInfo.title, checkpointNote, timerState.eventId);
        }
      }

      saveProgressToMap(stateToPersist);
      updateTimerState((prev) => prev ? { ...stateToPersist, isOpen: false, isMinimized: false } : null);
      if (propOnClose) propOnClose();
      return;
    }

    const note = timerState.sessionTakeawayNote.trim();
    const eventId = timerState.eventId;
    const goalId = timerState.goalId;
    const title = timerState.title;
    const savedStepKeys = timerState.savedNoteStepKeys || [];
    const sessionStartedAt = timerState.sessionStartedAt || timerState.startedAt || undefined;

    clearSavedProgress(timerState.goalId, timerState.eventId, timerState.title);
    updateTimerState(() => null);
    if (propOnClose) propOnClose();

    if (note) {
      queueMicrotask(() => {
        if (onCompleteRef.current) {
          onCompleteRef.current(eventId, goalId, note, title, {
            savedStepKeys,
            sessionStartedAt
          });
        }
      });
    }
  };

  const handleFinishAndComplete = (overrideSavedStepKeys?: string[]) => {
    if (!timerState) return;
    unlockAudioEngine();
    const eventId = timerState.eventId;
    const goalId = timerState.goalId;
    const note = timerState.sessionTakeawayNote.trim() || undefined;
    const title = timerState.title;
    const alreadyLogged = Boolean(timerState.isCompletionLogged);
    const savedStepKeys = overrideSavedStepKeys ?? (timerState.savedNoteStepKeys || []);
    const sessionStartedAt = timerState.sessionStartedAt || timerState.startedAt || undefined;

    if (!alreadyLogged) {
      triggerCompletionBell(timerState.title);
    }

    setStepDonePrompt(null);
    setStepDoneNoteDraft("");
    clearSavedProgress(timerState.goalId, timerState.eventId, timerState.title);
    updateTimerState(() => null);
    if (propOnClose) propOnClose();

    if (!alreadyLogged) {
      queueMicrotask(() => {
        if (onCompleteRef.current) {
          onCompleteRef.current(eventId, goalId, note, title, {
            savedStepKeys,
            sessionStartedAt
          });
        }
        try {
          window.dispatchEvent(new CustomEvent("focus_session_completed", {
            detail: { eventId, goalId, title, note }
          }));
        } catch {}
      });
    }
  };

  const handleSaveModalStepNote = (stepId: string, stepTitle: string, noteText: string) => {
    if (!timerState) return;
    const trimmed = noteText.trim();
    const nowIso = new Date().toISOString();
    const normTitle = stepTitle.trim().toLowerCase();
    const normTitleKey = normTitle ? `title:${normTitle}` : "";

    updateTimerState((prev) => {
      if (!prev) return null;
      const updatedSteps = prev.subSteps?.map(s =>
        s.id === stepId || (normTitle && s.title.trim().toLowerCase() === normTitle)
          ? {
              ...s,
              carryoverNote: trimmed || undefined,
              carryoverNoteDate: trimmed ? nowIso : undefined
            }
          : s
      );
      const nextSavedKeys = new Set(prev.savedNoteStepKeys || []);
      if (trimmed) {
        nextSavedKeys.add(stepId);
        if (normTitleKey) nextSavedKeys.add(normTitleKey);
      } else {
        nextSavedKeys.delete(stepId);
        if (normTitleKey) nextSavedKeys.delete(normTitleKey);
      }
      return { ...prev, subSteps: updatedSteps, savedNoteStepKeys: Array.from(nextSavedKeys) };
    });

    const targetGoalId = timerState.goalId || activeGoal?.id;
    if (targetGoalId && onSaveStepNoteRef.current) {
      onSaveStepNoteRef.current(targetGoalId, stepId, stepTitle, trimmed, timerState.eventId);
    }

    setEditingStepNoteId(null);
    setEditingStepNoteText("");
  };

  // Jump to specific sub-step
  const handleJumpToSubStep = (stepIndex: number) => {
    if (!subStepsWithOffsets[stepIndex]) return;
    const targetStep = subStepsWithOffsets[stepIndex];
    unlockAudioEngine();
    manualStepJumpRef.current = true;

    updateTimerState((prev) => {
      if (!prev) return null;
      const newTimeSpent = targetStep.startSec;
      const newRemaining = Math.max(1, prev.totalSec - newTimeSpent);
      const isRunningNow = prev.isRunning;
      const nextTargetEnd = isRunningNow ? Date.now() + newRemaining * 1000 : null;

      return {
        ...prev,
        timeRemaining: newRemaining,
        targetEndTime: nextTargetEnd
      };
    });
  };

  // Mark current sub-step as completed and prompt user for a carryover note or next-step navigation
  const handleCompleteCurrentSubStep = () => {
    if (!activeStepInfo) return;
    unlockAudioEngine();
    const wasRunning = Boolean(timerState?.isRunning);
    if (wasRunning) {
      updateTimerState((prev) => prev ? {
        ...prev,
        isRunning: false,
        lastPausedAt: Date.now(),
        targetEndTime: null
      } : null);
    }
    const nextIndex = activeStepInfo.isLastStep ? null : activeStepInfo.index + 1;
    const nextStep = nextIndex !== null ? subStepsWithOffsets[nextIndex] : undefined;
    setStepDoneNoteDraft("");
    setStepDonePrompt({
      stepId: activeStepInfo.id,
      stepTitle: activeStepInfo.title,
      stepIndex: activeStepInfo.index,
      existingCarryoverNote: activeStepInfo.carryoverNote,
      nextStepIndex: nextIndex,
      nextStepTitle: nextStep?.title,
      isLastStep: activeStepInfo.isLastStep,
      wasRunning,
      alreadyAtNextStep: false
    });
  };

  const handleConfirmStepDonePrompt = (saveNewNote: boolean) => {
    if (!stepDonePrompt || !timerState) return;
    const prompt = stepDonePrompt;
    const trimmed = saveNewNote ? stepDoneNoteDraft.trim() : "";
    const normTitle = prompt.stepTitle.trim().toLowerCase();
    const normTitleKey = normTitle ? `title:${normTitle}` : "";
    const nextSavedKeysSet = new Set(timerState.savedNoteStepKeys || []);

    if (trimmed) {
      handleSaveModalStepNote(prompt.stepId, prompt.stepTitle, trimmed);
      nextSavedKeysSet.add(prompt.stepId);
      if (normTitleKey) nextSavedKeysSet.add(normTitleKey);
    } else if (prompt.existingCarryoverNote) {
      const alreadySavedThisSession =
        nextSavedKeysSet.has(prompt.stepId) || (normTitleKey ? nextSavedKeysSet.has(normTitleKey) : false);
      if (!alreadySavedThisSession) {
        handleSaveModalStepNote(prompt.stepId, prompt.stepTitle, "");
      }
    }

    setStepDonePrompt(null);
    setStepDoneNoteDraft("");

    if (prompt.isLastStep) {
      handleFinishAndComplete(Array.from(nextSavedKeysSet));
      return;
    }

    if (prompt.nextStepIndex !== null) {
      const targetStep = subStepsWithOffsets[prompt.nextStepIndex];
      if (prompt.alreadyAtNextStep) {
        if (prompt.wasRunning) {
          updateTimerState((prev) => {
            if (!prev) return null;
            return {
              ...prev,
              isRunning: true,
              lastPausedAt: null,
              targetEndTime: Date.now() + prev.timeRemaining * 1000
            };
          });
        }
      } else if (targetStep) {
        manualStepJumpRef.current = true;
        updateTimerState((prev) => {
          if (!prev) return null;
          const newRemaining = Math.max(1, prev.totalSec - targetStep.startSec);
          return {
            ...prev,
            timeRemaining: newRemaining,
            isRunning: prompt.wasRunning,
            lastPausedAt: prompt.wasRunning ? null : prev.lastPausedAt,
            targetEndTime: prompt.wasRunning ? Date.now() + newRemaining * 1000 : null
          };
        });
        if (soundEnabled && phaseSoundEnabled) {
          playPhaseEndChime(soundVolume);
        }
      }
    }
  };

  const handleDismissStepDonePrompt = () => {
    if (!stepDonePrompt) return;
    const wasRunning = stepDonePrompt.wasRunning;
    setStepDonePrompt(null);
    setStepDoneNoteDraft("");
    if (wasRunning && timerState && !timerState.isRunning) {
      updateTimerState((prev) => prev ? {
        ...prev,
        isRunning: true,
        lastPausedAt: null,
        targetEndTime: Date.now() + prev.timeRemaining * 1000
      } : null);
    }
  };

  // Request AI Sub-Step breakdown inside timer
  const handleGenerateAiSubSteps = async () => {
    if (!timerState) return;
    setIsGeneratingAiSteps(true);
    try {
      const durationMins = Math.round(timerState.totalSec / 60);
      const res = await fetch("/api/coach/suggest-substeps", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          goalName: timerState.title,
          category: timerState.category || "Study",
          durationMinutes: durationMins,
          difficulty: "intermediate",
          focusStyle: "balanced"
        })
      });

      const contentType = res.headers.get("content-type") || "";
      if (res.ok && contentType.includes("application/json")) {
        const data = await res.json();
        if (data.subSteps && Array.isArray(data.subSteps) && data.subSteps.length > 0) {
          updateTimerState((prev) => prev ? { ...prev, subSteps: data.subSteps } : null);
          setDraftSubSteps(data.subSteps);
        }
      }
    } catch (err) {
      console.error("Failed to generate AI sub-steps:", err);
    } finally {
      setIsGeneratingAiSteps(false);
    }
  };

  // Open Custom Breakdown builder with existing steps or smart default phases
  const handleOpenCustomBreakdown = () => {
    if (timerState?.subSteps && timerState.subSteps.length > 0) {
      setDraftSubSteps([...timerState.subSteps]);
    } else {
      const totalMins = timerState ? Math.max(10, Math.round(timerState.totalSec / 60)) : 60;
      const p1 = Math.max(5, Math.round(totalMins * 0.2));
      const p3 = Math.max(5, Math.round(totalMins * 0.2));
      const p2 = Math.max(5, totalMins - p1 - p3);
      
      setDraftSubSteps([
        { id: `step_${Date.now()}_1`, title: "Phase 1: Concept & Notes Review", durationMinutes: p1, description: "Review foundations" },
        { id: `step_${Date.now()}_2`, title: "Phase 2: Core Deep Focus", durationMinutes: p2, description: "Active problem solving" },
        { id: `step_${Date.now()}_3`, title: "Phase 3: Self-Quiz & Review", durationMinutes: p3, description: "Quiz & log takeaways" },
      ]);
    }
    setShowCustomBreakdownBuilder(true);
  };

  // Quick Preset Templates for Custom Breakdown
  const applyTemplate = (templateType: string) => {
    if (!timerState) return;
    const totalMins = Math.max(10, Math.round(timerState.totalSec / 60));
    
    if (templateType === "pomodoro") {
      const steps: SessionSubStep[] = [];
      let rem = totalMins;
      let count = 1;
      while (rem > 0) {
        const focusDur = Math.min(25, rem);
        steps.push({
          id: `step_${Date.now()}_f${count}`,
          title: `Focus Sprint #${count}`,
          durationMinutes: focusDur,
          description: "Deep undistracted work"
        });
        rem -= focusDur;
        if (rem > 0) {
          const breakDur = Math.min(5, rem);
          steps.push({
            id: `step_${Date.now()}_b${count}`,
            title: `Rest Break #${count}`,
            durationMinutes: breakDur,
            description: "Step away, stretch, hydrate"
          });
          rem -= breakDur;
        }
        count++;
      }
      setDraftSubSteps(steps);
    } else if (templateType === "3phase") {
      const p1 = Math.max(5, Math.round(totalMins * 0.2));
      const p3 = Math.max(5, Math.round(totalMins * 0.2));
      const p2 = Math.max(5, totalMins - p1 - p3);
      setDraftSubSteps([
        { id: `step_${Date.now()}_1`, title: "1. Concept & Notes Review", durationMinutes: p1, stepType: "review", description: "Review formulas, chapters, and Anki queue items" },
        { id: `step_${Date.now()}_2`, title: "2. Deep Practice & Core Drills", durationMinutes: p2, stepType: "study", description: "Active problem-solving and deep work" },
        { id: `step_${Date.now()}_3`, title: "3. Self-Quiz & Key Takeaways", durationMinutes: p3, stepType: "self_test", description: "Quiz yourself and summarize takeaways" },
      ]);
    } else if (templateType === "2phase") {
      const p2 = Math.max(5, Math.round(totalMins * 0.2));
      const p1 = Math.max(5, totalMins - p2);
      setDraftSubSteps([
        { id: `step_${Date.now()}_1`, title: "1. Core Deep Work Sprint", durationMinutes: p1, description: "Undivided focus on primary task" },
        { id: `step_${Date.now()}_2`, title: "2. Wrap-up & Output Summary", durationMinutes: p2, stepType: "review", description: "Organize deliverables and plan next step" },
      ]);
    } else if (templateType === "workout") {
      const p1 = Math.max(5, Math.round(totalMins * 0.15));
      const p3 = Math.max(5, Math.round(totalMins * 0.15));
      const p2 = Math.max(5, totalMins - p1 - p3);
      setDraftSubSteps([
        { id: `step_${Date.now()}_1`, title: "1. Dynamic Warm-up", durationMinutes: p1, description: "Mobility drills and heart rate elevation" },
        { id: `step_${Date.now()}_2`, title: "2. Main Sets & Progression", durationMinutes: p2, description: "Core strength and conditioning blocks" },
        { id: `step_${Date.now()}_3`, title: "3. Cool Down & Stretching", durationMinutes: p3, description: "Static stretching, foam rolling, hydration" },
      ]);
    } else if (templateType === "4stage") {
      const p1 = Math.max(5, Math.round(totalMins * 0.15));
      const p4 = Math.max(5, Math.round(totalMins * 0.15));
      const rem = totalMins - p1 - p4;
      const p2 = Math.max(5, Math.floor(rem / 2));
      const p3 = Math.max(5, rem - p2);
      setDraftSubSteps([
        { id: `step_${Date.now()}_1`, title: "1. Primer / Warm-up", durationMinutes: p1, description: "Glance at objectives and setup workspace" },
        { id: `step_${Date.now()}_2`, title: "2. Foundation & Deep Reading", durationMinutes: p2, description: "Absorption of core materials" },
        { id: `step_${Date.now()}_3`, title: "3. Application Drills", durationMinutes: p3, description: "Build, code, or solve hard questions" },
        { id: `step_${Date.now()}_4`, title: "4. Review & Log Takeaway", durationMinutes: p4, stepType: "review", description: "Capture learnings and bookmark next session" },
      ]);
    } else if (templateType === "lazy_jumpstart") {
      setDraftSubSteps([
        { id: `step_${Date.now()}_1`, title: "Step 1: 2-Minute Easy Setup", durationMinutes: 2, description: "Open tools, take a sip of water, zero pressure" },
        { id: `step_${Date.now()}_2`, title: "Step 2: 3-Minute Micro-Action", durationMinutes: 3, description: "Do just one tiny action. Stop anytime with zero guilt!" }
      ]);
    }
  };

  const showFeedback = (msg: string) => {
    setTemplateFeedbackMessage(msg);
    setTimeout(() => {
      setTemplateFeedbackMessage((prev) => (prev === msg ? null : prev));
    }, 3500);
  };

  const saveCustomTemplates = (templates: CustomSessionTemplate[]) => {
    setCustomTemplates(templates);
    try {
      localStorage.setItem(CUSTOM_TEMPLATES_KEY, JSON.stringify(templates));
      window.dispatchEvent(new CustomEvent("sync_focus_templates", { detail: templates }));
    } catch (e) {
      console.error("Failed to save custom templates:", e);
    }
  };

  // Open template builder prefilled with current draft phases
  const handleOpenSaveCurrentAsTemplate = () => {
    if (draftSubSteps.length === 0) {
      showFeedback("Please add at least 1 phase before saving a template.");
      return;
    }

    const currentTitle = timerState?.title?.trim() || "Focus";
    let defaultIcon = "🎯";
    const lower = (timerState?.title + " " + timerState?.category).toLowerCase();
    if (lower.includes("cyber") || lower.includes("security") || lower.includes("network")) defaultIcon = "🛡️";
    else if (lower.includes("code") || lower.includes("dev") || lower.includes("program") || lower.includes("react") || lower.includes("python") || lower.includes("script")) defaultIcon = "💻";
    else if (lower.includes("workout") || lower.includes("gym") || lower.includes("fitness") || lower.includes("run") || lower.includes("cardio")) defaultIcon = "🏋️";
    else if (lower.includes("study") || lower.includes("read") || lower.includes("book") || lower.includes("cert") || lower.includes("exam")) defaultIcon = "🎓";
    else if (lower.includes("math") || lower.includes("science") || lower.includes("chem")) defaultIcon = "🔬";

    const totalMins = draftSubSteps.reduce((acc, s) => acc + (Number(s.durationMinutes) || 0), 0);
    const defaultDesc = `${draftSubSteps.length} phases • ${totalMins}m total`;

    setTemplateEditorState({
      isOpen: true,
      mode: "create_from_current",
      name: `${currentTitle} Routine`,
      icon: defaultIcon,
      description: defaultDesc,
      steps: draftSubSteps.map((s, i) => ({
        id: `tstep_${Date.now()}_${i}`,
        title: s.title || `Phase ${i + 1}`,
        durationMinutes: Number(s.durationMinutes) || 10,
        description: s.description || ""
      }))
    });
  };

  // Open blank template editor
  const handleOpenCreateBlankTemplate = () => {
    setTemplateEditorState({
      isOpen: true,
      mode: "create_blank",
      name: "New Focus Routine",
      icon: "🎯",
      description: "Custom session breakdown",
      steps: [
        { id: `tstep_${Date.now()}_1`, title: "Phase 1: Deep Focus", durationMinutes: 25, description: "Active uninterrupted work" },
        { id: `tstep_${Date.now()}_2`, title: "Phase 2: Review & Wrap-up", durationMinutes: 5, description: "Summary and action items" }
      ]
    });
  };

  // Open editor for an existing template
  const handleOpenEditTemplate = (template: CustomSessionTemplate) => {
    setTemplateEditorState({
      isOpen: true,
      mode: "edit",
      templateId: template.id,
      name: template.name,
      icon: template.icon || "🎯",
      description: template.description || "",
      steps: template.steps.map((s, i) => ({
        id: s.id || `tstep_${Date.now()}_${i}`,
        title: s.title,
        durationMinutes: Number(s.durationMinutes) || 10,
        description: s.description || ""
      }))
    });
  };

  // Save template changes from editor
  const handleSaveTemplateFromEditor = () => {
    if (!templateEditorState) return;
    const trimmedName = templateEditorState.name.trim() || "Untitled Template";

    if (templateEditorState.steps.length === 0) {
      showFeedback("Template must have at least one phase.");
      return;
    }

    const cleanSteps = templateEditorState.steps.map((s, idx) => ({
      id: s.id || `tstep_${Date.now()}_${idx}`,
      title: s.title.trim() || `Phase ${idx + 1}`,
      durationMinutes: Math.max(1, Number(s.durationMinutes) || 5),
      description: s.description?.trim() || ""
    }));

    if (templateEditorState.mode === "edit" && templateEditorState.templateId) {
      const updated = customTemplates.map((t) => {
        if (t.id === templateEditorState.templateId) {
          return {
            ...t,
            name: trimmedName,
            icon: templateEditorState.icon || "🎯",
            description: templateEditorState.description.trim() || `${cleanSteps.length} phases`,
            steps: cleanSteps,
            updatedAt: Date.now()
          };
        }
        return t;
      });
      saveCustomTemplates(updated);
      showFeedback(`Template "${trimmedName}" updated!`);
    } else {
      const newTemplate: CustomSessionTemplate = {
        id: `tmpl_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        name: trimmedName,
        icon: templateEditorState.icon || "🎯",
        description: templateEditorState.description.trim() || `${cleanSteps.length} phases • ${cleanSteps.reduce((a, b) => a + b.durationMinutes, 0)}m`,
        steps: cleanSteps,
        createdAt: Date.now()
      };
      saveCustomTemplates([newTemplate, ...customTemplates]);
      showFeedback(`Saved template "${trimmedName}"!`);
    }

    setTemplateTab("custom");
    setTemplateEditorState(null);
  };

  // Delete template
  const handleDeleteTemplate = (templateId: string, templateName: string) => {
    const updated = customTemplates.filter((t) => t.id !== templateId);
    saveCustomTemplates(updated);
    showFeedback(`Template "${templateName}" deleted.`);
    if (templateEditorState?.templateId === templateId) {
      setTemplateEditorState(null);
    }
  };

  // Apply custom template to current draft phases
  const handleApplyCustomTemplate = (template: CustomSessionTemplate) => {
    const steps: SessionSubStep[] = template.steps.map((s, idx) => ({
      id: `step_${Date.now()}_${idx}`,
      title: s.title,
      durationMinutes: Number(s.durationMinutes) || 10,
      description: s.description || "",
      stepType: s.stepType
    }));
    setDraftSubSteps(steps);
    const totalMins = steps.reduce((acc, s) => acc + (Number(s.durationMinutes) || 0), 0);
    showFeedback(`Loaded "${template.name}" (${totalMins}m across ${steps.length} phases)`);
  };

  // Import draft phases into template editor
  const handleImportCurrentPhasesIntoEditor = () => {
    if (draftSubSteps.length === 0) {
      showFeedback("No draft phases in builder to import.");
      return;
    }
    setTemplateEditorState((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        steps: draftSubSteps.map((s, idx) => ({
          id: `tstep_${Date.now()}_${idx}`,
          title: s.title || `Phase ${idx + 1}`,
          durationMinutes: Number(s.durationMinutes) || 10,
          description: s.description || ""
        }))
      };
    });
    showFeedback(`Imported ${draftSubSteps.length} phases from current builder.`);
  };

  // Template editor sub-step handlers
  const handleTemplateEditorAddPhase = () => {
    setTemplateEditorState((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        steps: [
          ...prev.steps,
          {
            id: `tstep_${Date.now()}_${Math.random().toString(36).substring(2, 5)}`,
            title: `Phase ${prev.steps.length + 1}`,
            durationMinutes: 15
          }
        ]
      };
    });
  };

  const handleTemplateEditorRemovePhase = (index: number) => {
    setTemplateEditorState((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        steps: prev.steps.filter((_, i) => i !== index)
      };
    });
  };

  const handleTemplateEditorMovePhase = (index: number, direction: -1 | 1) => {
    setTemplateEditorState((prev) => {
      if (!prev) return null;
      const target = index + direction;
      if (target < 0 || target >= prev.steps.length) return prev;
      const copy = [...prev.steps];
      const temp = copy[index];
      copy[index] = copy[target];
      copy[target] = temp;
      return {
        ...prev,
        steps: copy
      };
    });
  };

  const handleTemplateEditorUpdateStep = (index: number, field: "title" | "durationMinutes", value: any) => {
    setTemplateEditorState((prev) => {
      if (!prev) return null;
      const copy = prev.steps.map((s, i) => {
        if (i === index) {
          return { ...s, [field]: value };
        }
        return s;
      });
      return { ...prev, steps: copy };
    });
  };

  const handleDraftAddPhase = () => {
    setDraftSubSteps((prev) => [
      ...prev,
      {
        id: `step_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        title: `Phase ${prev.length + 1}`,
        durationMinutes: 15,
        stepType: "study"
      }
    ]);
  };

  const handleDraftAddReviewPhase = () => {
    setDraftSubSteps((prev) => [
      ...prev,
      {
        id: `step_review_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        title: "Anki Study & Reading Review",
        durationMinutes: 15,
        enabled: true,
        stepType: "review"
      }
    ]);
  };

  const handleDraftAddSelfTestPhase = () => {
    const pendingLoginLink = loginStudyLinks.find(l => isReadingLinkDue(l)) || loginStudyLinks[0] || goalLinkOptions[0];
    setDraftSubSteps((prev) => [
      ...prev,
      {
        id: `step_test_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        title: "Knowledge Tester: Material MCQs & Link Review",
        durationMinutes: 10,
        enabled: true,
        stepType: "self_test",
        ...(pendingLoginLink ? {
          assignedLinkNoteId: pendingLoginLink.id,
          assignedLinkUrl: pendingLoginLink.url,
          assignedLinkTitle: pendingLoginLink.title
        } : {})
      }
    ]);
  };

  const handleDraftRemovePhase = (index: number) => {
    setDraftSubSteps((prev) => prev.filter((_, i) => i !== index));
  };

  const handleDraftMovePhase = (index: number, direction: -1 | 1) => {
    setDraftSubSteps((prev) => reorderSteps(prev, index, index + direction));
  };

  const handleDraftReorderPhase = (fromIndex: number, toIndex: number) => {
    setDraftSubSteps((prev) => reorderSteps(prev, fromIndex, toIndex));
  };

  const handleAutoScaleToTimer = () => {
    const activeDrafts = draftSubSteps.filter(s => isStepActive(s));
    if (!timerState || activeDrafts.length === 0) return;
    const targetMins = Math.max(5, Math.round(timerState.totalSec / 60));
    const currentSum = activeDrafts.reduce((acc, s) => acc + (Number(s.durationMinutes) || 0), 0);
    if (currentSum <= 0) return;

    let allocated = 0;
    let activeSeen = 0;
    const scaled = draftSubSteps.map((step) => {
      if (!isStepActive(step)) return step;
      activeSeen += 1;
      if (activeSeen === activeDrafts.length) {
        const remaining = Math.max(1, targetMins - allocated);
        return { ...step, durationMinutes: remaining };
      }
      const proportional = Math.max(1, Math.round((Number(step.durationMinutes) / currentSum) * targetMins));
      allocated += proportional;
      return { ...step, durationMinutes: proportional };
    });
    setDraftSubSteps(scaled);
  };

  const handleSyncTimerToPhases = () => {
    const sumMins = draftSubSteps.reduce(
      (acc, s) => acc + (isStepActive(s) ? (Number(s.durationMinutes) || 0) : 0),
      0
    );
    if (sumMins <= 0 || !timerState) return;
    const newTotalSec = sumMins * 60;
    updateTimerState((prev) => {
      if (!prev) return null;
      const isRunningNow = prev.isRunning;
      const spent = prev.totalSec - prev.timeRemaining;
      const newRemaining = Math.max(1, newTotalSec - spent);
      return {
        ...prev,
        totalSec: newTotalSec,
        timeRemaining: newRemaining,
        targetEndTime: isRunningNow ? Date.now() + newRemaining * 1000 : null
      };
    });
  };

  const handleApplyCustomBreakdown = () => {
    if (draftSubSteps.length === 0) {
      updateTimerState((prev) => prev ? { ...prev, subSteps: undefined } : null);
    } else {
      updateTimerState((prev) => prev ? { ...prev, subSteps: draftSubSteps } : null);
    }
    setShowCustomBreakdownBuilder(false);
  };

  const handleClearSubSteps = () => {
    updateTimerState((prev) => prev ? { ...prev, subSteps: undefined } : null);
    setDraftSubSteps([]);
    setShowCustomBreakdownBuilder(false);
  };

  // Helper to build a panel-only pop-out URL (no calendar, no header, no website chrome)
  const buildPanelPopoutUrl = (mode: "notes" | "queue" | "focus") => {
    if (typeof window === "undefined") return "/";
    const params = new URLSearchParams({ popout: mode });
    const gid = activeGoal?.id || timerState?.goalId || popoutGoalId || "";
    if (gid) params.set("goalId", gid);
    return `${window.location.origin}${window.location.pathname}?${params.toString()}`;
  };

  // If timerState is null (and not rendering a standalone panel-only pop-out), do not render
  if (!timerState && !isPanelOnlyPopout) return null;

  const stepDonePromptOverlay = stepDonePrompt ? (
    <div
      id="timer_step_done_prompt_backdrop"
      className="fixed inset-0 z-[120] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="timer_step_done_title"
        className="w-full max-w-md rounded-2xl bg-white dark:bg-[#121624] border border-slate-200 dark:border-indigo-500/35 shadow-2xl p-5 space-y-4 text-slate-900 dark:text-white"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0 text-emerald-500">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                Step {stepDonePrompt.stepIndex + 1} Done
              </p>
              <h3 id="timer_step_done_title" className="text-sm font-extrabold truncate">
                {stepDonePrompt.stepTitle}
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={handleDismissStepDonePrompt}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition cursor-pointer"
            aria-label="Close popup"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {stepDonePrompt.existingCarryoverNote && (
          <div className="px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/25 text-xs space-y-0.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
              Previous Note Reviewed
            </p>
            <p className="italic text-amber-900 dark:text-amber-100/90 break-words">
              "{stepDonePrompt.existingCarryoverNote}"
            </p>
          </div>
        )}

        <div className="space-y-1.5">
          <label className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
            <StickyNote className="w-3.5 h-3.5 text-amber-500" />
            <span>Add a new note for next time on "{stepDonePrompt.stepTitle}"</span>
          </label>
          <textarea
            rows={3}
            autoFocus
            value={stepDoneNoteDraft}
            onChange={(e) => setStepDoneNoteDraft(e.target.value)}
            placeholder={`Optional: where to pick up next time for Step ${stepDonePrompt.stepIndex + 1}...`}
            className="w-full text-xs p-2.5 rounded-xl bg-slate-50 dark:bg-black/40 border border-slate-200 dark:border-white/15 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
          />
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Leave empty if you don&apos;t need a note for next time and want to move straight on.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          {stepDoneNoteDraft.trim() ? (
            <>
              <button
                type="button"
                onClick={() => handleConfirmStepDonePrompt(false)}
                className="px-3 py-2 rounded-xl text-xs font-semibold border border-slate-200 dark:border-white/15 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 transition cursor-pointer"
              >
                {stepDonePrompt.isLastStep ? "Skip Note & Finish" : "Skip Note & Next Step"}
              </button>
              <button
                type="button"
                onClick={() => handleConfirmStepDonePrompt(true)}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-amber-600 hover:bg-amber-500 text-white shadow-sm flex items-center gap-1.5 transition cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>
                  {stepDonePrompt.isLastStep
                    ? "Save Note & Finish Session"
                    : "Save Note & Go to Next Step"}
                </span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => handleConfirmStepDonePrompt(false)}
              className="w-full sm:w-auto px-4 py-2.5 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm flex items-center justify-center gap-1.5 transition cursor-pointer"
            >
              <span>
                {stepDonePrompt.isLastStep
                  ? "Finish Session"
                  : `Go to Next Step${stepDonePrompt.nextStepTitle ? `: ${stepDonePrompt.nextStepTitle}` : ""}`}
              </span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  ) : null;

  // Render Floating Mini-Timer Bar when minimized OR when modal closed with active/saved progress
  if (timerState.isMinimized || (!timerState.isOpen && (timerState.isRunning || isPartialSession || timerState.isCompleted))) {
    return (
      <>
      <div 
        id="floating_focus_timer_bar"
        className={`fixed bottom-16 sm:bottom-6 right-4 sm:right-6 z-50 bg-white/95 dark:bg-[#0f111a]/95 border rounded-2xl p-3 shadow-xl dark:shadow-2xl backdrop-blur-xl flex items-center gap-3 animate-fade-in ${
          timerState.isCompleted 
            ? "border-amber-400 ring-2 ring-amber-400/50 shadow-amber-500/20 animate-pulse text-slate-900 dark:text-white" 
            : "border-slate-300 dark:border-indigo-500/40 ring-1 ring-slate-200 dark:ring-indigo-500/20 text-slate-900 dark:text-white"
        }`}
      >
        <div className="flex items-center gap-2 cursor-pointer" onClick={handleExpand}>
          <span className="relative flex h-3 w-3 shrink-0">
            {timerState.isRunning ? (
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
            ) : timerState.isCompleted ? (
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
            ) : isPartialSession ? (
              <span className="relative inline-flex rounded-full h-3 w-3 bg-amber-400"></span>
            ) : null}
            <span className="relative inline-flex rounded-full h-3 w-3" style={{ backgroundColor: timerState.color }}></span>
          </span>
          <div className="min-w-0 max-w-[130px] sm:max-w-[170px]">
            <p className="text-[9px] font-black uppercase tracking-wider text-indigo-700 dark:text-indigo-300 truncate font-mono">
              {timerState.isCompleted 
                ? "🔔 Time is Up!" 
                : activeStepInfo 
                ? `Phase ${activeStepInfo.index + 1}/${subStepsWithOffsets.length}: ${activeStepInfo.title}`
                : isPartialSession && !timerState.isRunning 
                ? `Paused (${timeSpentMins}m done)` 
                : timerState.category || "Focus Session"}
            </p>
            <h4 className="text-xs font-extrabold text-slate-950 dark:text-white truncate">
              {timerState.title}
            </h4>
          </div>
        </div>

        {/* Live Clock Display */}
        <div 
          onClick={handleExpand}
          className={`px-2.5 py-1 rounded-xl font-mono text-xs sm:text-sm font-black flex items-center gap-1.5 cursor-pointer shadow-xs border ${
            timerState.isCompleted 
              ? "bg-amber-100 dark:bg-amber-500/20 border-amber-300 dark:border-amber-400/50 text-amber-950 dark:text-amber-300" 
              : "bg-slate-100 dark:bg-black/60 border-slate-300 dark:border-white/10 text-slate-950 dark:text-white"
          }`}
        >
          <Clock className={`w-3.5 h-3.5 shrink-0 ${timerState.isRunning ? "text-emerald-600 dark:text-emerald-400" : timerState.isCompleted ? "text-amber-600 dark:text-amber-300" : isPartialSession ? "text-amber-600 dark:text-amber-400" : "text-indigo-600 dark:text-indigo-400"}`} />
          <span>{formatTime(timerState.timeRemaining)}</span>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-1">
          {timerState.isCompleted ? (
            <button
              type="button"
              onClick={() => {
                unlockAudioEngine();
                playBellSound(soundChoice, soundVolume);
              }}
              className="p-1.5 bg-amber-100 hover:bg-amber-200 dark:bg-amber-500/30 dark:hover:bg-amber-500/40 text-amber-900 dark:text-amber-200 rounded-lg border border-amber-300 dark:border-amber-400/40 cursor-pointer transition shadow-xs"
              title="Play completion bell chime"
            >
              <Bell className="w-3.5 h-3.5 animate-bounce text-amber-600 dark:text-amber-300" />
            </button>
          ) : timerState.isRunning ? (
            <button
              type="button"
              onClick={handlePause}
              className="p-1.5 bg-amber-100 hover:bg-amber-200 dark:bg-amber-500/20 dark:hover:bg-amber-500/30 text-amber-900 dark:text-amber-300 rounded-lg border border-amber-300 dark:border-amber-500/30 cursor-pointer transition shadow-xs"
              title="Pause Timer"
            >
              <Pause className="w-3.5 h-3.5 fill-current text-amber-700 dark:text-amber-300" />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleStart}
              className="p-1.5 bg-emerald-100 hover:bg-emerald-200 dark:bg-emerald-500/20 dark:hover:bg-emerald-500/30 text-emerald-900 dark:text-emerald-400 rounded-lg border border-emerald-300 dark:border-emerald-500/30 cursor-pointer transition shadow-xs"
              title={isPartialSession ? `Resume (${remainingMins}m left)` : "Start Timer"}
            >
              <Play className="w-3.5 h-3.5 fill-current text-emerald-700 dark:text-emerald-400" />
            </button>
          )}

          <button
            type="button"
            onClick={() => handleAdjustMinutes(15)}
            className="px-2 py-1 bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-500/20 dark:hover:bg-indigo-500/35 text-indigo-700 dark:text-indigo-300 text-[10px] font-black rounded-lg border border-indigo-200 dark:border-indigo-400/30 cursor-pointer transition font-mono shadow-xs"
            title="Extend by 15 mins"
          >
            +15m
          </button>

          <button
            type="button"
            onClick={handleExpand}
            className="p-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-white/10 dark:hover:bg-white/20 text-slate-700 dark:text-white rounded-lg border border-slate-200 dark:border-white/10 cursor-pointer transition shadow-xs"
            title="Expand Full Timer"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => handleFinishAndComplete()}
            className="p-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg cursor-pointer transition shadow-xs"
            title="Finish & Log Progress"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
      {stepDonePromptOverlay}
      </>
    );
  }

  if (!isPanelOnlyPopout && popoutMode !== "focus" && timerState && !timerState.isOpen) return stepDonePromptOverlay;

  // Calculate circular SVG progress percentage
  const progressPercent = timerState && timerState.totalSec > 0 ? ((timerState.totalSec - timerState.timeRemaining) / timerState.totalSec) * 100 : 0;
  const isFullWindowFocus = Boolean(popoutMode) || focusPopout.isPoppedOut;
  const handleToggleFocusPopout = () => {
    if (focusPopout.isPoppedOut) {
      focusPopout.closePopout();
      return;
    }
    void focusPopout.openPopout({
      width: 680,
      height: 860,
      padding: 0,
      title: timerState?.title ? `${timerState.title} · Focus Timer` : "Focus Timer"
    });
  };

  const focusTimerModalNode = (
    <>
      <div
        id="focus_timer_modal_card"
        style={isFullWindowFocus ? undefined : timerWindow.style}
        onPointerDownCapture={isFullWindowFocus ? undefined : timerWindow.bringToFront}
        className={
          isFullWindowFocus
            ? "fixed inset-0 w-screen h-screen flex flex-col bg-slate-50 dark:bg-[#0b0e18] text-slate-900 dark:text-white overflow-hidden"
            : "fixed flex flex-col bg-white dark:bg-[#0f111a] border border-slate-200 dark:border-white/15 text-slate-900 dark:text-white rounded-3xl shadow-[0_24px_70px_rgba(0,0,0,0.55)] ring-1 ring-slate-900/5 dark:ring-white/10 overflow-hidden"
        }
      >
        {/* Glow accent matching color */}
        {!isPanelOnlyPopout && timerState && (
        <div 
          className="absolute -top-24 -left-24 w-64 h-64 rounded-full blur-3xl opacity-15 pointer-events-none"
          style={{ backgroundColor: timerState.color }}
        />
        )}

        {!isPanelOnlyPopout && timerState && (
        <>

        {/* Fixed Draggable Window Header */}
        <div
          onPointerDown={timerWindow.onDragStart}
          onDoubleClick={timerWindow.resetPosition}
          title="Drag to move window · Double-click to reset position"
          className="relative z-20 shrink-0 px-5 sm:px-6 pt-4 pb-3 border-b border-slate-200/80 dark:border-white/10 bg-white/95 dark:bg-[#121521]/95 space-y-2 cursor-grab active:cursor-grabbing select-none"
        >
          {/* Top Utility Bar: Drag Grip + Category Eyebrow + Single-Line Controls */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 min-w-0">
              <GripHorizontal className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0" aria-hidden="true" />
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate min-w-0">
                {timerState.category || "Focus"}
              </span>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {/* Live Study Notes / Scratchpad Toggle */}
              <button
                type="button"
                onClick={() => setShowLiveNotes(!showLiveNotes)}
                className={`h-8 px-2.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 tabular-nums ${
                  showLiveNotes
                    ? "keep-white bg-violet-600 text-white !text-white border-violet-600 shadow-xs"
                    : "bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-white/10"
                }`}
                title="Take live study notes during this session"
              >
                <FileText className="w-3.5 h-3.5 shrink-0" />
                <span>{showLiveNotes ? "Hide Notes" : "Notes"}</span>
                {activeGoal?.knowledgeHub?.notes && activeGoal.knowledgeHub.notes.length > 0 && (
                  <span className={`text-[11px] font-mono ${showLiveNotes ? "text-violet-100" : "text-slate-500 dark:text-slate-400"}`}>
                    {activeGoal.knowledgeHub.notes.length}
                  </span>
                )}
              </button>

              {/* Knowledge Hub Trigger */}
              {activeGoal && (
                <button
                  type="button"
                  onClick={() => setShowKnowledgeHubModal(true)}
                  className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer shrink-0 flex items-center justify-center"
                  title="Open Study Materials & Knowledge Hub"
                >
                  <BookOpen className="w-4 h-4" />
                </button>
              )}

              {/* Pop Out this entire Focus Timer popup to move across monitors */}
              <button
                type="button"
                id="focus_timer_popout_btn"
                onClick={handleToggleFocusPopout}
                className={`h-8 px-2.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  focusPopout.isPoppedOut
                    ? "bg-violet-600/15 border-violet-500/40 text-violet-700 dark:text-violet-200 hover:bg-violet-600/25"
                    : "bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200"
                }`}
                title={
                  focusPopout.isPoppedOut
                    ? "Dock this Focus Timer back inside the main app"
                    : "Pop out this Focus Timer window to move it to another monitor"
                }
              >
                {focusPopout.isPoppedOut ? (
                  <>
                    <Minimize2 className="w-3.5 h-3.5 text-violet-500 dark:text-violet-400 shrink-0" />
                    <span>Dock Back</span>
                  </>
                ) : (
                  <>
                    <PictureInPicture2 className="w-3.5 h-3.5 text-violet-500 dark:text-violet-400 shrink-0" />
                    <span>Pop Out</span>
                  </>
                )}
              </button>

              {/* Audio Settings Toggle Button */}
              <button
                type="button"
                onClick={() => setShowAudioSettings(!showAudioSettings)}
                className={`w-8 h-8 rounded-lg border transition-colors cursor-pointer shrink-0 flex items-center justify-center ${
                  showAudioSettings
                    ? "keep-white bg-indigo-600 text-white !text-white border-indigo-600"
                    : soundEnabled
                    ? "bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300"
                    : "bg-rose-50 dark:bg-rose-500/15 border-rose-200 dark:border-rose-500/30 text-rose-600 dark:text-rose-400"
                }`}
                title="Bell Chime Sound Settings"
              >
                {soundEnabled ? <BellRing className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              </button>

              <button
                type="button"
                onClick={handleMinimize}
                className="w-8 h-8 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 rounded-lg transition-colors cursor-pointer shrink-0 flex items-center justify-center"
                title="Minimize to bottom bar"
              >
                <Minimize2 className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={handleClose}
                className="w-8 h-8 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 rounded-lg transition-colors cursor-pointer shrink-0 flex items-center justify-center"
                title="Close Modal (saves in-progress time)"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Session Heading + Clean Inline Status */}
          <div className="flex items-baseline justify-between gap-3">
            <h3 className="text-xl font-bold tracking-tight text-slate-950 dark:text-white truncate min-w-0">
              {timerState.title}
            </h3>
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap shrink-0 tabular-nums ${
                timerState.isCompleted
                  ? "text-amber-700 dark:text-amber-300"
                  : timerState.isRunning
                  ? "text-emerald-700 dark:text-emerald-400"
                  : isPartialSession
                  ? "text-amber-700 dark:text-amber-300"
                  : timerState.timeRemaining === timerState.totalSec
                  ? "text-indigo-700 dark:text-indigo-300"
                  : "text-slate-600 dark:text-slate-400"
              }`}
            >
              {timerState.isCompleted ? (
                <>
                  <BellRing className="w-3.5 h-3.5 shrink-0" />
                  <span>Time is up</span>
                </>
              ) : timerState.isRunning ? (
                <>
                  <Play className="w-3 h-3 fill-current shrink-0" />
                  <span>In progress</span>
                </>
              ) : isPartialSession ? (
                <>
                  <Pause className="w-3 h-3 fill-current shrink-0" />
                  <span>Paused · {timeSpentMins}m studied</span>
                </>
              ) : timerState.timeRemaining === timerState.totalSec ? (
                <>
                  <Clock className="w-3.5 h-3.5 shrink-0" />
                  <span>Ready</span>
                </>
              ) : (
                <span>Paused</span>
              )}
            </span>
          </div>
        </div>
        </>
        )}

        {/* Scrollable Window Body */}
        <div className={`relative z-10 flex-1 min-h-0 overflow-y-auto ${isPanelOnlyPopout ? "p-3 sm:p-5" : "px-5 sm:px-6 pt-4 pb-6"}`}>

        {focusPopout.popoutError && !isPanelOnlyPopout && (
          <div className="mb-3 px-3.5 py-2.5 bg-amber-500/10 border border-amber-500/30 rounded-xl text-amber-800 dark:text-amber-200 text-xs flex flex-wrap items-center justify-between gap-2 animate-fadeIn">
            <span className="flex-1 min-w-[200px] leading-relaxed">{focusPopout.popoutError}</span>
            <div className="flex items-center gap-1.5 shrink-0">
              <a
                href={buildPanelPopoutUrl("focus")}
                target="_blank"
                rel="noopener noreferrer"
                className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap"
              >
                <ExternalLink className="w-3 h-3" />
                <span>Open Timer Window</span>
              </a>
              <button
                type="button"
                onClick={focusPopout.clearPopoutError}
                className="p-1 text-amber-700/70 hover:text-amber-900 dark:text-amber-300/70 dark:hover:text-amber-100 cursor-pointer"
                title="Dismiss notice"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {!isPanelOnlyPopout && timerState && (
        <>

        {/* Phase Transition Alert Banner */}
        {phaseTransitionNotice && (
          <div className="mb-3 p-3 bg-gradient-to-r from-indigo-900/60 to-purple-900/60 border border-indigo-400/60 rounded-2xl text-indigo-100 flex items-center justify-between animate-fade-in shadow-lg shadow-indigo-500/20">
            <div className="flex items-center gap-2">
              <span className="p-1.5 bg-indigo-500/30 rounded-xl text-indigo-300">
                <Sparkles className="w-4 h-4 text-indigo-300 animate-spin" />
              </span>
              <div>
                <h4 className="font-extrabold text-white text-xs">
                  Starting Phase {phaseTransitionNotice.phaseNum} of {phaseTransitionNotice.totalPhases}
                </h4>
                <p className="text-[11px] text-indigo-200 font-medium">
                  {phaseTransitionNotice.phaseTitle} ({phaseTransitionNotice.durationMins}m)
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setPhaseTransitionNotice(null)}
              className="p-1 text-slate-400 hover:text-white rounded-md cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* TIME'S UP LOUD BANNER & REPLAY BELL BUTTON */}
        {timerState.isCompleted && (
          <div className="mb-3 p-3.5 bg-gradient-to-r from-amber-500/20 via-emerald-500/20 to-teal-500/20 border border-amber-400/60 rounded-2xl text-amber-200 animate-fade-in shadow-lg shadow-amber-500/10 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="p-2 bg-amber-500/30 rounded-xl text-amber-300 shrink-0">
                  {timerState.totalSec <= 300 ? (
                    <Sparkles className="w-5 h-5 animate-bounce" />
                  ) : (
                    <BellRing className="w-5 h-5 animate-bounce" />
                  )}
                </span>
                <div>
                  <h4 className="font-extrabold text-white text-sm">
                    {timerState.totalSec <= 300 ? "🎉 Micro-Win Unlocked!" : "Session Complete!"}
                  </h4>
                  <p className="text-xs text-amber-200/90 font-medium">
                    {timerState.totalSec <= 300 
                      ? "You beat task paralysis! Showing up is 90% of the battle. Keep momentum rolling or stop guilt-free!"
                      : "Your scheduled focus timer has finished. Excellent job!"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  unlockAudioEngine();
                  playBellSound(soundChoice, soundVolume);
                }}
                className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-black font-extrabold text-xs rounded-xl shadow-md cursor-pointer transition flex items-center gap-1.5 active:scale-95 shrink-0"
              >
                <Bell className="w-3.5 h-3.5 fill-current" />
                <span>Ring Bell</span>
              </button>
            </div>

            {/* Ride the Momentum Button for micro-starts */}
            {timerState.totalSec <= 300 && (
              <div className="pt-2 border-t border-white/10 flex items-center gap-2">
                <button
                  type="button"
                  id="timer_ride_momentum_btn"
                  onClick={() => {
                    handleAdjustMinutes(15);
                    handleStart();
                  }}
                  className="flex-1 py-2 px-3 bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white font-extrabold text-xs rounded-xl shadow-md cursor-pointer transition flex items-center justify-center gap-1.5 active:scale-95"
                >
                  <Flame className="w-3.5 h-3.5 text-amber-300 fill-current" />
                  <span>Ride the Momentum (+15m Deep Flow)</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Collapsible Bell Sound & Audio Settings Panel */}
        {showAudioSettings && (
          <div className="mb-4 p-3 bg-[#0a0b12] border border-indigo-500/30 rounded-2xl animate-fade-in space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-300">
                <Bell className="w-3.5 h-3.5 text-indigo-400" />
                <span>Timer Finish Bell Chime</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  unlockAudioEngine();
                  setSoundEnabled(!soundEnabled);
                }}
                className={`text-[10px] font-bold px-2 py-0.5 rounded-lg border transition cursor-pointer flex items-center gap-1 ${
                  soundEnabled 
                    ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/30" 
                    : "bg-rose-500/20 text-rose-300 border-rose-500/30"
                }`}
              >
                {soundEnabled ? "Sound ON" : "Sound MUTED"}
              </button>
            </div>

            {/* Sound Selection Grid */}
            <div className="grid grid-cols-2 gap-1.5">
              {SOUND_OPTIONS.map((snd) => (
                <button
                  key={snd.id}
                  type="button"
                  onClick={() => {
                    setSoundChoice(snd.id);
                    setSoundEnabled(true);
                    unlockAudioEngine();
                    playBellSound(snd.id, soundVolume);
                  }}
                  className={`p-2 rounded-xl text-left border transition flex flex-col justify-between cursor-pointer ${
                    soundChoice === snd.id && soundEnabled
                      ? "bg-indigo-600/25 border-indigo-400 text-white ring-1 ring-indigo-400/40"
                      : "bg-white/5 border-white/10 text-slate-400 hover:text-slate-200 hover:bg-white/10"
                  }`}
                >
                  <div className="flex items-center justify-between w-full mb-0.5">
                    <span className="text-xs font-bold flex items-center gap-1 text-slate-200">
                      <span>{snd.icon}</span>
                      <span className="truncate">{snd.name}</span>
                    </span>
                    {soundChoice === snd.id && soundEnabled && (
                      <Check className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                    )}
                  </div>
                  <span className="text-[9px] text-slate-400 line-clamp-1 leading-tight">{snd.desc}</span>
                </button>
              ))}
            </div>

            {/* Volume Control and Test Bell Button */}
            <div className="space-y-2 pt-1 border-t border-white/10">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 flex-1">
                  <Volume1 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <input
                    type="range"
                    min="10"
                    max="100"
                    value={soundVolume}
                    onChange={(e) => setSoundVolume(Number(e.target.value))}
                    className="w-full h-1.5 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-indigo-500"
                    title="Sound Volume"
                  />
                  <span className="text-[10px] font-mono text-slate-400 w-8 text-right">{soundVolume}%</span>
                </div>

                <button
                  type="button"
                  onClick={handleTestBell}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                    isTestingSound 
                      ? "bg-emerald-500 text-white animate-pulse" 
                      : "bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-300 border border-indigo-500/40 shadow-xs"
                  }`}
                  title="Click to test and hear the bell sound"
                >
                  <Bell className={`w-3.5 h-3.5 ${isTestingSound ? "animate-bounce" : ""}`} />
                  <span>{isTestingSound ? "Playing Bell..." : "Test Bell Sound"}</span>
                </button>
              </div>

              {/* Repeat Sound Option */}
              <div className="flex items-center justify-between text-[11px] text-slate-300 pt-1">
                <span className="flex items-center gap-1 text-slate-400">
                  <Radio className="w-3 h-3 text-indigo-400" />
                  Ring 3 times on finish
                </span>
                <button
                  type="button"
                  onClick={() => setRepeatSound(!repeatSound)}
                  className={`px-2 py-0.5 rounded-md text-[10px] font-bold border transition cursor-pointer ${
                    repeatSound 
                      ? "bg-indigo-500/20 text-indigo-300 border-indigo-500/30" 
                      : "bg-white/5 text-slate-400 border-white/10"
                  }`}
                >
                  {repeatSound ? "Enabled (3 Rings)" : "Single Ring"}
                </button>
              </div>

              {/* Phase End Chime Sound Option */}
              <div className="flex items-center justify-between text-[11px] text-slate-300 pt-2 border-t border-white/10">
                <div className="flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <div>
                    <span className="font-bold text-slate-200">Phase End Chime</span>
                    <p className="text-[9px] text-slate-400">Plays melodic chime whenever a study phase finishes</p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={handleTestPhaseSound}
                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold border transition cursor-pointer flex items-center gap-1 ${
                      isTestingPhaseSound
                        ? "bg-amber-500 text-black border-amber-400 animate-pulse"
                        : "bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border-amber-500/30"
                    }`}
                    title="Click to test and hear the phase end chime sound"
                  >
                    <span>{isTestingPhaseSound ? "Chiming..." : "▶ Test Phase Chime"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      unlockAudioEngine();
                      setPhaseSoundEnabled(!phaseSoundEnabled);
                    }}
                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold border transition cursor-pointer ${
                      phaseSoundEnabled 
                        ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/30" 
                        : "bg-white/5 text-slate-400 border-white/10"
                    }`}
                  >
                    {phaseSoundEnabled ? "Chime ON" : "MUTED"}
                  </button>
                </div>
              </div>

              {/* AMBIENT FOCUS SOUNDSCAPES GENERATOR */}
              <div className="pt-2 border-t border-white/10 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-200">
                    <Waves className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Live Focus Soundscape</span>
                  </div>
                  <span className="text-[10px] text-slate-400">
                    {activeSoundscape === "none" ? "Muted" : "Active Playing"}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {[
                    { id: "none" as SoundscapeType, label: "Mute", icon: "🔇" },
                    { id: "brown_noise" as SoundscapeType, label: "Brown Noise", icon: "🌊" },
                    { id: "rain" as SoundscapeType, label: "Gentle Rain", icon: "🌧️" },
                    { id: "binaural_432" as SoundscapeType, label: "432Hz Alpha", icon: "🧘" }
                  ].map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => handleToggleSoundscape(s.id)}
                      className={`px-2 py-1.5 rounded-xl text-xs font-medium border text-center transition flex items-center justify-center gap-1.5 ${
                        activeSoundscape === s.id
                          ? "bg-cyan-500/20 text-cyan-200 border-cyan-500/40 font-bold"
                          : "bg-white/5 text-slate-400 border-white/10 hover:text-slate-200 hover:bg-white/10"
                      }`}
                    >
                      <span>{s.icon}</span>
                      <span>{s.label}</span>
                    </button>
                  ))}
                </div>

                {activeSoundscape !== "none" && (
                  <div className="flex items-center gap-2 pt-1">
                    <Volume1 className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                    <input
                      type="range"
                      min="0.05"
                      max="1.0"
                      step="0.05"
                      value={soundscapeVolume}
                      onChange={(e) => handleSoundscapeVolumeChange(Number(e.target.value))}
                      className="w-full h-1.5 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-cyan-500"
                      title="Soundscape Volume"
                    />
                    <span className="text-[10px] font-mono text-cyan-300 w-8 text-right">
                      {Math.round(soundscapeVolume * 100)}%
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Goal Syllabus / Chapters Checklist Banner */}
        {activeGoal && activeGoal.chapters && activeGoal.chapters.length > 0 && (
          <div className="mb-3 p-3 bg-indigo-950/40 border border-indigo-500/30 rounded-2xl animate-fade-in space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Bookmark className="w-3.5 h-3.5 text-indigo-400" />
                <span className="text-xs font-bold text-slate-200">
                  {activeGoal.name} Syllabus Progress
                </span>
                <span className="text-[10px] font-mono text-indigo-300">
                  ({activeGoal.chapters.filter(c => c.completed).length}/{activeGoal.chapters.length})
                </span>
              </div>
              {activeGoal.resourceLink && (
                <a
                  href={activeGoal.resourceLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[10px] text-indigo-300 hover:text-indigo-200 flex items-center gap-1 underline underline-offset-2"
                >
                  <span>{activeGoal.resourceLabel || "Launch Material"}</span>
                  <ExternalLink className="w-2.5 h-2.5" />
                </a>
              )}
            </div>

            {/* Chapters Checklist */}
            <div className="space-y-1 max-h-36 overflow-y-auto pr-1">
              {activeGoal.chapters.map((ch, idx) => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => handleToggleChapter(ch.id)}
                  className={`w-full text-left px-2.5 py-1.5 rounded-xl border text-xs transition flex items-center justify-between gap-2 ${
                    ch.completed
                      ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-300/80 line-through"
                      : "bg-white/5 border-white/10 text-slate-200 hover:bg-white/10"
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className={`w-4 h-4 rounded flex items-center justify-center shrink-0 text-[10px] border ${
                      ch.completed ? "bg-emerald-500 text-white border-emerald-500" : "border-slate-500 text-slate-400"
                    }`}>
                      {ch.completed ? "✓" : idx + 1}
                    </span>
                    <span className="truncate">{ch.title}</span>
                  </div>
                  <span className="text-[10px] text-slate-400 shrink-0">
                    {ch.completed ? "Done" : "Pending"}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Resumed In-Progress Study Session Banner */}
        {isPartialSession && (
          <div className="mb-3 px-3.5 py-2.5 bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-500/30 rounded-xl flex items-center justify-between gap-3 animate-fade-in">
            <div className="flex items-center gap-2.5 min-w-0">
              <Clock className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-emerald-950 dark:text-emerald-100 leading-tight">
                  Saved study session restored
                </p>
                <p className="text-[11px] text-emerald-800 dark:text-emerald-300 tabular-nums mt-0.5">
                  <span className="font-semibold">{timeSpentMins}m</span> completed · <span className="font-semibold">{remainingMins}m</span> remaining
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleReset}
              className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-emerald-100/80 dark:bg-emerald-500/15 dark:hover:bg-emerald-500/25 text-emerald-900 dark:text-emerald-200 border border-emerald-300 dark:border-emerald-500/35 text-[11px] font-semibold cursor-pointer transition-colors whitespace-nowrap shrink-0 tabular-nums inline-flex items-center gap-1.5"
              title="Reset timer to beginning duration"
            >
              <RotateCcw className="w-3 h-3 shrink-0" />
              <span>Restart {Math.round(timerState.totalSec / 60)}m</span>
            </button>
          </div>
        )}

        {/* Previous Session Carryover Prep Note Banner */}
        {timerState.previousSessionNote && (
          <div className="mb-3 px-3.5 py-2.5 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/25 rounded-xl text-xs text-amber-950 dark:text-amber-200 flex items-start gap-2.5">
            <Sparkles className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <span className="font-semibold text-amber-900 dark:text-amber-300 block text-[10px] uppercase tracking-wider">Prior Session Takeaway</span>
              <p className="italic font-medium text-[11px] leading-snug text-amber-950 dark:text-amber-100 mt-0.5">"{timerState.previousSessionNote}"</p>
            </div>
          </div>
        )}

        </>
        )}

        {/* Study & Review Assignment Links + Anki Flashcards Queue (Unified Single Panel) */}
        {((!isPanelOnlyPopout &&
          (loginStudyLinks.length > 0 ||
            dueFlashcardsCount > 0 ||
            Boolean(activeStepInfo && !isKnowledgeTesterStep(activeStepInfo) && isReviewStep(activeStepInfo)))) ||
          popoutMode === "queue") && (() => {
          const pendingLinksCount = loginStudyLinks.filter(l => isReadingLinkDue(l)).length;
          const totalDueCount = pendingLinksCount + dueFlashcardsCount;
          const reviewPhaseStep = subStepsWithOffsets.find(s => isReviewStep(s));
          const isCurrentlyOnReviewPhase = Boolean(
            activeStepInfo && !isKnowledgeTesterStep(activeStepInfo) && isReviewStep(activeStepInfo)
          );
          const handleToggleQueuePopout = () => {
            if (queuePopout.isPoppedOut) {
              queuePopout.closePopout();
            } else {
              void queuePopout.openPopout({
                width: 600,
                height: 680,
                title: activeGoal ? `Anki Queue · ${activeGoal.name}` : "Anki Study & Reading Queue"
              });
            }
          };
          const ankiQueuePanelNode = (
            <div
              ref={ankiQueueCardRef}
              className={`${queuePopout.isPoppedOut || popoutMode === "queue" ? "mb-0 max-w-3xl mx-auto" : "mb-3"} rounded-2xl bg-white dark:bg-[#131726] border shadow-xs dark:shadow-none overflow-hidden transition-colors ${
                isCurrentlyOnReviewPhase
                  ? "border-cyan-300 dark:border-cyan-500/45"
                  : "border-slate-200 dark:border-white/10"
              }`}
            >
              <div className="px-3.5 py-2.5 flex items-center justify-between gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowAnkiQueue(prev => !prev)}
                  aria-expanded={showAnkiQueue}
                  className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500/70 rounded"
                >
                  <Link2 className="w-4 h-4 text-cyan-600 dark:text-cyan-400 shrink-0" />
                  <div className="flex items-baseline gap-1.5 min-w-0">
                    <span className="text-[13px] font-semibold text-slate-900 dark:text-white truncate">
                      Anki Study &amp; Reading Queue
                    </span>
                    {(loginStudyLinks.length > 0 || dueFlashcardsCount > 0) && (
                      <>
                        <span className="text-slate-300 dark:text-slate-600 shrink-0" aria-hidden="true">·</span>
                        <span
                          className={`text-xs font-medium whitespace-nowrap shrink-0 tabular-nums ${
                            totalDueCount > 0
                              ? "text-amber-700 dark:text-amber-300"
                              : "text-emerald-700 dark:text-emerald-400"
                          }`}
                        >
                          {totalDueCount > 0 ? `${totalDueCount} due` : "All caught up"}
                        </span>
                      </>
                    )}
                    {isCurrentlyOnReviewPhase && activeStepInfo && (
                      <>
                        <span className="text-slate-300 dark:text-slate-600 shrink-0 hidden sm:inline" aria-hidden="true">·</span>
                        <span className="text-xs font-medium text-cyan-700 dark:text-cyan-300 whitespace-nowrap shrink-0 hidden sm:inline tabular-nums">
                          Phase {activeStepInfo.index + 1}
                        </span>
                      </>
                    )}
                  </div>
                </button>

                <div className="flex items-center gap-2 shrink-0">
                  {!showAnkiQueue && dueFlashcardsCount > 0 && activeGoal && (
                    <button
                      type="button"
                      onClick={() => {
                        setKnowledgeHubInitialTab("flashcards");
                        setShowKnowledgeHubModal(true);
                      }}
                      className="text-xs font-medium text-emerald-700 hover:text-emerald-900 dark:text-emerald-300 dark:hover:text-emerald-100 whitespace-nowrap cursor-pointer tabular-nums"
                      title="Open due flashcards in Knowledge Hub"
                    >
                      {dueFlashcardsCount} cards ↗
                    </button>
                  )}
                  {!isCurrentlyOnReviewPhase && reviewPhaseStep && (
                    <button
                      type="button"
                      onClick={() => {
                        handleJumpToSubStep(reviewPhaseStep.index);
                        setShowAnkiQueue(true);
                      }}
                      className="text-xs font-medium text-cyan-700 hover:text-cyan-900 dark:text-cyan-300 dark:hover:text-cyan-100 whitespace-nowrap cursor-pointer"
                      title={`Jump to "${reviewPhaseStep.title}"`}
                    >
                      Review phase
                    </button>
                  )}
                  {activeGoal && !queuePopout.isPoppedOut && (
                    <button
                      type="button"
                      onClick={() => {
                        setKnowledgeHubInitialTab(dueFlashcardsCount > 0 && pendingLinksCount === 0 ? "flashcards" : "notes");
                        setShowKnowledgeHubModal(true);
                      }}
                      className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white whitespace-nowrap cursor-pointer"
                    >
                      Open Hub
                    </button>
                  )}
                  {popoutMode !== "queue" && (
                  <button
                    type="button"
                    onClick={() => setShowAnkiQueue(prev => !prev)}
                    aria-label={showAnkiQueue ? "Collapse Anki Study & Reading Queue" : "Expand Anki Study & Reading Queue"}
                    className="p-1 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-white dark:hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    {showAnkiQueue ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </button>
                  )}
                </div>
              </div>

              {queuePopout.popoutError && (
                <div className="mx-3.5 mb-2.5 px-3 py-2 bg-amber-500/10 border border-amber-500/30 rounded-xl text-amber-800 dark:text-amber-200 text-xs flex flex-wrap items-center justify-between gap-2 animate-fadeIn">
                  <span className="flex-1 min-w-[200px] leading-relaxed">{queuePopout.popoutError}</span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <a
                      href={buildPanelPopoutUrl("queue")}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                    >
                      <ExternalLink className="w-3 h-3" />
                      <span>Open Queue Only</span>
                    </a>
                    <button
                      type="button"
                      onClick={queuePopout.clearPopoutError}
                      className="p-1 text-amber-700/70 hover:text-amber-900 dark:text-amber-300/70 dark:hover:text-amber-100 cursor-pointer"
                      title="Dismiss notice"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {(showAnkiQueue || popoutMode === "queue") && (
                <div className="px-3.5 pb-3.5 pt-2 border-t border-slate-100 dark:border-white/10 animate-fade-in">
                  <FocusAnkiReviewPanel
                    loginStudyLinks={loginStudyLinks}
                    dueFlashcardsCount={dueFlashcardsCount}
                    onToggleLinkAssignment={handleToggleLiveLinkAssignment}
                    onOpenReaderNote={(noteId) => setActiveReaderNoteId(noteId)}
                    onRateReadingLink={handleRateLiveReadingLink}
                    onUndoRateNote={handleUndoLiveReadingLink}
                    onRemoveFromQueue={handleRemoveLiveNoteFromQueue}
                    onDeleteQueueNote={handleDeleteLiveQueueNote}
                    onOpenHubFlashcards={
                      activeGoal
                        ? () => {
                            setKnowledgeHubInitialTab("flashcards");
                            setShowKnowledgeHubModal(true);
                          }
                        : undefined
                    }
                    onOpenHubNotes={
                      activeGoal
                        ? () => {
                            setKnowledgeHubInitialTab("notes");
                            setShowKnowledgeHubModal(true);
                          }
                        : undefined
                    }
                    tone="auto"
                    onCompleteReviewPhase={
                      isCurrentlyOnReviewPhase
                        ? () => {
                            setShowAnkiQueue(false);
                            handleCompleteCurrentSubStep();
                          }
                        : undefined
                    }
                    isLastStep={activeStepInfo?.isLastStep}
                  />
                </div>
              )}
            </div>
          );

          if (queuePopout.isPoppedOut && queuePopout.pipWindow) {
            return (
              <>
                <div className="mb-3 px-4 py-3 bg-cyan-500/10 border border-cyan-500/30 rounded-2xl flex flex-wrap items-center justify-between gap-3 animate-fadeIn">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <PictureInPicture2 className="w-4 h-4 text-cyan-600 dark:text-cyan-400 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 dark:text-white">
                        Anki Study &amp; Reading Queue popped out
                      </p>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400">
                        Drag it onto any monitor — reviews sync live with this session.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={queuePopout.closePopout}
                    className="px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                  >
                    <Minimize2 className="w-3.5 h-3.5" />
                    <span>Dock Back</span>
                  </button>
                </div>
                {createPortal(ankiQueuePanelNode, queuePopout.pipWindow.document.body)}
              </>
            );
          }

          return ankiQueuePanelNode;
        })()}

        {/* IN-SESSION STUDY NOTES & SCRATCHPAD PANEL */}
        {(showLiveNotes && (!isPanelOnlyPopout || popoutMode === "notes")) && (() => {
          const standaloneNotesUrl = buildPanelPopoutUrl("notes");
          const handleToggleNotesPopout = () => {
            if (notesPopout.isPoppedOut) {
              notesPopout.closePopout();
            } else {
              void notesPopout.openPopout({
                width: 520,
                height: 720,
                title: activeGoal ? `Study Notes · ${activeGoal.name}` : "Study Notes"
              });
            }
          };

          const liveNotesPanelNode = (
          <div
            data-live-notes-panel="true"
            onPaste={handleLiveNotesPaste}
            onKeyDown={(e) => {
              if (e.key === "Tab" && !e.ctrlKey && !e.metaKey && !e.altKey) {
                const container = e.currentTarget;
                const candidates = Array.from(
                  container.querySelectorAll<HTMLElement>(
                    'a[href], button:not([disabled]), input:not([type="hidden"]):not([disabled]):not(.sr-only), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
                  )
                ).filter((el) => {
                  if (el.tabIndex < 0 || el.hasAttribute("disabled") || el.classList.contains("sr-only")) return false;
                  const rect = el.getBoundingClientRect();
                  return rect.width > 0 && rect.height > 0;
                });
                const active = e.currentTarget.ownerDocument.activeElement as HTMLElement | null;
                const idx = active ? candidates.indexOf(active) : -1;
                if (idx !== -1) {
                  if (!e.shiftKey && idx < candidates.length - 1) {
                    e.preventDefault();
                    candidates[idx + 1].focus();
                  } else if (e.shiftKey && idx > 0) {
                    e.preventDefault();
                    candidates[idx - 1].focus();
                  }
                }
              }
            }}
            className={`${notesPopout.isPoppedOut ? "mb-0" : "mb-4"} p-5 bg-slate-50 dark:bg-[#141724] border border-slate-200 dark:border-white/10 rounded-2xl animate-fade-in space-y-4`}
          >
            {/* Calm Single-Row Panel Header */}
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-white/10">
              <div className="flex items-center gap-2 min-w-0">
                <FileText className="w-4 h-4 text-violet-500 dark:text-violet-400 shrink-0" />
                <h4 className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                  Study Notes
                </h4>
                {activeGoal && (
                  <>
                    <span className="text-slate-300 dark:text-slate-600 shrink-0" aria-hidden="true">·</span>
                    <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {activeGoal.name}
                    </span>
                  </>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {activeGoal && !notesPopout.isPoppedOut && (
                  <button
                    type="button"
                    onClick={() => {
                      setKnowledgeHubInitialTab("notes");
                      setShowKnowledgeHubModal(true);
                    }}
                    className="px-2.5 py-1 bg-white dark:bg-white/5 hover:bg-slate-100 dark:hover:bg-white/10 border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 rounded-lg text-xs font-medium transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <BookOpen className="w-3.5 h-3.5 text-violet-500 dark:text-violet-400 shrink-0" />
                    <span>Open Hub</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (notesPopout.isPoppedOut) {
                      notesPopout.closePopout();
                    }
                    setShowLiveNotes(false);
                  }}
                  className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-white rounded-lg hover:bg-slate-200/70 dark:hover:bg-white/10 transition-colors shrink-0 cursor-pointer"
                  title="Close notes"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {notesPopout.popoutError && (
              <div className="px-3 py-2 bg-amber-500/10 border border-amber-500/30 rounded-xl text-amber-800 dark:text-amber-200 text-xs flex flex-wrap items-center justify-between gap-2 animate-fadeIn">
                <span className="flex-1 min-w-[200px] leading-relaxed">{notesPopout.popoutError}</span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <a
                    href={standaloneNotesUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                  >
                    <ExternalLink className="w-3 h-3" />
                    <span>Open Notes Only</span>
                  </a>
                  <button
                    type="button"
                    onClick={notesPopout.clearPopoutError}
                    className="p-1 text-amber-700/70 hover:text-amber-900 dark:text-amber-300/70 dark:hover:text-amber-100 cursor-pointer"
                    title="Dismiss notice"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {noteSavedFeedback && (
              <div className="px-3 py-2 bg-emerald-500/15 border border-emerald-500/30 rounded-xl text-emerald-700 dark:text-emerald-300 text-xs font-medium flex items-center gap-2 animate-fadeIn">
                <CheckCircle2 className="w-4 h-4 text-emerald-500 dark:text-emerald-400 shrink-0" />
                <span>{noteSavedFeedback}</span>
              </div>
            )}

            {/* Quick Mode Segmented Switcher + Full Type Selector */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-200/70 dark:bg-white/5 border border-slate-200 dark:border-white/10 overflow-x-auto">
                  {QUICK_TAB_CATEGORIES.map((mode) => {
                    const isActive =
                      mode.id === "multiple_choice"
                        ? ["multiple_choice", "multiple_select", "true_false", "fill_in_blank"].includes(liveNoteCategory)
                        : liveNoteCategory === mode.id;
                    return (
                      <button
                        key={mode.id}
                        type="button"
                        title={`${mode.label} (Alt+${mode.key})`}
                        onClick={() => handleSelectLiveNoteType(mode.id)}
                        className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                          isActive
                            ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs"
                            : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                        }`}
                      >
                        {mode.label}
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setShowLiveSmartPaste(prev => {
                        const next = !prev;
                        if (next) setShowLiveAskAI(false);
                        return next;
                      });
                    }}
                    className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                      showLiveSmartPaste
                        ? "keep-white bg-violet-600 border-violet-600 text-white !text-white shadow-xs"
                        : "bg-white dark:bg-[#0b0e18] border-violet-300 dark:border-violet-500/35 text-violet-700 dark:text-violet-300 hover:bg-violet-50 dark:hover:bg-violet-500/15"
                    }`}
                    title="Paste any question & choices — AI detects type and answer with preview"
                  >
                    <Sparkles className="w-3.5 h-3.5 shrink-0" />
                    <span>AI Paste Q</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowLiveAskAI(prev => {
                        const next = !prev;
                        if (next) setShowLiveSmartPaste(false);
                        return next;
                      });
                    }}
                    className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                      showLiveAskAI
                        ? "keep-white bg-indigo-600 border-indigo-600 text-white !text-white shadow-xs"
                        : "bg-white dark:bg-[#0b0e18] border-indigo-300 dark:border-indigo-500/35 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-500/15"
                    }`}
                    title="Ask AI a question or follow-ups while studying and save the answer"
                  >
                    <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                    <span>Ask AI</span>
                  </button>

                  <select
                    id="live_note_type_select"
                    tabIndex={0}
                    aria-label="Note Type"
                    value={liveNoteCategory}
                    onChange={(e) => {
                      const nextCategory = e.target.value as StudyArtifactNote["category"] | "video_upload" | "reading_url";
                      shouldFocusLiveNoteInputRef.current = true;
                      setLiveNoteCategory(nextCategory);
                    }}
                    className="text-xs px-2.5 py-1.5 bg-white dark:bg-[#0b0e18] border border-slate-200 dark:border-white/12 rounded-lg text-slate-700 dark:text-slate-200 focus:outline-none focus:border-violet-500 cursor-pointer"
                  >
                    <option value="quick_note">Quick Note (Single Field)</option>
                    <option value="concept">Concept Breakdown</option>
                    <option value="cheat_sheet">Cheat Sheet</option>
                    <option value="code_snippet">Code Snippet / Command</option>
                    <option value="summary">Summary</option>
                    <option value="formula">Formula / Algorithm</option>
                    <option value="table">Table</option>
                    <option value="qa">Question &amp; Answer</option>
                    <option value="fill_in_blank">Fill in the Blank</option>
                    <option value="multiple_choice">Multiple Choice Question</option>
                    <option value="multiple_select">Multiple Select (Check All)</option>
                    <option value="true_false">True / False Question</option>
                    <option value="definition">Definition</option>
                    <option value="abbreviation">Abbreviation / Acronym</option>
                    <option value="ai_organized">AI Organizer (Clean Up Messy Text)</option>
                    <option value="reading_passage">Reading Passage (Book / Article Text &amp; Images)</option>
                    <option value="url">Video / Resource URL</option>
                    <option value="reading_url">Website Reading Link (Regular URL)</option>
                    <option value="video_upload">Upload Video / Text</option>
                  </select>
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={() => setShowLiveNoteTypePicker(true)}
                    title="Quick Note Type Picker (Alt+T) • Tabs: Alt+1 to Alt+7"
                    className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-white/12 bg-white dark:bg-[#0b0e18] text-slate-600 dark:text-slate-300 hover:border-violet-400 hover:text-violet-600 dark:hover:text-violet-300 text-[11px] font-mono font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Keyboard className="w-3.5 h-3.5 shrink-0" />
                    <span>Alt+T</span>
                  </button>
                </div>
              </div>

              {showLiveSmartPaste && (
                <SmartQuestionPastePanel
                  goalTitle={activeGoal?.name}
                  goalCategory={activeGoal?.category}
                  compact
                  onApplyToForm={handleApplyLiveSmartPaste}
                  onSaveDirect={handleSaveLiveSmartPasteDirect}
                  onClose={() => setShowLiveSmartPaste(false)}
                />
              )}

              {showLiveAskAI && (() => {
                const draftHasText = Boolean(
                  liveNoteTitle.trim() ||
                  liveNoteContent.trim() ||
                  liveNoteQuestion.trim() ||
                  liveNoteAnswer.trim() ||
                  liveNoteTerm.trim() ||
                  liveNoteDefinition.trim() ||
                  liveNoteUrl.trim() ||
                  liveNoteUrlContext.trim() ||
                  liveNoteMcqOptions.some(o => o.trim())
                );
                const resolvedCategory: StudyArtifactNote["category"] =
                  liveNoteCategory === "video_upload" || liveNoteCategory === "reading_url"
                    ? "url"
                    : liveNoteCategory;
                const draftContextNote: StudyArtifactNote = {
                  id: `live_study_ask_${activeGoal?.id || "global"}`,
                  title: liveNoteTitle.trim() || timerState?.title || activeGoal?.name || "Study Session",
                  category: resolvedCategory,
                  chapterTitle: activeGoal?.chapters?.find(c => !c.completed)?.title || undefined,
                  content: liveNoteContent.trim() || liveNoteUrlContext.trim(),
                  question: liveNoteQuestion.trim() || undefined,
                  answer: liveNoteAnswer.trim() || undefined,
                  explanation: liveNoteExplanation.trim() || undefined,
                  term: liveNoteTerm.trim() || undefined,
                  definition: liveNoteDefinition.trim() || undefined,
                  options: liveNoteMcqOptions.some(o => o.trim())
                    ? liveNoteMcqOptions.filter(o => o.trim())
                    : undefined,
                  url: liveNoteUrl.trim() || undefined,
                  urlNotes: liveNoteUrlContext.trim() || undefined,
                  createdAt: new Date().toISOString(),
                  updatedAt: new Date().toISOString()
                };
                return (
                  <StudyNoteAskAIPanel
                    note={draftContextNote}
                    goalTitle={activeGoal?.name || timerState?.title}
                    goalCategory={activeGoal?.category || timerState?.category}
                    compact
                    isDraftComposer
                    hasDraftContent={draftHasText}
                    appendButtonLabel="Use in Note"
                    appendButtonDoneLabel="Added to Draft"
                    onSaveAsQaNote={(q, a) => handleSaveLiveAskAiAsQa(q, a)}
                    onAppendToNote={(q, a) => handleInsertLiveAskAiIntoDraft(q, a)}
                    onClose={() => setShowLiveAskAI(false)}
                  />
                );
              })()}

              {liveNoteCategory !== "quick_note" && liveNoteCategory !== "qa" && liveNoteCategory !== "fill_in_blank" && liveNoteCategory !== "multiple_choice" && liveNoteCategory !== "multiple_select" && liveNoteCategory !== "true_false" && liveNoteCategory !== "definition" && liveNoteCategory !== "abbreviation" && (
                <input
                  ref={liveNoteTitleRef}
                  type="text"
                  placeholder={
                    liveNoteCategory === "video_upload"
                      ? "Lesson title (Optional — e.g. Week 2 Lecture)"
                      : liveNoteCategory === "ai_organized"
                      ? "Title (Optional — AI creates one automatically if blank)"
                      : liveNoteCategory === "reading_passage"
                      ? "Book, chapter, or article title (Optional — e.g. Ch. 4: TCP/IP)"
                      : liveNoteCategory === "reading_url"
                      ? "Article / Website title (Optional — auto-detected if blank)"
                      : liveNoteCategory === "url"
                      ? "Resource title (Optional — auto-detected if blank)"
                      : liveNoteCategory === "table"
                      ? "Table title (e.g. OSI Layers or Port Numbers)"
                      : "Note title (e.g. Chapter 3 DNS & Port 53)"
                  }
                  value={liveNoteTitle}
                  onChange={(e) => setLiveNoteTitle(e.target.value)}
                  className="w-full text-xs px-3 py-2 bg-white dark:bg-[#0b0e18] border border-slate-200 dark:border-white/12 rounded-lg text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-violet-500"
                />
              )}
            </div>

            {liveNoteCategory === "qa" ? (
              <div className="space-y-2.5">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-amber-600 dark:text-amber-300 flex items-center gap-1.5">
                    <HelpCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>Question</span>
                  </label>
                  <textarea
                    ref={liveNoteQuestionRef}
                    rows={2}
                    placeholder="Type your study question..."
                    value={liveNoteQuestion}
                    onChange={(e) => setLiveNoteQuestion(e.target.value)}
                    className="w-full text-xs p-2.5 bg-white dark:bg-[#0b0e18] border border-amber-300 dark:border-amber-700/40 rounded-lg text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-amber-500 custom-scrollbar"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-emerald-600 dark:text-emerald-300 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Answer</span>
                  </label>
                  <StudyNoteTextEditor
                    rows={3}
                    placeholder="Type the answer..."
                    value={liveNoteAnswer}
                    onChange={setLiveNoteAnswer}
                    richHtml={liveNoteRichHtml}
                    onRichHtmlChange={(next) => {
                      latestLiveRichHtmlRef.current = next;
                      setLiveNoteRichHtml(next);
                    }}
                    compact
                    darkSurface
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-violet-500 dark:text-violet-400 shrink-0" />
                    <span>Answer Explanation (Optional)</span>
                  </label>
                  <StudyNoteTextEditor
                    rows={2}
                    placeholder="Optional: explain why this is the answer..."
                    value={liveNoteExplanation}
                    onChange={setLiveNoteExplanation}
                    compact
                    darkSurface
                  />
                </div>
              </div>
            ) : liveNoteCategory === "fill_in_blank" ? (
              <div className="space-y-2.5">
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-medium text-teal-600 dark:text-teal-300 flex items-center gap-1.5">
                      <Edit3 className="w-3.5 h-3.5 shrink-0" />
                      <span>Sentence / Prompt with Blank</span>
                    </label>
                    <button
                      type="button"
                      onClick={insertBlankIntoLivePrompt}
                      title="Insert blank at cursor (Alt+B / Option+B)"
                      className="px-2 py-0.5 rounded-md bg-teal-500/15 hover:bg-teal-500/25 border border-teal-500/35 text-[11px] font-semibold text-teal-700 dark:text-teal-300 transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5"
                    >
                      <span>+ Insert ___</span>
                      <kbd className="px-1 py-0 rounded bg-teal-500/15 dark:bg-teal-950/60 border border-teal-500/30 font-mono text-[10px] text-teal-800 dark:text-teal-200">
                        Alt+B
                      </kbd>
                    </button>
                  </div>
                  <textarea
                    ref={liveNoteQuestionRef}
                    rows={2}
                    placeholder="e.g. DNS translates domain names into ___ addresses. (Or wrap [IP] in brackets)"
                    value={liveNoteQuestion}
                    onChange={(e) => setLiveNoteQuestion(e.target.value)}
                    className="w-full text-xs p-2.5 bg-white dark:bg-[#0b0e18] border border-teal-300 dark:border-teal-700/40 rounded-lg text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-teal-500 custom-scrollbar"
                  />
                </div>
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-medium text-emerald-600 dark:text-emerald-300 flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>Missing Word / Answer</span>
                    </label>
                    <span className="text-[10px] text-slate-400 dark:text-slate-500">
                      Separate multiple blanks with commas
                    </span>
                  </div>
                  <textarea
                    rows={2}
                    placeholder="e.g. IP (or leave blank if using [brackets] above)"
                    value={liveNoteAnswer}
                    onChange={(e) => setLiveNoteAnswer(e.target.value)}
                    className="w-full text-xs p-2.5 bg-white dark:bg-[#0b0e18] border border-emerald-300 dark:border-emerald-700/40 rounded-lg text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-emerald-500 custom-scrollbar"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-violet-500 dark:text-violet-400 shrink-0" />
                    <span>Answer Explanation (Optional)</span>
                  </label>
                  <StudyNoteTextEditor
                    rows={2}
                    placeholder="Optional: explain why this word/concept fits..."
                    value={liveNoteExplanation}
                    onChange={setLiveNoteExplanation}
                    compact
                    darkSurface
                  />
                </div>
              </div>
            ) : liveNoteCategory === "multiple_choice" ? (
              <div className="space-y-2.5">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-indigo-600 dark:text-indigo-300 flex items-center gap-1.5">
                    <HelpCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>Multiple Choice Question</span>
                  </label>
                  <textarea
                    ref={liveNoteQuestionRef}
                    rows={2}
                    placeholder="e.g. Which port does DNS use by default?"
                    value={liveNoteQuestion}
                    onChange={(e) => setLiveNoteQuestion(e.target.value)}
                    className="w-full text-xs p-2.5 bg-white dark:bg-[#0b0e18] border border-indigo-300 dark:border-indigo-700/40 rounded-lg text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-indigo-500 custom-scrollbar"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-medium text-emerald-600 dark:text-emerald-300 flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>Answer Choices (Click letter to mark correct)</span>
                    </label>
                    {liveNoteMcqOptions.length < 6 && (
                      <button
                        type="button"
                        onClick={() => {
                          setLiveNoteMcqOptions(prev => {
                            if (prev.length >= 6) return prev;
                            pendingLiveChoiceFocusIdxRef.current = prev.length;
                            return [...prev, ""];
                          });
                        }}
                        className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 dark:text-indigo-300 dark:hover:text-indigo-200 cursor-pointer"
                      >
                        + Add Choice
                      </button>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    {liveNoteMcqOptions.map((opt, idx) => {
                      const isCorrect = liveNoteMcqCorrectIndex === idx;
                      return (
                        <div key={idx} className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setLiveNoteMcqCorrectIndex(idx)}
                            title={isCorrect ? "Marked as correct answer" : `Mark choice ${String.fromCharCode(65 + idx)} as correct`}
                            className={`w-7 h-7 rounded-lg border text-xs font-mono font-bold flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                              isCorrect
                                ? "keep-white bg-emerald-600 border-emerald-600 text-white !text-white shadow-sm"
                                : "bg-white dark:bg-[#0b0e18] border-slate-300 dark:border-white/15 text-slate-600 dark:text-slate-300 hover:border-emerald-400"
                            }`}
                          >
                            {String.fromCharCode(65 + idx)}
                          </button>
                          <input
                            ref={(el) => {
                              liveNoteChoiceInputRefs.current[idx] = el;
                            }}
                            type="text"
                            placeholder={`Choice ${String.fromCharCode(65 + idx)}${idx >= 2 ? " (optional if >=2 filled)" : ""}`}
                            value={opt}
                            onChange={(e) => {
                              const next = [...liveNoteMcqOptions];
                              next[idx] = e.target.value;
                              setLiveNoteMcqOptions(next);
                            }}
                            className={`flex-1 min-w-0 text-xs px-2.5 py-1.5 bg-white dark:bg-[#0b0e18] border rounded-lg text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none ${
                              isCorrect
                                ? "border-emerald-400 dark:border-emerald-600/60 focus:border-emerald-500"
                                : "border-slate-200 dark:border-white/12 focus:border-indigo-500"
                            }`}
                          />
                          {liveNoteMcqOptions.length > 2 && (
                            <button
                              type="button"
                              onClick={() => {
                                setLiveNoteMcqOptions(prev => prev.filter((_, i) => i !== idx));
                                setLiveNoteMcqCorrectIndex(prev =>
                                  prev === idx ? 0 : prev > idx ? prev - 1 : prev
                                );
                              }}
                              title="Remove choice"
                              className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-violet-500 dark:text-violet-400 shrink-0" />
                    <span>Answer Explanation (Optional)</span>
                  </label>
                  <StudyNoteTextEditor
                    rows={2}
                    placeholder="Optional: explain why this choice is correct..."
                    value={liveNoteExplanation}
                    onChange={setLiveNoteExplanation}
                    compact
                    darkSurface
                  />
                </div>
              </div>
            ) : liveNoteCategory === "multiple_select" ? (
              <div className="space-y-2.5">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-blue-600 dark:text-blue-300 flex items-center gap-1.5">
                    <HelpCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>Multiple Select Question (Select All That Apply)</span>
                  </label>
                  <textarea
                    ref={liveNoteQuestionRef}
                    rows={2}
                    placeholder="e.g. Which protocols operate at the Transport layer? (Select all that apply)"
                    value={liveNoteQuestion}
                    onChange={(e) => setLiveNoteQuestion(e.target.value)}
                    className="w-full text-xs p-2.5 bg-white dark:bg-[#0b0e18] border border-blue-300 dark:border-blue-700/40 rounded-lg text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-blue-500 custom-scrollbar"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-medium text-emerald-600 dark:text-emerald-300 flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>Answer Choices (Check all correct answers)</span>
                    </label>
                    {liveNoteMcqOptions.length < 6 && (
                      <button
                        type="button"
                        onClick={() => {
                          setLiveNoteMcqOptions(prev => {
                            if (prev.length >= 6) return prev;
                            pendingLiveChoiceFocusIdxRef.current = prev.length;
                            return [...prev, ""];
                          });
                        }}
                        className="text-[11px] font-semibold text-blue-600 hover:text-blue-800 dark:text-blue-300 dark:hover:text-blue-200 cursor-pointer"
                      >
                        + Add Choice
                      </button>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    {liveNoteMcqOptions.map((opt, idx) => {
                      const isChecked = liveNoteMultiSelectIndices.includes(idx);
                      return (
                        <div key={idx} className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setLiveNoteMultiSelectIndices(prev =>
                                prev.includes(idx)
                                  ? prev.filter(i => i !== idx)
                                  : [...prev, idx].sort((a, b) => a - b)
                              )
                            }
                            title={isChecked ? "Uncheck correct answer" : `Check choice ${String.fromCharCode(65 + idx)} as correct`}
                            className={`h-7 px-2 rounded-lg border text-xs font-mono font-bold flex items-center justify-center gap-1 shrink-0 transition-colors cursor-pointer ${
                              isChecked
                                ? "keep-white bg-emerald-600 border-emerald-600 text-white !text-white shadow-sm"
                                : "bg-white dark:bg-[#0b0e18] border-slate-300 dark:border-white/15 text-slate-600 dark:text-slate-300 hover:border-emerald-400"
                            }`}
                          >
                            <span
                              className={`w-3 h-3 rounded border flex items-center justify-center ${
                                isChecked
                                  ? "border-white/90 bg-emerald-700/50"
                                  : "border-slate-400 dark:border-slate-500"
                              }`}
                            >
                              {isChecked && <Check className="w-2.5 h-2.5 text-white" />}
                            </span>
                            <span>{String.fromCharCode(65 + idx)}</span>
                          </button>
                          <input
                            ref={(el) => {
                              liveNoteChoiceInputRefs.current[idx] = el;
                            }}
                            type="text"
                            placeholder={`Choice ${String.fromCharCode(65 + idx)}${idx >= 2 ? " (optional if >=2 filled)" : ""}`}
                            value={opt}
                            onChange={(e) => {
                              const next = [...liveNoteMcqOptions];
                              next[idx] = e.target.value;
                              setLiveNoteMcqOptions(next);
                            }}
                            className={`flex-1 min-w-0 text-xs px-2.5 py-1.5 bg-white dark:bg-[#0b0e18] border rounded-lg text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none ${
                              isChecked
                                ? "border-emerald-400 dark:border-emerald-600/60 focus:border-emerald-500"
                                : "border-slate-200 dark:border-white/12 focus:border-blue-500"
                            }`}
                          />
                          {liveNoteMcqOptions.length > 2 && (
                            <button
                              type="button"
                              onClick={() => {
                                setLiveNoteMcqOptions(prev => prev.filter((_, i) => i !== idx));
                                setLiveNoteMultiSelectIndices(prev =>
                                  prev
                                    .filter(i => i !== idx)
                                    .map(i => (i > idx ? i - 1 : i))
                                );
                              }}
                              title="Remove choice"
                              className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-violet-500 dark:text-violet-400 shrink-0" />
                    <span>Answer Explanation (Optional)</span>
                  </label>
                  <StudyNoteTextEditor
                    rows={2}
                    placeholder="Optional: explain why these choices are correct..."
                    value={liveNoteExplanation}
                    onChange={setLiveNoteExplanation}
                    compact
                    darkSurface
                  />
                </div>
              </div>
            ) : liveNoteCategory === "true_false" ? (
              <div className="space-y-2.5">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-purple-600 dark:text-purple-300 flex items-center gap-1.5">
                    <HelpCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>True / False Statement</span>
                  </label>
                  <textarea
                    ref={liveNoteQuestionRef}
                    rows={2}
                    placeholder="e.g. UDP guarantees ordered, reliable packet delivery."
                    value={liveNoteQuestion}
                    onChange={(e) => setLiveNoteQuestion(e.target.value)}
                    className="w-full text-xs p-2.5 bg-white dark:bg-[#0b0e18] border border-purple-300 dark:border-purple-700/40 rounded-lg text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-purple-500 custom-scrollbar"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-emerald-600 dark:text-emerald-300 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Correct Answer</span>
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setLiveNoteTrueFalseAnswer("true")}
                      className={`py-2 px-3 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                        liveNoteTrueFalseAnswer === "true"
                          ? "keep-white bg-emerald-600 border-emerald-600 text-white !text-white shadow-sm"
                          : "bg-white dark:bg-[#0b0e18] border-slate-200 dark:border-white/12 text-slate-700 dark:text-slate-300 hover:border-emerald-400"
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>True</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setLiveNoteTrueFalseAnswer("false")}
                      className={`py-2 px-3 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                        liveNoteTrueFalseAnswer === "false"
                          ? "keep-white bg-rose-600 border-rose-600 text-white !text-white shadow-sm"
                          : "bg-white dark:bg-[#0b0e18] border-slate-200 dark:border-white/12 text-slate-700 dark:text-slate-300 hover:border-rose-400"
                      }`}
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>False</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-violet-500 dark:text-violet-400 shrink-0" />
                    <span>Answer Explanation (Optional)</span>
                  </label>
                  <StudyNoteTextEditor
                    rows={2}
                    placeholder="Optional: explain why this statement is True or False..."
                    value={liveNoteExplanation}
                    onChange={setLiveNoteExplanation}
                    compact
                    darkSurface
                  />
                </div>
              </div>
            ) : liveNoteCategory === "definition" || liveNoteCategory === "abbreviation" ? (
              <div className="space-y-2.5">
                <div className="space-y-1">
                  <label className={`text-xs font-medium flex items-center gap-1.5 ${
                    liveNoteCategory === "abbreviation"
                      ? "text-fuchsia-600 dark:text-fuchsia-300"
                      : "text-sky-600 dark:text-sky-300"
                  }`}>
                    <BookOpen className="w-3.5 h-3.5 shrink-0" />
                    <span>{liveNoteCategory === "abbreviation" ? "Abbreviation / Acronym" : "Term / Concept"}</span>
                  </label>
                  <div className="relative">
                    <input
                      ref={liveNoteTermRef}
                      type="text"
                      placeholder={
                        liveNoteCategory === "abbreviation"
                          ? "e.g. DNS, TLS, SIEM, SSL..."
                          : "Type the term or concept..."
                      }
                      value={liveNoteTerm}
                      onChange={(e) => setLiveNoteTerm(e.target.value)}
                      className={`w-full text-xs px-3 pr-8 py-2 bg-white dark:bg-[#0b0e18] border rounded-lg text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none ${
                        liveNoteCategory === "abbreviation"
                          ? "border-fuchsia-300 dark:border-fuchsia-700/40 focus:border-fuchsia-500"
                          : "border-sky-300 dark:border-sky-700/40 focus:border-sky-500"
                      }`}
                    />
                    {liveNoteTerm && (
                      <button
                        type="button"
                        tabIndex={-1}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                          setLiveNoteTerm("");
                          liveNoteTermRef.current?.focus();
                        }}
                        title={
                          liveNoteCategory === "abbreviation"
                            ? "Clear Abbreviation (Alt+X)"
                            : "Clear Term / Concept (Alt+X)"
                        }
                        aria-label={
                          liveNoteCategory === "abbreviation"
                            ? "Clear Abbreviation"
                            : "Clear Term / Concept"
                        }
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 rounded text-slate-400 hover:text-rose-500 dark:hover:text-rose-300 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-emerald-600 dark:text-emerald-300 flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 shrink-0" />
                    <span>{liveNoteCategory === "abbreviation" ? "Full Form / Meaning" : "Definition"}</span>
                  </label>
                  <StudyNoteTextEditor
                    rows={3}
                    placeholder={
                      liveNoteCategory === "abbreviation"
                        ? "e.g. Domain Name System — translates domain names into IP addresses..."
                        : "Type the definition or explanation..."
                    }
                    value={liveNoteDefinition}
                    onChange={setLiveNoteDefinition}
                    richHtml={liveNoteRichHtml}
                    onRichHtmlChange={(next) => {
                      latestLiveRichHtmlRef.current = next;
                      setLiveNoteRichHtml(next);
                    }}
                    compact
                    darkSurface
                  />
                </div>
              </div>
            ) : liveNoteCategory === "url" || liveNoteCategory === "reading_url" ? (
              <div className="space-y-2.5">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-cyan-600 dark:text-cyan-300 flex items-center gap-1.5">
                    <Link2 className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {liveNoteCategory === "reading_url" ? "Website Reading URL" : "Video or Resource URL"}
                    </span>
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      ref={liveNoteUrlRef}
                      type="url"
                      placeholder={
                        liveNoteCategory === "reading_url"
                          ? "https://example.com/article, documentation, or reading page"
                          : "https://www.youtube.com/watch?v=..., Coursera, Udemy, or docs link"
                      }
                      value={liveNoteUrl}
                      onChange={(e) => {
                        const val = e.target.value;
                        setLiveNoteUrl(val);
                        if (liveNoteCategory === "url" && isLikelyLoginProtectedUrl(val)) {
                          setLiveNoteRequiresLogin(true);
                        }
                      }}
                      className="flex-1 min-w-0 text-xs px-3 py-2 bg-white dark:bg-[#0b0e18] border border-cyan-300 dark:border-cyan-700/40 rounded-lg text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-cyan-500"
                    />
                    {isSafeHttpUrl(liveNoteUrl) && (
                      <a
                        href={liveNoteUrl.trim()}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
                        title="Open website to read now"
                      >
                        <span>Read</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                </div>

                {liveNoteCategory === "reading_url" ? (
                  <label className="flex items-center gap-2 text-xs text-cyan-700 dark:text-cyan-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={liveNoteAssignReading}
                      onChange={(e) => setLiveNoteAssignReading(e.target.checked)}
                      className="rounded border-cyan-400 text-cyan-600 focus:ring-cyan-500"
                    />
                    <span>Remind me to read this website when studying, reviewing, or testing</span>
                  </label>
                ) : (
                  <label className="flex items-center gap-2 text-xs text-amber-700 dark:text-amber-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={liveNoteRequiresLogin}
                      onChange={(e) => setLiveNoteRequiresLogin(e.target.checked)}
                      className="rounded border-amber-400 text-amber-600 focus:ring-amber-500"
                    />
                    <span>Requires login (remind me to go study this link when studying, reviewing, or testing)</span>
                  </label>
                )}

                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                    {liveNoteCategory === "reading_url"
                      ? "Reading Highlights or Notes (Optional)"
                      : "Lesson Context or Transcript (Optional)"}
                  </label>
                  <StudyNoteTextEditor
                    rows={2}
                    placeholder={
                      liveNoteCategory === "reading_url"
                        ? "Optional: jot down key points from the website or leave blank to extract from the page."
                        : "Optional: paste key points or transcript so I can quiz you on login-protected lessons."
                    }
                    value={liveNoteUrlContext}
                    onChange={setLiveNoteUrlContext}
                    compact
                    darkSurface
                  />
                </div>
                {(liveNoteCategory === "reading_url" || !liveNoteRequiresLogin || liveNoteUrlContext.trim().length > 0) && (
                  <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={extractOnUrlSave}
                      onChange={(e) => setExtractOnUrlSave(e.target.checked)}
                      className="rounded border-slate-400 text-violet-600 focus:ring-violet-500"
                    />
                    <span>
                      {liveNoteCategory === "reading_url"
                        ? "Extract study notes & quiz questions from this website"
                        : "Extract study notes & quiz questions from this link"}
                    </span>
                  </label>
                )}
              </div>
            ) : liveNoteCategory === "video_upload" ? (
              <div key={liveUploadInputKey} className="space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <label className="block p-2.5 rounded-lg bg-white dark:bg-[#0b0e18] border border-dashed border-cyan-400 dark:border-cyan-600/50 hover:border-cyan-500 transition cursor-pointer">
                    <span className="text-[11px] font-semibold text-cyan-600 dark:text-cyan-300 flex items-center gap-1.5 mb-0.5">
                      <Video className="w-3.5 h-3.5 shrink-0" />
                      <span>Downloaded Video / Audio</span>
                    </span>
                    <input
                      type="file"
                      accept="video/*,audio/*,.mp4,.mov,.webm,.mkv,.m4v,.mp3,.wav,.m4a"
                      onChange={(e) => setLiveUploadVideoFile(e.target.files?.[0] || null)}
                      className="sr-only"
                    />
                    <span className="text-[11px] text-slate-600 dark:text-slate-300 block truncate">
                      {liveUploadVideoFile
                        ? `${liveUploadVideoFile.name} (${(liveUploadVideoFile.size / (1024 * 1024)).toFixed(1)} MB)`
                        : "Choose MP4, MOV, WebM, MKV (up to 250 MB)"}
                    </span>
                  </label>

                  <label className="block p-2.5 rounded-lg bg-white dark:bg-[#0b0e18] border border-dashed border-slate-300 dark:border-white/15 hover:border-violet-500 transition cursor-pointer">
                    <span className="text-[11px] font-semibold text-violet-600 dark:text-violet-300 flex items-center gap-1.5 mb-0.5">
                      <FileText className="w-3.5 h-3.5 shrink-0" />
                      <span>Transcript File (Optional)</span>
                    </span>
                    <input
                      type="file"
                      accept=".txt,.vtt,.srt,.md,text/plain,text/vtt"
                      onChange={(e) => setLiveUploadTranscriptFile(e.target.files?.[0] || null)}
                      className="sr-only"
                    />
                    <span className="text-[11px] text-slate-600 dark:text-slate-300 block truncate">
                      {liveUploadTranscriptFile
                        ? liveUploadTranscriptFile.name
                        : "Optional: .txt, .vtt, .srt, or .md"}
                    </span>
                  </label>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                    Lecture Transcript or Text (Optional)
                  </label>
                  <textarea
                    rows={3}
                    placeholder="Optional: paste downloaded captions, transcript, or notes alongside (or instead of) the video..."
                    value={liveUploadTranscriptText}
                    onChange={(e) => setLiveUploadTranscriptText(e.target.value)}
                    className="w-full text-xs p-2.5 bg-white dark:bg-[#0b0e18] border border-slate-200 dark:border-white/12 rounded-lg text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-cyan-500 custom-scrollbar"
                  />
                </div>
              </div>
            ) : liveNoteCategory === "table" ? (
              <TableNoteEditor
                headers={liveNoteTableHeaders}
                rows={liveNoteTableRows}
                onChange={(nextHeaders, nextRows) => {
                  setLiveNoteTableHeaders(nextHeaders);
                  setLiveNoteTableRows(nextRows);
                }}
                compact
              />
            ) : (
              <div className="space-y-2">
                <StudyNoteTextEditor
                  rows={liveNoteCategory === "reading_passage" || liveNoteCategory === "ai_organized" ? 6 : liveNoteCategory === "quick_note" ? 3 : 4}
                  placeholder={
                    liveNoteCategory === "quick_note"
                      ? "Jot down a quick note, tip, port, or reminder — just one field, press Ctrl+Enter to save..."
                      : liveNoteCategory === "ai_organized"
                      ? "Paste messy textbook, PDF, or lecture text here... Click Organize to preview clean headings & bullets, or Save to organize automatically."
                      : liveNoteCategory === "reading_passage"
                      ? "Paste full page reading text from a book, PDF, or article... Markdown & lists are preserved, and Ctrl+V also imports copied page images."
                      : "Type your notes here while studying... bulleted lists (- item), numbered lists (1. item), definitions, equations, or paste colored code."
                  }
                  value={liveNoteContent}
                  onChange={(next) => {
                    if (next.trim().length === 0) liveNoteAlreadyOrganizedRef.current = false;
                    setLiveNoteContent(next);
                  }}
                  richHtml={liveNoteRichHtml}
                  onRichHtmlChange={(next) => {
                    latestLiveRichHtmlRef.current = next;
                    setLiveNoteRichHtml(next);
                  }}
                  compact
                  darkSurface
                  externalTextareaRef={liveNoteQuickContentRef}
                  enableAiOrganize
                  aiOrganizeContext={{
                    title: liveNoteTitle,
                    goalTitle: activeGoal?.name,
                    goalCategory: activeGoal?.category,
                    noteType: liveNoteCategory
                  }}
                  onAiOrganizeApply={(res) => {
                    liveNoteAlreadyOrganizedRef.current = true;
                    if (res.title && !liveNoteTitle.trim()) {
                      setLiveNoteTitle(res.title);
                    }
                  }}
                />
                {(liveNoteCategory === "reading_passage" || liveNoteCategory === "ai_organized") && (
                  <div className="pt-0.5">
                    <label className="flex items-center gap-2 text-xs text-indigo-700 dark:text-indigo-300 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={liveNoteCreatePassageQuiz}
                        onChange={(e) => setLiveNoteCreatePassageQuiz(e.target.checked)}
                        className="rounded border-indigo-400 text-indigo-600 focus:ring-indigo-500"
                      />
                      <span>Also create AI practice quiz from this {liveNoteCategory === "ai_organized" ? "note" : "reading"} after saving</span>
                    </label>
                  </div>
                )}
              </div>
            )}

            {liveNoteCategory !== "url" && liveNoteCategory !== "reading_url" && liveNoteCategory !== "video_upload" && (
              <label className="flex items-center gap-2 text-xs text-cyan-700 dark:text-cyan-300 cursor-pointer select-none pt-0.5">
                <input
                  type="checkbox"
                  checked={liveNoteAssignReading}
                  onChange={(e) => setLiveNoteAssignReading(e.target.checked)}
                  className="rounded border-cyan-400 text-cyan-600 focus:ring-cyan-500"
                />
                <span>Add to Anki Study &amp; Reading Queue (review with spaced repetition)</span>
              </label>
            )}

            {/* Compact On-Demand Screenshot & Image Strip (Paste works anywhere in panel automatically) */}
            <div className="space-y-2 pt-0.5">
              <input
                ref={liveScreenshotFileInputRef}
                type="file"
                accept="image/*"
                multiple
                onChange={(e) => {
                  void handleUploadLiveScreenshotFiles(e.target.files);
                  e.target.value = "";
                }}
                className="sr-only"
              />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowLiveAttachments(prev => !prev)}
                    className="px-2.5 py-1 rounded-lg bg-white dark:bg-white/5 hover:bg-slate-100 dark:hover:bg-white/10 border border-slate-200 dark:border-white/12 text-xs font-medium text-slate-600 dark:text-slate-300 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                    title="Attach screenshots or paste text with images directly with Ctrl+V"
                  >
                    <ImagePlus className="w-3.5 h-3.5 text-cyan-500 dark:text-cyan-400 shrink-0" />
                    <span>
                      {liveNoteScreenshots.length > 0
                        ? `Images (${liveNoteScreenshots.length}/${MAX_NOTE_IMAGES})`
                        : "Attach Image / Screenshot"}
                    </span>
                  </button>

                  {isProcessingLivePasteImages && (
                    <span className="text-[11px] font-medium text-cyan-600 dark:text-cyan-400 inline-flex items-center gap-1">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      <span>Importing pasted images...</span>
                    </span>
                  )}
                </div>

                {!showLiveAttachments && liveNoteScreenshots.length === 0 && (
                  <span className="text-[11px] text-slate-400 dark:text-slate-500 hidden sm:inline">
                    Ctrl+V pastes text &amp; images
                  </span>
                )}
              </div>

              {(showLiveAttachments || liveNoteScreenshots.length > 0 || Boolean(screenshotFallbackNotice)) && (
                <div className="space-y-2 pt-1 animate-fadeIn">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <button
                        type="button"
                        onClick={handleTakeLiveScreenshot}
                        disabled={isCapturingScreenshot || liveNoteScreenshots.length >= MAX_NOTE_IMAGES}
                        className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-white/5 hover:bg-violet-50 dark:hover:bg-violet-500/15 border border-slate-200 dark:border-white/12 hover:border-violet-400/50 text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 transition-colors disabled:opacity-40 cursor-pointer"
                        title="Capture screen, or snip with Win+Shift+S / Cmd+Shift+4 and paste with Ctrl+V"
                      >
                        {isCapturingScreenshot ? (
                          <Loader2 className="w-3.5 h-3.5 text-violet-500 animate-spin shrink-0" />
                        ) : (
                          <Camera className="w-3.5 h-3.5 text-violet-500 dark:text-violet-400 shrink-0" />
                        )}
                        <span>{isCapturingScreenshot ? "Capturing..." : "Capture Screen"}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => liveScreenshotFileInputRef.current?.click()}
                        disabled={liveNoteScreenshots.length >= MAX_NOTE_IMAGES}
                        className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-white/5 hover:bg-slate-100 dark:hover:bg-white/10 border border-slate-200 dark:border-white/12 text-slate-600 dark:text-slate-300 text-xs font-medium inline-flex items-center gap-1.5 transition-colors disabled:opacity-40 cursor-pointer"
                        title="Attach saved image files"
                      >
                        <ImagePlus className="w-3.5 h-3.5 text-cyan-500 dark:text-cyan-400 shrink-0" />
                        <span>Choose File</span>
                      </button>
                    </div>

                    <span className="text-[11px] text-slate-400 dark:text-slate-500">
                      Win+Shift+S / Cmd+Shift+4 → Ctrl+V
                    </span>
                  </div>

                  {screenshotFallbackNotice && (
                    <div className="px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-700 dark:text-amber-300">
                      {screenshotFallbackNotice}
                    </div>
                  )}

                  {liveNoteScreenshots.length > 0 && (
                    <div className={`grid grid-cols-2 sm:grid-cols-4 gap-2 ${liveNoteScreenshots.length > 4 ? "max-h-60 overflow-y-auto pr-1 custom-scrollbar" : ""}`}>
                      {liveNoteScreenshots.map((src, idx) => (
                        <div
                          key={`${idx}_${src.slice(0, 32)}`}
                          className="relative group rounded-lg overflow-hidden border border-slate-200 dark:border-white/15 bg-black/40 aspect-video"
                        >
                          <button
                            type="button"
                            onClick={() => setLightboxScreenshotUrl(src)}
                            className="w-full h-full block cursor-zoom-in"
                            title="Click to preview full size"
                          >
                            <StudyMediaImage
                              src={src}
                              alt={`Note screenshot ${idx + 1}`}
                              className="w-full h-full object-cover"
                            />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setLiveNoteScreenshots(prev => prev.filter((_, i) => i !== idx))
                            }
                            className="absolute top-1 right-1 p-1 rounded-full bg-black/75 hover:bg-rose-600 text-white opacity-85 group-hover:opacity-100 transition-colors cursor-pointer"
                            title="Remove screenshot"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <DuplicateWarningBanner
              matches={liveDraftDuplicateMatches}
              allowDuplicateSave={allowDuplicateLiveNoteSave}
              onToggleAllowDuplicate={(allowed) => {
                setAllowDuplicateLiveNoteSave(allowed);
                if (allowed) setBlockedDuplicateLiveSave(false);
              }}
              onViewExistingNote={(noteId) => {
                setKnowledgeHubInitialTab("notes");
                setKnowledgeHubInitialNoteId(noteId);
                setShowKnowledgeHubModal(true);
              }}
              compact
              wasBlockedOnSave={blockedDuplicateLiveSave}
            />

            {/* Footer */}
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 pt-3 border-t border-slate-200 dark:border-white/10">
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 shrink-0 max-w-full">
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={() => setShowLiveHistoryModal(true)}
                  disabled={!activeGoal?.knowledgeHub?.notes?.length}
                  title="View and edit recently added notes"
                  className="px-2 py-1 rounded-lg border border-slate-200 dark:border-white/12 bg-white dark:bg-white/5 hover:bg-violet-50 hover:border-violet-300 hover:text-violet-700 dark:hover:bg-violet-950/40 dark:hover:border-violet-500/40 dark:hover:text-violet-200 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-default transition-colors"
                >
                  <History className="w-3 h-3 shrink-0" />
                  <span className="tabular-nums">History ({activeGoal?.knowledgeHub?.notes?.length || 0})</span>
                </button>
                <span className="hidden sm:inline text-slate-400 dark:text-slate-500 whitespace-nowrap">
                  · Ctrl+Enter to save · Alt+C to clear
                </span>
              </div>

              <div className="flex items-center gap-2 shrink-0 ml-auto">
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={handleClearLiveNoteFields}
                  disabled={!hasLiveNoteDraftContent}
                  title="Clear all fields (Alt+C / Option+C)"
                  className="px-2.5 py-2 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-300 disabled:opacity-40 disabled:hover:text-slate-500 dark:disabled:hover:text-slate-400 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-default"
                >
                  <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                  <span>Clear</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowLiveNotes(false)}
                  className="px-3 py-2 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white rounded-lg hover:bg-slate-200/60 dark:hover:bg-white/5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Collapse
                </button>
                {liveNoteCategory !== "video_upload" && (
                  <button
                    type="button"
                    onClick={() => void handleSaveLiveStudyNote({ openLockItIn: true })}
                    disabled={isLiveNoteSaveDisabled}
                    title="Save this note and immediately quiz yourself to memorize it"
                    className="px-3 py-2 disabled:opacity-40 bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-800 dark:bg-amber-950/45 dark:hover:bg-amber-900/50 dark:border-amber-500/40 dark:text-amber-200 text-xs font-semibold rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Lock className="w-3.5 h-3.5 shrink-0" />
                    <span>Save &amp; Lock It In</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleSaveLiveStudyNote()}
                  disabled={isLiveNoteSaveDisabled}
                  title="Save (Ctrl + Enter)"
                  className={`px-4 py-2 disabled:opacity-40 text-white text-xs font-semibold rounded-lg shadow-sm transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                    liveDraftDuplicateMatches.length > 0 && !allowDuplicateLiveNoteSave
                      ? "bg-amber-600 hover:bg-amber-500"
                      : "bg-violet-600 hover:bg-violet-500"
                  }`}
                >
                  {isExtractingLiveUrl || isExtractingLiveUpload ? (
                    <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin" />
                  ) : liveNoteCategory === "video_upload" ? (
                    <Upload className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <Save className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>
                    {liveDraftDuplicateMatches.length > 0 && !allowDuplicateLiveNoteSave
                      ? "Already Added — Review"
                      : isExtractingLiveUpload
                      ? "Analyzing..."
                      : isExtractingLiveUrl
                      ? "Extracting..."
                      : liveNoteCategory === "qa"
                      ? "Save Q&A"
                      : liveNoteCategory === "fill_in_blank"
                      ? "Save Fill-in-the-Blank"
                      : liveNoteCategory === "multiple_choice"
                      ? "Save Multiple Choice"
                      : liveNoteCategory === "multiple_select"
                      ? "Save Multiple Select"
                      : liveNoteCategory === "true_false"
                      ? "Save True / False"
                      : liveNoteCategory === "definition"
                      ? "Save Definition"
                      : liveNoteCategory === "abbreviation"
                      ? "Save Abbreviation"
                      : liveNoteCategory === "quick_note"
                      ? "Save Quick Note"
                      : liveNoteCategory === "ai_organized"
                      ? (liveNoteAlreadyOrganizedRef.current ? "Save Organized Note" : "Organize & Save")
                      : liveNoteCategory === "table"
                      ? "Save Table"
                      : liveNoteCategory === "reading_passage"
                      ? "Save Reading Passage"
                      : liveNoteCategory === "url"
                      ? (extractOnUrlSave && (!liveNoteRequiresLogin || liveNoteUrlContext.trim().length > 0) ? "Save & Extract" : "Save Link")
                      : liveNoteCategory === "reading_url"
                      ? (extractOnUrlSave ? "Save & Extract" : "Save Reading Link")
                      : liveNoteCategory === "video_upload"
                      ? "Extract & Save"
                      : "Save Note"}
                  </span>
                </button>
              </div>
            </div>
          </div>
          );

          if (notesPopout.isPoppedOut && notesPopout.pipWindow) {
            return (
              <>
                <div className="mb-4 px-4 py-3 bg-violet-500/10 border border-violet-500/30 rounded-2xl flex flex-wrap items-center justify-between gap-3 animate-fadeIn">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <PictureInPicture2 className="w-4 h-4 text-violet-500 dark:text-violet-400 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 dark:text-white">
                        Study Notes popped out to floating window
                      </p>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400">
                        Drag it onto any monitor — notes save live to this session.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={notesPopout.closePopout}
                    className="px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                  >
                    <Minimize2 className="w-3.5 h-3.5" />
                    <span>Dock Back</span>
                  </button>
                </div>
                {createPortal(liveNotesPanelNode, notesPopout.pipWindow.document.body)}
              </>
            );
          }

          return liveNotesPanelNode;
        })()}

        {!isPanelOnlyPopout && timerState && (
        <>
        {/* Quick helper banner to open notes scratchpad if collapsed */}
        {!showLiveNotes && (
          <div className="mb-3 px-3 py-2 bg-slate-50 dark:bg-[#141724] border border-slate-200 dark:border-white/10 rounded-xl flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 min-w-0">
              <FileText className="w-3.5 h-3.5 text-violet-500 dark:text-violet-400 shrink-0" />
              <span className="truncate">Need to jot down notes, Q&amp;As, fill-in-the-blanks, or definitions?</span>
            </div>
            <button
              type="button"
              onClick={() => setShowLiveNotes(true)}
              className="px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Take Notes
            </button>
          </div>
        )}

        {/* SUB-STEPS / PHASES PROGRESS BAR & CURRENT PHASE CARD */}
        {subStepsWithOffsets.length > 0 && activeStepInfo && !showCustomBreakdownBuilder && (
          <div className="mb-2.5 bg-slate-50 dark:bg-[#0a0c16] border border-slate-200 dark:border-indigo-500/30 rounded-2xl p-2.5 space-y-1.5">
            {/* Segmented Phase Bar */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px]">
                <span className="font-bold text-indigo-700 dark:text-indigo-300 uppercase tracking-wider flex items-center gap-1 font-mono">
                  <ListOrdered className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                  Phase Breakdown ({activeStepInfo.index + 1} of {subStepsWithOffsets.length})
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleOpenCustomBreakdown}
                    className="text-indigo-700 dark:text-indigo-300 hover:text-indigo-950 dark:hover:text-white transition cursor-pointer text-[10px] flex items-center gap-1 bg-indigo-50 dark:bg-indigo-500/20 hover:bg-indigo-100 dark:hover:bg-indigo-500/30 px-2 py-0.5 rounded-md border border-indigo-200 dark:border-indigo-500/30 font-semibold"
                    title="Customize sub-step phases & timings"
                  >
                    <Sliders className="w-3 h-3" />
                    <span>Edit Phases</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowSubStepsEditor(!showSubStepsEditor)}
                    className="text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition cursor-pointer text-[10px] flex items-center gap-0.5 font-semibold"
                  >
                    <span>{showSubStepsEditor ? "Hide" : "View All"}</span>
                  </button>
                </div>
              </div>

              {/* Segmented Track */}
              <div className="flex gap-1.5 w-full h-1.5 rounded-full overflow-hidden bg-slate-200 dark:bg-black/40 p-px">
                {subStepsWithOffsets.map((step) => {
                  const isPast = timeSpentSec >= step.endSec;
                  const isCurrent = timeSpentSec >= step.startSec && timeSpentSec < step.endSec;
                  const currentPercent = isCurrent ? activeStepInfo.stepProgressPercent : isPast ? 100 : 0;

                  return (
                    <div 
                      key={step.id} 
                      onClick={() => handleJumpToSubStep(step.index)}
                      className="h-full rounded-full transition-all duration-300 relative cursor-pointer group flex-1 bg-slate-300/70 dark:bg-white/10 hover:bg-slate-400/70 dark:hover:bg-white/20"
                      title={`${step.title} (${step.durationMinutes}m) - Click to jump`}
                    >
                      <div 
                        className={`h-full rounded-full transition-all duration-500 ${
                          isPast 
                            ? "bg-emerald-500 dark:bg-emerald-400" 
                            : isCurrent 
                            ? isKnowledgeTesterStep(step)
                              ? "bg-violet-500 dark:bg-violet-400"
                              : isReviewStep(step)
                              ? "bg-cyan-500 dark:bg-cyan-400"
                              : "bg-indigo-500 dark:bg-indigo-400"
                            : "bg-transparent"
                        }`}
                        style={{ width: `${currentPercent}%` }}
                      />
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Where You Left Off: Prominent Callout for ANY Step Carryover Notes */}
            {(() => {
              const notedSteps = subStepsWithOffsets.filter(
                s => s.carryoverNote && s.carryoverNote.trim().length > 0
              );
              if (notedSteps.length === 0) return null;
              return (
                <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                      <StickyNote className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                      <span>Where You Left Off ({notedSteps.length} Step {notedSteps.length === 1 ? "Note" : "Notes"})</span>
                    </span>
                  </div>
                  <div className="space-y-1.5 max-h-32 overflow-y-auto pr-0.5">
                    {notedSteps.map((ns) => {
                      const isCurrentPhase = activeStepInfo?.id === ns.id;
                      return (
                        <div
                          key={`where_left_off_${ns.id}`}
                          className={`px-2 py-1.5 rounded-lg border flex items-start justify-between gap-2 text-[11px] ${
                            isCurrentPhase
                              ? "bg-amber-100/80 dark:bg-amber-500/15 border-amber-300 dark:border-amber-400/50"
                              : "bg-white dark:bg-black/30 border-amber-200 dark:border-amber-500/20"
                          }`}
                        >
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="px-1.5 py-0.5 rounded bg-amber-200/80 dark:bg-amber-500/25 text-amber-900 dark:text-amber-200 font-mono text-[9px] font-bold">
                                Step {ns.index + 1}
                              </span>
                              <span className="font-bold text-slate-900 dark:text-slate-100 truncate">{ns.title}</span>
                            </div>
                            <p className="italic text-amber-950 dark:text-amber-100/95 leading-snug break-words">
                              "{ns.carryoverNote}"
                            </p>
                          </div>
                          <div className="flex items-center gap-1 shrink-0 pt-0.5">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingStepNoteId(ns.id);
                                setEditingStepNoteText(ns.carryoverNote || "");
                                handleJumpToSubStep(ns.index);
                              }}
                              className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/20 text-amber-800 dark:text-amber-200 text-[9px] font-bold cursor-pointer"
                            >
                              Edit
                            </button>
                            {!isCurrentPhase && (
                              <button
                                type="button"
                                onClick={() => handleJumpToSubStep(ns.index)}
                                className="keep-white px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white !text-white text-[9px] font-bold cursor-pointer flex items-center gap-0.5"
                                title={`Jump directly to Step ${ns.index + 1}`}
                              >
                                <span>Jump</span>
                                <ChevronRight className="w-2.5 h-2.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()}

            {/* Active Phase Focus Pill Banner */}
            {(() => {
              const isSelfTestPhase = isKnowledgeTesterStep(activeStepInfo);
              const isReviewPhase = !isSelfTestPhase && isReviewStep(activeStepInfo);
              const pendingAnkiLinksCount = loginStudyLinks.filter(l => isReadingLinkDue(l)).length;
              const pendingAnkiTotalCount = pendingAnkiLinksCount + dueFlashcardsCount;
              const assignedNoteObj = activeStepInfo.assignedLinkNoteId
                ? activeGoal?.knowledgeHub?.notes?.find(n => n.id === activeStepInfo.assignedLinkNoteId)
                : undefined;
              const stepLinkUrl = assignedNoteObj?.url || (isSafeHttpUrl(activeStepInfo.assignedLinkUrl) ? activeStepInfo.assignedLinkUrl : undefined);
              const stepLinkTitle = assignedNoteObj?.title || activeStepInfo.assignedLinkTitle || "Assigned Study Link";
              const linksToPrompt = stepLinkUrl
                ? [{
                    id: assignedNoteObj?.id || `step_link_${activeStepInfo.id}`,
                    title: stepLinkTitle,
                    url: stepLinkUrl,
                    isSavedNote: Boolean(assignedNoteObj),
                    noteObj: assignedNoteObj,
                    reviewCompleted: assignedNoteObj ? !isReadingLinkDue(assignedNoteObj) : Boolean(reviewedCustomStepLinkIds[activeStepInfo.id]),
                    studyCount: assignedNoteObj?.studyCount || 0
                  }]
                : loginStudyLinks.map(l => ({
                    id: l.id,
                    title: l.title,
                    url: l.url!,
                    isSavedNote: true,
                    noteObj: l,
                    reviewCompleted: !isReadingLinkDue(l),
                    studyCount: l.studyCount || 0
                  }));

              return (
                <div className={`border p-2 rounded-xl space-y-1.5 ${
                  isSelfTestPhase
                    ? "bg-violet-50/90 dark:bg-violet-950/45 border-violet-200 dark:border-violet-500/40"
                    : isReviewPhase
                    ? "bg-cyan-50/90 dark:bg-cyan-950/35 border-cyan-200 dark:border-cyan-500/40"
                    : "bg-indigo-50/85 dark:bg-indigo-950/40 border-indigo-200 dark:border-indigo-500/25"
                }`}>
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <div className="flex items-start gap-2 min-w-0">
                      <span className={`p-1 border rounded-lg shrink-0 mt-0.5 ${
                        isSelfTestPhase
                          ? "bg-violet-100 dark:bg-violet-600/35 border-violet-300 dark:border-violet-400/50 text-violet-700 dark:text-violet-200"
                          : isReviewPhase
                          ? "bg-cyan-100 dark:bg-cyan-600/30 border-cyan-300 dark:border-cyan-400/50 text-cyan-700 dark:text-cyan-200"
                          : "bg-indigo-100 dark:bg-indigo-600/30 border-indigo-300 dark:border-indigo-400/40 text-indigo-700 dark:text-indigo-300"
                      }`}>
                        {isSelfTestPhase ? (
                          <ClipboardCheck className="w-4 h-4 text-violet-700 dark:text-violet-300" />
                        ) : isReviewPhase ? (
                          <Link2 className="w-4 h-4 text-cyan-700 dark:text-cyan-300" />
                        ) : (
                          <Flame className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                        )}
                      </span>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className={`text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded font-mono whitespace-nowrap ${
                            isSelfTestPhase
                              ? "text-violet-800 dark:text-violet-200 bg-violet-100 dark:bg-violet-500/30"
                              : isReviewPhase
                              ? "text-cyan-800 dark:text-cyan-200 bg-cyan-100 dark:bg-cyan-500/25"
                              : "text-indigo-800 dark:text-indigo-300 bg-indigo-100 dark:bg-indigo-500/20"
                          }`}>
                            {isSelfTestPhase
                              ? `Knowledge Tester · Phase ${activeStepInfo.index + 1}`
                              : isReviewPhase
                              ? `Anki Review · Phase ${activeStepInfo.index + 1}`
                              : `Phase ${activeStepInfo.index + 1}`}
                          </span>
                          <span className="text-[11px] text-slate-600 dark:text-slate-300 font-mono tabular-nums whitespace-nowrap">
                            {formatTime(activeStepInfo.stepRemainingSec)} left in phase
                          </span>
                          {typeof activeStepInfo.lastTestScore === "number" && (
                            <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 whitespace-nowrap">
                              Score: {activeStepInfo.lastTestScore}%
                            </span>
                          )}
                        </div>
                        {activeStepInfo.title && (
                          <h4 className="text-xs font-bold text-slate-900 dark:text-white leading-snug break-words">
                            {activeStepInfo.title}
                          </h4>
                        )}
                        {activeStepInfo.description && (
                          <p className="text-[10px] text-slate-600 dark:text-slate-400 leading-snug break-words">
                            {activeStepInfo.description}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Step Knowledge Tester + Anki Review + Note + Next Phase Controls */}
                    <div className="flex items-center justify-between sm:justify-end gap-1.5 flex-wrap pt-1.5 sm:pt-0 border-t sm:border-t-0 border-slate-200/70 dark:border-white/10 shrink-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {isSelfTestPhase && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                const nextOpen = !showSelfTestPanel;
                                setShowSelfTestPanel(nextOpen);
                                if (nextOpen && !activeSelfTest && !isGeneratingSelfTest) {
                                  handleLoadOrGenerateSelfTest(false);
                                }
                              }}
                              className={`px-2 py-1 rounded-lg text-[11px] font-bold border transition flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                                showSelfTestPanel
                                  ? "keep-white bg-violet-600 text-white !text-white border-violet-600"
                                  : "bg-violet-100 dark:bg-violet-600/35 hover:bg-violet-200 dark:hover:bg-violet-500/50 border-violet-300 dark:border-violet-400/50 text-violet-900 dark:text-violet-100"
                              }`}
                            >
                              <ClipboardCheck className="w-3.5 h-3.5 shrink-0" />
                              <span>{showSelfTestPanel ? "Hide Tester" : "Take Test"}</span>
                            </button>
                            {activeGoal && (
                              <button
                                type="button"
                                onClick={() => {
                                  setKnowledgeHubInitialTab("tester");
                                  setShowKnowledgeHubModal(true);
                                }}
                                className="px-2 py-1.5 rounded-xl text-[10px] font-bold bg-white dark:bg-white/5 hover:bg-violet-100 dark:hover:bg-violet-500/25 border border-violet-300 dark:border-violet-400/30 text-violet-800 dark:text-violet-200 transition cursor-pointer whitespace-nowrap"
                                title="Open full Knowledge Tester modal"
                              >
                                Hub Tester
                              </button>
                            )}
                          </>
                        )}

                        {isReviewPhase && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setShowAnkiQueue(true);
                                window.setTimeout(() => {
                                  ankiQueueCardRef.current?.scrollIntoView({
                                    behavior: "smooth",
                                    block: "nearest"
                                  });
                                }, 20);
                              }}
                              className="px-2 py-1 rounded-lg text-[11px] font-bold border transition flex items-center gap-1 cursor-pointer whitespace-nowrap bg-cyan-100 dark:bg-cyan-500/25 hover:bg-cyan-200 dark:hover:bg-cyan-500/40 border-cyan-300 dark:border-cyan-400/50 text-cyan-900 dark:text-cyan-100"
                              title="Open and jump to the Anki Study & Reading Queue above"
                            >
                              <Link2 className="w-3.5 h-3.5 shrink-0" />
                              <span>
                                {showAnkiQueue
                                  ? "View Queue ↑"
                                  : pendingAnkiTotalCount > 0
                                  ? `Open Queue (${pendingAnkiTotalCount}) ↑`
                                  : "Open Queue ↑"}
                              </span>
                            </button>
                            {activeGoal && dueFlashcardsCount > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setKnowledgeHubInitialTab("flashcards");
                                  setShowKnowledgeHubModal(true);
                                }}
                                className="px-2 py-1 rounded-lg text-[10px] font-bold bg-emerald-100 dark:bg-emerald-500/20 hover:bg-emerald-200 dark:hover:bg-emerald-500/30 border border-emerald-300 dark:border-emerald-400/40 text-emerald-800 dark:text-emerald-200 transition cursor-pointer whitespace-nowrap tabular-nums"
                                title="Open due Anki flashcards in Knowledge Hub"
                              >
                                Flashcards ({dueFlashcardsCount})
                              </button>
                            )}
                          </>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap ml-auto sm:ml-0">
                        <button
                          type="button"
                          onClick={() => {
                            if (editingStepNoteId === activeStepInfo.id) {
                              setEditingStepNoteId(null);
                            } else {
                              setEditingStepNoteId(activeStepInfo.id);
                              setEditingStepNoteText(activeStepInfo.carryoverNote || "");
                            }
                          }}
                          className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                            activeStepInfo.carryoverNote || editingStepNoteId === activeStepInfo.id
                              ? "bg-amber-100 dark:bg-amber-500/20 border-amber-300 dark:border-amber-400/45 text-amber-900 dark:text-amber-200 hover:bg-amber-200 dark:hover:bg-amber-500/30"
                              : "bg-white dark:bg-white/5 hover:bg-amber-50 dark:hover:bg-amber-500/15 border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:text-amber-800 dark:hover:text-amber-200"
                          }`}
                          title={activeStepInfo.carryoverNote ? "Edit carryover note for this step" : "Add carryover note for this step"}
                        >
                          <StickyNote className="w-3 h-3 text-amber-600 dark:text-amber-400 shrink-0" />
                          <span>{activeStepInfo.carryoverNote ? "Step Note" : "+ Note"}</span>
                        </button>

                        <button
                          type="button"
                          onClick={handleCompleteCurrentSubStep}
                          className="px-2 py-1 bg-indigo-100 dark:bg-indigo-500/25 hover:bg-indigo-200 dark:hover:bg-indigo-500/40 border border-indigo-300 dark:border-indigo-400/45 text-indigo-900 dark:text-indigo-100 rounded-lg text-[11px] font-bold transition flex items-center gap-1 cursor-pointer shadow-xs whitespace-nowrap"
                          title={activeStepInfo.isLastStep ? "Finish Session" : "Mark phase complete & advance to next phase"}
                        >
                          <span>{activeStepInfo.isLastStep ? "Finish" : "Next Phase"}</span>
                          <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Active Step Inline Note Editor or Saved Note Callout (right under Active Phase Header) */}
                  {editingStepNoteId === activeStepInfo.id ? (
                    <div className="space-y-1.5 pt-1.5 border-t border-slate-200 dark:border-white/10">
                      <textarea
                        rows={2}
                        autoFocus
                        value={editingStepNoteText}
                        onChange={(e) => setEditingStepNoteText(e.target.value)}
                        placeholder={`Where to pick up next time for "${activeStepInfo.title}"...`}
                        className="w-full text-[11px] p-2 rounded-lg bg-white dark:bg-slate-950/80 border border-amber-300 dark:border-amber-500/45 text-slate-900 dark:text-amber-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
                      />
                      <div className="flex items-center justify-between gap-2">
                        {activeStepInfo.carryoverNote ? (
                          <button
                            type="button"
                            onClick={() => handleSaveModalStepNote(activeStepInfo.id, activeStepInfo.title, "")}
                            className="text-[10px] font-semibold text-rose-600 dark:text-rose-400 hover:text-rose-800 dark:hover:text-rose-300 cursor-pointer"
                          >
                            Clear Note
                          </button>
                        ) : <span />}
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEditingStepNoteId(null)}
                            className="px-2 py-0.5 text-[10px] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSaveModalStepNote(activeStepInfo.id, activeStepInfo.title, editingStepNoteText)}
                            className="keep-white px-2.5 py-0.5 rounded-md bg-amber-600 hover:bg-amber-500 text-white !text-white text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <Check className="w-3 h-3" />
                            <span>Save Step Note</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : activeStepInfo.carryoverNote ? (
                    <div
                      onClick={() => {
                        setEditingStepNoteId(activeStepInfo.id);
                        setEditingStepNoteText(activeStepInfo.carryoverNote || "");
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/25 text-[11px] text-amber-950 dark:text-amber-200/95 flex items-start justify-between gap-2 cursor-pointer hover:bg-amber-100/70 dark:hover:bg-amber-500/15 transition"
                      title="Click to edit carryover note for this step"
                    >
                      <span className="italic leading-snug break-words">📝 "{activeStepInfo.carryoverNote}"</span>
                      <span className="text-[9px] text-amber-700 dark:text-amber-300 underline font-bold shrink-0">Edit</span>
                    </div>
                  ) : null}

                  {/* Embedded Self Test Step Runner (Login Link Review + Material MCQs) */}
                  {isSelfTestPhase && showSelfTestPanel && (
                    <FocusSelfTestPanel
                      activeGoal={activeGoal || undefined}
                      otherGoals={(goals || []).filter(g => activeGoal && g.id !== activeGoal.id)}
                      activeStepId={activeStepInfo.id}
                      isLastStep={activeStepInfo.isLastStep}
                      linksToPrompt={linksToPrompt}
                      activeSelfTest={activeSelfTest}
                      selfTestAnswers={selfTestAnswers}
                      setSelfTestAnswers={setSelfTestAnswers}
                      selfTestMultiAnswers={selfTestMultiAnswers}
                      setSelfTestMultiAnswers={setSelfTestMultiAnswers}
                      selfTestSubmitted={selfTestSubmitted}
                      isGeneratingSelfTest={isGeneratingSelfTest}
                      selfTestSourceMode={selfTestSourceMode}
                      setSelfTestSourceMode={setSelfTestSourceMode}
                      selfTestError={selfTestError}
                      selfTestReadingRecs={selfTestReadingRecs}
                      isGeneratingSelfTestReadings={isGeneratingSelfTestReadings}
                      generatingSelfTestLessonTarget={generatingSelfTestLessonTarget}
                      generatedSelfTestLessonNoteByQId={generatedSelfTestLessonNoteByQId}
                      standaloneGeneratedLessonsByQId={standaloneGeneratedLessonsByQId}
                      selfTestLessonErrorByQId={selfTestLessonErrorByQId}
                      onToggleLiveLinkAssignment={handleToggleLiveLinkAssignment}
                      onToggleCustomStepLink={(stepId) => {
                        setReviewedCustomStepLinkIds(prev => ({
                          ...prev,
                          [stepId]: !prev[stepId]
                        }));
                      }}
                      onRateLiveReadingLink={handleRateLiveReadingLink}
                      onSaveLiveReadingProgress={handleSaveLiveReadingProgress}
                      onOpenHubTesterModal={() => {
                        setKnowledgeHubInitialTab("tester");
                        setShowKnowledgeHubModal(true);
                      }}
                      onLoadOrGenerateSelfTest={handleLoadOrGenerateSelfTest}
                      onRemoveOrMoveActiveTest={handleDeleteOrMoveActiveSelfTest}
                      onOpenSavedNoteFromSelfTest={handleOpenSavedNoteFromSelfTest}
                      onGenerateLessonForSelfTestQuestion={handleGenerateLessonForSelfTestQuestion}
                      onGenerateSelfTestReadings={handleGenerateSelfTestReadings}
                      onSaveSelfTestReading={handleSaveSelfTestReading}
                      onSubmitSelfTest={handleSubmitSelfTest}
                      onCompleteAndAdvancePhase={() => {
                        setShowSelfTestPanel(false);
                        handleCompleteCurrentSubStep();
                      }}
                    />
                  )}

                  {/* Active Step Inline Note Editor moved above Self-Test Panel */}
                </div>
              );
            })()}

            {/* Expandable Full Steps List */}
            {showSubStepsEditor && (
              <div className="space-y-1.5 pt-1 border-t border-white/10 max-h-48 overflow-y-auto pr-1">
                {subStepsWithOffsets.map((step) => {
                  const isDone = timeSpentSec >= step.endSec;
                  const isCurr = timeSpentSec >= step.startSec && timeSpentSec < step.endSec;
                  const isEditingThisStepNote = editingStepNoteId === step.id;

                  return (
                    <div 
                      key={step.id} 
                      onClick={() => {
                        if (!isEditingThisStepNote) handleJumpToSubStep(step.index);
                      }}
                      className={`p-2 rounded-xl border text-xs cursor-pointer transition space-y-1.5 ${
                        isCurr 
                          ? "bg-indigo-600/20 border-indigo-400/50 text-white font-bold ring-1 ring-indigo-400/30" 
                          : isDone 
                          ? "bg-black/30 border-white/5 text-slate-400 opacity-80" 
                          : "bg-black/20 border-white/5 text-slate-300 hover:border-white/10"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          {isDone ? (
                            <CheckCircle className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          ) : isCurr ? (
                            <div className="w-3.5 h-3.5 rounded-full border-2 border-indigo-400 border-t-transparent animate-spin shrink-0" />
                          ) : (
                            <span className="w-3.5 h-3.5 rounded-full bg-white/10 text-[9px] flex items-center justify-center font-mono text-slate-400 shrink-0">
                              {step.index + 1}
                            </span>
                          )}
                          <div className="min-w-0 flex items-center gap-1.5 flex-wrap">
                            <span className={`truncate ${isDone ? "line-through text-slate-500" : ""}`}>
                              {step.title}
                            </span>
                            {isKnowledgeTesterStep(step) ? (
                              <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.2 rounded bg-violet-500/25 text-violet-200 border border-violet-400/35 shrink-0">
                                Knowledge Tester
                              </span>
                            ) : isReviewStep(step) ? (
                              <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.2 rounded bg-cyan-500/20 text-cyan-200 border border-cyan-400/35 shrink-0">
                                Anki Review
                              </span>
                            ) : null}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (isEditingThisStepNote) {
                                setEditingStepNoteId(null);
                              } else {
                                setEditingStepNoteId(step.id);
                                setEditingStepNoteText(step.carryoverNote || "");
                              }
                            }}
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold border transition cursor-pointer flex items-center gap-1 ${
                              step.carryoverNote || isEditingThisStepNote
                                ? "bg-amber-500/20 text-amber-300 border-amber-500/35"
                                : "bg-white/5 text-slate-300 hover:text-amber-300 border-white/10 hover:border-amber-400/40"
                            }`}
                            title={step.carryoverNote ? "Edit step carryover note" : "Add carryover note for this step"}
                          >
                            <StickyNote className="w-3 h-3 text-amber-400" />
                            <span>{step.carryoverNote ? "Note" : "+ Note"}</span>
                          </button>

                          <span className="text-[10px] font-mono text-indigo-300 font-semibold shrink-0 bg-white/5 px-1.5 py-0.5 rounded">
                            {step.durationMinutes}m
                          </span>
                        </div>
                      </div>

                      {isEditingThisStepNote ? (
                        <div className="space-y-1.5 pt-1" onClick={(e) => e.stopPropagation()}>
                          <textarea
                            rows={2}
                            autoFocus
                            value={editingStepNoteText}
                            onChange={(e) => setEditingStepNoteText(e.target.value)}
                            placeholder={`Carryover note for "${step.title}"...`}
                            className="w-full text-[11px] p-1.5 rounded-lg bg-slate-950/90 border border-amber-500/40 text-amber-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-400 font-normal"
                          />
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setEditingStepNoteId(null)}
                              className="px-2 py-0.5 text-[10px] text-slate-400 hover:text-white cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSaveModalStepNote(step.id, step.title, editingStepNoteText)}
                              className="px-2 py-0.5 rounded bg-amber-600 hover:bg-amber-500 text-white text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                            >
                              <Check className="w-3 h-3" />
                              <span>Save</span>
                            </button>
                          </div>
                        </div>
                      ) : step.carryoverNote ? (
                        <div className="ml-5 px-2 py-1 rounded bg-amber-500/10 border border-amber-500/20 text-[10px] text-amber-200/90 italic font-normal truncate">
                          📝 "{step.carryoverNote}"
                        </div>
                      ) : null}
                    </div>
                  );
                })}
                {(timerState?.subSteps || []).filter(s => !isStepActive(s)).map((step) => (
                  <div
                    key={step.id}
                    className="p-2 rounded-xl border border-dashed border-white/10 bg-slate-900/40 text-xs text-slate-400 flex items-center justify-between gap-2 opacity-75"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="px-1.5 py-0.2 rounded text-[8px] font-bold uppercase tracking-wider bg-slate-800 text-slate-400 border border-white/10 shrink-0">
                        Inactive
                      </span>
                      {isKnowledgeTesterStep(step) && (
                        <span className="px-1.5 py-0.2 rounded text-[8px] font-bold uppercase tracking-wider bg-violet-500/20 text-violet-300 border border-violet-400/30 shrink-0">
                          Knowledge Tester
                        </span>
                      )}
                      <span className="truncate">{step.title}</span>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        updateTimerState((prev) => {
                          if (!prev?.subSteps) return prev;
                          return {
                            ...prev,
                            subSteps: prev.subSteps.map(s => s.id === step.id ? { ...s, enabled: true } : s)
                          };
                        });
                      }}
                      className="px-2 py-0.5 rounded-md bg-emerald-500/20 hover:bg-emerald-500/35 text-emerald-300 border border-emerald-500/40 text-[10px] font-bold cursor-pointer shrink-0 transition"
                    >
                      Activate
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* CUSTOM BREAKDOWN BUILDER PANEL */}
        {showCustomBreakdownBuilder && (
          <div className="mb-4 p-3.5 bg-[#0b0e1b] border border-indigo-500/40 rounded-2xl animate-fade-in space-y-3 shadow-xl shadow-indigo-950/40">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-white/10 pb-2">
              <div className="flex items-center gap-2">
                <span className="p-1 bg-indigo-500/20 border border-indigo-500/30 rounded-lg text-indigo-400">
                  <Layers className="w-4 h-4" />
                </span>
                <div>
                  <h4 className="text-xs font-extrabold text-white">
                    {templateEditorState 
                      ? (templateEditorState.mode === "edit" ? "Edit Custom Template" : "Save as Custom Template") 
                      : "Custom Phase Breakdown"}
                  </h4>
                  <p className="text-[10px] text-slate-400 font-medium">
                    {templateEditorState 
                      ? "Configure and store reusable session routines" 
                      : "Design structured phases with custom timings & reusable templates"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (templateEditorState) {
                    setTemplateEditorState(null);
                  } else {
                    setShowCustomBreakdownBuilder(false);
                  }
                }}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-white/10 cursor-pointer transition"
                title="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* In-builder notification banner */}
            {templateFeedbackMessage && (
              <div className="p-2 bg-indigo-600/20 border border-indigo-500/30 rounded-xl text-xs text-indigo-200 flex items-center justify-between gap-2 animate-fade-in">
                <span className="flex items-center gap-1.5 font-medium">
                  <Info className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                  {templateFeedbackMessage}
                </span>
                <button
                  type="button"
                  onClick={() => setTemplateFeedbackMessage(null)}
                  className="text-slate-400 hover:text-white p-0.5 rounded cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}

            {/* TEMPLATE EDITOR VIEW */}
            {templateEditorState ? (
              <div className="space-y-3 animate-fade-in">
                {/* Template Name & Icon */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                    Template Details
                  </label>
                  <div className="flex items-center gap-2">
                    <div className="relative group shrink-0">
                      <span className="w-9 h-9 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center text-lg cursor-pointer hover:bg-white/10 transition">
                        {templateEditorState.icon}
                      </span>
                    </div>
                    <input
                      type="text"
                      value={templateEditorState.name}
                      onChange={(e) => setTemplateEditorState({ ...templateEditorState, name: e.target.value })}
                      placeholder="Template Name (e.g. Cyber Drill, Deep Study)"
                      className="flex-1 text-xs bg-white/5 border border-white/10 rounded-xl px-2.5 py-1.5 text-white placeholder-slate-500 focus:outline-none focus:border-indigo-400 font-semibold"
                    />
                  </div>

                  {/* Emoji Quick Palette */}
                  <div className="flex items-center gap-1 overflow-x-auto pb-1 pt-0.5 no-scrollbar">
                    <span className="text-[9px] text-slate-500 font-mono shrink-0 mr-1">Icon:</span>
                    {TEMPLATE_EMOJI_PRESETS.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => setTemplateEditorState({ ...templateEditorState, icon: emoji })}
                        className={`w-6 h-6 text-xs rounded-lg flex items-center justify-center cursor-pointer transition shrink-0 ${
                          templateEditorState.icon === emoji
                            ? "bg-indigo-600/40 border border-indigo-400 text-white scale-110"
                            : "bg-white/5 hover:bg-white/15 border border-white/5 text-slate-300"
                        }`}
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>

                  <input
                    type="text"
                    value={templateEditorState.description}
                    onChange={(e) => setTemplateEditorState({ ...templateEditorState, description: e.target.value })}
                    placeholder="Short description or summary (optional)"
                    className="w-full text-[11px] bg-white/5 border border-white/10 rounded-xl px-2.5 py-1 text-slate-300 placeholder-slate-500 focus:outline-none focus:border-indigo-400"
                  />
                </div>

                {/* Template Phase Steps */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    <span>Template Phases ({templateEditorState.steps.length})</span>
                    {draftSubSteps.length > 0 && (
                      <button
                        type="button"
                        onClick={handleImportCurrentPhasesIntoEditor}
                        className="text-indigo-400 hover:text-indigo-300 text-[9px] font-semibold lowercase font-mono cursor-pointer hover:underline flex items-center gap-1"
                      >
                        <Copy className="w-2.5 h-2.5" />
                        <span>import current phases ({draftSubSteps.length})</span>
                      </button>
                    )}
                  </div>

                  <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                    {templateEditorState.steps.map((step, idx) => (
                      <div key={step.id || idx} className="p-2 bg-black/40 border border-white/10 rounded-xl flex items-center gap-2">
                        {/* Order controls */}
                        <div className="flex flex-col items-center justify-center">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => handleTemplateEditorMovePhase(idx, -1)}
                            className="text-slate-500 hover:text-slate-200 disabled:opacity-20 cursor-pointer p-0.5"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <span className="text-[10px] font-mono font-bold text-indigo-300">{idx + 1}</span>
                          <button
                            type="button"
                            disabled={idx === templateEditorState.steps.length - 1}
                            onClick={() => handleTemplateEditorMovePhase(idx, 1)}
                            className="text-slate-500 hover:text-slate-200 disabled:opacity-20 cursor-pointer p-0.5"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                        </div>

                        {/* Title input */}
                        <div className="flex-1 min-w-0">
                          <input
                            type="text"
                            value={step.title}
                            onChange={(e) => handleTemplateEditorUpdateStep(idx, "title", e.target.value)}
                            placeholder={`Phase ${idx + 1} Title`}
                            className="w-full text-xs bg-white/5 border border-white/10 rounded-lg px-2 py-1 text-white placeholder-slate-500 focus:outline-none focus:border-indigo-400 font-medium"
                          />
                        </div>

                        {/* Duration minutes stepper */}
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              const cur = Number(step.durationMinutes) || 10;
                              handleTemplateEditorUpdateStep(idx, "durationMinutes", Math.max(1, cur - 5));
                            }}
                            className="w-6 h-6 bg-white/5 hover:bg-white/15 text-slate-300 hover:text-white rounded-lg flex items-center justify-center text-xs font-bold cursor-pointer transition border border-white/5"
                          >
                            -
                          </button>
                          <input
                            type="number"
                            min="1"
                            max="300"
                            value={step.durationMinutes}
                            onChange={(e) => {
                              const val = Math.max(1, Number(e.target.value) || 1);
                              handleTemplateEditorUpdateStep(idx, "durationMinutes", val);
                            }}
                            className="w-11 text-xs bg-white/5 border border-white/10 rounded-lg px-1 py-1 text-white text-center font-mono font-bold focus:outline-none focus:border-indigo-400"
                          />
                          <span className="text-[10px] font-mono text-slate-400">m</span>
                          <button
                            type="button"
                            onClick={() => {
                              const cur = Number(step.durationMinutes) || 10;
                              handleTemplateEditorUpdateStep(idx, "durationMinutes", Math.min(300, cur + 5));
                            }}
                            className="w-6 h-6 bg-white/5 hover:bg-white/15 text-slate-300 hover:text-white rounded-lg flex items-center justify-center text-xs font-bold cursor-pointer transition border border-white/5"
                          >
                            +
                          </button>
                        </div>

                        {/* Remove Step */}
                        <button
                          type="button"
                          onClick={() => handleTemplateEditorRemovePhase(idx)}
                          className="p-1.5 text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 rounded-lg transition cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <button
                      type="button"
                      onClick={handleTemplateEditorAddPhase}
                      className="px-2.5 py-1 bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 hover:text-white rounded-lg text-[10px] font-bold transition flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3 h-3 text-emerald-400" />
                      <span>+ Add Phase</span>
                    </button>
                    <span className="text-[10px] font-mono text-indigo-300 font-bold">
                      Total: {templateEditorState.steps.reduce((a, b) => a + (Number(b.durationMinutes) || 0), 0)}m
                    </span>
                  </div>
                </div>

                {/* Template Editor Footer */}
                <div className="flex items-center justify-between pt-2 border-t border-white/10">
                  <div>
                    {templateEditorState.mode === "edit" && templateEditorState.templateId && (
                      <button
                        type="button"
                        onClick={() => handleDeleteTemplate(templateEditorState.templateId!, templateEditorState.name)}
                        className="px-2 py-1 text-rose-400/80 hover:text-rose-300 text-[10px] font-bold cursor-pointer hover:bg-rose-500/10 rounded-md transition flex items-center gap-1"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Delete</span>
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setTemplateEditorState(null)}
                      className="px-3 py-1.5 bg-white/5 hover:bg-white/10 text-slate-300 text-xs font-bold rounded-xl border border-white/10 cursor-pointer transition"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveTemplateFromEditor}
                      className="px-3.5 py-1.5 bg-gradient-to-r from-indigo-600 to-indigo-500 hover:from-indigo-500 hover:to-indigo-400 text-white text-xs font-extrabold rounded-xl shadow-md cursor-pointer transition flex items-center gap-1.5 active:scale-95"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>Save Template</span>
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              /* STANDARD BREAKDOWN BUILDER VIEW */
              <div className="space-y-3">
                {/* Templates Selector (Presets vs Custom Saved Templates) */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center p-0.5 bg-black/40 border border-white/10 rounded-xl">
                      <button
                        type="button"
                        onClick={() => setTemplateTab("presets")}
                        className={`px-2.5 py-1 rounded-lg font-bold text-[11px] transition cursor-pointer flex items-center gap-1.5 ${
                          templateTab === "presets"
                            ? "bg-indigo-600 text-white shadow-sm"
                            : "text-slate-400 hover:text-slate-200"
                        }`}
                      >
                        <Sparkles className="w-3 h-3 text-amber-300" />
                        <span>Presets</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setTemplateTab("custom")}
                        className={`px-2.5 py-1 rounded-lg font-bold text-[11px] transition cursor-pointer flex items-center gap-1.5 ${
                          templateTab === "custom"
                            ? "bg-indigo-600 text-white shadow-sm"
                            : "text-slate-400 hover:text-slate-200"
                        }`}
                      >
                        <Bookmark className="w-3 h-3 text-indigo-300" />
                        <span>My Templates ({customTemplates.length})</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={handleOpenCreateBlankTemplate}
                      className="px-2 py-1 bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white rounded-lg text-[10px] font-bold border border-white/10 transition flex items-center gap-1 cursor-pointer"
                      title="Create new custom template"
                    >
                      <Plus className="w-3 h-3 text-indigo-400" />
                      <span>New Template</span>
                    </button>
                  </div>

                  {/* Preset Templates Grid */}
                  {templateTab === "presets" && (
                    <div className="grid grid-cols-3 gap-1.5">
                      <button
                        type="button"
                        onClick={() => applyTemplate("3phase")}
                        className="p-1.5 bg-white/5 hover:bg-indigo-600/25 hover:border-indigo-400/50 border border-white/10 rounded-xl text-left transition cursor-pointer group"
                      >
                        <p className="text-[10px] font-bold text-white group-hover:text-indigo-200">🎓 Study Trio</p>
                        <p className="text-[9px] text-slate-400 truncate">Review • Core • Quiz</p>
                      </button>
                      <button
                        type="button"
                        onClick={() => applyTemplate("pomodoro")}
                        className="p-1.5 bg-white/5 hover:bg-rose-600/25 hover:border-rose-400/50 border border-white/10 rounded-xl text-left transition cursor-pointer group"
                      >
                        <p className="text-[10px] font-bold text-white group-hover:text-rose-200">🍅 Pomodoro</p>
                        <p className="text-[9px] text-slate-400 truncate">25m Work • 5m Rest</p>
                      </button>
                      <button
                        type="button"
                        onClick={() => applyTemplate("2phase")}
                        className="p-1.5 bg-white/5 hover:bg-amber-600/25 hover:border-amber-400/50 border border-white/10 rounded-xl text-left transition cursor-pointer group"
                      >
                        <p className="text-[10px] font-bold text-white group-hover:text-amber-200">⚡ Power Sprint</p>
                        <p className="text-[9px] text-slate-400 truncate">80% Focus • 20% Wrap</p>
                      </button>
                      <button
                        type="button"
                        onClick={() => applyTemplate("workout")}
                        className="p-1.5 bg-white/5 hover:bg-emerald-600/25 hover:border-emerald-400/50 border border-white/10 rounded-xl text-left transition cursor-pointer group"
                      >
                        <p className="text-[10px] font-bold text-white group-hover:text-emerald-200">🏋️ Workout Trio</p>
                        <p className="text-[9px] text-slate-400 truncate">Warm • Sets • Stretch</p>
                      </button>
                      <button
                        type="button"
                        onClick={() => applyTemplate("4stage")}
                        className="p-1.5 bg-white/5 hover:bg-purple-600/25 hover:border-purple-400/50 border border-white/10 rounded-xl text-left transition cursor-pointer group"
                      >
                        <p className="text-[10px] font-bold text-white group-hover:text-purple-200">🚀 4-Stage Mastery</p>
                        <p className="text-[9px] text-slate-400 truncate">Primer • Deep • Drill</p>
                      </button>
                      <button
                        type="button"
                        onClick={handleGenerateAiSubSteps}
                        disabled={isGeneratingAiSteps}
                        className="p-1.5 bg-indigo-600/20 hover:bg-indigo-600/40 border border-indigo-500/40 rounded-xl text-left transition cursor-pointer group disabled:opacity-50"
                      >
                        <p className="text-[10px] font-bold text-indigo-300 group-hover:text-white flex items-center gap-1">
                          <Wand2 className="w-3 h-3 text-indigo-400" />
                          AI Generate
                        </p>
                        <p className="text-[9px] text-slate-400 truncate">AI Coach Suggestion</p>
                      </button>
                    </div>
                  )}

                  {/* Custom Stored Templates Grid */}
                  {templateTab === "custom" && (
                    <div className="space-y-1.5">
                      {customTemplates.length === 0 ? (
                        <div className="p-3 bg-black/30 border border-dashed border-white/10 rounded-xl text-center">
                          <BookmarkPlus className="w-5 h-5 text-indigo-400 mx-auto mb-1 opacity-70" />
                          <p className="text-xs font-semibold text-slate-300">No custom templates yet</p>
                          <p className="text-[10px] text-slate-400 mb-2">Build your preferred phase breakdown below, then click "Save as Template".</p>
                          <div className="flex items-center justify-center gap-2">
                            <button
                              type="button"
                              onClick={handleOpenSaveCurrentAsTemplate}
                              disabled={draftSubSteps.length === 0}
                              className="px-2.5 py-1 bg-indigo-600/30 hover:bg-indigo-600/50 border border-indigo-500/40 text-indigo-200 text-[10px] font-bold rounded-lg cursor-pointer transition disabled:opacity-40"
                            >
                              Save Current Phases
                            </button>
                            <button
                              type="button"
                              onClick={handleOpenCreateBlankTemplate}
                              className="px-2.5 py-1 bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 text-[10px] font-bold rounded-lg cursor-pointer transition"
                            >
                              Create Blank Template
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="grid grid-cols-2 gap-1.5 max-h-36 overflow-y-auto pr-1">
                          {customTemplates.map((tmpl) => {
                            const stepCount = tmpl.steps?.length || 0;
                            const durationSum = tmpl.steps?.reduce((a, b) => a + (Number(b.durationMinutes) || 0), 0) || 0;
                            return (
                              <div
                                key={tmpl.id}
                                className="p-2 bg-white/5 hover:bg-white/10 border border-white/10 hover:border-indigo-400/40 rounded-xl flex items-center justify-between gap-1.5 transition group"
                              >
                                <button
                                  type="button"
                                  onClick={() => handleApplyCustomTemplate(tmpl)}
                                  className="flex-1 text-left min-w-0 cursor-pointer"
                                  title={`Apply "${tmpl.name}" (${durationSum}m)`}
                                >
                                  <div className="flex items-center gap-1.5">
                                    <span className="text-sm shrink-0">{tmpl.icon || "🎯"}</span>
                                    <p className="text-[11px] font-bold text-white group-hover:text-indigo-200 truncate">
                                      {tmpl.name}
                                    </p>
                                  </div>
                                  <p className="text-[9px] text-slate-400 truncate pl-5">
                                    {stepCount} phases • {durationSum}m total
                                  </p>
                                </button>
                                <div className="flex items-center gap-0.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => handleOpenEditTemplate(tmpl)}
                                    className="p-1 text-slate-400 hover:text-indigo-300 hover:bg-indigo-500/20 rounded-md transition cursor-pointer"
                                    title="Edit template"
                                  >
                                    <Edit3 className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteTemplate(tmpl.id, tmpl.name)}
                                    className="p-1 text-slate-400 hover:text-rose-400 hover:bg-rose-500/20 rounded-md transition cursor-pointer"
                                    title="Delete template"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Custom Phase Rows List (Draggable to reorder) */}
                <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                  {draftSubSteps.map((step, idx) => {
                    const isSelfTestStepRow = isKnowledgeTesterStep(step);
                    const isReviewStepRow = !isSelfTestStepRow && isReviewStep(step);
                    const isActiveDraftStep = isStepActive(step);
                    const isDraggingDraft = draggedDraftIdx === idx;
                    const isDropTargetDraft = dragOverDraftIdx === idx && draggedDraftIdx !== null && draggedDraftIdx !== idx;
                    return (
                      <div
                        key={step.id || idx}
                        draggable
                        onDragStart={(e) => {
                          setDraggedDraftIdx(idx);
                          e.dataTransfer.effectAllowed = "move";
                          e.dataTransfer.setData("text/plain", String(idx));
                        }}
                        onDragOver={(e) => {
                          e.preventDefault();
                          e.dataTransfer.dropEffect = "move";
                          if (dragOverDraftIdx !== idx) {
                            setDragOverDraftIdx(idx);
                          }
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          if (draggedDraftIdx !== null && draggedDraftIdx !== idx) {
                            handleDraftReorderPhase(draggedDraftIdx, idx);
                          }
                          setDraggedDraftIdx(null);
                          setDragOverDraftIdx(null);
                        }}
                        onDragEnd={() => {
                          setDraggedDraftIdx(null);
                          setDragOverDraftIdx(null);
                        }}
                        className={`p-2 rounded-xl border space-y-1.5 transition ${
                          !isActiveDraftStep
                            ? "bg-slate-900/45 border-dashed border-white/10 opacity-60"
                            : isSelfTestStepRow
                            ? "bg-violet-950/30 border-violet-500/40"
                            : isReviewStepRow
                            ? "bg-cyan-950/25 border-cyan-500/35"
                            : "bg-black/40 border-white/10"
                        } ${isDraggingDraft ? "opacity-40 scale-[0.99]" : ""} ${
                          isDropTargetDraft ? "ring-2 ring-indigo-400/80 border-indigo-400 bg-indigo-950/35" : ""
                        }`}
                      >
                        <div className="flex items-center gap-1.5 flex-wrap sm:flex-nowrap">
                          <span
                            className="p-0.5 text-slate-500 hover:text-indigo-300 cursor-grab active:cursor-grabbing shrink-0"
                            title="Drag to reorder phase"
                          >
                            <GripVertical className="w-3.5 h-3.5" />
                          </span>
                          <div className="flex flex-col items-center justify-center shrink-0">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => handleDraftMovePhase(idx, -1)}
                              className="text-slate-500 hover:text-slate-200 disabled:opacity-20 cursor-pointer p-0.5"
                              title="Move Phase Up"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </button>
                            <span className="text-[10px] font-mono font-bold text-indigo-300">{idx + 1}</span>
                            <button
                              type="button"
                              disabled={idx === draftSubSteps.length - 1}
                              onClick={() => handleDraftMovePhase(idx, 1)}
                              className="text-slate-500 hover:text-slate-200 disabled:opacity-20 cursor-pointer p-0.5"
                              title="Move Phase Down"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </button>
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              const nextType: GoalStepType = isSelfTestStepRow
                                ? "study"
                                : isReviewStepRow
                                ? "self_test"
                                : "review";
                              setDraftSubSteps(draftSubSteps.map((s, i) => i === idx ? { ...s, stepType: nextType, enabled: true } : s));
                            }}
                            className={`px-2 py-1 rounded-lg border text-[10px] font-bold transition cursor-pointer shrink-0 flex items-center gap-1 ${
                              isSelfTestStepRow
                                ? "bg-violet-600/35 text-violet-200 border-violet-400/50"
                                : isReviewStepRow
                                ? "bg-cyan-600/30 text-cyan-200 border-cyan-400/50"
                                : "bg-white/5 text-slate-400 hover:text-cyan-300 border-white/10"
                            }`}
                            title="Cycle step type: Study -> Review (Anki Queue) -> Tester"
                          >
                            {isSelfTestStepRow ? (
                              <ClipboardCheck className="w-3 h-3" />
                            ) : isReviewStepRow ? (
                              <Link2 className="w-3 h-3" />
                            ) : (
                              <BookOpen className="w-3 h-3" />
                            )}
                            <span>{isSelfTestStepRow ? "Tester" : isReviewStepRow ? "Review" : "Study"}</span>
                          </button>

                          {isSelfTestStepRow && (
                            <button
                              type="button"
                              role="switch"
                              aria-checked={isActiveDraftStep}
                              onClick={() => {
                                setDraftSubSteps(draftSubSteps.map((s, i) => i === idx ? { ...s, enabled: !isActiveDraftStep } : s));
                              }}
                              className={`inline-flex items-center gap-1 px-1.5 py-1 rounded-lg border text-[9px] font-bold transition cursor-pointer shrink-0 ${
                                isActiveDraftStep
                                  ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/40"
                                  : "bg-slate-800 text-slate-400 border-white/10 hover:text-white"
                              }`}
                              title={isActiveDraftStep ? "Active — click to inactivate" : "Inactive — click to activate"}
                            >
                              <span className={`relative inline-flex h-3 w-5 shrink-0 rounded-full transition-colors ${
                                isActiveDraftStep ? "bg-emerald-500" : "bg-slate-600"
                              }`}>
                                <span className={`inline-block h-2 w-2 mt-0.5 rounded-full bg-white shadow transition-transform ${
                                  isActiveDraftStep ? "translate-x-2.5" : "translate-x-0.5"
                                }`} />
                              </span>
                              <span>{isActiveDraftStep ? "On" : "Off"}</span>
                            </button>
                          )}

                          <div className="flex-1 min-w-0">
                            <input
                              type="text"
                              value={step.title}
                              onChange={(e) => {
                                const val = e.target.value;
                                setDraftSubSteps(draftSubSteps.map((s, i) => i === idx ? { ...s, title: val } : s));
                              }}
                              placeholder={isSelfTestStepRow ? "Knowledge Tester Title" : `Phase ${idx + 1} Title`}
                              className="w-full text-xs bg-white/5 border border-white/10 rounded-lg px-2 py-1 text-white placeholder-slate-500 focus:outline-none focus:border-indigo-400 font-medium"
                            />
                          </div>

                          {/* Duration Controls */}
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                const cur = Number(step.durationMinutes) || 10;
                                const next = Math.max(1, cur - 5);
                                setDraftSubSteps(draftSubSteps.map((s, i) => i === idx ? { ...s, durationMinutes: next } : s));
                              }}
                              className="w-6 h-6 bg-white/5 hover:bg-white/15 text-slate-300 hover:text-white rounded-lg flex items-center justify-center text-xs font-bold cursor-pointer transition border border-white/5"
                            >
                              -
                            </button>
                            <input
                              type="number"
                              min="1"
                              max="300"
                              value={step.durationMinutes}
                              onChange={(e) => {
                                const val = Math.max(1, Number(e.target.value) || 1);
                                setDraftSubSteps(draftSubSteps.map((s, i) => i === idx ? { ...s, durationMinutes: val } : s));
                              }}
                              className="w-11 text-xs bg-white/5 border border-white/10 rounded-lg px-1 py-1 text-white text-center font-mono font-bold focus:outline-none focus:border-indigo-400"
                            />
                            <span className="text-[10px] font-mono text-slate-400">m</span>
                            <button
                              type="button"
                              onClick={() => {
                                const cur = Number(step.durationMinutes) || 10;
                                const next = Math.min(300, cur + 5);
                                setDraftSubSteps(draftSubSteps.map((s, i) => i === idx ? { ...s, durationMinutes: next } : s));
                              }}
                              className="w-6 h-6 bg-white/5 hover:bg-white/15 text-slate-300 hover:text-white rounded-lg flex items-center justify-center text-xs font-bold cursor-pointer transition border border-white/5"
                            >
                              +
                            </button>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleDraftRemovePhase(idx)}
                            className="p-1.5 text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 rounded-lg transition cursor-pointer"
                            title="Delete Phase"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        {isSelfTestStepRow && (
                          <div className="pl-7 flex items-center gap-2 text-[10px]">
                            <Link2 className="w-3 h-3 text-cyan-400 shrink-0" />
                            <select
                              value={step.assignedLinkNoteId || ""}
                              onChange={(e) => {
                                const val = e.target.value;
                                const picked = goalLinkOptions.find(l => l.id === val);
                                setDraftSubSteps(draftSubSteps.map((s, i) =>
                                  i === idx
                                    ? {
                                        ...s,
                                        assignedLinkNoteId: picked?.id,
                                        assignedLinkUrl: picked?.url,
                                        assignedLinkTitle: picked?.title
                                      }
                                    : s
                                ));
                              }}
                              className="flex-1 px-2 py-1 rounded-md bg-slate-950 border border-violet-500/30 text-slate-200 focus:outline-none focus:border-cyan-400"
                            >
                              <option value="">Auto: prompt any pending login-required links + MCQs</option>
                              {goalLinkOptions.map(l => (
                                <option key={l.id} value={l.id}>
                                  {l.requiresLogin ? "🔒 " : "🔗 "}Review: {l.title}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Add Phase & Duration Balance Summary */}
                <div className="space-y-2 pt-1.5 border-t border-white/10">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <button
                        type="button"
                        onClick={handleDraftAddPhase}
                        className="px-2.5 py-1 bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 hover:text-white rounded-lg text-[10px] font-bold transition flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3 h-3 text-emerald-400" />
                        <span>+ Add Phase</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleDraftAddReviewPhase}
                        className="px-2.5 py-1 bg-cyan-600/25 hover:bg-cyan-600/45 border border-cyan-400/40 text-cyan-200 hover:text-white rounded-lg text-[10px] font-bold transition flex items-center gap-1 cursor-pointer"
                      >
                        <Link2 className="w-3 h-3 text-cyan-300" />
                        <span>+ Anki Review</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleDraftAddSelfTestPhase}
                        className="px-2.5 py-1 bg-violet-600/25 hover:bg-violet-600/45 border border-violet-400/40 text-violet-200 hover:text-white rounded-lg text-[10px] font-bold transition flex items-center gap-1 cursor-pointer"
                      >
                        <ClipboardCheck className="w-3 h-3 text-violet-300" />
                        <span>+ Knowledge Tester</span>
                      </button>
                    </div>

                    {/* Phase Sum vs Timer Target Calculation */}
                    {(() => {
                      const draftSum = draftSubSteps.reduce(
                        (acc, s) => acc + (isStepActive(s) ? (Number(s.durationMinutes) || 0) : 0),
                        0
                      );
                      const timerMins = timerState ? Math.round(timerState.totalSec / 60) : 60;
                      const diff = draftSum - timerMins;

                      return (
                        <div className="flex items-center gap-2 text-[10px] font-mono">
                          <span className={`font-bold ${diff === 0 ? "text-emerald-400" : "text-amber-400"}`}>
                            Active: {draftSum}m / Target: {timerMins}m
                          </span>
                          {diff !== 0 && (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={handleAutoScaleToTimer}
                                className="px-1.5 py-0.5 bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-300 border border-indigo-500/30 rounded-md text-[9px] font-bold cursor-pointer transition"
                                title={`Scale active phases proportionally to fit ${timerMins}m`}
                              >
                                Fit {timerMins}m
                              </button>
                              <button
                                type="button"
                                onClick={handleSyncTimerToPhases}
                                className="px-1.5 py-0.5 bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/30 rounded-md text-[9px] font-bold cursor-pointer transition"
                                title={`Adjust timer to equal ${draftSum}m`}
                              >
                                Set Timer {draftSum}m
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>

                  {/* Main Save / Apply / Clear Controls */}
                  <div className="flex items-center justify-between pt-1 gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleClearSubSteps}
                        className="px-2 py-1 text-rose-400/80 hover:text-rose-300 text-[10px] font-bold cursor-pointer hover:bg-rose-500/10 rounded-md transition"
                      >
                        Clear Phases
                      </button>
                      <button
                        type="button"
                        onClick={handleOpenSaveCurrentAsTemplate}
                        disabled={draftSubSteps.length === 0}
                        className="px-2.5 py-1 bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-300 border border-indigo-500/30 rounded-lg text-[10px] font-bold cursor-pointer transition flex items-center gap-1 disabled:opacity-40"
                        title="Save current breakdown as a reusable template"
                      >
                        <BookmarkPlus className="w-3 h-3" />
                        <span>Save as Template</span>
                      </button>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setShowCustomBreakdownBuilder(false)}
                        className="px-3 py-1.5 bg-white/5 hover:bg-white/10 text-slate-300 text-xs font-bold rounded-xl border border-white/10 cursor-pointer transition"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={handleApplyCustomBreakdown}
                        className="px-3.5 py-1.5 bg-gradient-to-r from-indigo-600 to-indigo-500 hover:from-indigo-500 hover:to-indigo-400 text-white text-xs font-extrabold rounded-xl shadow-md cursor-pointer transition flex items-center gap-1.5 active:scale-95"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Apply Breakdown</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* If no sub-steps exist and builder is closed, show quick helper bar with BOTH Custom & AI breakdown buttons */}
        {subStepsWithOffsets.length === 0 && !showCustomBreakdownBuilder && (
          <div className="mb-4 p-2.5 bg-[#0a0c16] border border-white/5 rounded-2xl flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ListOrdered className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
              <span className="text-[11px] text-slate-300 font-medium">
                {timerState?.subSteps && timerState.subSteps.some(s => !isStepActive(s))
                  ? `${timerState.subSteps.filter(s => !isStepActive(s)).length} inactive step(s) paused — edit phases to activate`
                  : "Break session into study phases?"}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleOpenCustomBreakdown}
                className="px-2.5 py-1 bg-white/10 hover:bg-white/20 border border-white/15 text-slate-200 hover:text-white rounded-lg text-[10px] font-bold transition flex items-center gap-1 cursor-pointer"
                title="Create custom breakdown phases"
              >
                <Plus className="w-3 h-3 text-cyan-400" />
                <span>+ Custom</span>
              </button>
              <button
                type="button"
                onClick={handleGenerateAiSubSteps}
                disabled={isGeneratingAiSteps}
                className="px-2.5 py-1 bg-indigo-600/25 hover:bg-indigo-600 border border-indigo-500/40 text-indigo-200 hover:text-white rounded-lg text-[10px] font-bold transition flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                {isGeneratingAiSteps ? (
                  <>
                    <Loader2 className="w-3 h-3 animate-spin" />
                    <span>Structuring...</span>
                  </>
                ) : (
                  <>
                    <Wand2 className="w-3 h-3 text-indigo-400" />
                    <span>AI Breakdown</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {/* Compact Countdown Bar, Controls & Quick Time Adjuster */}
        <div className="bg-slate-50 dark:bg-[#0c0d16] border border-slate-200 dark:border-white/10 rounded-2xl p-3 mb-2.5 space-y-2.5">
          {/* Clock + Primary Actions Row */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="min-w-0">
              <div className="flex items-baseline gap-2.5 flex-wrap">
                <span className={`text-2xl sm:text-3xl font-black font-mono tracking-tight tabular-nums leading-none ${timerState.isCompleted ? "text-amber-500 dark:text-amber-300 animate-pulse" : "text-slate-950 dark:text-white"}`}>
                  {formatTime(timerState.timeRemaining)}
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono flex items-center gap-1.5 flex-wrap">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3 h-3 text-slate-500 dark:text-slate-400" />
                    <span>Target: {Math.round(timerState.totalSec / 60)}m</span>
                  </span>
                  {timeSpentSec > 0 && (
                    <>
                      <span className="text-slate-400 dark:text-slate-600">•</span>
                      <span className="text-emerald-600 dark:text-emerald-400 font-bold">{timeSpentMins}m studied</span>
                    </>
                  )}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 ml-auto sm:ml-0">
              {!timerState.isRunning ? (
                <button
                  type="button"
                  id="timer_start_btn"
                  onClick={handleStart}
                  className="keep-white py-2 px-3.5 bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 text-white !text-white text-xs sm:text-sm font-bold rounded-xl shadow-sm shadow-emerald-500/20 transition flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 whitespace-nowrap"
                >
                  <Play className="w-4 h-4 fill-current shrink-0" />
                  <span>{timerState.isCompleted ? "Restart" : isPartialSession ? `Resume (${remainingMins}m)` : "Start Session"}</span>
                </button>
              ) : (
                <button
                  type="button"
                  id="timer_pause_btn"
                  onClick={handlePause}
                  className="py-2 px-3.5 bg-amber-100 hover:bg-amber-200 dark:bg-amber-500/20 dark:hover:bg-amber-500/30 border border-amber-300 dark:border-amber-500/30 text-amber-800 dark:text-amber-300 text-xs sm:text-sm font-bold rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 whitespace-nowrap"
                >
                  <Pause className="w-4 h-4 fill-current shrink-0" />
                  <span>Pause</span>
                </button>
              )}

              <button
                type="button"
                id="timer_reset_btn"
                onClick={handleReset}
                className="py-2 px-3 bg-white hover:bg-slate-100 dark:bg-white/5 dark:hover:bg-white/10 border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white text-xs sm:text-sm font-bold rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                title={`Reset session to full ${Math.round(timerState.totalSec / 60)} minutes`}
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                <span>Reset {Math.round(timerState.totalSec / 60)}m</span>
              </button>
            </div>
          </div>

          {/* Slim Linear Progress Bar */}
          <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-1000 ease-linear"
              style={{
                width: `${Math.min(100, Math.max(0, progressPercent))}%`,
                backgroundColor: timerState.isCompleted ? "#fbbf24" : timerState.color
              }}
            />
          </div>

          {/* Quick Time Adjustment Strip */}
          <div className="pt-2 border-t border-slate-200/80 dark:border-white/10 space-y-1.5">
            <div className="flex items-center justify-between text-[10.5px] text-slate-600 dark:text-slate-400 font-semibold gap-2">
              <span className="flex items-center gap-1 whitespace-nowrap">
                <Flame className="w-3 h-3 text-amber-500 dark:text-amber-400" />
                Adjust Time
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  id="timer_lazy_5min_jumpstart_btn"
                  onClick={() => {
                    const targetSec = 5 * 60;
                    const deltaMins = Math.round((targetSec - timerState.timeRemaining) / 60);
                    handleAdjustMinutes(deltaMins);
                  }}
                  className="text-[10px] font-extrabold px-2 py-0.5 rounded-md bg-amber-100 hover:bg-amber-200 dark:bg-amber-500/20 dark:hover:bg-amber-500/30 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-500/30 transition flex items-center gap-1 cursor-pointer active:scale-95 whitespace-nowrap"
                  title="5-Minute Rule: Just commit to 5 mins. You have full permission to stop after 5 mins with zero guilt!"
                >
                  <Zap className="w-3 h-3 fill-current text-amber-600 dark:text-amber-400" />
                  <span>5-Min Lazy Start</span>
                </button>
                <span className="font-mono text-indigo-700 dark:text-indigo-300 tabular-nums whitespace-nowrap">
                  {timerState.timeRemaining > 0 ? `${remainingMins}m left` : "0m"}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1">
              <button
                type="button"
                onClick={() => handleAdjustMinutes(-15)}
                className="py-1 px-0.5 bg-white dark:bg-white/5 hover:bg-slate-100 dark:hover:bg-white/10 border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white rounded-lg text-[10px] sm:text-[11px] font-bold font-mono transition flex items-center justify-center gap-0.5 cursor-pointer"
                title="Reduce by 15 mins"
              >
                <Minus className="w-2.5 h-2.5 text-rose-500 dark:text-rose-400 shrink-0" /> 15m
              </button>
              <button
                type="button"
                onClick={() => handleAdjustMinutes(-5)}
                className="py-1 px-0.5 bg-white dark:bg-white/5 hover:bg-slate-100 dark:hover:bg-white/10 border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white rounded-lg text-[10px] sm:text-[11px] font-bold font-mono transition flex items-center justify-center gap-0.5 cursor-pointer"
                title="Reduce by 5 mins"
              >
                <Minus className="w-2.5 h-2.5 text-rose-500 dark:text-rose-400 shrink-0" /> 5m
              </button>
              <button
                type="button"
                onClick={() => handleAdjustMinutes(-1)}
                className="py-1 px-0.5 bg-white dark:bg-white/5 hover:bg-slate-100 dark:hover:bg-white/10 border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white rounded-lg text-[10px] sm:text-[11px] font-bold font-mono transition flex items-center justify-center gap-0.5 cursor-pointer"
                title="Reduce by 1 min"
              >
                <Minus className="w-2.5 h-2.5 text-rose-500 dark:text-rose-400 shrink-0" /> 1m
              </button>
              <button
                type="button"
                onClick={() => handleAdjustMinutes(1)}
                className="py-1 px-0.5 bg-white dark:bg-white/5 hover:bg-slate-100 dark:hover:bg-white/10 border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white rounded-lg text-[10px] sm:text-[11px] font-bold font-mono transition flex items-center justify-center gap-0.5 cursor-pointer"
                title="Add 1 min"
              >
                <Plus className="w-2.5 h-2.5 text-emerald-600 dark:text-emerald-400 shrink-0" /> 1m
              </button>
              <button
                type="button"
                onClick={() => handleAdjustMinutes(5)}
                className="py-1 px-0.5 bg-white dark:bg-white/5 hover:bg-slate-100 dark:hover:bg-white/10 border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white rounded-lg text-[10px] sm:text-[11px] font-bold font-mono transition flex items-center justify-center gap-0.5 cursor-pointer"
                title="Add 5 mins"
              >
                <Plus className="w-2.5 h-2.5 text-emerald-600 dark:text-emerald-400 shrink-0" /> 5m
              </button>
              <button
                type="button"
                onClick={() => handleAdjustMinutes(15)}
                className="py-1 px-0.5 bg-indigo-50 dark:bg-indigo-500/25 hover:bg-indigo-100 dark:hover:bg-indigo-500/40 border border-indigo-300 dark:border-indigo-400/40 text-indigo-700 dark:text-indigo-200 hover:text-indigo-950 dark:hover:text-white rounded-lg text-[10px] sm:text-[11px] font-extrabold font-mono transition flex items-center justify-center gap-0.5 cursor-pointer shadow-xs ring-1 ring-indigo-300/60 dark:ring-indigo-400/30"
                title="Add 15 mins (Quick Extend)"
              >
                <Plus className="w-2.5 h-2.5 text-indigo-600 dark:text-indigo-300 shrink-0" /> 15m
              </button>
              <button
                type="button"
                onClick={() => handleAdjustMinutes(30)}
                className="py-1 px-0.5 bg-white dark:bg-white/5 hover:bg-slate-100 dark:hover:bg-white/10 border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white rounded-lg text-[10px] sm:text-[11px] font-bold font-mono transition flex items-center justify-center gap-0.5 cursor-pointer"
                title="Add 30 mins"
              >
                <Plus className="w-2.5 h-2.5 text-emerald-600 dark:text-emerald-400 shrink-0" /> 30m
              </button>
            </div>
          </div>
        </div>

        {/* Control Action Buttons */}
        <div className="space-y-2">

          {/* Goal Step Carryover Note (Scoped strictly to Goal Steps) */}
          {subStepsWithOffsets.length > 0 && (() => {
            const effectiveTargetStepId =
              (bottomNoteTargetStepId && subStepsWithOffsets.some(s => s.id === bottomNoteTargetStepId)
                ? bottomNoteTargetStepId
                : activeStepInfo?.id || subStepsWithOffsets[0]?.id) || "";
            const targetStepObj = subStepsWithOffsets.find(s => s.id === effectiveTargetStepId);

            return (
              <div className="bg-slate-50 dark:bg-[#0c0d16] border border-slate-200 dark:border-white/10 rounded-2xl p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <label className="text-[10px] font-bold text-amber-800 dark:text-amber-300/90 uppercase tracking-wider flex items-center gap-1">
                    <StickyNote className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                    <span>Goal Step Carryover Note:</span>
                  </label>

                  <select
                    value={effectiveTargetStepId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setBottomNoteTargetStepId(nextId);
                      const found = subStepsWithOffsets.find(s => s.id === nextId);
                      updateTimerState((prev) => prev ? { ...prev, sessionTakeawayNote: found?.carryoverNote || "" } : null);
                    }}
                    className="text-[10px] px-2 py-0.5 rounded-lg bg-white dark:bg-[#0f111a] border border-slate-300 dark:border-white/15 text-amber-800 dark:text-amber-200 focus:outline-none focus:border-amber-500 max-w-[190px] truncate"
                    title="Choose which goal step to attach a note to"
                  >
                    {subStepsWithOffsets.map((st, idx) => (
                      <option key={st.id} value={st.id}>
                        Step {idx + 1}: {st.title}
                      </option>
                    ))}
                  </select>
                </div>

                <textarea
                  value={timerState.sessionTakeawayNote}
                  onChange={(e) => {
                    const text = e.target.value;
                    updateTimerState((prev) => prev ? { ...prev, sessionTakeawayNote: text } : null);
                  }}
                  placeholder={`Note for "${targetStepObj?.title || "selected step"}"...`}
                  rows={2}
                  className="w-full text-xs p-2 bg-white dark:bg-white/5 border border-slate-300 dark:border-white/10 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 transition placeholder:text-slate-400 dark:placeholder:text-slate-500"
                />

                <div className="flex items-center justify-between gap-2">
                  {bottomStepSavedToast ? (
                    <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold">{bottomStepSavedToast}</span>
                  ) : (
                    <span className="text-[10px] text-slate-500 dark:text-slate-400">Saves directly to selected goal step</span>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      if (!targetStepObj) return;
                      handleSaveModalStepNote(targetStepObj.id, targetStepObj.title, timerState.sessionTakeawayNote);
                      setBottomStepSavedToast("Saved to step!");
                      setTimeout(() => setBottomStepSavedToast(null), 2500);
                    }}
                    className="keep-white px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white !text-white text-[10px] font-bold flex items-center gap-1 cursor-pointer transition shrink-0"
                  >
                    <Save className="w-3 h-3" />
                    <span>Save to Step</span>
                  </button>
                </div>
              </div>
            );
          })()}

          <button
            type="button"
            id="timer_complete_session_btn"
            onClick={() => handleFinishAndComplete()}
            className={`w-full py-3 px-4 text-white font-bold rounded-xl shadow-lg transition flex items-center justify-center gap-2 cursor-pointer ${
              timerState.isCompleted 
                ? "bg-gradient-to-r from-amber-500 to-yellow-600 hover:from-amber-400 hover:to-yellow-500 text-black font-extrabold shadow-amber-500/30" 
                : "bg-indigo-600 hover:bg-indigo-500 shadow-indigo-500/20"
            }`}
          >
            <CheckCircle2 className={`w-5 h-5 ${timerState.isCompleted ? "text-black" : "text-indigo-200"}`} />
            <span>Finish & Log Progress</span>
          </button>
        </div>
        </>
        )}
        </div>

        {/* Floating Window Resize Handles */}
        {!isFullWindowFocus && !timerWindow.isMaximized && (
          <>
            <div
              onPointerDown={timerWindow.onResizeStart("w")}
              className="absolute left-0 top-12 bottom-5 w-1.5 cursor-ew-resize z-30 hover:bg-violet-500/30 transition-colors"
              title="Drag to resize width"
            />
            <div
              onPointerDown={timerWindow.onResizeStart("e")}
              className="absolute right-0 top-12 bottom-5 w-1.5 cursor-ew-resize z-30 hover:bg-violet-500/30 transition-colors"
              title="Drag to resize width"
            />
            <div
              onPointerDown={timerWindow.onResizeStart("s")}
              className="absolute bottom-0 left-5 right-5 h-1.5 cursor-ns-resize z-30 hover:bg-violet-500/30 transition-colors"
              title="Drag to resize height"
            />
            <div
              onPointerDown={timerWindow.onResizeStart("se")}
              className="absolute bottom-0 right-0 w-4 h-4 cursor-nwse-resize z-40 flex items-end justify-end p-0.5 text-slate-400/70 hover:text-violet-400 transition-colors"
              title="Drag to resize window"
            >
              <svg viewBox="0 0 12 12" className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
                <path d="M11 5L5 11M11 9L9 11" />
              </svg>
            </div>
          </>
        )}
      </div>

      {stepDonePromptOverlay}

      {/* Embedded Knowledge Hub & Tester Modal while studying */}
      {showKnowledgeHubModal && activeGoal && (
        <GoalKnowledgeHubModal
          goal={activeGoal}
          allGoals={goals}
          isOpen={showKnowledgeHubModal}
          initialTab={knowledgeHubInitialTab}
          initialNoteId={knowledgeHubInitialNoteId}
          initialTestId={knowledgeHubInitialTestId}
          onClose={() => {
            setShowKnowledgeHubModal(false);
            setKnowledgeHubInitialNoteId(null);
            setKnowledgeHubInitialTestId(null);
          }}
          onUpdateKnowledgeHub={(goalId, updatedHub) => {
            if (onUpdateGoalKnowledgeHub) {
              onUpdateGoalKnowledgeHub(goalId, updatedHub);
            }
            try {
              const raw = localStorage.getItem("cached_goals");
              if (raw) {
                const cached: Goal[] = JSON.parse(raw);
                const next = cached.map(g => g.id === goalId ? { ...g, knowledgeHub: updatedHub } : g);
                localStorage.setItem("cached_goals", JSON.stringify(next));
              }
            } catch {}
          }}
        />
      )}

      {/* In-App Reading Passage Reader */}
      {activeReaderNote && (
        <ReadingPassageReaderModal
          note={activeReaderNote}
          onClose={() => {
            setActiveReaderNoteId(null);
            setLiveReaderQuizError(null);
          }}
          onRate={handleRateLiveReadingLink}
          onQueueDue={handleToggleLiveLinkAssignment}
          onSaveProgress={handleSaveLiveReadingProgress}
          onZoomImage={(src) => setLightboxScreenshotUrl(src)}
          onGenerateTest={(n) => void handleGenerateLiveTestFromPassage(n)}
          onLockItIn={(n) => {
            setActiveReaderNoteId(null);
            setLockItInNote(n);
          }}
          isGeneratingTest={isGeneratingPassageTest}
          error={liveReaderQuizError}
        />
      )}

      {/* Lock It In Instant Active Recall Modal */}
      {lockItInNote && (
        <LockItInRecallModal
          note={lockItInNote}
          allNotes={activeGoal?.knowledgeHub?.notes || []}
          onClose={() => setLockItInNote(null)}
          onRateNote={handleRateLiveReadingLink}
          onGenerateAiQuiz={(n) => {
            setLockItInNote(null);
            void handleGenerateLiveTestFromPassage(n);
          }}
          isGeneratingAiQuiz={isGeneratingPassageTest}
        />
      )}

      {/* Recent Notes History & Quick Edit Modal */}
      {showLiveHistoryModal && activeGoal && (
        <RecentNotesHistoryModal
          notes={activeGoal.knowledgeHub?.notes || []}
          onClose={() => setShowLiveHistoryModal(false)}
          onUpdateNote={(updated) => {
            const currentHub: GoalKnowledgeHub = activeGoal.knowledgeHub || {
              notes: [],
              tests: [],
              flashcards: [],
              overallMasteryScore: 0
            };
            persistGoalKnowledgeHub(activeGoal.id, {
              ...currentHub,
              notes: currentHub.notes.map((n) => (n.id === updated.id ? updated : n))
            });
          }}
          onDeleteNote={(noteId) => {
            const currentHub: GoalKnowledgeHub = activeGoal.knowledgeHub || {
              notes: [],
              tests: [],
              flashcards: [],
              overallMasteryScore: 0
            };
            persistGoalKnowledgeHub(activeGoal.id, {
              ...currentHub,
              notes: currentHub.notes.filter((n) => n.id !== noteId)
            });
          }}
          onLockItIn={(n) => {
            setShowLiveHistoryModal(false);
            setLockItInNote(n);
          }}
        />
      )}

      {/* Searchable Note Type Picker (Alt+T) */}
      <NoteTypePickerModal
        isOpen={showLiveNoteTypePicker}
        currentValue={liveNoteCategory}
        onSelect={handleSelectLiveNoteType}
        onClose={() => setShowLiveNoteTypePicker(false)}
      />

      {/* Fullscreen Screenshot Lightbox Preview */}
      {lightboxScreenshotUrl && (
        <div
          onClick={() => setLightboxScreenshotUrl(null)}
          className="fixed inset-0 z-[70] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-4xl max-h-[90vh] flex flex-col items-end gap-2"
          >
            <button
              type="button"
              onClick={() => setLightboxScreenshotUrl(null)}
              className="px-3 py-1.5 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-white/15 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Close Preview</span>
            </button>
            <StudyMediaImage
              src={lightboxScreenshotUrl}
              alt="Screenshot preview"
              loading="eager"
              className="max-w-full max-h-[82vh] rounded-xl border border-white/15 shadow-2xl object-contain bg-black"
            />
          </div>
        </div>
      )}
    </>
  );

  if (focusPopout.isPoppedOut && focusPopout.pipWindow) {
    return (
      <>
        <div
          id="focus_timer_popped_out_bar"
          className="fixed bottom-4 right-4 z-50 px-4 py-2.5 rounded-2xl bg-[#121521]/95 border border-violet-500/40 text-white shadow-2xl flex items-center gap-3 backdrop-blur-md"
        >
          <PictureInPicture2 className="w-4 h-4 text-violet-400 shrink-0" />
          <div className="min-w-0">
            <p className="text-xs font-semibold truncate">{timerState?.title || "Focus Timer"} popped out</p>
            <p className="text-[11px] text-slate-400">Move it to any monitor — synced live.</p>
          </div>
          <button
            type="button"
            onClick={focusPopout.closePopout}
            className="px-2.5 py-1 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer shrink-0"
          >
            <Minimize2 className="w-3.5 h-3.5" />
            <span>Dock Back</span>
          </button>
        </div>
        {createPortal(focusTimerModalNode, focusPopout.pipWindow.document.body)}
      </>
    );
  }

  return focusTimerModalNode;
}
