import type { FlashcardItem, SrsRating, StudyArtifactNote } from "../types";

export type SrsMode = "flashcard" | "reading";

export interface SrsStateFields {
  nextReviewAt?: string;
  srsIntervalDays?: number;
  srsEaseFactor?: number;
  srsReps?: number;
  srsLapses?: number;
  srsLastRating?: SrsRating;
}

export interface ComputedSrsUpdate extends Required<Pick<SrsStateFields, "nextReviewAt" | "srsIntervalDays" | "srsEaseFactor" | "srsReps" | "srsLapses" | "srsLastRating">> {
  intervalLabel: string;
}

const DAY_MS = 86_400_000;
const TEN_MINUTES_MS = 10 * 60_000;
const FIFTEEN_MINUTES_MS = 15 * 60_000;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function formatIntervalDaysLabel(intervalDays: number): string {
  if (!Number.isFinite(intervalDays) || intervalDays <= 0) {
    return "10m";
  }
  const rounded = Math.round(intervalDays);
  if (rounded < 1) return "10m";
  if (rounded < 14) return `${rounded}d`;
  if (rounded < 60) {
    const weeks = Math.round(rounded / 7);
    return `${weeks}w`;
  }
  if (rounded < 365) {
    const months = Math.max(1, Math.round(rounded / 30));
    return `${months}mo`;
  }
  const years = Math.max(1, Math.round((rounded / 365) * 10) / 10);
  return `${years}y`;
}

export function computeNextSrsState(
  current: SrsStateFields | undefined,
  rating: SrsRating,
  mode: SrsMode,
  nowMs: number = Date.now()
): ComputedSrsUpdate {
  const prevInterval =
    typeof current?.srsIntervalDays === "number" && Number.isFinite(current.srsIntervalDays) && current.srsIntervalDays > 0
      ? current.srsIntervalDays
      : 0;
  const prevEase =
    typeof current?.srsEaseFactor === "number" && Number.isFinite(current.srsEaseFactor)
      ? Math.min(5.0, Math.max(1.3, current.srsEaseFactor))
      : 2.5;
  const prevReps =
    typeof current?.srsReps === "number" && Number.isFinite(current.srsReps) && current.srsReps >= 0
      ? Math.floor(current.srsReps)
      : 0;
  const prevLapses =
    typeof current?.srsLapses === "number" && Number.isFinite(current.srsLapses) && current.srsLapses >= 0
      ? Math.floor(current.srsLapses)
      : 0;

  let nextIntervalDays = 0;
  let nextEase = prevEase;
  let nextReps = prevReps;
  let nextLapses = prevLapses;

  if (mode === "flashcard") {
    if (rating === "again") {
      nextIntervalDays = 0;
      nextReps = 0;
      nextLapses = prevLapses + 1;
      nextEase = Math.max(1.3, round2(prevEase - 0.2));
    } else if (rating === "hard") {
      if (prevReps === 0) {
        nextIntervalDays = 1;
      } else if (prevInterval <= 1) {
        nextIntervalDays = 2;
      } else {
        nextIntervalDays = Math.max(prevInterval + 1, Math.round(prevInterval * 1.2));
      }
      nextReps = prevReps + 1;
      nextEase = Math.max(1.3, round2(prevEase - 0.15));
    } else if (rating === "good") {
      if (prevReps === 0) {
        nextIntervalDays = 1;
      } else if (prevReps === 1) {
        nextIntervalDays = 6;
      } else {
        nextIntervalDays = Math.max(prevInterval + 1, Math.round(prevInterval * prevEase));
      }
      nextReps = prevReps + 1;
    } else {
      // easy
      if (prevReps === 0) {
        nextIntervalDays = 4;
      } else if (prevReps === 1) {
        nextIntervalDays = 10;
      } else {
        nextIntervalDays = Math.max(prevInterval + 2, Math.round(prevInterval * prevEase * 1.3));
      }
      nextReps = prevReps + 1;
      nextEase = Math.min(5.0, round2(prevEase + 0.15));
    }
  } else {
    // mode === "reading": lighter spaced-repetition intervals tailored to articles/website readings
    if (rating === "again") {
      nextIntervalDays = 0;
      nextReps = 0;
      nextLapses = prevLapses + 1;
      nextEase = Math.max(1.3, round2(prevEase - 0.15));
    } else if (rating === "hard") {
      if (prevReps === 0) {
        nextIntervalDays = 2;
      } else {
        nextIntervalDays = Math.max(2, Math.round(prevInterval * 1.2));
      }
      nextReps = prevReps + 1;
      nextEase = Math.max(1.3, round2(prevEase - 0.1));
    } else if (rating === "good") {
      if (prevReps === 0) {
        nextIntervalDays = 5;
      } else if (prevReps === 1) {
        nextIntervalDays = 10;
      } else {
        nextIntervalDays = Math.max(prevInterval + 2, Math.round(prevInterval * prevEase));
      }
      nextReps = prevReps + 1;
    } else {
      // easy
      if (prevReps === 0) {
        nextIntervalDays = 14;
      } else if (prevReps === 1) {
        nextIntervalDays = 25;
      } else {
        nextIntervalDays = Math.max(prevInterval + 5, Math.round(prevInterval * prevEase * 1.3));
      }
      nextReps = prevReps + 1;
      nextEase = Math.min(5.0, round2(prevEase + 0.15));
    }
  }

  nextIntervalDays = Math.min(36500, Math.max(0, nextIntervalDays));
  nextReps = Math.min(100000, Math.max(0, nextReps));
  nextLapses = Math.min(100000, Math.max(0, nextLapses));
  nextEase = Math.min(5.0, Math.max(1.3, nextEase));

  const nextDueMs =
    nextIntervalDays === 0 ? nowMs + TEN_MINUTES_MS : nowMs + nextIntervalDays * DAY_MS;

  return {
    nextReviewAt: new Date(nextDueMs).toISOString(),
    srsIntervalDays: nextIntervalDays,
    srsEaseFactor: nextEase,
    srsReps: nextReps,
    srsLapses: nextLapses,
    srsLastRating: rating,
    intervalLabel: formatIntervalDaysLabel(nextIntervalDays)
  };
}

