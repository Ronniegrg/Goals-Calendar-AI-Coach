import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  Check,
  ExternalLink,
  HelpCircle,
  Layers,
  Link2,
  Plus,
  Trash2,
  Undo2
} from "lucide-react";
import { SrsRating, StudyArtifactNote } from "../../types";
import {
  formatReadingDueBadge,
  previewSrsIntervals
} from "../../lib/spacedRepetition";

interface FocusAnkiReviewPanelProps {
  loginStudyLinks: StudyArtifactNote[];
  dueFlashcardsCount: number;
  onToggleLinkAssignment: (noteId: string) => void;
  onOpenReaderNote: (noteId: string) => void;
  onRateReadingLink: (noteId: string, rating: SrsRating) => void;
  onUndoRateNote?: (previousSnapshot: StudyArtifactNote) => void;
  onRemoveFromQueue?: (noteId: string) => void;
  onDeleteQueueNote?: (noteId: string) => void;
  onOpenHubFlashcards?: () => void;
  onOpenHubNotes?: () => void;
  /** Render inside a dark-only container vs auto light/dark theme */
  tone?: "auto" | "dark";
  /** Optional callback to mark the Review phase done and advance */
  onCompleteReviewPhase?: () => void;
  isLastStep?: boolean;
}

const BATCH_LIMIT_STORAGE_KEY = "anki_queue_batch_limit_v1";
type BatchLimitOption = 10 | 20 | "all";

function formatDisplayLinkTitle(title: string): string {
  const trimmed = title.trim();
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, "");
  }
  return title;
}

function getQueueDisplayTitle(note: StudyArtifactNote, isDue: boolean): string {
  if ((note.category === "definition" || note.category === "abbreviation") && isDue) {
    const isAbbr = note.category === "abbreviation";
    const defText = (note.definition || note.content || "").trim();
    const normalizedTitle = note.title.trim().toLowerCase();
    const normalizedTerm = (note.term || "").trim().toLowerCase();
    const titleRevealsTerm =
      !normalizedTitle ||
      (normalizedTerm.length > 0 &&
        (normalizedTitle === normalizedTerm || normalizedTitle.includes(normalizedTerm)));

    if (defText && titleRevealsTerm) {
      const compact = defText.replace(/\s+/g, " ");
      const preview = compact.length > 68 ? `${compact.slice(0, 68).trim()}...` : compact;
      return `${isAbbr ? "Abbreviation" : "Definition"}: ${preview}`;
    }
    if (titleRevealsTerm) {
      return isAbbr ? "Abbreviation Recall Card" : "Definition Recall Card";
    }
  }
  return formatDisplayLinkTitle(note.title);
}

function getQueueActionMeta(
  note: StudyArtifactNote,
  isDue: boolean
): {
  label: string;
  isQuestionIcon: boolean;
} {
  switch (note.category) {
    case "reading_passage":
      return { label: isDue ? "Read Passage" : "Re-read", isQuestionIcon: false };
    case "qa":
    case "fill_in_blank":
    case "multiple_choice":
    case "multiple_select":
    case "true_false":
      return { label: isDue ? "Answer Question" : "Practice Again", isQuestionIcon: true };
    case "definition":
      return { label: isDue ? "Recall Term" : "Practice Again", isQuestionIcon: true };
    case "abbreviation":
      return { label: isDue ? "Recall Abbr." : "Practice Again", isQuestionIcon: true };
    case "table":
      return { label: isDue ? "Quiz Table" : "Review Table", isQuestionIcon: false };
    default:
      return { label: isDue ? "Review Note" : "Review Again", isQuestionIcon: false };
  }
}

function isReadingDueCheck(note: StudyArtifactNote): boolean {
  return formatReadingDueBadge(note).isDue;
}

