import React from "react";
import {
  BookOpen,
  Check,
  ExternalLink,
  Layers,
  Link2,
  Plus
} from "lucide-react";
import { SrsRating, StudyArtifactNote } from "../../types";
import {
  formatReadingDueBadge,
  previewSrsIntervals
} from "../../lib/spacedRepetition";
import {
  ReadingProgressNoteBar,
  ReadingProgressTriggerButton
} from "../ReadingProgressNoteBar";

interface FocusAnkiReviewPanelProps {
  loginStudyLinks: StudyArtifactNote[];
  dueFlashcardsCount: number;
  editingProgressNoteId: string | null;
  setEditingProgressNoteId: (id: string | null) => void;
  onToggleLinkAssignment: (noteId: string) => void;
  onOpenReaderNote: (noteId: string) => void;
  onRateReadingLink: (noteId: string, rating: SrsRating) => void;
  onSaveReadingProgress: (noteId: string, progressText: string) => void;
  onOpenHubFlashcards?: () => void;
  onOpenHubNotes?: () => void;
  /** Render inside a dark-only container (like the Active Phase card) vs auto light/dark theme */
  tone?: "auto" | "dark";
  /** Optional callback to mark the Review phase done and advance when inside Active Phase */
  onCompleteReviewPhase?: () => void;
  isLastStep?: boolean;
}

function formatDisplayLinkTitle(title: string): string {
  const trimmed = title.trim();
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, "");
  }
  return title;
}

