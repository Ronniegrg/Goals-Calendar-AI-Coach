import React, { useState } from "react";
import {
  BookOpen,
  Check,
  CheckCircle2,
  ExternalLink,
  Layers,
  Link2,
  Plus,
  RotateCw,
  Trash2,
  X
} from "lucide-react";
import { FlashcardItem, SrsRating, StudyArtifactNote } from "../../types";
import {
  formatFlashcardDueBadge,
  formatReadingDueBadge,
  previewSrsIntervals
} from "../../lib/spacedRepetition";
import {
  ReadingProgressNoteBar,
  ReadingProgressTriggerButton
} from "../ReadingProgressNoteBar";

interface HubFlashcardsTabProps {
  loginStudyLinks: StudyArtifactNote[];
  dueReadingLinksCount: number;
  onResetAllLinkAssignments: () => void;
  onToggleLinkAssignment: (noteId: string) => void;
  onOpenReaderNote: (noteId: string) => void;
  onRateReadingLink: (noteId: string, rating: SrsRating) => void;
  onRemoveFromQueue?: (noteId: string) => void;
  onDeleteQueueNote?: (noteId: string) => void;
  onSaveReadingProgress?: (noteId: string, progressText: string) => void;
  isAddingFlashcard: boolean;
  setIsAddingFlashcard: (val: boolean) => void;
  newCardFront: string;
  setNewCardFront: (val: string) => void;
  newCardBack: string;
  setNewCardBack: (val: string) => void;
  onAddFlashcard: (e: React.FormEvent) => void;
  totalFlashcards: number;
  masteredFlashcards: number;
  dueFlashcardsCount: number;
  flashcardQueueMode: "due" | "all";
  setFlashcardQueueMode: (mode: "due" | "all") => void;
  setCurrentFlashcardIndex: React.Dispatch<React.SetStateAction<number>>;
  isCardFlipped: boolean;
  setIsCardFlipped: React.Dispatch<React.SetStateAction<boolean>>;
  onResetAllFlashcardsDue: () => void;
  displayedFlashcards: FlashcardItem[];
  safeFlashcardIndex: number;
  activeFlashcard: FlashcardItem | null;
  onRateFlashcard: (cardId: string, rating: SrsRating) => void;
  onDeleteFlashcard: (cardId: string) => void;
  onToggleCardMastery: (cardId: string) => void;
}