export const FocusAnkiReviewPanel: React.FC<FocusAnkiReviewPanelProps> = ({
  loginStudyLinks,
  dueFlashcardsCount,
  onToggleLinkAssignment,
  onOpenReaderNote,
  onRateReadingLink,
  onUndoRateNote,
  onRemoveFromQueue,
  onDeleteQueueNote,
  onOpenHubFlashcards,
  onOpenHubNotes,
  tone = "auto",
  onCompleteReviewPhase,
  isLastStep = false
}) => {
  const isDark = tone === "dark";
  const [queueFilter, setQueueFilter] = useState<"all" | "due">("all");
  const [batchLimit, setBatchLimit] = useState<BatchLimitOption>(() => {
    try {
      const saved = localStorage.getItem(BATCH_LIMIT_STORAGE_KEY);
      if (saved === "10") return 10;
      if (saved === "20") return 20;
      if (saved === "all") return "all";
    } catch {
      // ignore
    }
    return "all";
  });
  const [expandedRatedIds, setExpandedRatedIds] = useState<Record<string, boolean>>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [lastRatedUndo, setLastRatedUndo] = useState<{
    snapshot: StudyArtifactNote;
    rating: SrsRating;
  } | null>(null);

  const handleChangeBatchLimit = (next: BatchLimitOption) => {
    setBatchLimit(next);
    try {
      localStorage.setItem(BATCH_LIMIT_STORAGE_KEY, String(next));
    } catch {
      // ignore
    }
  };

  const { pendingLinksCount, reviewedLinksCount, firstDueId } = useMemo(() => {
    let pending = 0;
    let firstDue: string | null = null;
    for (const item of loginStudyLinks) {
      if (isReadingDueCheck(item)) {
        pending += 1;
        if (!firstDue) firstDue = item.id;
      }
    }
    return {
      pendingLinksCount: pending,
      reviewedLinksCount: loginStudyLinks.length - pending,
      firstDueId: firstDue
    };
  }, [loginStudyLinks]);

  const effectiveFilter =
    queueFilter === "due" && (pendingLinksCount === 0 || reviewedLinksCount === 0)
      ? "all"
      : queueFilter;

  const filteredLinks = useMemo(() => {
    if (effectiveFilter === "due") {
      return loginStudyLinks.filter(item => isReadingDueCheck(item));
    }
    return loginStudyLinks;
  }, [loginStudyLinks, effectiveFilter]);

  const visibleLinks = useMemo(() => {
    if (batchLimit === "all") return filteredLinks;
    return filteredLinks.slice(0, batchLimit);
  }, [filteredLinks, batchLimit]);

  const handleRateWithUndo = useCallback(
    (noteId: string, rating: SrsRating) => {
      const prev = loginStudyLinks.find((n) => n.id === noteId);
      if (prev && onUndoRateNote) {
        setLastRatedUndo({ snapshot: { ...prev }, rating });
      }
      onRateReadingLink(noteId, rating);
    },
    [loginStudyLinks, onRateReadingLink, onUndoRateNote]
  );

  const handleUndoLast = useCallback(() => {
    if (!lastRatedUndo || !onUndoRateNote) return;
    onUndoRateNote(lastRatedUndo.snapshot);
    setLastRatedUndo(null);
  }, [lastRatedUndo, onUndoRateNote]);

  // Keyboard shortcuts: Space opens active/first-due card, 1-4 rates Again/Hard/Good/Easy
  useEffect(() => {
    if (!firstDueId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      const key = e.key;
      if (key === "1") {
        e.preventDefault();
        handleRateWithUndo(firstDueId, "again");
      } else if (key === "2") {
        e.preventDefault();
        handleRateWithUndo(firstDueId, "hard");
      } else if (key === "3") {
        e.preventDefault();
        handleRateWithUndo(firstDueId, "good");
      } else if (key === "4") {
        e.preventDefault();
        handleRateWithUndo(firstDueId, "easy");
      } else if (key === " ") {
        const activeNote = loginStudyLinks.find((n) => n.id === firstDueId);
        if (activeNote && (activeNote.category !== "url" || !activeNote.url)) {
          e.preventDefault();
          onOpenReaderNote(firstDueId);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [firstDueId, handleRateWithUndo, loginStudyLinks, onOpenReaderNote]);

  const reviewedPct =
    loginStudyLinks.length > 0
      ? Math.round((reviewedLinksCount / loginStudyLinks.length) * 100)
      : 0;

  return (
    <div className="space-y-2.5">
      {dueFlashcardsCount > 0 && onOpenHubFlashcards && (
        <div
          className={`px-3 py-2 rounded-xl border flex items-center justify-between gap-3 ${
            isDark
              ? "bg-emerald-950/35 border-emerald-500/35 text-emerald-100"
              : "bg-emerald-50/85 border-emerald-200/90 text-emerald-950 dark:bg-emerald-950/30 dark:border-emerald-500/30 dark:text-emerald-100"
          }`}
        >
          <div className="flex items-center gap-2 min-w-0 text-xs">
            <Layers
              className={`w-3.5 h-3.5 shrink-0 ${
                isDark ? "text-emerald-300" : "text-emerald-700 dark:text-emerald-400"
              }`}
            />
            <span className="truncate font-medium tabular-nums">
              {dueFlashcardsCount} active recall {dueFlashcardsCount === 1 ? "flashcard" : "flashcards"} due
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenHubFlashcards}
            className="keep-white px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 !text-white text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
          >
            Review Cards ↗
          </button>
        </div>
      )}

      {loginStudyLinks.length > 0 ? (
        <div className="space-y-2">
          {/* Progress, Batch Limit, Undo & Queue Filter Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
            <div className="flex items-center gap-2 min-w-0">
              <div
                className={`w-16 h-1.5 rounded-full overflow-hidden shrink-0 ${
                  isDark ? "bg-white/10" : "bg-slate-200 dark:bg-white/10"
                }`}
                aria-hidden="true"
              >
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                  style={{ width: `${reviewedPct}%` }}
                />
              </div>
              <span
                className={`text-[11px] font-medium tabular-nums truncate ${
                  pendingLinksCount === 0
                    ? isDark
                      ? "text-emerald-300"
                      : "text-emerald-700 dark:text-emerald-400"
                    : isDark
                    ? "text-slate-300"
                    : "text-slate-600 dark:text-slate-300"
                }`}
              >
                {pendingLinksCount === 0
                  ? `All ${loginStudyLinks.length} items caught up`
                  : `${reviewedLinksCount}/${loginStudyLinks.length} reviewed`}
              </span>
              {batchLimit !== "all" && filteredLinks.length > batchLimit && (
                <span className="text-[10.5px] text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                  (showing {visibleLinks.length}/{filteredLinks.length})
                </span>
              )}
              {lastRatedUndo && onUndoRateNote && (
                <button
                  type="button"
                  onClick={handleUndoLast}
                  title={`Undo "${lastRatedUndo.rating}" rating on "${lastRatedUndo.snapshot.title}"`}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10.5px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                    isDark
                      ? "bg-amber-500/15 hover:bg-amber-500/25 border-amber-400/35 text-amber-200"
                      : "bg-amber-50 hover:bg-amber-100 border-amber-300 text-amber-800 dark:bg-amber-500/15 dark:hover:bg-amber-500/25 dark:border-amber-400/35 dark:text-amber-200"
                  }`}
                >
                  <Undo2 className="w-3 h-3" />
                  <span>Undo</span>
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              {firstDueId && (
                <span className="hidden sm:inline text-[10px] font-mono text-slate-400 dark:text-slate-500 whitespace-nowrap">
                  1–4 rate · Space open
                </span>
              )}
              {filteredLinks.length > 10 && (
                <div
                  className={`inline-flex items-center rounded-lg border p-0.5 shrink-0 ${
                    isDark
                      ? "bg-white/[0.04] border-white/12"
                      : "bg-slate-100/80 border-slate-200 dark:bg-white/[0.04] dark:border-white/10"
                  }`}
                  role="group"
                  aria-label="Queue batch size"
                >
                  <span className="px-1.5 text-[10px] text-slate-400 dark:text-slate-500 hidden sm:inline">
                    Batch:
                  </span>
                  {([10, 20, "all"] as BatchLimitOption[]).map((opt) => (
                    <button
                      key={String(opt)}
                      type="button"
                      onClick={() => handleChangeBatchLimit(opt)}
                      className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold whitespace-nowrap cursor-pointer transition-colors tabular-nums ${
                        batchLimit === opt
                          ? isDark
                            ? "bg-cyan-500/25 text-cyan-200"
                            : "bg-white text-slate-900 shadow-2xs dark:bg-cyan-500/25 dark:text-cyan-200"
                          : isDark
                          ? "text-slate-400 hover:text-slate-200"
                          : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                      }`}
                    >
                      {opt === "all" ? "All" : opt}
                    </button>
                  ))}
                </div>
              )}

              {reviewedLinksCount > 0 && pendingLinksCount > 0 && (
                <div
                  className={`inline-flex items-center rounded-lg border p-0.5 shrink-0 ${
                    isDark
                      ? "bg-white/[0.04] border-white/12"
                      : "bg-slate-100/80 border-slate-200 dark:bg-white/[0.04] dark:border-white/10"
                  }`}
                  role="tablist"
                  aria-label="Filter reading queue"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={effectiveFilter === "all"}
                    onClick={() => setQueueFilter("all")}
                    className={`px-2 py-0.5 rounded-md text-[10.5px] font-medium whitespace-nowrap cursor-pointer transition-colors tabular-nums ${
                      effectiveFilter === "all"
                        ? isDark
                          ? "bg-white/15 text-white"
                          : "bg-white text-slate-900 shadow-2xs dark:bg-white/15 dark:text-white"
                        : isDark
                        ? "text-slate-400 hover:text-slate-200"
                        : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                    }`}
                  >
                    All ({loginStudyLinks.length})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={effectiveFilter === "due"}
                    onClick={() => setQueueFilter("due")}
                    className={`px-2 py-0.5 rounded-md text-[10.5px] font-medium whitespace-nowrap cursor-pointer transition-colors tabular-nums ${
                      effectiveFilter === "due"
                        ? isDark
                          ? "bg-white/15 text-white"
                          : "bg-white text-slate-900 shadow-2xs dark:bg-white/15 dark:text-white"
                        : isDark
                        ? "text-slate-400 hover:text-slate-200"
                        : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                    }`}
                  >
                    Due ({pendingLinksCount})
                  </button>
                </div>
              )}
            </div>
          </div>

          <div
            className={`rounded-xl border divide-y overflow-hidden max-h-[340px] overflow-y-auto custom-scrollbar ${
              isDark
                ? "bg-slate-950/55 border-white/12 divide-white/10"
                : "bg-white border-slate-200/90 divide-slate-100 dark:bg-slate-900/50 dark:border-white/10 dark:divide-white/10"
            }`}
          >
            {visibleLinks.map(linkNote => {
              const dueBadge = formatReadingDueBadge(linkNote);
              const previews = previewSrsIntervals(linkNote, "reading");
              const displayTitle = getQueueDisplayTitle(linkNote, dueBadge.isDue);
              const actionMeta = getQueueActionMeta(linkNote, dueBadge.isDue);
              const isUpNext = dueBadge.isDue && linkNote.id === firstDueId;
              const isRatedExpanded = dueBadge.isDue || Boolean(expandedRatedIds[linkNote.id]);

              return (
                <div
                  key={linkNote.id}
                  className={`px-3 py-2.5 space-y-2 transition-colors ${
                    !dueBadge.isDue
                      ? isDark
                        ? "bg-emerald-950/20 hover:bg-emerald-950/30"
                        : "bg-emerald-50/35 hover:bg-emerald-50/60 dark:bg-emerald-950/15 dark:hover:bg-emerald-950/25"
                      : isUpNext
                      ? isDark
                        ? "bg-cyan-500/[0.08] hover:bg-cyan-500/[0.12]"
                        : "bg-cyan-50/65 hover:bg-cyan-50/90 dark:bg-cyan-500/[0.08] dark:hover:bg-cyan-500/[0.12]"
                      : isDark
                      ? "hover:bg-white/[0.03]"
                      : "hover:bg-slate-50/80 dark:hover:bg-white/[0.03]"
                  }`}
                >
                  {/* Row 1: Checkbox + Title + Unboxed Status + Action */}
                  <div className="flex items-center justify-between gap-2.5">
                    <button
                      type="button"
                      onClick={() => onToggleLinkAssignment(linkNote.id)}
                      className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500/70 rounded"
                      title={`${displayTitle} — ${!dueBadge.isDue ? "Click to queue for review now" : "Mark reviewed (Good)"}`}
                    >
                      <span
                        className={`w-4 h-4 rounded-[5px] flex items-center justify-center shrink-0 border transition-colors ${
                          !dueBadge.isDue
                            ? "keep-white bg-emerald-600 border-emerald-600 text-white !text-white dark:bg-emerald-500 dark:border-emerald-500"
                            : isUpNext
                            ? "border-cyan-600 dark:border-cyan-400 group-hover:bg-cyan-500/15"
                            : isDark
                            ? "border-slate-500 group-hover:border-cyan-400"
                            : "border-slate-300 group-hover:border-cyan-600 dark:border-slate-500 dark:group-hover:border-cyan-400"
                        }`}
                      >
                        {!dueBadge.isDue && <Check className="w-3 h-3" />}
                      </span>

                      <div className="flex items-baseline gap-1.5 min-w-0 flex-1">
                        <span
                          className={`text-[12.5px] font-medium truncate ${
                            !dueBadge.isDue
                              ? "line-through text-slate-400 dark:text-slate-500"
                              : isDark
                              ? "text-slate-100"
                              : "text-slate-900 dark:text-slate-100"
                          }`}
                        >
                          {displayTitle}
                        </span>
                        {isUpNext && (
                          <>
                            <span
                              className={isDark ? "text-slate-600 shrink-0" : "text-slate-300 dark:text-slate-600 shrink-0"}
                              aria-hidden="true"
                            >
                              ·
                            </span>
                            <span
                              className={`text-[11px] font-semibold whitespace-nowrap shrink-0 ${
                                isDark ? "text-cyan-300" : "text-cyan-700 dark:text-cyan-300"
                              }`}
                            >
                              Up next
                            </span>
                          </>
                        )}
                        <span
                          className={isDark ? "text-slate-600 shrink-0" : "text-slate-300 dark:text-slate-600 shrink-0"}
                          aria-hidden="true"
                        >
                          ·
                        </span>
                        <span
                          className={`text-[11px] font-medium whitespace-nowrap shrink-0 tabular-nums ${
                            !dueBadge.isDue
                              ? isDark
                                ? "text-emerald-300"
                                : "text-emerald-700 dark:text-emerald-400"
                              : isDark
                              ? "text-amber-300"
                              : "text-amber-700 dark:text-amber-300"
                          }`}
                        >
                          {dueBadge.label}
                        </span>
                      </div>
                    </button>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {!dueBadge.isDue && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedRatedIds(prev => ({
                              ...prev,
                              [linkNote.id]: !prev[linkNote.id]
                            }))
                          }
                          className={`px-2 py-1 rounded-md text-[10.5px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                            isDark
                              ? "text-slate-400 hover:text-slate-200 hover:bg-white/10"
                              : "text-slate-500 hover:text-slate-800 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-200 dark:hover:bg-white/10"
                          }`}
                          title={isRatedExpanded ? "Hide SRS rating controls" : "Change SRS interval or bookmark spot"}
                        >
                          {isRatedExpanded ? "Less" : "Rate"}
                        </button>
                      )}

                      {linkNote.category !== "url" || !linkNote.url ? (
                        <button
                          type="button"
                          onClick={() => onOpenReaderNote(linkNote.id)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500/70 ${
                            isUpNext
                              ? "keep-white bg-cyan-600 hover:bg-cyan-700 dark:hover:bg-cyan-500 text-white !text-white font-semibold"
                              : dueBadge.isDue
                              ? isDark
                                ? "bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-400/35 text-cyan-200 font-semibold"
                                : "bg-cyan-50/70 hover:bg-cyan-100 border border-cyan-600/30 text-cyan-800 dark:bg-cyan-500/10 dark:hover:bg-cyan-500/20 dark:border-cyan-400/35 dark:text-cyan-200 font-semibold"
                              : isDark
                              ? "bg-white/5 hover:bg-white/10 border border-white/15 text-slate-200 font-medium"
                              : "bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 dark:bg-white/5 dark:hover:bg-white/10 dark:border-white/12 dark:text-slate-200 font-medium"
                          }`}
                        >
                          {actionMeta.isQuestionIcon ? (
                            <HelpCircle className="w-3 h-3 shrink-0" />
                          ) : (
                            <BookOpen className="w-3 h-3 shrink-0" />
                          )}
                          <span>{actionMeta.label}</span>
                        </button>
                      ) : (
                        <a
                          href={linkNote.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500/70 ${
                            isUpNext
                              ? "keep-white bg-cyan-600 hover:bg-cyan-700 dark:hover:bg-cyan-500 text-white !text-white font-semibold"
                              : dueBadge.isDue
                              ? isDark
                                ? "bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-400/35 text-cyan-200 font-semibold"
                                : "bg-cyan-50/70 hover:bg-cyan-100 border border-cyan-600/30 text-cyan-800 dark:bg-cyan-500/10 dark:hover:bg-cyan-500/20 dark:border-cyan-400/35 dark:text-cyan-200 font-semibold"
                              : isDark
                              ? "bg-white/5 hover:bg-white/10 border border-white/15 text-slate-200 font-medium"
                              : "bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 dark:bg-white/5 dark:hover:bg-white/10 dark:border-white/12 dark:text-slate-200 font-medium"
                          }`}
                        >
                          <span>{!dueBadge.isDue ? "Review" : linkNote.linkSubtype === "website_reading" ? "Go read" : "Go study"}</span>
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                      )}

                      {(onRemoveFromQueue || onDeleteQueueNote) && (
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmDeleteId(prev => (prev === linkNote.id ? null : linkNote.id))
                          }
                          aria-label={`Remove or delete ${displayTitle}`}
                          title="Remove from queue or delete card"
                          className={`p-1 rounded-md transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/70 ${
                            confirmDeleteId === linkNote.id
                              ? isDark
                                ? "bg-rose-500/20 text-rose-300"
                                : "bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300"
                              : isDark
                              ? "text-slate-400 hover:text-rose-300 hover:bg-rose-500/15"
                              : "text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:text-slate-400 dark:hover:text-rose-300 dark:hover:bg-rose-500/15"
                          }`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {confirmDeleteId === linkNote.id && (onRemoveFromQueue || onDeleteQueueNote) && (
                    <div
                      className={`ml-6 px-2.5 py-2 rounded-lg border flex flex-wrap items-center justify-between gap-2 text-[11px] ${
                        isDark
                          ? "bg-rose-950/35 border-rose-500/35 text-rose-100"
                          : "bg-rose-50 border-rose-200 text-rose-900 dark:bg-rose-950/35 dark:border-rose-500/35 dark:text-rose-100"
                      }`}
                    >
                      <span className="font-medium">Remove this card?</span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {onRemoveFromQueue && (
                          <button
                            type="button"
                            onClick={() => {
                              onRemoveFromQueue(linkNote.id);
                              setConfirmDeleteId(null);
                            }}
                            className={`px-2 py-1 rounded-md border font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                              isDark
                                ? "bg-white/10 hover:bg-white/15 border-white/20 text-white"
                                : "bg-white hover:bg-slate-100 border-slate-300 text-slate-800 dark:bg-white/10 dark:hover:bg-white/15 dark:border-white/20 dark:text-white"
                            }`}
                            title="Takes it out of the queue but keeps the note saved in your Hub"
                          >
                            Remove from Queue
                          </button>
                        )}
                        {onDeleteQueueNote && (
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteQueueNote(linkNote.id);
                              setConfirmDeleteId(null);
                            }}
                            className="keep-white px-2 py-1 rounded-md bg-rose-600 hover:bg-rose-500 !text-white font-semibold whitespace-nowrap cursor-pointer transition-colors"
                            title="Permanently deletes this note from your Hub"
                          >
                            Delete Permanently
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className={`px-2 py-1 rounded-md font-medium whitespace-nowrap cursor-pointer transition-colors ${
                            isDark
                              ? "text-slate-300 hover:text-white hover:bg-white/10"
                              : "text-slate-600 hover:text-slate-900 hover:bg-rose-100/70 dark:text-slate-300 dark:hover:text-white dark:hover:bg-white/10"
                          }`}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Row 2: Unified Segmented SRS Recall Bar */}
                  {isRatedExpanded && (
                    <div className="flex flex-wrap items-center gap-2 pl-6">
                      <div
                        className={`inline-flex items-center rounded-lg border overflow-hidden divide-x ${
                          isDark
                            ? "border-white/12 bg-white/[0.03] divide-white/12"
                            : "border-slate-200 bg-slate-50/70 divide-slate-200 dark:border-white/10 dark:bg-white/[0.03] dark:divide-white/10"
                        }`}
                        role="group"
                        aria-label={`Rate recall for ${displayTitle}`}
                      >
                        {(
                          [
                            {
                              key: "again",
                              label: "Again",
                              cls: isDark
                                ? "text-rose-300 hover:bg-rose-500/20 hover:text-rose-200"
                                : "text-rose-700 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-500/20"
                            },
                            {
                              key: "hard",
                              label: "Hard",
                              cls: isDark
                                ? "text-amber-300 hover:bg-amber-500/20 hover:text-amber-200"
                                : "text-amber-800 hover:bg-amber-50 dark:text-amber-300 dark:hover:bg-amber-500/20"
                            },
                            {
                              key: "good",
                              label: "Good",
                              cls: isDark
                                ? "text-emerald-300 hover:bg-emerald-500/20 hover:text-emerald-200"
                                : "text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-500/20"
                            },
                            {
                              key: "easy",
                              label: "Easy",
                              cls: isDark
                                ? "text-cyan-300 hover:bg-cyan-500/20 hover:text-cyan-200"
                                : "text-cyan-700 hover:bg-cyan-50 dark:text-cyan-300 dark:hover:bg-cyan-500/20"
                            }
                          ] as const
                        ).map(btn => (
                          <button
                            key={btn.key}
                            type="button"
                            onClick={() => handleRateWithUndo(linkNote.id, btn.key)}
                            className={`px-2 py-1 text-[10px] font-medium inline-flex items-center gap-1 whitespace-nowrap cursor-pointer transition-colors ${btn.cls}`}
                          >
                            <span>{btn.label}</span>
                            <span className="opacity-70 font-mono text-[9.5px] tabular-nums">{previews[btn.key]}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        dueFlashcardsCount === 0 && (
          <div
            className={`p-3 rounded-xl border text-center space-y-2 ${
              isDark
                ? "bg-slate-900/60 border-white/12 text-slate-300"
                : "bg-slate-50/70 border-slate-200 text-slate-600 dark:bg-slate-900/60 dark:border-white/10 dark:text-slate-300"
            }`}
          >
            <div className="flex items-center justify-center gap-1.5 text-xs font-medium">
              <Link2 className="w-3.5 h-3.5 text-cyan-500 dark:text-cyan-400" />
              <span>No Anki study notes, links, or flashcards queued yet for this goal.</span>
            </div>
            {onOpenHubNotes && (
              <button
                type="button"
                onClick={onOpenHubNotes}
                className="keep-white px-2.5 py-1 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white !text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
              >
                <Plus className="w-3 h-3" />
                <span>Add Note, Link, or Flashcard in Hub</span>
              </button>
            )}
          </div>
        )
      )}

      {onCompleteReviewPhase && (
        <div
          className={`flex items-center justify-between gap-2 pt-2 border-t ${
            isDark ? "border-white/12" : "border-slate-200 dark:border-white/10"
          }`}
        >
          <span className={`text-[11px] tabular-nums ${isDark ? "text-slate-300" : "text-slate-500 dark:text-slate-400"}`}>
            {pendingLinksCount > 0 || dueFlashcardsCount > 0
              ? `${pendingLinksCount} ${pendingLinksCount === 1 ? "item" : "items"} · ${dueFlashcardsCount} ${dueFlashcardsCount === 1 ? "flashcard" : "flashcards"} due`
              : "All queued items reviewed"}
          </span>
          <button
            type="button"
            onClick={onCompleteReviewPhase}
            className="keep-white px-3 py-1 rounded-lg bg-cyan-600 hover:bg-cyan-500 !text-white text-[11px] font-semibold whitespace-nowrap cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500"
          >
            {isLastStep ? "Finish Session ✓" : "Done Reviewing & Next Phase →"}
          </button>
        </div>
      )}
    </div>
  );
};
