import React, { useEffect, useState } from "react";
import {
  ArrowLeftRight,
  BookOpen,
  Brain,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  HelpCircle,
  Image as ImageIcon,
  Loader2,
  Lock,
  RotateCw,
  X,
  XCircle
} from "lucide-react";
import { SrsRating, StudyArtifactNote } from "../types";
import { FormattedStudyText } from "./StudyNoteTextEditor";
import { StudyMediaImage } from "./StudyMediaImage";
import { formatReadingDueBadge, previewSrsIntervals } from "../lib/spacedRepetition";
import { ReadingProgressNoteBar } from "./ReadingProgressNoteBar";
import { checkFillInBlankGuess, splitFillInBlankSegments } from "../lib/fillInBlank";
import { resolveNoteCorrectIndices } from "../lib/studyNotesContext";
import { resolveNoteTableData } from "../lib/tableNote";
import { StudyNoteTableView } from "./TableNoteEditor";

interface ReadingPassageReaderModalProps {
  note: StudyArtifactNote;
  onClose: () => void;
  onRate: (noteId: string, rating: SrsRating) => void;
  onQueueDue?: (noteId: string) => void;
  onSaveProgress?: (noteId: string, progressText: string) => void;
  onZoomImage?: (src: string) => void;
  onGenerateTest?: (note: StudyArtifactNote) => Promise<void> | void;
  onLockItIn?: (note: StudyArtifactNote) => void;
  isGeneratingTest?: boolean;
  error?: string | null;
}

const CATEGORY_DISPLAY_NAMES: Record<StudyArtifactNote["category"], string> = {
  concept: "Concept Breakdown",
  cheat_sheet: "Cheat Sheet",
  code_snippet: "Code Snippet",
  summary: "Summary",
  formula: "Formula / Algorithm",
  table: "Study Table",
  qa: "Question & Answer",
  fill_in_blank: "Fill in the Blank",
  multiple_choice: "Multiple Choice",
  multiple_select: "Multiple Select",
  true_false: "True / False",
  definition: "Definition",
  abbreviation: "Abbreviation",
  quick_note: "Quick Note",
  ai_organized: "AI Organizer",
  reading_passage: "Reading Passage",
  url: "Resource Link"
};