export const HubFlashcardsTab: React.FC<HubFlashcardsTabProps> = ({
  loginStudyLinks,
  dueReadingLinksCount,
  onResetAllLinkAssignments,
  onToggleLinkAssignment,
  onOpenReaderNote,
  onRateReadingLink,
  onRemoveFromQueue,
  onDeleteQueueNote,
  onSaveReadingProgress,
  isAddingFlashcard,
  setIsAddingFlashcard,
  newCardFront,
  setNewCardFront,
  newCardBack,
  setNewCardBack,
  onAddFlashcard,
  totalFlashcards,
  masteredFlashcards,
  dueFlashcardsCount,
  flashcardQueueMode,
  setFlashcardQueueMode,
  setCurrentFlashcardIndex,
  isCardFlipped,
  setIsCardFlipped,
  onResetAllFlashcardsDue,
  displayedFlashcards,
  safeFlashcardIndex,
  activeFlashcard,
  onRateFlashcard,
  onDeleteFlashcard,
  onToggleCardMastery
}) => {
  const [editingReadingProgressId, setEditingReadingProgressId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      {loginStudyLinks.length > 0 && (() => {
        const pendingReviewCount = dueReadingLinksCount;
        return (
          <div className="p-4 rounded-xl bg-cyan-50 border border-cyan-200 dark:bg-cyan-950/30 dark:border-cyan-600/35 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2">
                <Link2 className="w-4 h-4 text-cyan-600 dark:text-cyan-400 shrink-0 mt-0.5" />
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h4 className="text-xs font-semibold text-cyan-950 dark:text-cyan-200">
                      Reading &amp; Study Links (Anki Queue)
                    </h4>
                    <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                      pendingReviewCount > 0
                        ? "bg-amber-100 text-amber-800 border border-amber-300 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-500/30"
                        : "bg-emerald-100 text-emerald-800 border border-emerald-300 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-500/30"
                    }`}>
                      {pendingReviewCount > 0 ? `${pendingReviewCount} due to review` : "All caught up ✓"}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                    Open a website/lesson link, then pick Again / Hard / Good / Easy to set when it returns:
                  </p>
                </div>
              </div>
              {pendingReviewCount === 0 && (
                <button
                  type="button"
                  onClick={onResetAllLinkAssignments}
                  className="text-[11px] font-medium text-cyan-700 hover:text-cyan-900 dark:text-cyan-300 dark:hover:text-cyan-200 underline cursor-pointer whitespace-nowrap shrink-0"
                >
                  Queue all due
                </button>
              )}
            </div>
            <div className="space-y-2">
              {loginStudyLinks.map(linkNote => {
                const dueBadge = formatReadingDueBadge(linkNote);
                const previews = previewSrsIntervals(linkNote, "reading");
                return (
                  <div
                    key={linkNote.id}
                    className={`px-3 py-2 rounded-lg border transition-colors space-y-2 ${
                      !dueBadge.isDue
                        ? "bg-emerald-50 border-emerald-200 dark:bg-emerald-950/20 dark:border-emerald-700/35"
                        : "bg-white border-cyan-200 dark:bg-slate-900/75 dark:border-cyan-700/35"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => onToggleLinkAssignment(linkNote.id)}
                        className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer group"
                      >
                        <span className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border transition-colors ${
                          !dueBadge.isDue
                            ? "keep-white bg-emerald-600 border-emerald-600 text-white !text-white dark:bg-emerald-500 dark:border-emerald-500"
                            : "border-cyan-500 group-hover:border-cyan-600 dark:border-cyan-400/60 dark:group-hover:border-cyan-300"
                        }`}>
                          {!dueBadge.isDue && <Check className="w-3 h-3" />}
                        </span>
                        <span className={`text-xs font-medium truncate ${
                          !dueBadge.isDue ? "line-through text-slate-500 dark:text-slate-400" : "text-slate-900 dark:text-slate-100"
                        }`}>
                          {linkNote.title}
                        </span>
                        <span className={`text-[10px] px-1.5 py-0.5 rounded font-semibold shrink-0 ${
                          !dueBadge.isDue
                            ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300"
                            : "bg-cyan-100 text-cyan-800 dark:bg-cyan-500/20 dark:text-cyan-300"
                        }`}>
                          {dueBadge.label}
                        </span>
                      </button>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {linkNote.category === "reading_passage" ? (
                          <button
                            type="button"
                            onClick={() => onOpenReaderNote(linkNote.id)}
                            className="keep-white px-2.5 py-1 rounded-md bg-cyan-600 hover:bg-cyan-500 text-white !text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                          >
                            <BookOpen className="w-3 h-3 shrink-0" />
                            <span>{!dueBadge.isDue ? "Re-read" : "Read Passage"}</span>
                          </button>
                        ) : (
                          <a
                            href={linkNote.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="keep-white px-2.5 py-1 rounded-md bg-cyan-600 hover:bg-cyan-500 text-white !text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                          >
                            <span>{!dueBadge.isDue ? "Review" : linkNote.linkSubtype === "website_reading" ? "Go Read" : "Go Study"}</span>
                            <ExternalLink className="w-3 h-3 shrink-0" />
                          </a>
                        )}

                        {(onRemoveFromQueue || onDeleteQueueNote) && (
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmDeleteId(prev => (prev === linkNote.id ? null : linkNote.id))
                            }
                            aria-label={`Remove or delete ${linkNote.title}`}
                            title="Remove from queue or delete card"
                            className={`p-1 rounded-md transition-colors cursor-pointer shrink-0 ${
                              confirmDeleteId === linkNote.id
                                ? "bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300"
                                : "text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:text-slate-400 dark:hover:text-rose-300 dark:hover:bg-rose-500/15"
                            }`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {confirmDeleteId === linkNote.id && (onRemoveFromQueue || onDeleteQueueNote) && (
                      <div className="ml-6 px-2.5 py-2 rounded-lg border bg-rose-50 border-rose-200 text-rose-900 dark:bg-rose-950/35 dark:border-rose-500/35 dark:text-rose-100 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span className="font-medium">Remove this card?</span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {onRemoveFromQueue && (
                            <button
                              type="button"
                              onClick={() => {
                                onRemoveFromQueue(linkNote.id);
                                setConfirmDeleteId(null);
                              }}
                              className="px-2 py-1 rounded-md border bg-white hover:bg-slate-100 border-slate-300 text-slate-800 dark:bg-white/10 dark:hover:bg-white/15 dark:border-white/20 dark:text-white font-semibold whitespace-nowrap cursor-pointer transition-colors"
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
                            className="px-2 py-1 rounded-md text-slate-600 hover:text-slate-900 hover:bg-rose-100/70 dark:text-slate-300 dark:hover:text-white dark:hover:bg-white/10 font-medium whitespace-nowrap cursor-pointer transition-colors"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}

                    {(linkNote.readingProgressNote || editingReadingProgressId === linkNote.id) && onSaveReadingProgress && (
                      <ReadingProgressNoteBar
                        noteId={linkNote.id}
                        progressNote={linkNote.readingProgressNote}
                        updatedAt={linkNote.readingProgressUpdatedAt}
                        itemTitle={linkNote.title}
                        onSaveProgress={onSaveReadingProgress}
                        isEditing={editingReadingProgressId === linkNote.id}
                        onStartEdit={() => setEditingReadingProgressId(linkNote.id)}
                        onCloseEdit={() => setEditingReadingProgressId(null)}
                        className="ml-6"
                      />
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-1.5 pl-6">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(
                          [
                            { key: "again", label: "Again", cls: "bg-rose-50 hover:bg-rose-100 border-rose-200 text-rose-800 dark:bg-rose-950/40 dark:border-rose-700/40 dark:text-rose-200" },
                            { key: "hard", label: "Hard", cls: "bg-amber-50 hover:bg-amber-100 border-amber-200 text-amber-800 dark:bg-amber-950/40 dark:border-amber-700/40 dark:text-amber-200" },
                            { key: "good", label: "Good", cls: "bg-emerald-50 hover:bg-emerald-100 border-emerald-200 text-emerald-800 dark:bg-emerald-950/40 dark:border-emerald-700/40 dark:text-emerald-200" },
                            { key: "easy", label: "Easy", cls: "bg-cyan-50 hover:bg-cyan-100 border-cyan-200 text-cyan-800 dark:bg-cyan-950/40 dark:border-cyan-700/40 dark:text-cyan-200" }
                          ] as const
                        ).map(btn => (
                          <button
                            key={btn.key}
                            type="button"
                            onClick={() => onRateReadingLink(linkNote.id, btn.key)}
                            className={`px-2 py-0.5 rounded border text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${btn.cls}`}
                          >
                            <span>{btn.label}</span>
                            <span className="opacity-75 font-mono">{previews[btn.key]}</span>
                          </button>
                        ))}
                      </div>

                      {onSaveReadingProgress && !linkNote.readingProgressNote && editingReadingProgressId !== linkNote.id && (
                        <ReadingProgressTriggerButton
                          hasNote={false}
                          onClick={() => setEditingReadingProgressId(linkNote.id)}
                        />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })()}

      {/* Add Card Form */}
      {isAddingFlashcard && (
        <form
          onSubmit={onAddFlashcard}
          className="p-5 rounded-xl bg-white border border-emerald-200 dark:bg-[#16192a] dark:border-emerald-800/40 space-y-4 shadow-md dark:shadow-xl animate-fadeIn"
        >
          <div className="flex items-center justify-between border-b border-emerald-200 dark:border-emerald-900/30 pb-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Layers className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              Add Active Recall Flashcard
            </h3>
            <button
              type="button"
              onClick={() => setIsAddingFlashcard(false)}
              className="text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-slate-700 dark:text-slate-300">Front (Prompt / Term)</label>
            <input
              type="text"
              placeholder="e.g. What is the difference between TCP and UDP?"
              value={newCardFront}
              onChange={e => setNewCardFront(e.target.value)}
              required
              className="w-full px-3 py-2 rounded-lg bg-white border border-slate-300 text-sm text-slate-900 placeholder-slate-400 dark:bg-slate-900/80 dark:border-slate-700/60 dark:text-white dark:placeholder-slate-500 focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-slate-700 dark:text-slate-300">Back (Answer / Definition)</label>
            <textarea
              rows={3}
              placeholder="e.g. TCP provides guaranteed ordered packet delivery; UDP provides low-latency connectionless transport."
              value={newCardBack}
              onChange={e => setNewCardBack(e.target.value)}
              required
              className="w-full px-3 py-2 rounded-lg bg-white border border-slate-300 text-sm text-slate-900 placeholder-slate-400 dark:bg-slate-900/80 dark:border-slate-700/60 dark:text-white dark:placeholder-slate-500 focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setIsAddingFlashcard(false)}
              className="px-4 py-2 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="keep-white px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white !text-white shadow-md shadow-emerald-500/20 dark:shadow-emerald-900/40 cursor-pointer"
            >
              Save Flashcard
            </button>
          </div>
        </form>
      )}

      {/* Flashcard Viewer */}
      {totalFlashcards === 0 ? (
        <div className="text-center py-16 px-4 border border-dashed border-emerald-300 rounded-2xl bg-emerald-50/70 dark:border-emerald-900/30 dark:bg-emerald-950/10">
          <Layers className="w-12 h-12 text-emerald-500/60 dark:text-emerald-400/40 mx-auto mb-3" />
          <h4 className="text-base font-semibold text-slate-800 dark:text-slate-200">No flashcards in this deck yet</h4>
          <p className="text-xs text-slate-600 dark:text-slate-400 max-w-md mx-auto mt-1 mb-5">
            Click &quot;AI Guide&quot; in the notes tab to auto-populate cards, or click &quot;New Card&quot; to create your own Anki recall cards.
          </p>
          <button
            type="button"
            onClick={() => setIsAddingFlashcard(true)}
            className="keep-white px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white !text-white shadow-lg shadow-emerald-500/20 dark:shadow-emerald-900/40 inline-flex items-center gap-2 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Create First Card</span>
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Anki Queue Mode Toggle & Deck Stats */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-[#141727] border border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setFlashcardQueueMode("due");
                  setCurrentFlashcardIndex(0);
                  setIsCardFlipped(false);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  flashcardQueueMode === "due"
                    ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                }`}
              >
                Due Today ({dueFlashcardsCount})
              </button>
              <button
                type="button"
                onClick={() => {
                  setFlashcardQueueMode("all");
                  setCurrentFlashcardIndex(0);
                  setIsCardFlipped(false);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  flashcardQueueMode === "all"
                    ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                }`}
              >
                All Cards ({totalFlashcards})
              </button>
            </div>

            <div className="flex items-center gap-3 text-xs text-slate-600 dark:text-slate-400 tabular-nums">
              <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                {masteredFlashcards}/{totalFlashcards} Mastered ({Math.round((masteredFlashcards / totalFlashcards) * 100)}%)
              </span>
              {dueFlashcardsCount === 0 && (
                <button
                  type="button"
                  onClick={onResetAllFlashcardsDue}
                  className="text-[11px] font-medium text-violet-700 hover:text-violet-900 dark:text-violet-300 dark:hover:text-violet-200 underline cursor-pointer"
                >
                  Practice All Now
                </button>
              )}
            </div>
          </div>

          {displayedFlashcards.length === 0 ? (
            <div className="text-center py-14 px-5 border border-emerald-200 dark:border-emerald-800/40 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/15 space-y-3">
              <CheckCircle2 className="w-11 h-11 text-emerald-600 dark:text-emerald-400 mx-auto" />
              <h4 className="text-base font-bold text-slate-900 dark:text-white">
                All Caught Up for Today!
              </h4>
              <p className="text-xs text-slate-600 dark:text-slate-300 max-w-md mx-auto">
                You&apos;ve completed every flashcard due right now. Cards will automatically return here when their Anki interval arrives.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setFlashcardQueueMode("all");
                    setCurrentFlashcardIndex(0);
                    setIsCardFlipped(false);
                  }}
                  className="keep-white px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white !text-white cursor-pointer"
                >
                  Review All Cards ({totalFlashcards})
                </button>
                <button
                  type="button"
                  onClick={onResetAllFlashcardsDue}
                  className="px-4 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-xs font-semibold text-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800 dark:border-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Queue All Due Today
                </button>
              </div>
            </div>
          ) : activeFlashcard && (() => {
            const card = activeFlashcard;
            const badge = formatFlashcardDueBadge(card);
            const intervalPreviews = previewSrsIntervals(card, "flashcard");

            return (
              <>
                {/* Card Counter */}
                <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                  <span>
                    {flashcardQueueMode === "due" ? "Due Card" : "Card"} {safeFlashcardIndex + 1} of {displayedFlashcards.length}
                  </span>
                  <div className="flex items-center gap-2">
                    {typeof card.srsReps === "number" && card.srsReps > 0 && (
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        Streak: {card.srsReps}
                        {typeof card.srsEaseFactor === "number" ? ` · Ease ${card.srsEaseFactor.toFixed(2)}` : ""}
                      </span>
                    )}
                  </div>
                </div>

                {/* 3D Flip Card */}
                <div
                  onClick={() => setIsCardFlipped(!isCardFlipped)}
                  className={`min-h-[260px] p-8 rounded-2xl border cursor-pointer transition-all duration-300 flex flex-col justify-between shadow-lg dark:shadow-2xl relative select-none ${
                    isCardFlipped
                      ? "bg-emerald-50/60 border-emerald-400 shadow-emerald-500/10 dark:bg-[#181d33] dark:border-emerald-500/50 dark:shadow-emerald-950/20"
                      : "bg-white border-violet-200 hover:border-violet-400 dark:bg-[#141727] dark:border-violet-900/40 dark:hover:border-violet-700/60"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className={`text-[10px] px-2.5 py-0.5 rounded-full font-mono uppercase font-bold tracking-wider ${
                      isCardFlipped
                        ? "bg-emerald-100 text-emerald-800 border border-emerald-300 dark:bg-emerald-950 dark:text-emerald-300 dark:border-emerald-800"
                        : "bg-violet-100 text-violet-800 border border-violet-300 dark:bg-violet-950 dark:text-violet-300 dark:border-violet-800"
                    }`}>
                      {isCardFlipped ? "ANSWER / BACK" : "QUESTION / FRONT"}
                    </span>

                    <div className="flex items-center gap-1.5">
                      <span className={`text-[10px] px-2 py-0.5 rounded font-semibold border ${
                        badge.tone === "relearn"
                          ? "bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/70 dark:text-rose-300 dark:border-rose-700/50"
                          : badge.isDue
                          ? "bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/70 dark:text-amber-300 dark:border-amber-700/50"
                          : "bg-cyan-100 text-cyan-800 border-cyan-300 dark:bg-cyan-950/70 dark:text-cyan-300 dark:border-cyan-700/50"
                      }`}>
                        {badge.label}
                      </span>
                      {card.mastered && (
                        <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-300 dark:bg-emerald-950/80 dark:text-emerald-300 dark:border-emerald-700 flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>Mastered</span>
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="my-auto py-6 text-center">
                    <p className="text-lg sm:text-xl font-medium text-slate-900 dark:text-white leading-relaxed whitespace-pre-wrap">
                      {isCardFlipped ? card.back : card.front}
                    </p>
                  </div>

                  <div className="flex items-center justify-between text-xs text-slate-500 pt-3 border-t border-slate-200 dark:border-slate-800/60">
                    <span>
                      {isCardFlipped
                        ? "Rate recall below (keys 1–4) or click to flip back"
                        : "Click card or press Space to reveal answer"}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteFlashcard(card.id);
                      }}
                      className="text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                    >
                      Delete
                    </button>
                  </div>
                </div>

                {/* Anki 4-Button Rating Bar (when flipped) or Flip Prompt */}
                {isCardFlipped ? (
                  <div className="space-y-2">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      <button
                        type="button"
                        onClick={() => onRateFlashcard(card.id, "again")}
                        className="px-3 py-2.5 rounded-xl border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-900 dark:border-rose-700/50 dark:bg-rose-950/50 dark:hover:bg-rose-900/60 dark:text-rose-200 flex flex-col items-center gap-0.5 transition-colors cursor-pointer"
                      >
                        <span className="text-xs font-bold">1 · Again</span>
                        <span className="text-[11px] font-mono opacity-80">{intervalPreviews.again}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onRateFlashcard(card.id, "hard")}
                        className="px-3 py-2.5 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 dark:border-amber-700/50 dark:bg-amber-950/50 dark:hover:bg-amber-900/60 dark:text-amber-200 flex flex-col items-center gap-0.5 transition-colors cursor-pointer"
                      >
                        <span className="text-xs font-bold">2 · Hard</span>
                        <span className="text-[11px] font-mono opacity-80">{intervalPreviews.hard}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onRateFlashcard(card.id, "good")}
                        className="px-3 py-2.5 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 dark:border-emerald-700/50 dark:bg-emerald-950/50 dark:hover:bg-emerald-900/60 dark:text-emerald-200 flex flex-col items-center gap-0.5 transition-colors cursor-pointer"
                      >
                        <span className="text-xs font-bold">3 · Good</span>
                        <span className="text-[11px] font-mono opacity-80">{intervalPreviews.good}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onRateFlashcard(card.id, "easy")}
                        className="px-3 py-2.5 rounded-xl border border-cyan-300 bg-cyan-50 hover:bg-cyan-100 text-cyan-900 dark:border-cyan-700/50 dark:bg-cyan-950/50 dark:hover:bg-cyan-900/60 dark:text-cyan-200 flex flex-col items-center gap-0.5 transition-colors cursor-pointer"
                      >
                        <span className="text-xs font-bold">4 · Easy</span>
                        <span className="text-[11px] font-mono opacity-80">{intervalPreviews.easy}</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex justify-center">
                    <button
                      type="button"
                      onClick={() => setIsCardFlipped(true)}
                      className="keep-white px-6 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white !text-white shadow-md shadow-violet-500/20 dark:shadow-violet-950/40 inline-flex items-center gap-2 cursor-pointer"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                      <span>Show Answer (Space)</span>
                    </button>
                  </div>
                )}

                {/* Navigation & Manual Mastery Fallback Controls */}
                <div className="flex items-center justify-between gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setIsCardFlipped(false);
                      setCurrentFlashcardIndex(prev => Math.max(0, prev - 1));
                    }}
                    disabled={safeFlashcardIndex === 0}
                    className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-xs font-medium text-slate-700 dark:border-transparent dark:bg-slate-900 dark:hover:bg-slate-800 dark:text-slate-300 disabled:opacity-40 cursor-pointer"
                  >
                    Previous
                  </button>

                  <button
                    type="button"
                    onClick={() => onToggleCardMastery(card.id)}
                    className={`px-4 py-2 rounded-xl text-xs font-medium flex items-center gap-1.5 transition-all cursor-pointer ${
                      card.mastered
                        ? "bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-300 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-700/50"
                        : "bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800 dark:border-slate-700 dark:text-slate-300"
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{card.mastered ? "Reset Mastered" : "Instant Master"}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIsCardFlipped(false);
                      setCurrentFlashcardIndex(prev => Math.min(displayedFlashcards.length - 1, prev + 1));
                    }}
                    disabled={safeFlashcardIndex >= displayedFlashcards.length - 1}
                    className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-xs font-medium text-slate-700 dark:border-transparent dark:bg-slate-900 dark:hover:bg-slate-800 dark:text-slate-300 disabled:opacity-40 cursor-pointer"
                  >
                    Next
                  </button>
                </div>
              </>
            );
          })()}
        </div>
      )}
    </div>
  );
};