export function previewSrsIntervals(
  current: SrsStateFields | undefined,
  mode: SrsMode,
  nowMs: number = Date.now()
): Record<SrsRating, string> {
  return {
    again: computeNextSrsState(current, "again", mode, nowMs).intervalLabel,
    hard: computeNextSrsState(current, "hard", mode, nowMs).intervalLabel,
    good: computeNextSrsState(current, "good", mode, nowMs).intervalLabel,
    easy: computeNextSrsState(current, "easy", mode, nowMs).intervalLabel
  };
}

export function isFlashcardDue(card: FlashcardItem, nowMs: number = Date.now()): boolean {
  // Active intra-session "Again" learning step remains due until answered Hard/Good/Easy
  if (card.srsLastRating === "again" && (card.srsIntervalDays ?? 0) === 0) {
    return true;
  }
  if (card.nextReviewAt) {
    const dueMs = new Date(card.nextReviewAt).getTime();
    if (Number.isFinite(dueMs)) {
      return dueMs <= nowMs;
    }
  }
  return !card.mastered;
}

export function isTrackedReadingNote(note: StudyArtifactNote): boolean {
  if (note.category === "url") {
    return Boolean(note.url && (note.requiresLogin || note.isReadingAssignment || note.linkSubtype === "website_reading"));
  }
  return Boolean(note.isReadingAssignment);
}

export function isReadingLinkDue(note: StudyArtifactNote, nowMs: number = Date.now()): boolean {
  if (!note.reviewCompleted) {
    return true;
  }
  if (note.srsLastRating === "again" && (note.srsIntervalDays ?? 0) === 0) {
    return true;
  }
  if (note.nextReviewAt) {
    const dueMs = new Date(note.nextReviewAt).getTime();
    if (Number.isFinite(dueMs)) {
      return dueMs <= nowMs;
    }
  }
  return false;
}

export interface SrsDueBadgeInfo {
  label: string;
  isDue: boolean;
  tone: "due" | "relearn" | "scheduled" | "new";
}

export function formatFlashcardDueBadge(
  card: FlashcardItem,
  nowMs: number = Date.now()
): SrsDueBadgeInfo {
  if (card.srsLastRating === "again" && (card.srsIntervalDays ?? 0) === 0) {
    return { label: "Re-learn · Due", isDue: true, tone: "relearn" };
  }
  if (!card.nextReviewAt) {
    if (card.mastered) {
      return { label: "Mastered", isDue: false, tone: "scheduled" };
    }
    return { label: "New · Due", isDue: true, tone: "new" };
  }
  const dueMs = new Date(card.nextReviewAt).getTime();
  if (!Number.isFinite(dueMs) || dueMs <= nowMs) {
    return {
      label: (card.srsLapses || 0) > 0 && (card.srsReps || 0) === 0 ? "Re-learn · Due" : "Due Today",
      isDue: true,
      tone: "due"
    };
  }
  const diffMs = dueMs - nowMs;
  if (diffMs <= FIFTEEN_MINUTES_MS) {
    return { label: "In <15m", isDue: false, tone: "scheduled" };
  }
  const diffHours = Math.round(diffMs / 3_600_000);
  if (diffHours < 24) {
    return { label: `Next in ${Math.max(1, diffHours)}h`, isDue: false, tone: "scheduled" };
  }
  const diffDays = Math.max(1, Math.round(diffMs / DAY_MS));
  return { label: `Next in ${formatIntervalDaysLabel(diffDays)}`, isDue: false, tone: "scheduled" };
}