export const FocusAnkiReviewPanel: React.FC<FocusAnkiReviewPanelProps> = ({
  loginStudyLinks,
  dueFlashcardsCount,
  editingProgressNoteId,
  setEditingProgressNoteId,
  onToggleLinkAssignment,
  onOpenReaderNote,
  onRateReadingLink,
  onSaveReadingProgress,
  onOpenHubFlashcards,
  onOpenHubNotes,
  tone = "auto",
  onCompleteReviewPhase,
  isLastStep = false
}) => {
  const isDark = tone === "dark";
  const pendingLinksCount = loginStudyLinks.filter(l => isReadingDueCheck(l)).length;

  return (
    <div className="space-y-2.5">
      {dueFlashcardsCount > 0 && onOpenHubFlashcards && (
        <div
          className={`px-3 py-2 rounded-xl border flex items-center justify-between gap-2 ${
            isDark
              ? "bg-emerald-950/35 border-emerald-500/35 text-emerald-100"
              : "bg-emerald-50 border-emerald-200 text-emerald-950 dark:bg-emerald-950/30 dark:border-emerald-500/30 dark:text-emerald-100"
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
            className="keep-white px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 !text-white text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            Review Flashcards ↗
          </button>
        </div>
      )}

      {loginStudyLinks.length > 0 ? (
        <div
          className={`rounded-xl border divide-y overflow-hidden ${
            isDark
              ? "bg-slate-950/55 border-white/12 divide-white/10"
              : "bg-white border-slate-200/90 divide-slate-100 dark:bg-slate-900/50 dark:border-white/10 dark:divide-white/10"
          }`}
        >
          {loginStudyLinks.map((linkNote, index) => {
            const dueBadge = formatReadingDueBadge(linkNote);
            const previews = previewSrsIntervals(linkNote, "reading");
            const displayTitle = formatDisplayLinkTitle(linkNote.title);
            const isUpNext = index === 0 && dueBadge.isDue;
            return (
              <div
                key={linkNote.id}
                className={`px-3 py-2.5 space-y-2 transition-colors ${
                  !dueBadge.isDue
                    ? isDark
                      ? "bg-emerald-950/20"
                      : "bg-emerald-50/40 dark:bg-emerald-950/15"
                    : isUpNext
                    ? isDark
                      ? "bg-cyan-500/[0.08] hover:bg-cyan-500/[0.12]"
                      : "bg-cyan-50/55 hover:bg-cyan-50/85 dark:bg-cyan-500/[0.08] dark:hover:bg-cyan-500/[0.12]"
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
                    className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer group"
                    title={`${linkNote.title} — ${!dueBadge.isDue ? "Click to queue for reading now" : "Mark read (Good)"}`}
                  >
                    <span
                      className={`w-4 h-4 rounded-[5px] flex items-center justify-center shrink-0 border transition-colors ${
                        !dueBadge.isDue
                          ? "keep-white bg-emerald-600 border-emerald-600 text-white !text-white dark:bg-emerald-500 dark:border-emerald-500"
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

                  {linkNote.category === "reading_passage" ? (
                    <button
                      type="button"
                      onClick={() => onOpenReaderNote(linkNote.id)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                        !dueBadge.isDue
                          ? isDark
                            ? "bg-white/5 hover:bg-white/10 border border-white/15 text-slate-200 font-medium"
                            : "bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 dark:bg-white/5 dark:hover:bg-white/10 dark:border-white/12 dark:text-slate-200 font-medium"
                          : "keep-white bg-cyan-600 hover:bg-cyan-700 dark:hover:bg-cyan-500 text-white !text-white font-semibold"
                      }`}
                    >
                      <BookOpen className="w-3 h-3 shrink-0" />
                      <span>{!dueBadge.isDue ? "Re-read" : "Read Passage"}</span>
                    </button>
                  ) : (
                    <a
                      href={linkNote.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] whitespace-nowrap shrink-0 transition-colors ${
                        !dueBadge.isDue
                          ? isDark
                            ? "bg-white/5 hover:bg-white/10 border border-white/15 text-slate-200 font-medium"
                            : "bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 dark:bg-white/5 dark:hover:bg-white/10 dark:border-white/12 dark:text-slate-200 font-medium"
                          : "keep-white bg-cyan-600 hover:bg-cyan-700 dark:hover:bg-cyan-500 text-white !text-white font-semibold"
                      }`}
                    >
                      <span>{!dueBadge.isDue ? "Review" : linkNote.linkSubtype === "website_reading" ? "Go read" : "Go study"}</span>
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                  )}
                </div>

                {/* Row 2: Optional Bookmark Where Left Off */}
                {(linkNote.readingProgressNote || editingProgressNoteId === linkNote.id) && (
                  <ReadingProgressNoteBar
                    noteId={linkNote.id}
                    progressNote={linkNote.readingProgressNote}
                    updatedAt={linkNote.readingProgressUpdatedAt}
                    itemTitle={linkNote.title}
                    onSaveProgress={onSaveReadingProgress}
                    isEditing={editingProgressNoteId === linkNote.id}
                    onStartEdit={() => setEditingProgressNoteId(linkNote.id)}
                    onCloseEdit={() => setEditingProgressNoteId(null)}
                    tone={tone}
                    className="ml-6"
                  />
                )}

                {/* Row 3: Unified Segmented SRS Recall Bar + Quiet Bookmark Trigger */}
                <div className="flex flex-wrap items-center justify-between gap-2 pl-6">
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
                        onClick={() => onRateReadingLink(linkNote.id, btn.key)}
                        className={`px-2 py-1 text-[10px] font-medium inline-flex items-center gap-1 whitespace-nowrap cursor-pointer transition-colors ${btn.cls}`}
                      >
                        <span>{btn.label}</span>
                        <span className="opacity-70 font-mono text-[9.5px] tabular-nums">{previews[btn.key]}</span>
                      </button>
                    ))}
                  </div>

                  {!linkNote.readingProgressNote && editingProgressNoteId !== linkNote.id && (
                    <ReadingProgressTriggerButton
                      hasNote={false}
                      onClick={() => setEditingProgressNoteId(linkNote.id)}
                      tone={tone}
                    />
                  )}
                </div>
              </div>
            );
          })}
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
              <span>No Anki reading links or flashcards queued yet for this goal.</span>
            </div>
            {onOpenHubNotes && (
              <button
                type="button"
                onClick={onOpenHubNotes}
                className="keep-white px-2.5 py-1 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white !text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
              >
                <Plus className="w-3 h-3" />
                <span>Add Reading Link or Flashcard in Hub</span>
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
              ? `${pendingLinksCount} ${pendingLinksCount === 1 ? "reading" : "readings"} · ${dueFlashcardsCount} ${dueFlashcardsCount === 1 ? "flashcard" : "flashcards"} due`
              : "All queued items reviewed"}
          </span>
          <button
            type="button"
            onClick={onCompleteReviewPhase}
            className="keep-white px-3 py-1 rounded-lg bg-cyan-600 hover:bg-cyan-500 !text-white text-[11px] font-semibold whitespace-nowrap cursor-pointer transition-colors"
          >
            {isLastStep ? "Finish Session ✓" : "Done Reviewing & Next Phase →"}
          </button>
        </div>
      )}
    </div>
  );
};

function isReadingDueCheck(note: StudyArtifactNote): boolean {
  return formatReadingDueBadge(note).isDue;
}
