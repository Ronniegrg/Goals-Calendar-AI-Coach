import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeftRight,
  Brain,
  CheckCircle2,
  Eye,
  HelpCircle,
  Keyboard,
  ListChecks,
  Loader2,
  Lock,
  RotateCcw,
  Sparkles,
  Trophy,
  X,
  XCircle
} from "lucide-react";
import { SrsRating, StudyArtifactNote } from "../types";
import {
  buildLockItInDeck,
  buildLockItInHint,
  checkLockItInTypedAnswer,
  getLockItInMeta,
  LockItInCard,
  LockItInDirection,
  LockItInMode
} from "../lib/lockItIn";
import { splitFillInBlankSegments } from "../lib/fillInBlank";
import { FormattedStudyText } from "./StudyNoteTextEditor";

interface LockItInRecallModalProps {
  note: StudyArtifactNote;
  allNotes?: StudyArtifactNote[];
  onClose: () => void;
  onRateNote?: (noteId: string, rating: SrsRating) => void;
  onGenerateAiQuiz?: (note: StudyArtifactNote) => Promise<void> | void;
  isGeneratingAiQuiz?: boolean;
}

type AnswerStatus = "idle" | "correct" | "correct_hint" | "wrong" | "revealed";

export const LockItInRecallModal: React.FC<LockItInRecallModalProps> = ({
  note,
  allNotes = [],
  onClose,
  onRateNote,
  onGenerateAiQuiz,
  isGeneratingAiQuiz = false
}) => {
  const meta = useMemo(() => getLockItInMeta(note), [note]);

  const [direction, setDirection] = useState<LockItInDirection>("forward");
  const [promptCol, setPromptCol] = useState<number>(0);
  const [answerCol, setAnswerCol] = useState<number>(
    meta.tableHeaders && meta.tableHeaders.length >= 2 ? 1 : 0
  );
  const [mode, setMode] = useState<LockItInMode>(meta.defaultMode);

  // Build & track queue
  const buildFreshQueue = useCallback(
    (dir: LockItInDirection, pCol: number, aCol: number) =>
      buildLockItInDeck(note, {
        direction: dir,
        allNotes,
        promptCol: pCol,
        answerCol: aCol
      }),
    [note, allNotes]
  );

  const [queue, setQueue] = useState<LockItInCard[]>(() =>
    buildFreshQueue("forward", 0, meta.tableHeaders && meta.tableHeaders.length >= 2 ? 1 : 0)
  );
  const [totalCards, setTotalCards] = useState<number>(() => queue.length);
  const [masteredIds, setMasteredIds] = useState<Set<string>>(() => new Set());
  const [attemptsCount, setAttemptsCount] = useState<number>(0);
  const [cleanFirstTryIds, setCleanFirstTryIds] = useState<Set<string>>(() => new Set());
  const [attemptedIds, setAttemptedIds] = useState<Set<string>>(() => new Set());
  const [missesCount, setMissesCount] = useState<number>(0);
  const [hintsUsedCount, setHintsUsedCount] = useState<number>(0);

  // Active card state
  const [typedGuess, setTypedGuess] = useState<string>("");
  const [selectedChoice, setSelectedChoice] = useState<number | null>(null);
  const [selectedMultiChoices, setSelectedMultiChoices] = useState<number[]>([]);
  const [status, setStatus] = useState<AnswerStatus>("idle");
  const [hintText, setHintText] = useState<string | null>(null);
  const [retypeInput, setRetypeInput] = useState<string>("");
  const [retypeDone, setRetypeDone] = useState<boolean>(false);
  const [ratedFeedback, setRatedFeedback] = useState<SrsRating | null>(null);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const retypeRef = useRef<HTMLInputElement | null>(null);
  const selfCheckTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  const activeCard = queue[0] || null;
  const isFinished = queue.length === 0 && totalCards > 0;
  const masteryPct = totalCards > 0 ? Math.round((masteredIds.size / totalCards) * 100) : 0;

  const effectiveMode: LockItInMode = useMemo(() => {
    if (!activeCard) return mode;
    if (activeCard.isMultipleSelect || activeCard.promptLabel === "True or False") return "choices";
    if (mode === "choices" && (!activeCard.options || activeCard.options.length < 2)) {
      return activeCard.preferSelfCheck ? "self_check" : "type";
    }
    if (mode === "type" && activeCard.preferSelfCheck) return "self_check";
    return mode;
  }, [activeCard, mode]);

  const resetActiveCardState = useCallback(() => {
    setTypedGuess("");
    setSelectedChoice(null);
    setSelectedMultiChoices([]);
    setStatus("idle");
    setHintText(null);
    setRetypeInput("");
    setRetypeDone(false);
  }, []);

  const restartDrill = useCallback(
    (
      nextDir: LockItInDirection = direction,
      nextPCol: number = promptCol,
      nextACol: number = answerCol
    ) => {
      const fresh = buildFreshQueue(nextDir, nextPCol, nextACol);
      setQueue(fresh);
      setTotalCards(fresh.length);
      setMasteredIds(new Set());
      setAttemptsCount(0);
      setCleanFirstTryIds(new Set());
      setAttemptedIds(new Set());
      setMissesCount(0);
      setHintsUsedCount(0);
      setRatedFeedback(null);
      resetActiveCardState();
    },
    [answerCol, buildFreshQueue, direction, promptCol, resetActiveCardState]
  );

  // Focus appropriate input whenever card changes
  useEffect(() => {
    if (!activeCard) return;
    const t = setTimeout(() => {
      if (status === "idle") {
        if (effectiveMode === "type") inputRef.current?.focus();
        else if (effectiveMode === "self_check") selfCheckTextareaRef.current?.focus();
      } else if ((status === "wrong" || status === "revealed") && effectiveMode === "type" && !retypeDone) {
        retypeRef.current?.focus();
      }
    }, 30);
    return () => clearTimeout(t);
  }, [activeCard?.id, effectiveMode, status, retypeDone]);

  const scheduleRequeue = useCallback((currentQueue: LockItInCard[], card: LockItInCard, offset = 2) => {
    const rest = currentQueue.slice(1);
    if (rest.length === 0) return [card];
    const insertAt = Math.min(offset, rest.length);
    return [...rest.slice(0, insertAt), card, ...rest.slice(insertAt)];
  }, []);

  const handleAdvance = useCallback(() => {
    if (!activeCard) return;
    if (status === "correct") {
      setMasteredIds((prev) => {
        const next = new Set(prev);
        next.add(activeCard.id);
        return next;
      });
      setQueue((prev) => prev.slice(1));
    } else if (status === "correct_hint") {
      // Passed with hint → shuffle back once so user proves recall cold
      setQueue((prev) => scheduleRequeue(prev, activeCard, 2));
    } else if (status === "wrong" || status === "revealed") {
      // Missed or peeked → must come back later in the session until answered cold
      setQueue((prev) => scheduleRequeue(prev, activeCard, 2));
    }
    resetActiveCardState();
  }, [activeCard, resetActiveCardState, scheduleRequeue, status]);

  const recordAttempt = useCallback(
    (cardId: string, passed: boolean, usedHint: boolean) => {
      setAttemptsCount((c) => c + 1);
      const isFirstAttempt = !attemptedIds.has(cardId);
      setAttemptedIds((prev) => {
        const next = new Set(prev);
        next.add(cardId);
        return next;
      });
      if (passed && !usedHint && isFirstAttempt) {
        setCleanFirstTryIds((prev) => {
          const next = new Set(prev);
          next.add(cardId);
          return next;
        });
      }
      if (!passed) {
        setMissesCount((c) => c + 1);
      }
    },
    [attemptedIds]
  );

  const handleCheckTyped = useCallback(() => {
    if (!activeCard || status !== "idle") return;
    if (!typedGuess.trim()) return;
    const ok = checkLockItInTypedAnswer(typedGuess, activeCard);
    const usedHint = Boolean(hintText);
    recordAttempt(activeCard.id, ok, usedHint);
    setStatus(ok ? (usedHint ? "correct_hint" : "correct") : "wrong");
  }, [activeCard, hintText, recordAttempt, status, typedGuess]);

  const handleSelectSingleChoice = useCallback(
    (idx: number) => {
      if (!activeCard || status !== "idle") return;
      setSelectedChoice(idx);
      const ok = idx === activeCard.correctOptionIndex;
      const usedHint = Boolean(hintText);
      recordAttempt(activeCard.id, ok, usedHint);
      setStatus(ok ? (usedHint ? "correct_hint" : "correct") : "wrong");
    },
    [activeCard, hintText, recordAttempt, status]
  );

  const handleSubmitMultiChoice = useCallback(() => {
    if (!activeCard || status !== "idle" || selectedMultiChoices.length === 0) return;
    const expected = [...(activeCard.correctOptionIndices || [])].sort((a, b) => a - b);
    const chosen = [...selectedMultiChoices].sort((a, b) => a - b);
    const ok =
      expected.length === chosen.length && expected.every((v, idx) => v === chosen[idx]);
    const usedHint = Boolean(hintText);
    recordAttempt(activeCard.id, ok, usedHint);
    setStatus(ok ? (usedHint ? "correct_hint" : "correct") : "wrong");
  }, [activeCard, hintText, recordAttempt, selectedMultiChoices, status]);

  const handleReveal = useCallback(() => {
    if (!activeCard || status !== "idle") return;
    recordAttempt(activeCard.id, false, true);
    setStatus("revealed");
  }, [activeCard, recordAttempt, status]);

  const handleShowHint = useCallback(() => {
    if (!activeCard || hintText) return;
    setHintText(buildLockItInHint(activeCard.answer));
    setHintsUsedCount((c) => c + 1);
  }, [activeCard, hintText]);

  const handleSelfCheckGrade = useCallback(
    (knewIt: boolean) => {
      if (!activeCard) return;
      const usedHint = Boolean(hintText);
      recordAttempt(activeCard.id, knewIt, usedHint);
      if (knewIt && !usedHint) {
        setMasteredIds((prev) => {
          const next = new Set(prev);
          next.add(activeCard.id);
          return next;
        });
        setQueue((prev) => prev.slice(1));
      } else {
        setQueue((prev) => scheduleRequeue(prev, activeCard, 2));
      }
      resetActiveCardState();
    },
    [activeCard, hintText, recordAttempt, resetActiveCardState, scheduleRequeue]
  );

  const handleCheckRetype = (val: string) => {
    setRetypeInput(val);
    if (activeCard && checkLockItInTypedAnswer(val, activeCard)) {
      setRetypeDone(true);
    }
  };

  // Keyboard shortcuts: Esc to close, Enter to advance after feedback, 1-4 for choices
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
        return;
      }
      if (!activeCard) return;
      if (status !== "idle" && e.key === "Enter" && !e.shiftKey) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === "INPUT" && (status === "wrong" || status === "revealed") && !retypeDone) {
          // Pressing Enter inside the retype box advances only if retyped or empty
          if (retypeInput.trim() && !checkLockItInTypedAnswer(retypeInput, activeCard)) {
            return;
          }
        }
        e.preventDefault();
        handleAdvance();
        return;
      }
      if (
        status === "idle" &&
        effectiveMode === "choices" &&
        !activeCard.isMultipleSelect &&
        activeCard.options
      ) {
        const num = Number(e.key);
        if (num >= 1 && num <= activeCard.options.length) {
          e.preventDefault();
          handleSelectSingleChoice(num - 1);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [
    activeCard,
    effectiveMode,
    handleAdvance,
    handleSelectSingleChoice,
    onClose,
    retypeDone,
    retypeInput,
    status
  ]);

  const handleChangeDirection = (nextDir: LockItInDirection) => {
    setDirection(nextDir);
    restartDrill(nextDir, promptCol, answerCol);
  };

  const handleChangeTableCols = (nextP: number, nextA: number) => {
    setPromptCol(nextP);
    setAnswerCol(nextA);
    restartDrill(direction, nextP, nextA);
  };

  const handleRate = (rating: SrsRating) => {
    if (!onRateNote) return;
    onRateNote(note.id, rating);
    setRatedFeedback(rating);
  };

  const suggestedRating: SrsRating = useMemo(() => {
    if (missesCount === 0 && hintsUsedCount === 0) return "easy";
    if (missesCount === 0) return "good";
    if (missesCount <= 2) return "hard";
    return "again";
  }, [hintsUsedCount, missesCount]);

  return (
    <div
      className="fixed inset-0 z-[80] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 animate-fadeIn"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Lock It In recall drill: ${note.title}`}
    >
      <div
        className="w-full max-w-2xl max-h-[92vh] bg-white dark:bg-[#101322] border border-slate-200 dark:border-white/12 rounded-2xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-white/10 bg-gradient-to-r from-amber-50/80 via-white to-emerald-50/60 dark:from-amber-950/25 dark:via-[#101322] dark:to-emerald-950/20 flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-700 dark:text-amber-300">
              <Lock className="w-3.5 h-3.5 shrink-0" />
              <span>Lock It In · Active Recall</span>
              {totalCards > 1 && (
                <span className="text-slate-500 dark:text-slate-400 font-medium tabular-nums">
                  · {masteredIds.size}/{totalCards} mastered
                </span>
              )}
            </div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white truncate">
              {note.title}
            </h3>
            {totalCards > 0 && (
              <div className="h-1.5 w-full max-w-xs rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden mt-1.5">
                <div
                  className="h-full bg-emerald-500 transition-all duration-300"
                  style={{ width: `${masteryPct}%` }}
                />
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Lock It In modal"
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-white/10 cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Control Bar (Direction, Table Columns, Mode) */}
        {!isFinished && (
          <div className="px-5 py-2.5 border-b border-slate-200/80 dark:border-white/8 bg-slate-50/80 dark:bg-[#0c0f1b] flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              {meta.supportsReverse && (
                <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-200/70 dark:bg-white/5 border border-slate-200 dark:border-white/10">
                  {(
                    [
                      { id: "forward", label: meta.forwardLabel },
                      { id: "reverse", label: meta.reverseLabel },
                      { id: "both", label: "Both Ways" }
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleChangeDirection(opt.id)}
                      className={`px-2 py-1 rounded-md font-medium whitespace-nowrap transition-colors cursor-pointer ${
                        direction === opt.id
                          ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs"
                          : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}

              {meta.isReversibleTable && meta.tableHeaders && meta.tableHeaders.length > 2 && (
                <div className="inline-flex items-center gap-1 text-[11px] text-slate-600 dark:text-slate-400">
                  <select
                    aria-label="Prompt column"
                    value={promptCol}
                    onChange={(e) => {
                      const nextP = Number(e.target.value);
                      const nextA = nextP === answerCol ? (nextP === 0 ? 1 : 0) : answerCol;
                      handleChangeTableCols(nextP, nextA);
                    }}
                    className="px-1.5 py-1 rounded-md bg-white dark:bg-[#14182a] border border-slate-200 dark:border-white/12 text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    {meta.tableHeaders.map((h, idx) => (
                      <option key={idx} value={idx}>
                        Ask: {h || `Col ${idx + 1}`}
                      </option>
                    ))}
                  </select>
                  <ArrowLeftRight className="w-3 h-3 shrink-0" />
                  <select
                    aria-label="Answer column"
                    value={answerCol}
                    onChange={(e) => {
                      const nextA = Number(e.target.value);
                      const nextP = nextA === promptCol ? (nextA === 0 ? 1 : 0) : promptCol;
                      handleChangeTableCols(nextP, nextA);
                    }}
                    className="px-1.5 py-1 rounded-md bg-white dark:bg-[#14182a] border border-slate-200 dark:border-white/12 text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    {meta.tableHeaders.map((h, idx) => (
                      <option key={idx} value={idx}>
                        Recall: {h || `Col ${idx + 1}`}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {/* Type vs Choices switch */}
            {activeCard &&
              !activeCard.isMultipleSelect &&
              activeCard.promptLabel !== "True or False" &&
              activeCard.options &&
              activeCard.options.length >= 2 && (
                <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-200/70 dark:bg-white/5 border border-slate-200 dark:border-white/10">
                  <button
                    type="button"
                    onClick={() => {
                      setMode("type");
                      resetActiveCardState();
                    }}
                    className={`px-2 py-1 rounded-md font-medium inline-flex items-center gap-1 cursor-pointer transition-colors ${
                      mode === "type"
                        ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs"
                        : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                    }`}
                  >
                    <Keyboard className="w-3 h-3" />
                    <span>Type</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode("choices");
                      resetActiveCardState();
                    }}
                    className={`px-2 py-1 rounded-md font-medium inline-flex items-center gap-1 cursor-pointer transition-colors ${
                      mode === "choices"
                        ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs"
                        : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                    }`}
                  >
                    <ListChecks className="w-3 h-3" />
                    <span>Choices</span>
                  </button>
                </div>
              )}
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
          {isFinished ? (
            <div className="text-center space-y-5 py-4">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-100 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-300 flex items-center justify-center">
                <Trophy className="w-7 h-7" />
              </div>
              <div className="space-y-1">
                <h4 className="text-xl font-bold text-slate-900 dark:text-white">
                  Locked In!
                </h4>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  You recalled every item cleanly from memory.
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2.5 max-w-md mx-auto">
                <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-700/30">
                  <div className="text-lg font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
                    {totalCards > 0 ? Math.round((cleanFirstTryIds.size / totalCards) * 100) : 100}%
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-400">First-Try</div>
                </div>
                <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-700/30">
                  <div className="text-lg font-bold text-amber-700 dark:text-amber-300 tabular-nums">
                    {missesCount}
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-400">Retries</div>
                </div>
                <div className="p-3 rounded-xl bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-700/30">
                  <div className="text-lg font-bold text-sky-700 dark:text-sky-300 tabular-nums">
                    {hintsUsedCount}
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-400">Hints</div>
                </div>
              </div>

              {onRateNote && (
                <div className="pt-2 space-y-2">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {ratedFeedback
                      ? `Anki review updated: ${ratedFeedback.toUpperCase()}`
                      : "Optional: update your Anki review schedule for this note"}
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    {(
                      [
                        { id: "again", label: "Again", cls: "border-rose-300 text-rose-700 hover:bg-rose-50 dark:border-rose-700/50 dark:text-rose-300 dark:hover:bg-rose-950/40" },
                        { id: "hard", label: "Hard", cls: "border-amber-300 text-amber-700 hover:bg-amber-50 dark:border-amber-700/50 dark:text-amber-300 dark:hover:bg-amber-950/40" },
                        { id: "good", label: "Good", cls: "border-emerald-300 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-700/50 dark:text-emerald-300 dark:hover:bg-emerald-950/40" },
                        { id: "easy", label: "Easy", cls: "border-sky-300 text-sky-700 hover:bg-sky-50 dark:border-sky-700/50 dark:text-sky-300 dark:hover:bg-sky-950/40" }
                      ] as const
                    ).map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => handleRate(r.id)}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${r.cls} ${
                          ratedFeedback === r.id
                            ? "ring-2 ring-offset-1 ring-emerald-500 dark:ring-offset-[#101322]"
                            : suggestedRating === r.id && !ratedFeedback
                            ? "ring-1 ring-emerald-400/70"
                            : ""
                        }`}
                      >
                        {r.label}
                        {suggestedRating === r.id && !ratedFeedback ? " ·" : ""}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => restartDrill()}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-white/12 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Drill Again</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="keep-white px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 !text-white text-xs font-semibold shadow-sm cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          ) : activeCard ? (
            <>
              {/* Prompt Card */}
              <div className="p-5 rounded-2xl bg-slate-50 dark:bg-[#171b30] border border-slate-200 dark:border-white/10 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                    {activeCard.promptLabel}
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    {queue.length} left in queue
                    {attemptedIds.has(activeCard.id) ? " · Retry" : ""}
                  </span>
                </div>

                {activeCard.isFillInBlank ? (
                  <p className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white leading-relaxed whitespace-pre-line">
                    {splitFillInBlankSegments(activeCard.prompt).map((seg, idx) =>
                      seg.type === "blank" ? (
                        <span
                          key={idx}
                          className="inline-block px-2.5 py-0.5 mx-1 rounded bg-amber-100 border-b-2 border-amber-500 text-amber-900 dark:bg-amber-500/20 dark:text-amber-200 font-mono text-sm"
                        >
                          ___
                        </span>
                      ) : (
                        <span key={idx}>{seg.value}</span>
                      )
                    )}
                  </p>
                ) : (
                  <p className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white leading-snug whitespace-pre-line">
                    {activeCard.prompt}
                  </p>
                )}

                {meta.isGeneralFallback && onGenerateAiQuiz && (
                  <div className="pt-2">
                    <button
                      type="button"
                      disabled={isGeneratingAiQuiz}
                      onClick={() => void onGenerateAiQuiz(note)}
                      className="px-3 py-1.5 rounded-lg bg-violet-50 hover:bg-violet-100 border border-violet-200 text-violet-700 dark:bg-violet-950/45 dark:hover:bg-violet-900/50 dark:border-violet-500/35 dark:text-violet-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {isGeneratingAiQuiz ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                      <span>{isGeneratingAiQuiz ? "Creating AI Quiz..." : "Or Generate AI Quiz From This Note"}</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Recall Interaction Area */}
              {effectiveMode === "type" && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <label
                      htmlFor="lock_it_in_input"
                      className="font-semibold text-slate-700 dark:text-slate-300"
                    >
                      Type the {activeCard.answerLabel}:
                    </label>
                    {hintText && (
                      <span className="text-sky-700 dark:text-sky-300 font-mono text-[11px] bg-sky-50 dark:bg-sky-950/40 px-2 py-0.5 rounded border border-sky-200 dark:border-sky-700/40">
                        Hint: {hintText}
                      </span>
                    )}
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (status === "idle") handleCheckTyped();
                      else handleAdvance();
                    }}
                    className="flex flex-col sm:flex-row gap-2"
                  >
                    <input
                      id="lock_it_in_input"
                      ref={inputRef}
                      type="text"
                      value={typedGuess}
                      onChange={(e) => setTypedGuess(e.target.value)}
                      disabled={status !== "idle"}
                      placeholder={`Type ${activeCard.answerLabel.toLowerCase()} from memory...`}
                      autoComplete="off"
                      className={`flex-1 px-4 py-2.5 rounded-xl border text-sm font-medium bg-white dark:bg-[#0b0e18] text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none transition-colors ${
                        status === "correct"
                          ? "border-emerald-500 ring-2 ring-emerald-500/20"
                          : status === "correct_hint"
                          ? "border-amber-500 ring-2 ring-amber-500/20"
                          : status === "wrong" || status === "revealed"
                          ? "border-rose-500 ring-2 ring-rose-500/20"
                          : "border-slate-300 dark:border-white/15 focus:border-amber-500"
                      }`}
                    />
                    {status === "idle" && (
                      <button
                        type="submit"
                        disabled={!typedGuess.trim()}
                        className="keep-white px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-45 !text-white text-xs font-semibold shadow-sm cursor-pointer whitespace-nowrap"
                      >
                        Check
                      </button>
                    )}
                  </form>

                  {status === "idle" && (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <button
                        type="button"
                        onClick={handleShowHint}
                        disabled={Boolean(hintText)}
                        className="px-2.5 py-1.5 rounded-lg text-sky-700 hover:bg-sky-50 dark:text-sky-300 dark:hover:bg-sky-950/35 disabled:opacity-45 font-medium inline-flex items-center gap-1 cursor-pointer"
                      >
                        <HelpCircle className="w-3.5 h-3.5" />
                        <span>{hintText ? "Hint shown" : "Need a hint?"}</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleReveal}
                        className="px-2.5 py-1.5 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-white dark:hover:bg-white/5 font-medium inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Show Answer</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {effectiveMode === "choices" && activeCard.options && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                    <span className="font-semibold">
                      {activeCard.isMultipleSelect
                        ? "Select all correct answers:"
                        : `Pick the matching ${activeCard.answerLabel}:`}
                    </span>
                    {!activeCard.isMultipleSelect && status === "idle" && (
                      <span className="text-[11px] hidden sm:inline">Keys 1–{activeCard.options.length}</span>
                    )}
                  </div>
                  <div className="grid grid-cols-1 gap-2">
                    {activeCard.options.map((opt, idx) => {
                      const isMulti = Boolean(activeCard.isMultipleSelect);
                      const isCorrectOpt = isMulti
                        ? Boolean(activeCard.correctOptionIndices?.includes(idx))
                        : idx === activeCard.correctOptionIndex;
                      const isChosen = isMulti
                        ? selectedMultiChoices.includes(idx)
                        : selectedChoice === idx;

                      let cls =
                        "border-slate-200 dark:border-white/12 bg-white dark:bg-[#14182b] text-slate-800 dark:text-slate-100 hover:border-amber-400 hover:bg-amber-50/40 dark:hover:bg-amber-950/20";
                      if (status !== "idle") {
                        if (isCorrectOpt) {
                          cls =
                            "border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200";
                        } else if (isChosen && !isCorrectOpt) {
                          cls =
                            "border-rose-500 bg-rose-50 dark:bg-rose-950/40 text-rose-900 dark:text-rose-200";
                        } else {
                          cls =
                            "border-slate-200/70 dark:border-white/8 bg-slate-50/60 dark:bg-white/[0.02] text-slate-500 dark:text-slate-500 opacity-75";
                        }
                      } else if (isChosen) {
                        cls =
                          "border-amber-500 bg-amber-50 dark:bg-amber-950/35 text-slate-900 dark:text-white";
                      }

                      return (
                        <button
                          key={idx}
                          type="button"
                          disabled={status !== "idle"}
                          onClick={() => {
                            if (isMulti) {
                              setSelectedMultiChoices((prev) =>
                                prev.includes(idx)
                                  ? prev.filter((i) => i !== idx)
                                  : [...prev, idx]
                              );
                            } else {
                              handleSelectSingleChoice(idx);
                            }
                          }}
                          className={`w-full text-left px-4 py-3 rounded-xl border text-sm font-medium transition-colors flex items-center gap-3 cursor-pointer disabled:cursor-default ${cls}`}
                        >
                          <span className="w-6 h-6 rounded-md bg-slate-100 dark:bg-white/10 text-xs font-bold flex items-center justify-center shrink-0">
                            {isMulti ? (isChosen ? "✓" : "") : idx + 1}
                          </span>
                          <span className="flex-1">{opt}</span>
                        </button>
                      );
                    })}
                  </div>
                  {activeCard.isMultipleSelect && status === "idle" && (
                    <div className="flex justify-end pt-1">
                      <button
                        type="button"
                        disabled={selectedMultiChoices.length === 0}
                        onClick={handleSubmitMultiChoice}
                        className="keep-white px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-45 !text-white text-xs font-semibold cursor-pointer"
                      >
                        Check Selected
                      </button>
                    </div>
                  )}
                </div>
              )}

              {effectiveMode === "self_check" && (
                <div className="space-y-3">
                  <textarea
                    ref={selfCheckTextareaRef}
                    rows={3}
                    value={typedGuess}
                    onChange={(e) => setTypedGuess(e.target.value)}
                    disabled={status !== "idle"}
                    placeholder="Try writing the key points from memory before revealing..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0b0e18] text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-amber-500"
                  />
                  {status === "idle" ? (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => setStatus("revealed")}
                        className="keep-white px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 !text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Reveal &amp; Compare</span>
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-3 p-4 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200 dark:border-emerald-700/35">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                        {activeCard.answerLabel}
                      </span>
                      <div className="text-sm text-slate-900 dark:text-slate-100 max-h-48 overflow-y-auto pr-1">
                        <FormattedStudyText text={activeCard.answer} />
                      </div>
                      <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-emerald-200/70 dark:border-emerald-700/30">
                        <button
                          type="button"
                          onClick={() => handleSelfCheckGrade(false)}
                          className="px-3.5 py-1.5 rounded-lg border border-rose-300 bg-white dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-xs font-semibold hover:bg-rose-50 cursor-pointer"
                        >
                          Still Learning (Retry)
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSelfCheckGrade(true)}
                          className="keep-white px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 !text-white text-xs font-semibold cursor-pointer"
                        >
                          Got It!
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Feedback Banner for Type / Choices modes */}
              {status !== "idle" && effectiveMode !== "self_check" && (
                <div
                  className={`p-4 rounded-xl border space-y-2.5 ${
                    status === "correct"
                      ? "bg-emerald-50 border-emerald-200 dark:bg-emerald-950/35 dark:border-emerald-700/40"
                      : status === "correct_hint"
                      ? "bg-amber-50 border-amber-200 dark:bg-amber-950/35 dark:border-amber-700/40"
                      : "bg-rose-50 border-rose-200 dark:bg-rose-950/35 dark:border-rose-700/40"
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    {status === "correct" ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    ) : status === "correct_hint" ? (
                      <Brain className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    ) : (
                      <XCircle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0 flex-1 space-y-1">
                      <p
                        className={`text-sm font-bold ${
                          status === "correct"
                            ? "text-emerald-900 dark:text-emerald-200"
                            : status === "correct_hint"
                            ? "text-amber-900 dark:text-amber-200"
                            : "text-rose-900 dark:text-rose-200"
                        }`}
                      >
                        {status === "correct"
                          ? "Locked in!"
                          : status === "correct_hint"
                          ? "Nice! We'll ask this once more without a hint."
                          : status === "revealed"
                          ? "Answer revealed — shuffled back for retry."
                          : "Not quite — shuffled back so you nail it cold."}
                      </p>
                      <p className="text-xs sm:text-sm text-slate-800 dark:text-slate-100">
                        <span className="font-semibold">{activeCard.answerLabel}:</span>{" "}
                        <span className="font-mono font-bold">{activeCard.answer}</span>
                      </p>
                      {activeCard.extraContext && (
                        <p className="text-xs text-slate-600 dark:text-slate-300 pt-0.5">
                          {activeCard.extraContext}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Quick retype reinforcement on missed Type cards */}
                  {(status === "wrong" || status === "revealed") && effectiveMode === "type" && (
                    <div className="pt-2 border-t border-rose-200/70 dark:border-rose-700/30 space-y-1.5">
                      <label className="text-[11px] font-semibold text-rose-800 dark:text-rose-200 flex items-center justify-between">
                        <span>Optional: type it once to reinforce memory</span>
                        {retypeDone && (
                          <span className="text-emerald-700 dark:text-emerald-300 font-bold">
                            Matched ✓
                          </span>
                        )}
                      </label>
                      <input
                        ref={retypeRef}
                        type="text"
                        value={retypeInput}
                        onChange={(e) => handleCheckRetype(e.target.value)}
                        placeholder={`Retype "${activeCard.answer}"`}
                        className={`w-full px-3 py-1.5 rounded-lg border text-xs bg-white dark:bg-[#0b0e18] text-slate-900 dark:text-white focus:outline-none ${
                          retypeDone
                            ? "border-emerald-500 ring-1 ring-emerald-400"
                            : "border-rose-300 dark:border-rose-700/50 focus:border-emerald-500"
                        }`}
                      />
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-1">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 hidden sm:inline">
                      Press Enter to continue
                    </span>
                    <button
                      type="button"
                      onClick={handleAdvance}
                      className="keep-white ml-auto px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 !text-white text-xs font-semibold cursor-pointer"
                    >
                      {queue.length <= 1 && status === "correct" ? "Finish" : "Next Card"}
                    </button>
                  </div>
                </div>
              )}
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
};
