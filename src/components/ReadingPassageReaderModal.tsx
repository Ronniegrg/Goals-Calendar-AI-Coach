import React, { useEffect, useState } from "react";
import { BookOpen, Brain, Check, Copy, Image as ImageIcon, Loader2, RotateCw, X } from "lucide-react";
import { SrsRating, StudyArtifactNote } from "../types";
import { FormattedStudyText } from "./StudyNoteTextEditor";
import { StudyMediaImage } from "./StudyMediaImage";
import { formatReadingDueBadge, previewSrsIntervals } from "../lib/spacedRepetition";
import { ReadingProgressNoteBar } from "./ReadingProgressNoteBar";

interface ReadingPassageReaderModalProps {
  note: StudyArtifactNote;
  onClose: () => void;
  onRate: (noteId: string, rating: SrsRating) => void;
  onQueueDue?: (noteId: string) => void;
  onSaveProgress?: (noteId: string, progressText: string) => void;
  onZoomImage?: (src: string) => void;
  onGenerateTest?: (note: StudyArtifactNote) => Promise<void> | void;
  isGeneratingTest?: boolean;
  error?: string | null;
}

export const ReadingPassageReaderModal: React.FC<ReadingPassageReaderModalProps> = ({
  note,
  onClose,
  onRate,
  onQueueDue,
  onSaveProgress,
  onZoomImage,
  onGenerateTest,
  isGeneratingTest = false,
  error = null
}) => {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [onClose]);

  const dueBadge = formatReadingDueBadge(note);
  const previews = previewSrsIntervals(note, "reading");
  const rawContent = (note.content || "").trim();
  const hasRealText =
    rawContent.length > 0 &&
    !(
      (rawContent === "Attached reading page image" || rawContent === "Attached screenshot") &&
      Array.isArray(note.screenshots) &&
      note.screenshots.length > 0
    );
  const wordCount = hasRealText ? rawContent.split(/\s+/).filter(Boolean).length : 0;
  const imageCount = note.screenshots?.length || 0;

  const handleCopyText = () => {
    if (!hasRealText) return;
    navigator.clipboard.writeText(rawContent).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[65] bg-slate-900/75 dark:bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 animate-fadeIn"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={note.title || "Reading Passage"}
        className="w-full max-w-3xl max-h-[88vh] flex flex-col rounded-2xl bg-white dark:bg-[#0f1322] border border-slate-200 dark:border-cyan-500/30 shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-white/10 bg-slate-50/90 dark:bg-[#14182b] flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-cyan-700 dark:text-cyan-300">
                <BookOpen className="w-3.5 h-3.5 shrink-0" />
                <span>Reading Passage</span>
              </span>
              {note.chapterTitle && (
                <>
                  <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
                  <span className="text-slate-600 dark:text-slate-300 truncate max-w-[220px]">
                    {note.chapterTitle}
                  </span>
                </>
              )}
              {note.isReadingAssignment !== false && (
                <span
                  className={`text-[10px] px-2 py-0.5 rounded font-semibold ${
                    !dueBadge.isDue
                      ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300"
                      : dueBadge.tone === "relearn"
                      ? "bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300"
                      : "bg-cyan-100 text-cyan-800 dark:bg-cyan-500/20 dark:text-cyan-300"
                  }`}
                >
                  {dueBadge.label}
                </span>
              )}
              {(note.studyCount || 0) > 0 && (
                <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  · Read {note.studyCount}x
                </span>
              )}
            </div>

            <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white leading-snug">
              {note.title || "Reading Passage"}
            </h3>

            <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              {wordCount > 0 && <span>{wordCount.toLocaleString()} words</span>}
              {imageCount > 0 && (
                <span className="inline-flex items-center gap-1">
                  <ImageIcon className="w-3 h-3" />
                  <span>{imageCount} page {imageCount === 1 ? "image" : "images"}</span>
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {onGenerateTest && (
              <button
                type="button"
                disabled={isGeneratingTest || (!hasRealText && imageCount === 0)}
                onClick={() => onGenerateTest(note)}
                className="keep-white px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 !text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                title="Create AI practice test questions from this reading passage and its page images"
              >
                {isGeneratingTest ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Brain className="w-3.5 h-3.5" />
                )}
                <span>{isGeneratingTest ? "Creating Quiz..." : "Test Me from Reading"}</span>
              </button>
            )}
            {hasRealText && (
              <button
                type="button"
                onClick={handleCopyText}
                className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-white/5 hover:bg-slate-100 dark:hover:bg-white/10 border border-slate-200 dark:border-white/10 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                title="Copy passage text"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? "Copied" : "Copy"}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-white/10 cursor-pointer transition-colors"
              aria-label="Close reader"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Reading Bookmark / Where I Left Off Bar */}
        {(onSaveProgress || note.readingProgressNote) && (
          <div className="px-5 py-2.5 border-b border-slate-200 dark:border-white/10 bg-slate-50/50 dark:bg-[#111528] shrink-0">
            <ReadingProgressNoteBar
              noteId={note.id}
              progressNote={note.readingProgressNote}
              updatedAt={note.readingProgressUpdatedAt}
              itemTitle={note.title}
              onSaveProgress={onSaveProgress || (() => {})}
              showEmptyTrigger={Boolean(onSaveProgress)}
            />
          </div>
        )}

        {/* Scrollable Passage Content (Text + Page Images in exact saved format) */}
        <div className="flex-1 overflow-y-auto px-5 sm:px-7 py-5 space-y-5 custom-scrollbar">
          {error && (
            <div className="px-3.5 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-500/40 text-xs text-rose-800 dark:text-rose-200">
              {error}
            </div>
          )}
          {hasRealText && (
            <div className="text-sm sm:text-[15px] leading-relaxed text-slate-800 dark:text-slate-100">
              <FormattedStudyText text={rawContent} richContent={note.richContentHtml} />
            </div>
          )}

          {imageCount > 0 && note.screenshots && (
            <div className="space-y-2.5">
              {hasRealText && (
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-200 dark:border-white/10">
                  Attached Page Images ({imageCount})
                </div>
              )}
              <div className={`grid gap-3 ${imageCount === 1 ? "grid-cols-1" : "grid-cols-1 sm:grid-cols-2"}`}>
                {note.screenshots.map((src, idx) => (
                  <button
                    key={`${note.id}_reader_img_${idx}`}
                    type="button"
                    onClick={() => onZoomImage?.(src)}
                    className="group relative rounded-xl overflow-hidden border border-slate-200 dark:border-white/15 bg-slate-100 dark:bg-black/40 hover:border-cyan-500/60 transition-colors cursor-zoom-in text-left"
                    title="Click to inspect full size"
                  >
                    <StudyMediaImage
                      src={src}
                      alt={`${note.title || "Reading page"} image ${idx + 1}`}
                      loading="eager"
                      className="w-full max-h-[480px] object-contain mx-auto bg-black/5 dark:bg-black/40"
                    />
                  </button>
                ))}
              </div>
            </div>
          )}

          {note.keyTerms && note.keyTerms.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-3 border-t border-slate-200 dark:border-white/10 text-xs text-indigo-600 dark:text-indigo-300">
              {note.keyTerms.map((term, idx) => (
                <span key={idx}>#{term}</span>
              ))}
            </div>
          )}
        </div>

        {/* Footer: Anki Spaced-Repetition Rating Bar */}
        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-white/10 bg-slate-50/90 dark:bg-[#14182b] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mr-1">
              Anki Schedule:
            </span>
            {(
              [
                {
                  key: "again",
                  label: "Again",
                  cls: "bg-rose-50 hover:bg-rose-100 border-rose-200 text-rose-800 dark:bg-rose-500/15 dark:hover:bg-rose-500/25 dark:border-rose-500/35 dark:text-rose-200"
                },
                {
                  key: "hard",
                  label: "Hard",
                  cls: "bg-amber-50 hover:bg-amber-100 border-amber-200 text-amber-800 dark:bg-amber-500/15 dark:hover:bg-amber-500/25 dark:border-amber-500/35 dark:text-amber-200"
                },
                {
                  key: "good",
                  label: "Good",
                  cls: "bg-emerald-50 hover:bg-emerald-100 border-emerald-200 text-emerald-800 dark:bg-emerald-500/15 dark:hover:bg-emerald-500/25 dark:border-emerald-500/35 dark:text-emerald-200"
                },
                {
                  key: "easy",
                  label: "Easy",
                  cls: "bg-cyan-50 hover:bg-cyan-100 border-cyan-200 text-cyan-800 dark:bg-cyan-500/15 dark:hover:bg-cyan-500/25 dark:border-cyan-500/35 dark:text-cyan-200"
                }
              ] as const
            ).map((btn) => (
              <button
                key={btn.key}
                type="button"
                onClick={() => onRate(note.id, btn.key)}
                className={`px-2.5 py-1 rounded-lg border text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${btn.cls}`}
                title={`Schedule next reading review in ${previews[btn.key]}`}
              >
                <span>{btn.label}</span>
                <span className="opacity-75 font-mono text-[11px]">· {previews[btn.key]}</span>
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 ml-auto">
            {!dueBadge.isDue && onQueueDue && (
              <button
                type="button"
                onClick={() => onQueueDue(note.id)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-amber-500 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <RotateCw className="w-3 h-3" />
                <span>Queue Due Now</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-white/10 dark:hover:bg-white/15 text-white text-xs font-semibold cursor-pointer transition-colors"
            >
              Done Reading
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