export function formatReadingDueBadge(
  note: StudyArtifactNote,
  nowMs: number = Date.now()
): SrsDueBadgeInfo {
  const isStudyNote = note.category !== "reading_passage" && note.category !== "url";
  if (note.srsLastRating === "again" && (note.srsIntervalDays ?? 0) === 0) {
    return { label: isStudyNote ? "Review Again" : "Re-read Soon", isDue: true, tone: "relearn" };
  }
  if (!note.reviewCompleted && !note.nextReviewAt) {
    return { label: isStudyNote ? "Due to Review" : "Due to Read", isDue: true, tone: "new" };
  }
  if (note.nextReviewAt) {
    const dueMs = new Date(note.nextReviewAt).getTime();
    if (Number.isFinite(dueMs)) {
      if (dueMs <= nowMs || !note.reviewCompleted) {
        return {
          label: (note.studyCount || 0) > 0
            ? (isStudyNote ? "Due for Review" : "Due for Re-read")
            : (isStudyNote ? "Due to Review" : "Due to Read"),
          isDue: true,
          tone: "due"
        };
      }
      const diffMs = dueMs - nowMs;
      if (diffMs < DAY_MS) {
        const hours = Math.max(1, Math.round(diffMs / 3_600_000));
        return { label: `Next in ${hours}h`, isDue: false, tone: "scheduled" };
      }
      const diffDays = Math.max(1, Math.round(diffMs / DAY_MS));
      return { label: `Next in ${formatIntervalDaysLabel(diffDays)}`, isDue: false, tone: "scheduled" };
    }
  }
  return note.reviewCompleted
    ? { label: isStudyNote ? "Reviewed ✓" : "Studied ✓", isDue: false, tone: "scheduled" }
    : { label: isStudyNote ? "Due to Review" : "Due to Read", isDue: true, tone: "new" };
}

export function sortFlashcardsForStudy(
  cards: FlashcardItem[],
  nowMs: number = Date.now()
): FlashcardItem[] {
  return [...cards].sort((a, b) => {
    const aDue = isFlashcardDue(a, nowMs);
    const bDue = isFlashcardDue(b, nowMs);
    if (aDue !== bDue) return aDue ? -1 : 1;

    // Intra-session "Again" cards rotate after fresh/unreviewed due cards
    const aAgain = a.srsLastRating === "again" && (a.srsIntervalDays ?? 0) === 0;
    const bAgain = b.srsLastRating === "again" && (b.srsIntervalDays ?? 0) === 0;
    if (aAgain !== bAgain) return aAgain ? 1 : -1;

    if (aAgain && bAgain) {
      const aRev = a.lastReviewedAt ? new Date(a.lastReviewedAt).getTime() : 0;
      const bRev = b.lastReviewedAt ? new Date(b.lastReviewedAt).getTime() : 0;
      return aRev - bRev;
    }

    const aNext = a.nextReviewAt ? new Date(a.nextReviewAt).getTime() : 0;
    const bNext = b.nextReviewAt ? new Date(b.nextReviewAt).getTime() : 0;
    return aNext - bNext;
  });
}

function parseTimestampMs(iso?: string): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