export const ReadingPassageReaderModal: React.FC<ReadingPassageReaderModalProps> = ({
  note,
  onClose,
  onRate,
  onQueueDue,
  onSaveProgress,
  onZoomImage,
  onGenerateTest,
  onLockItIn,
  isGeneratingTest = false,
  error = null
}) => {
  const [copied, setCopied] = useState(false);

  // Active-recall state (resets whenever note.id changes)
  const [answerRevealed, setAnswerRevealed] = useState(false);
  const [recallGuess, setRecallGuess] = useState("");
  const [guessStatus, setGuessStatus] = useState<"correct" | "incorrect" | null>(null);
  const [defDirection, setDefDirection] = useState<"def_to_term" | "term_to_def">("def_to_term");
  const [selectedChoiceIdx, setSelectedChoiceIdx] = useState<number | null>(null);
  const [selectedMultiIndices, setSelectedMultiIndices] = useState<number[]>([]);
  const [choiceChecked, setChoiceChecked] = useState(false);

  useEffect(() => {
    setAnswerRevealed(false);
    setRecallGuess("");
    setGuessStatus(null);
    setDefDirection("def_to_term");
    setSelectedChoiceIdx(null);
    setSelectedMultiIndices([]);
    setChoiceChecked(false);
  }, [note.id]);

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
  const categoryLabel = CATEGORY_DISPLAY_NAMES[note.category] || "Study Note";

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

  const isReadingPassage = note.category === "reading_passage";
  const isQa = note.category === "qa" || Boolean(note.category !== "multiple_choice" && note.category !== "multiple_select" && note.category !== "true_false" && note.category !== "fill_in_blank" && note.question && note.answer);
  const isFillInBlank = note.category === "fill_in_blank";
  const isMultipleChoice = note.category === "multiple_choice";
  const isMultipleSelect = note.category === "multiple_select";
  const isTrueFalse = note.category === "true_false";
  const isAbbreviation = note.category === "abbreviation";
  const isDefinition = note.category === "definition" || isAbbreviation || Boolean(!note.question && note.term && note.definition);
  const isTable = note.category === "table";
  const isActiveRecallPrompt =
    isQa || isFillInBlank || isMultipleChoice || isMultipleSelect || isTrueFalse || isDefinition;

  const mcqOptions = Array.isArray(note.options) ? note.options : [];
  const tableData = isTable ? resolveNoteTableData(note) : null;

  // For definitions & abbreviations, avoid giving away the term in the modal heading before it is revealed
  const defTermText = (note.term || note.title || "").trim();
  const defBodyText = (note.definition || note.content || "").trim();
  const headerSpillsTerm =
    isDefinition &&
    defDirection === "def_to_term" &&
    !answerRevealed &&
    defTermText.length > 0 &&
    (note.title || "").trim().toLowerCase().includes(defTermText.toLowerCase());
  const modalHeading = headerSpillsTerm
    ? (isAbbreviation ? "Abbreviation Recall" : "Definition Recall")
    : note.title || categoryLabel;

  const handleCopyText = () => {
    const textToCopy = isDefinition
      ? `${defTermText}\n${defBodyText}`
      : isQa || isFillInBlank
      ? `Q: ${note.question || note.title}\n\nA: ${note.answer || rawContent}`
      : rawContent;
    if (!textToCopy.trim()) return;
    navigator.clipboard.writeText(textToCopy).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleCheckDefinitionGuess = () => {
    const expected = defDirection === "def_to_term" ? defTermText : defBodyText;
    const isMatch = checkFillInBlankGuess(recallGuess, expected);
    setGuessStatus(isMatch ? "correct" : "incorrect");
    if (isMatch) {
      setAnswerRevealed(true);
    }
  };

  const handleCheckFillBlankGuess = () => {
    const isMatch = checkFillInBlankGuess(recallGuess, note.answer || "");
    setGuessStatus(isMatch ? "correct" : "incorrect");
    if (isMatch) {
      setAnswerRevealed(true);
    }
  };

  const resolvedMcqCorrectIdx = (() => {
    if (typeof note.correctOptionIndex === "number" && mcqOptions[note.correctOptionIndex] !== undefined) {
      return note.correctOptionIndex;
    }
    const resolved = resolveNoteCorrectIndices(note, mcqOptions);
    return resolved.length > 0 ? resolved[0] : -1;
  })();

  const resolvedMultiCorrectIndices = isMultipleSelect
    ? resolveNoteCorrectIndices(note, mcqOptions)
    : [];

  const trueFalseCorrectIdx =
    note.correctOptionIndex === 1 || /^false\b/i.test((note.answer || "").trim()) ? 1 : 0;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[65] bg-slate-900/75 dark:bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 animate-fadeIn"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={modalHeading}
        className="w-full max-w-3xl max-h-[88vh] flex flex-col rounded-2xl bg-white dark:bg-[#0f1322] border border-slate-200 dark:border-cyan-500/30 shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-white/10 bg-slate-50/90 dark:bg-[#14182b] flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-cyan-700 dark:text-cyan-300">
                {isActiveRecallPrompt ? (
                  <HelpCircle className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <BookOpen className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>{categoryLabel}</span>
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
                <>
                  <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
                  <span
                    className={`font-semibold tabular-nums ${
                      !dueBadge.isDue
                        ? "text-emerald-700 dark:text-emerald-400"
                        : dueBadge.tone === "relearn"
                        ? "text-rose-700 dark:text-rose-400"
                        : "text-cyan-700 dark:text-cyan-300"
                    }`}
                  >
                    {dueBadge.label}
                  </span>
                </>
              )}
              {(note.studyCount || 0) > 0 && (
                <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  · {isReadingPassage ? `Read ${note.studyCount}x` : `Reviewed ${note.studyCount}x`}
                </span>
              )}
            </div>

            <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white leading-snug">
              {modalHeading}
            </h3>

            <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              {!isActiveRecallPrompt && wordCount > 0 && <span>{wordCount.toLocaleString()} words</span>}
              {imageCount > 0 && (
                <span className="inline-flex items-center gap-1">
                  <ImageIcon className="w-3 h-3" />
                  <span>{imageCount} {imageCount === 1 ? "image" : "images"}</span>
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {onLockItIn && (
              <button
                type="button"
                onClick={() => onLockItIn(note)}
                className="px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-800 dark:bg-amber-950/45 dark:hover:bg-amber-900/50 dark:border-amber-500/40 dark:text-amber-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                title="Active recall drill to lock this note into memory"
              >
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span>Lock It In</span>
              </button>
            )}
            {onGenerateTest && !isActiveRecallPrompt && (
              <button
                type="button"
                disabled={isGeneratingTest || (!hasRealText && imageCount === 0 && !tableData)}
                onClick={() => onGenerateTest(note)}
                className="keep-white px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 !text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                title="Create AI practice test questions from this note"
              >
                {isGeneratingTest ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Brain className="w-3.5 h-3.5" />
                )}
                <span>{isGeneratingTest ? "Creating Quiz..." : "Test Me from Note"}</span>
              </button>
            )}
            {(hasRealText || isDefinition || isQa) && (
              <button
                type="button"
                onClick={handleCopyText}
                className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-white/5 hover:bg-slate-100 dark:hover:bg-white/10 border border-slate-200 dark:border-white/10 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                title="Copy note content"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? "Copied" : "Copy"}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-white/10 cursor-pointer transition-colors"
              aria-label="Close review modal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Reading Bookmark / Where I Left Off Bar (shown for text/reading notes, not interactive MCQs) */}
        {!isActiveRecallPrompt && (onSaveProgress || note.readingProgressNote) && (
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

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-5 sm:px-7 py-5 space-y-5 custom-scrollbar">
          {error && (
            <div className="px-3.5 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-500/40 text-xs text-rose-800 dark:text-rose-200">
              {error}
            </div>
          )}

          {/* 1. MULTIPLE CHOICE (Single Select) */}
          {isMultipleChoice ? (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-indigo-700 dark:text-indigo-300 block">
                  Question · Choose the best answer
                </span>
                <p className="text-sm sm:text-base font-medium text-slate-900 dark:text-white whitespace-pre-line leading-relaxed">
                  {note.question || note.title}
                </p>
              </div>

              {mcqOptions.length > 0 && (
                <div className="space-y-2">
                  {mcqOptions.map((opt, idx) => {
                    const isSelected = selectedChoiceIdx === idx;
                    const isCorrectOpt = idx === resolvedMcqCorrectIdx;
                    const showResult = choiceChecked || answerRevealed;
                    const isWrongSelected = showResult && isSelected && !isCorrectOpt;

                    let btnClasses =
                      "bg-white dark:bg-slate-900/70 border-slate-200 dark:border-white/15 text-slate-800 dark:text-slate-100 hover:border-indigo-400 dark:hover:border-indigo-400/60";
                    let badgeClasses =
                      "bg-slate-100 dark:bg-white/10 border-slate-300 dark:border-white/20 text-slate-700 dark:text-slate-200";

                    if (showResult && isCorrectOpt) {
                      btnClasses =
                        "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-500/70 text-emerald-950 dark:text-emerald-100";
                      badgeClasses = "keep-white bg-emerald-600 border-emerald-600 text-white !text-white";
                    } else if (isWrongSelected) {
                      btnClasses =
                        "bg-rose-50 dark:bg-rose-950/40 border-rose-500/70 text-rose-950 dark:text-rose-100";
                      badgeClasses = "keep-white bg-rose-600 border-rose-600 text-white !text-white";
                    } else if (isSelected) {
                      btnClasses =
                        "bg-indigo-50 dark:bg-indigo-950/40 border-indigo-500/70 text-indigo-950 dark:text-indigo-100";
                      badgeClasses = "keep-white bg-indigo-600 border-indigo-600 text-white !text-white";
                    }

                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => {
                          setSelectedChoiceIdx(idx);
                          setChoiceChecked(true);
                        }}
                        className={`w-full text-left px-3.5 py-3 rounded-xl border text-sm flex items-center gap-3 transition-colors cursor-pointer ${btnClasses}`}
                      >
                        <span
                          className={`w-6 h-6 rounded-md border text-xs font-mono font-bold flex items-center justify-center shrink-0 ${badgeClasses}`}
                        >
                          {String.fromCharCode(65 + idx)}
                        </span>
                        <span className="flex-1 min-w-0 leading-snug">{opt}</span>
                        {showResult && isCorrectOpt && (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        )}
                        {isWrongSelected && (
                          <XCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setAnswerRevealed(prev => !prev)}
                    className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-white/10 dark:hover:bg-white/15 text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>{answerRevealed ? "Hide Answer" : "Reveal Answer"}</span>
                  </button>
                  {(selectedChoiceIdx !== null || choiceChecked || answerRevealed) && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedChoiceIdx(null);
                        setChoiceChecked(false);
                        setAnswerRevealed(false);
                      }}
                      className="text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white underline cursor-pointer"
                    >
                      Try Again
                    </button>
                  )}
                </div>

                {(choiceChecked || answerRevealed) && resolvedMcqCorrectIdx >= 0 && selectedChoiceIdx !== null && (
                  <span
                    className={`text-xs font-semibold inline-flex items-center gap-1.5 ${
                      selectedChoiceIdx === resolvedMcqCorrectIdx
                        ? "text-emerald-700 dark:text-emerald-300"
                        : "text-rose-700 dark:text-rose-300"
                    }`}
                  >
                    {selectedChoiceIdx === resolvedMcqCorrectIdx ? (
                      <>
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>Correct! Rate Good or Easy below.</span>
                      </>
                    ) : (
                      <>
                        <XCircle className="w-4 h-4 shrink-0" />
                        <span>Not quite — review the answer and rate Again or Hard below.</span>
                      </>
                    )}
                  </span>
                )}
              </div>

              {(choiceChecked || answerRevealed) && (note.explanation || (mcqOptions.length === 0 && note.answer)) && (
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-white/[0.04] border border-slate-200 dark:border-white/10 space-y-2 text-xs sm:text-sm">
                  {mcqOptions.length === 0 && note.answer && (
                    <div>
                      <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300 block mb-1">
                        Answer
                      </span>
                      <p className="text-slate-900 dark:text-white font-medium whitespace-pre-line">{note.answer}</p>
                    </div>
                  )}
                  {note.explanation && (
                    <div>
                      <span className="text-[11px] font-bold uppercase tracking-wider text-violet-700 dark:text-violet-300 block mb-1">
                        Explanation
                      </span>
                      <p className="text-slate-700 dark:text-slate-200 whitespace-pre-line leading-relaxed">
                        {note.explanation}
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>

          /* 2. MULTIPLE SELECT (Select All That Apply) */
          ) : isMultipleSelect ? (
            (() => {
              const sortedSel = [...selectedMultiIndices].sort((a, b) => a - b);
              const isExactMatch =
                resolvedMultiCorrectIndices.length > 0 &&
                sortedSel.length === resolvedMultiCorrectIndices.length &&
                resolvedMultiCorrectIndices.every((val, i) => sortedSel[i] === val);
              const showResult = choiceChecked || answerRevealed;

              return (
                <div className="space-y-4">
                  <div className="space-y-1.5">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-blue-700 dark:text-blue-300 block">
                      Multiple Select · Check all that apply
                    </span>
                    <p className="text-sm sm:text-base font-medium text-slate-900 dark:text-white whitespace-pre-line leading-relaxed">
                      {note.question || note.title}
                    </p>
                  </div>

                  {mcqOptions.length > 0 && (
                    <div className="space-y-2">
                      {mcqOptions.map((opt, idx) => {
                        const isSelected = selectedMultiIndices.includes(idx);
                        const isCorrectOpt = resolvedMultiCorrectIndices.includes(idx);
                        const isWrongSelected = showResult && isSelected && !isCorrectOpt;

                        let btnClasses =
                          "bg-white dark:bg-slate-900/70 border-slate-200 dark:border-white/15 text-slate-800 dark:text-slate-100 hover:border-blue-400 dark:hover:border-blue-400/60";
                        let boxClasses =
                          "bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-600 text-transparent";

                        if (showResult && isCorrectOpt) {
                          btnClasses =
                            "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-500/70 text-emerald-950 dark:text-emerald-100";
                          boxClasses = isSelected
                            ? "keep-white bg-emerald-600 border-emerald-600 text-white !text-white"
                            : "bg-emerald-100 dark:bg-emerald-900/50 border-emerald-500 text-emerald-700 dark:text-emerald-300";
                        } else if (isWrongSelected) {
                          btnClasses =
                            "bg-rose-50 dark:bg-rose-950/40 border-rose-500/70 text-rose-950 dark:text-rose-100";
                          boxClasses = "keep-white bg-rose-600 border-rose-600 text-white !text-white";
                        } else if (isSelected) {
                          btnClasses =
                            "bg-blue-50 dark:bg-blue-950/40 border-blue-500/70 text-blue-950 dark:text-blue-100";
                          boxClasses = "keep-white bg-blue-600 border-blue-600 text-white !text-white";
                        }

                        return (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => {
                              setSelectedMultiIndices(prev =>
                                prev.includes(idx)
                                  ? prev.filter(i => i !== idx)
                                  : [...prev, idx].sort((a, b) => a - b)
                              );
                              if (choiceChecked) setChoiceChecked(false);
                            }}
                            className={`w-full text-left px-3.5 py-3 rounded-xl border text-sm flex items-center gap-3 transition-colors cursor-pointer ${btnClasses}`}
                          >
                            <span
                              className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${boxClasses}`}
                            >
                              {(isSelected || (showResult && isCorrectOpt)) && (
                                <Check className="w-3 h-3" />
                              )}
                            </span>
                            <span className="text-xs font-mono font-bold opacity-75 shrink-0">
                              {String.fromCharCode(65 + idx)}.
                            </span>
                            <span className="flex-1 min-w-0 leading-snug">{opt}</span>
                            {showResult && isCorrectOpt && (
                              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            )}
                            {isWrongSelected && (
                              <XCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex items-center gap-2">
                      {selectedMultiIndices.length > 0 && !choiceChecked && (
                        <button
                          type="button"
                          onClick={() => setChoiceChecked(true)}
                          className="keep-white px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 !text-white text-xs font-semibold cursor-pointer transition-colors"
                        >
                          Check Selected ({selectedMultiIndices.length})
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setAnswerRevealed(prev => !prev)}
                        className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-white/10 dark:hover:bg-white/15 text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>{answerRevealed ? "Hide Answers" : "Reveal Answers"}</span>
                      </button>
                      {(selectedMultiIndices.length > 0 || choiceChecked || answerRevealed) && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedMultiIndices([]);
                            setChoiceChecked(false);
                            setAnswerRevealed(false);
                          }}
                          className="text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white underline cursor-pointer"
                        >
                          Reset
                        </button>
                      )}
                    </div>

                    {choiceChecked && resolvedMultiCorrectIndices.length > 0 && (
                      <span
                        className={`text-xs font-semibold inline-flex items-center gap-1.5 ${
                          isExactMatch
                            ? "text-emerald-700 dark:text-emerald-300"
                            : "text-rose-700 dark:text-rose-300"
                        }`}
                      >
                        {isExactMatch ? (
                          <>
                            <CheckCircle2 className="w-4 h-4 shrink-0" />
                            <span>All {resolvedMultiCorrectIndices.length} correct!</span>
                          </>
                        ) : (
                          <>
                            <XCircle className="w-4 h-4 shrink-0" />
                            <span>Not quite — missed or extra options highlighted.</span>
                          </>
                        )}
                      </span>
                    )}
                  </div>

                  {showResult && (note.explanation || note.answer) && (
                    <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-white/[0.04] border border-slate-200 dark:border-white/10 space-y-2 text-xs sm:text-sm">
                      {mcqOptions.length === 0 && note.answer && (
                        <div>
                          <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300 block mb-1">
                            Correct Answers
                          </span>
                          <p className="text-slate-900 dark:text-white font-medium whitespace-pre-line">{note.answer}</p>
                        </div>
                      )}
                      {note.explanation && (
                        <div>
                          <span className="text-[11px] font-bold uppercase tracking-wider text-violet-700 dark:text-violet-300 block mb-1">
                            Explanation
                          </span>
                          <p className="text-slate-700 dark:text-slate-200 whitespace-pre-line leading-relaxed">
                            {note.explanation}
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })()

          /* 3. TRUE / FALSE */
          ) : isTrueFalse ? (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-purple-700 dark:text-purple-300 block">
                  True or False
                </span>
                <p className="text-sm sm:text-base font-medium text-slate-900 dark:text-white whitespace-pre-line leading-relaxed">
                  {note.question || note.title}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                {(["True", "False"] as const).map((label, tfIdx) => {
                  const isSelected = selectedChoiceIdx === tfIdx;
                  const isCorrectOpt = trueFalseCorrectIdx === tfIdx;
                  const showResult = choiceChecked || answerRevealed;
                  const isWrongSelected = showResult && isSelected && !isCorrectOpt;

                  let tfClasses =
                    "bg-white dark:bg-slate-900/70 border-slate-200 dark:border-white/15 text-slate-800 dark:text-slate-100 hover:border-purple-400";
                  if (showResult && isCorrectOpt) {
                    tfClasses = "keep-white bg-emerald-600 border-emerald-600 text-white !text-white shadow-sm";
                  } else if (isWrongSelected) {
                    tfClasses = "keep-white bg-rose-600 border-rose-600 text-white !text-white shadow-sm";
                  }

                  return (
                    <button
                      key={label}
                      type="button"
                      onClick={() => {
                        setSelectedChoiceIdx(tfIdx);
                        setChoiceChecked(true);
                      }}
                      className={`py-3 px-4 rounded-xl border text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer ${tfClasses}`}
                    >
                      {tfIdx === 0 ? <CheckCircle2 className="w-4 h-4" /> : <XCircle className="w-4 h-4" />}
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setAnswerRevealed(prev => !prev)}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-white/10 dark:hover:bg-white/15 text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>{answerRevealed ? "Hide Answer" : "Reveal Answer"}</span>
                </button>
                {(choiceChecked || answerRevealed) && selectedChoiceIdx !== null && (
                  <span
                    className={`text-xs font-semibold ${
                      selectedChoiceIdx === trueFalseCorrectIdx
                        ? "text-emerald-700 dark:text-emerald-300"
                        : "text-rose-700 dark:text-rose-300"
                    }`}
                  >
                    {selectedChoiceIdx === trueFalseCorrectIdx
                      ? "Correct!"
                      : `Not quite — answer is ${trueFalseCorrectIdx === 0 ? "True" : "False"}.`}
                  </span>
                )}
              </div>

              {(choiceChecked || answerRevealed) && note.explanation && (
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-white/[0.04] border border-slate-200 dark:border-white/10 space-y-1 text-xs sm:text-sm">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-violet-700 dark:text-violet-300 block">
                    Explanation
                  </span>
                  <p className="text-slate-700 dark:text-slate-200 whitespace-pre-line leading-relaxed">
                    {note.explanation}
                  </p>
                </div>
              )}
            </div>

          /* 4. DEFINITION (Asks for the Term name by default, flippable) */
          ) : isDefinition ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-sky-700 dark:text-sky-300">
                  {defDirection === "def_to_term"
                    ? (isAbbreviation ? "Full Form · What abbreviation is this?" : "Definition · What term or concept is this?")
                    : (isAbbreviation ? "Abbreviation · Recall the full form" : "Term · Recall the definition")}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setDefDirection(prev => (prev === "def_to_term" ? "term_to_def" : "def_to_term"));
                    setAnswerRevealed(false);
                    setRecallGuess("");
                    setGuessStatus(null);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-white/10 dark:hover:bg-white/15 text-[11px] font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <ArrowLeftRight className="w-3 h-3" />
                  <span>
                    {defDirection === "def_to_term"
                      ? (isAbbreviation ? "Ask Full Form Instead" : "Ask Definition Instead")
                      : (isAbbreviation ? "Ask Abbreviation Instead" : "Ask Term Name Instead")}
                  </span>
                </button>
              </div>

              <div className="p-4 rounded-xl bg-sky-50/70 dark:bg-sky-950/25 border border-sky-200 dark:border-sky-500/30">
                {defDirection === "def_to_term" ? (
                  <div className="text-sm sm:text-[15px] leading-relaxed text-slate-900 dark:text-slate-100">
                    <FormattedStudyText text={defBodyText} richContent={note.richContentHtml} />
                  </div>
                ) : (
                  <p className="text-base sm:text-lg font-bold text-slate-900 dark:text-white leading-snug">
                    {defTermText}
                  </p>
                )}
              </div>

              {/* Optional active recall type-in check */}
              {defDirection === "def_to_term" && !answerRevealed && (
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={recallGuess}
                    onChange={(e) => {
                      setRecallGuess(e.target.value);
                      if (guessStatus) setGuessStatus(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && recallGuess.trim()) {
                        e.preventDefault();
                        handleCheckDefinitionGuess();
                      }
                    }}
                    placeholder="Optional: type the term name to check..."
                    className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-white dark:bg-slate-900/80 border border-slate-300 dark:border-white/15 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-sky-500"
                  />
                  <button
                    type="button"
                    disabled={!recallGuess.trim()}
                    onClick={handleCheckDefinitionGuess}
                    className="keep-white px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-45 !text-white text-xs font-semibold cursor-pointer transition-colors"
                  >
                    Check
                  </button>
                </div>
              )}

              {guessStatus === "incorrect" && !answerRevealed && (
                <p className="text-xs font-medium text-amber-700 dark:text-amber-300">
                  Not quite a match yet — try again or click &quot;Reveal Term&quot;.
                </p>
              )}

              {!answerRevealed ? (
                <button
                  type="button"
                  onClick={() => setAnswerRevealed(true)}
                  className="keep-white px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 !text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors shadow-xs"
                >
                  <Eye className="w-4 h-4" />
                  <span>{defDirection === "def_to_term" ? "Reveal Term Name" : "Reveal Definition"}</span>
                </button>
              ) : (
                <div className="p-4 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-500/35 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{defDirection === "def_to_term" ? "Term / Concept" : "Definition"}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setAnswerRevealed(false)}
                      className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300 underline cursor-pointer"
                    >
                      Hide
                    </button>
                  </div>
                  {defDirection === "def_to_term" ? (
                    <p className="text-base sm:text-lg font-bold text-slate-900 dark:text-white leading-snug">
                      {defTermText}
                    </p>
                  ) : (
                    <div className="text-sm sm:text-[15px] leading-relaxed text-slate-900 dark:text-slate-100">
                      <FormattedStudyText text={defBodyText} richContent={note.richContentHtml} />
                    </div>
                  )}
                </div>
              )}
            </div>

          /* 5. FILL IN THE BLANK */
          ) : isFillInBlank ? (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-teal-50/75 dark:bg-teal-950/25 border border-teal-200 dark:border-teal-500/30 space-y-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-teal-700 dark:text-teal-300 block">
                  Fill in the Blank
                </span>
                <p className="text-sm sm:text-base text-slate-900 dark:text-white whitespace-pre-line leading-relaxed">
                  {splitFillInBlankSegments(note.question || note.title).map((seg, idx) =>
                    seg.type === "blank" ? (
                      <span
                        key={idx}
                        className="inline-block px-2 py-0.5 mx-1 rounded bg-teal-100 border-b-2 border-teal-600 text-teal-900 dark:bg-teal-500/20 dark:border-teal-400 font-mono text-xs font-semibold dark:text-teal-200"
                      >
                        ______
                      </span>
                    ) : (
                      <React.Fragment key={idx}>{seg.value}</React.Fragment>
                    )
                  )}
                </p>
              </div>

              {!answerRevealed && (
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={recallGuess}
                    onChange={(e) => {
                      setRecallGuess(e.target.value);
                      if (guessStatus) setGuessStatus(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && recallGuess.trim()) {
                        e.preventDefault();
                        handleCheckFillBlankGuess();
                      }
                    }}
                    placeholder="Type missing word(s) to check..."
                    className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-white dark:bg-slate-900/80 border border-slate-300 dark:border-white/15 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-teal-500"
                  />
                  <button
                    type="button"
                    disabled={!recallGuess.trim()}
                    onClick={handleCheckFillBlankGuess}
                    className="keep-white px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 disabled:opacity-45 !text-white text-xs font-semibold cursor-pointer transition-colors"
                  >
                    Check
                  </button>
                </div>
              )}

              {guessStatus === "incorrect" && !answerRevealed && (
                <p className="text-xs font-medium text-amber-700 dark:text-amber-300">
                  Not quite — try again or click &quot;Reveal Answer&quot;.
                </p>
              )}

              {!answerRevealed ? (
                <button
                  type="button"
                  onClick={() => setAnswerRevealed(true)}
                  className="keep-white px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 !text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors"
                >
                  <Eye className="w-4 h-4" />
                  <span>Reveal Answer</span>
                </button>
              ) : (
                <div className="p-4 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-500/35 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Answer</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setAnswerRevealed(false)}
                      className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300 underline cursor-pointer"
                    >
                      Hide
                    </button>
                  </div>
                  <div className="text-sm sm:text-[15px] font-semibold text-slate-900 dark:text-white">
                    <FormattedStudyText text={note.answer || rawContent} richContent={note.richContentHtml} />
                  </div>
                  {note.explanation && (
                    <div className="pt-2 border-t border-emerald-200 dark:border-emerald-700/40 text-xs sm:text-sm text-slate-700 dark:text-slate-200">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-violet-700 dark:text-violet-300 block mb-1">
                        Explanation
                      </span>
                      <p className="whitespace-pre-line leading-relaxed">{note.explanation}</p>
                    </div>
                  )}
                </div>
              )}
            </div>

          /* 6. Q&A (Question shown, Answer hidden until Reveal) */
          ) : isQa ? (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-amber-50/75 dark:bg-amber-950/25 border border-amber-200 dark:border-amber-500/30 space-y-1.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-800 dark:text-amber-300 block">
                  Question
                </span>
                <p className="text-sm sm:text-base font-medium text-slate-900 dark:text-white whitespace-pre-line leading-relaxed">
                  {note.question || note.title}
                </p>
              </div>

              {!answerRevealed && (
                <div className="space-y-2.5">
                  <textarea
                    rows={2}
                    value={recallGuess}
                    onChange={(e) => setRecallGuess(e.target.value)}
                    placeholder="Optional: recall or type your answer before revealing..."
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900/80 border border-slate-300 dark:border-white/15 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-amber-500"
                  />
                  <button
                    type="button"
                    onClick={() => setAnswerRevealed(true)}
                    className="keep-white px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 !text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors"
                  >
                    <Eye className="w-4 h-4" />
                    <span>Reveal Answer</span>
                  </button>
                </div>
              )}

              {answerRevealed && (
                <div className="p-4 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-500/35 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Answer</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setAnswerRevealed(false)}
                      className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300 underline cursor-pointer"
                    >
                      Hide
                    </button>
                  </div>
                  <div className="text-sm sm:text-[15px] leading-relaxed text-slate-900 dark:text-slate-100">
                    <FormattedStudyText text={note.answer || rawContent} richContent={note.richContentHtml} />
                  </div>
                  {note.explanation && (
                    <div className="pt-2 border-t border-emerald-200 dark:border-emerald-700/40 text-xs sm:text-sm text-slate-700 dark:text-slate-200">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-violet-700 dark:text-violet-300 block mb-1">
                        Explanation
                      </span>
                      <p className="whitespace-pre-line leading-relaxed">{note.explanation}</p>
                    </div>
                  )}
                </div>
              )}
            </div>

          /* 7. TABLE (Defaults to Recall Mode with hidden answer cells!) */
          ) : isTable && tableData ? (
            <StudyNoteTableView headers={tableData.headers} rows={tableData.rows} defaultRecallMode />

          /* 8. READING PASSAGES & GENERAL STUDY NOTES (Concept, Cheat Sheet, Summary, Formula, Code Snippet) */
          ) : (
            hasRealText && (
              <div className="text-sm sm:text-[15px] leading-relaxed text-slate-800 dark:text-slate-100">
                <FormattedStudyText
                  text={rawContent}
                  richContent={note.richContentHtml}
                  preserveCodeWhitespace={note.category === "code_snippet"}
                />
              </div>
            )
          )}

          {/* Attached Images (shown after reveal for Definition/QA/Fill-in-Blank if screenshots belong to the answer, or always for non-hidden study notes) */}
          {imageCount > 0 && note.screenshots && (!isQa && !isDefinition && !isFillInBlank || answerRevealed) && (
            <div className="space-y-2.5">
              {hasRealText && (
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-200 dark:border-white/10">
                  Attached Images ({imageCount})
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
                      alt={`${note.title || "Note"} image ${idx + 1}`}
                      loading="eager"
                      className="w-full max-h-[480px] object-contain mx-auto bg-black/5 dark:bg-black/40"
                    />
                  </button>
                ))}
              </div>
            </div>
          )}

          {note.keyTerms && note.keyTerms.length > 0 && (!isDefinition || answerRevealed) && (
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
                title={`Schedule next review in ${previews[btn.key]}`}
              >
                <span>{btn.label}</span>
                <span className="opacity-75 font-mono text-[11px] tabular-nums">· {previews[btn.key]}</span>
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
              {isReadingPassage ? "Done Reading" : "Done"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