export function sortReadingLinksForStudy(
  notes: StudyArtifactNote[],
  nowMs: number = Date.now()
): StudyArtifactNote[] {
  return [...notes].sort((a, b) => {
    const aDue = isReadingLinkDue(a, nowMs);
    const bDue = isReadingLinkDue(b, nowMs);
    if (aDue !== bDue) return aDue ? -1 : 1;

    const aNextRaw = parseTimestampMs(a.nextReviewAt);
    const bNextRaw = parseTimestampMs(b.nextReviewAt);

    if (aDue && bDue) {
      // Intra-session "Again 10m" items cooling down rotate behind active due items
      const aIsAgain = a.srsLastRating === "again" && (a.srsIntervalDays ?? 0) === 0;
      const bIsAgain = b.srsLastRating === "again" && (b.srsIntervalDays ?? 0) === 0;
      const aAgainCooldown = aIsAgain && aNextRaw > nowMs;
      const bAgainCooldown = bIsAgain && bNextRaw > nowMs;
      if (aAgainCooldown !== bAgainCooldown) return aAgainCooldown ? 1 : -1;

      if (aAgainCooldown && bAgainCooldown && aNextRaw !== bNextRaw) {
        return aNextRaw - bNextRaw;
      }

      // Items with a saved "Left off" progress bookmark come first so you continue where you stopped
      const aInProgress = Boolean(a.readingProgressNote?.trim());
      const bInProgress = Boolean(b.readingProgressNote?.trim());
      if (aInProgress !== bInProgress) return aInProgress ? -1 : 1;

      // Overdue scheduled re-reads come before brand-new unread items (most overdue first)
      const aOverdue = aNextRaw > 0 && aNextRaw <= nowMs;
      const bOverdue = bNextRaw > 0 && bNextRaw <= nowMs;
      if (aOverdue !== bOverdue) return aOverdue ? -1 : 1;

      if (aOverdue && bOverdue && aNextRaw !== bNextRaw) {
        return aNextRaw - bNextRaw;
      }

      // Unread queued items: oldest added first (FIFO) so the first item queued stays at the top
      const aCreated = parseTimestampMs(a.createdAt);
      const bCreated = parseTimestampMs(b.createdAt);
      if (aCreated !== bCreated) return aCreated - bCreated;

      return a.id.localeCompare(b.id);
    }

    // Completed / scheduled for future: soonest upcoming review first
    if (aNextRaw !== bNextRaw) return aNextRaw - bNextRaw;

    const aCreated = parseTimestampMs(a.createdAt);
    const bCreated = parseTimestampMs(b.createdAt);
    if (aCreated !== bCreated) return aCreated - bCreated;

    return a.id.localeCompare(b.id);
  });
}

export function applySrsRatingToFlashcard(
  card: FlashcardItem,
  rating: SrsRating,
  nowMs: number = Date.now()
): FlashcardItem {
  const srs = computeNextSrsState(card, rating, "flashcard", nowMs);
  const nowIso = new Date(nowMs).toISOString();
  const nextMastered =
    rating === "again"
      ? false
      : rating === "easy" || srs.srsIntervalDays >= 4 || (card.mastered && rating !== "hard");

  return {
    ...card,
    mastered: nextMastered,
    lastReviewedAt: nowIso,
    nextReviewAt: srs.nextReviewAt,
    srsIntervalDays: srs.srsIntervalDays,
    srsEaseFactor: srs.srsEaseFactor,
    srsReps: srs.srsReps,
    srsLapses: srs.srsLapses,
    srsLastRating: srs.srsLastRating
  };
}

export function applySrsRatingToReadingLink(
  note: StudyArtifactNote,
  rating: SrsRating,
  nowMs: number = Date.now()
): StudyArtifactNote {
  const srs = computeNextSrsState(note, rating, "reading", nowMs);
  const nowIso = new Date(nowMs).toISOString();

  return {
    ...note,
    reviewCompleted: rating !== "again",
    lastStudiedAt: nowIso,
    studyCount: (note.studyCount || 0) + 1,
    nextReviewAt: srs.nextReviewAt,
    srsIntervalDays: srs.srsIntervalDays,
    srsEaseFactor: srs.srsEaseFactor,
    srsReps: srs.srsReps,
    srsLapses: srs.srsLapses,
    srsLastRating: srs.srsLastRating,
    updatedAt: nowIso
  };
}

export function updateReadingLinkProgressNote(
  note: StudyArtifactNote,
  progressNote: string,
  nowMs: number = Date.now()
): StudyArtifactNote {
  const trimmed = progressNote.trim();
  const nowIso = new Date(nowMs).toISOString();
  const {
    readingProgressNote: _prevProgressNote,
    readingProgressUpdatedAt: _prevProgressUpdatedAt,
    ...rest
  } = note;

  if (!trimmed) {
    return {
      ...rest,
      updatedAt: nowIso
    };
  }

  return {
    ...rest,
    readingProgressNote: trimmed,
    readingProgressUpdatedAt: nowIso,
    updatedAt: nowIso
  };
}

export function removeNoteFromReadingQueue(
  note: StudyArtifactNote,
  nowMs: number = Date.now()
): StudyArtifactNote {
  const nowIso = new Date(nowMs).toISOString();
  const {
    reviewCompleted: _prevReviewCompleted,
    nextReviewAt: _prevNextReviewAt,
    ...rest
  } = note;

  if (note.category === "url") {
    return {
      ...rest,
      isReadingAssignment: false,
      requiresLogin: false,
      linkSubtype: note.linkSubtype === "website_reading" ? "video_resource" : note.linkSubtype,
      updatedAt: nowIso
    };
  }

  return {
    ...rest,
    isReadingAssignment: false,
    updatedAt: nowIso
  };
}

