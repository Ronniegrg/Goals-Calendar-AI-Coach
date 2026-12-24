import React, { useEffect, useRef, useState } from "react";
import {
  Sparkles,
  Loader2,
  CheckCircle2,
  Check,
  X,
  XCircle,
  ClipboardPaste,
  AlertCircle,
  SlidersHorizontal,
  Save
} from "lucide-react";

import { StudyArtifactNote } from "../types";
import { tryParseLocally, extractRetryAfterSeconds } from "../lib/localSmartPasteParser";

export type SmartPasteNoteType = "auto" | ParsedQuestionDraft["questionType"];

const PREFERRED_TYPE_STORAGE_KEY = "ai_smart_paste_preferred_type_v1";

const NOTE_TYPE_OPTIONS: Array<{
  id: SmartPasteNoteType;
  label: string;
  fullLabel: string;
}> = [
  { id: "auto", label: "Auto", fullLabel: "Auto-detect" },
  { id: "multiple_choice", label: "MCQ", fullLabel: "Multiple Choice" },
  { id: "multiple_select", label: "Multi", fullLabel: "Multiple Select" },
  { id: "true_false", label: "T/F", fullLabel: "True / False" },
  { id: "qa", label: "Q&A", fullLabel: "Question & Answer" },
  { id: "definition", label: "Def", fullLabel: "Definition" },
  { id: "concept", label: "Concept", fullLabel: "Concept Breakdown" }
];

function getPlaceholderForType(type: SmartPasteNoteType): string {
  switch (type) {
    case "multiple_choice":
      return "Paste a Multiple Choice question and its options (A/B/C/D or plain lines, with or without the answer)...";
    case "multiple_select":
      return "Paste a Select-All / Multi-Select question and its choices (with or without marked answers)...";
    case "true_false":
      return "Paste a True / False statement or question (with or without the answer)...";
    case "qa":
      return "Paste a question (or question + answer) to save as a Q&A review card...";
    case "definition":
      return "Paste a term + definition (e.g. \"DNS: Translates domain names to IP addresses\") or just a term...";
    case "concept":
      return "Paste notes, a paragraph, bullet points, or a topic to structure as a Concept Breakdown...";
    default:
      return (
        "Paste a quiz question, a term/definition, or study notes...\nExamples:\n• MCQ / Multi-Select / T/F (with or without answers)\n• Definition: \"Zero Trust Architecture\" or \"DNS: Translates domain names to IP addresses\"\n• Concept: Paste a paragraph or topic like \"TCP 3-Way Handshake\""
      );
  }
}

export interface ParsedQuestionDraft {
  questionType: "multiple_choice" | "multiple_select" | "true_false" | "qa" | "definition" | "concept";
  question: string;
  answer?: string;
  options: string[];
  correctOptionIndex: number;
  correctOptionIndices: number[];
  trueFalseAnswer: "true" | "false";
  term?: string;
  definition?: string;
  title?: string;
  content?: string;
  explanation: string;
  answerSource: "explicit_in_text" | "ai_inferred";
  confidence: "high" | "medium" | "low";
}

export function buildStudyArtifactNoteFromParsedQuestion(
  draft: ParsedQuestionDraft,
  chapterTitle?: string
): StudyArtifactNote {
  const trimmedExplanation = draft.explanation.trim();
  const nowIso = new Date().toISOString();
  const id = `note_${Date.now()}`;

  if (draft.questionType === "definition") {
    const trimmedTerm = (draft.term || draft.question || draft.title || "").trim();
    const trimmedDefinition = (draft.definition || draft.content || draft.answer || trimmedExplanation || "").trim();
    return {
      id,
      title: trimmedTerm,
      category: "definition",
      content: `${trimmedTerm}: ${trimmedDefinition}`,
      term: trimmedTerm,
      definition: trimmedDefinition,
      chapterTitle: chapterTitle || undefined,
      createdAt: nowIso,
      updatedAt: nowIso
    };
  }

  if (draft.questionType === "concept") {
    const trimmedTitle = (draft.title || draft.term || draft.question || "").trim();
    const trimmedContent = (draft.content || draft.definition || draft.answer || trimmedExplanation || "").trim();
    return {
      id,
      title: trimmedTitle,
      category: "concept",
      content: trimmedContent,
      chapterTitle: chapterTitle || undefined,
      createdAt: nowIso,
      updatedAt: nowIso
    };
  }

  const trimmedQuestion = draft.question.trim();

  if (draft.questionType === "qa") {
    const trimmedAnswer = (draft.answer || draft.content || draft.definition || trimmedExplanation || "").trim();
    return {
      id,
      title: trimmedQuestion,
      category: "qa",
      content: `Q: ${trimmedQuestion}\n\nA: ${trimmedAnswer}${
        trimmedExplanation && trimmedExplanation !== trimmedAnswer ? `\n\nExplanation: ${trimmedExplanation}` : ""
      }`,
      question: trimmedQuestion,
      answer: trimmedAnswer,
      explanation: trimmedExplanation && trimmedExplanation !== trimmedAnswer ? trimmedExplanation : undefined,
      chapterTitle: chapterTitle || undefined,
      createdAt: nowIso,
      updatedAt: nowIso
    };
  }

  if (draft.questionType === "true_false") {
    const answerLabel = draft.trueFalseAnswer === "false" ? "False" : "True";
    const tfIdx = draft.trueFalseAnswer === "false" ? 1 : 0;
    return {
      id,
      title: trimmedQuestion,
      category: "true_false",
      content: `Statement: ${trimmedQuestion}\n\nAnswer: ${answerLabel}${
        trimmedExplanation ? `\n\nExplanation: ${trimmedExplanation}` : ""
      }`,
      question: trimmedQuestion,
      answer: answerLabel,
      explanation: trimmedExplanation || undefined,
      options: ["True", "False"],
      correctOptionIndex: tfIdx,
      chapterTitle: chapterTitle || undefined,
      createdAt: nowIso,
      updatedAt: nowIso
    };
  }

  const cleanedOptions = draft.options.map((o) => o.trim()).filter(Boolean);
  const formattedChoices = cleanedOptions
    .map((opt, idx) => `${String.fromCharCode(65 + idx)}) ${opt}`)
    .join("\n");

  if (draft.questionType === "multiple_select") {
    const validIndices = Array.from(
      new Set(
        draft.correctOptionIndices.filter((i) => i >= 0 && i < cleanedOptions.length)
      )
    ).sort((a, b) => a - b);
    const resolvedIndices = validIndices.length > 0 ? validIndices : [0];
    const trimmedAnswer = resolvedIndices.map((i) => cleanedOptions[i]).filter(Boolean).join(", ");
    const correctLabel = resolvedIndices
      .map((i) => `${String.fromCharCode(65 + i)}) ${cleanedOptions[i]}`)
      .join(", ");
    return {
      id,
      title: trimmedQuestion,
      category: "multiple_select",
      content: `Q: ${trimmedQuestion}${formattedChoices ? `\n\n${formattedChoices}` : ""}\n\nCorrect Answers: ${correctLabel}${
        trimmedExplanation ? `\n\nExplanation: ${trimmedExplanation}` : ""
      }`,
      question: trimmedQuestion,
      answer: trimmedAnswer,
      explanation: trimmedExplanation || undefined,
      options: cleanedOptions,
      correctOptionIndex: resolvedIndices[0],
      correctOptionIndices: resolvedIndices,
      chapterTitle: chapterTitle || undefined,
      createdAt: nowIso,
      updatedAt: nowIso
    };
  }

  const safeIdx =
    draft.correctOptionIndex >= 0 && draft.correctOptionIndex < cleanedOptions.length
      ? draft.correctOptionIndex
      : 0;
  const trimmedAnswer = cleanedOptions[safeIdx] || "";
  const correctLabel = `${String.fromCharCode(65 + safeIdx)}) ${trimmedAnswer}`;
  return {
    id,
    title: trimmedQuestion,
    category: "multiple_choice",
    content: `Q: ${trimmedQuestion}${formattedChoices ? `\n\n${formattedChoices}` : ""}\n\nCorrect Answer: ${correctLabel}${
      trimmedExplanation ? `\n\nExplanation: ${trimmedExplanation}` : ""
    }`,
    question: trimmedQuestion,
    answer: trimmedAnswer,
    explanation: trimmedExplanation || undefined,
    options: cleanedOptions,
    correctOptionIndex: safeIdx,
    chapterTitle: chapterTitle || undefined,
    createdAt: nowIso,
    updatedAt: nowIso
  };
}

interface SmartQuestionPastePanelProps {
  goalTitle?: string;
  goalCategory?: string;
  compact?: boolean;
  onApplyToForm: (draft: ParsedQuestionDraft) => void;
  onSaveDirect: (draft: ParsedQuestionDraft) => Promise<boolean> | boolean;
  onClose: () => void;
}

export const SmartQuestionPastePanel: React.FC<SmartQuestionPastePanelProps> = ({
  goalTitle = "Study Goal",
  goalCategory = "General",
  compact = false,
  onApplyToForm,
  onSaveDirect,
  onClose
}) => {
  const [rawText, setRawText] = useState("");
  const [preferredType, setPreferredType] = useState<SmartPasteNoteType>(() => {
    try {
      const saved = localStorage.getItem(PREFERRED_TYPE_STORAGE_KEY);
      if (saved && NOTE_TYPE_OPTIONS.some((o) => o.id === saved)) {
        return saved as SmartPasteNoteType;
      }
    } catch {}
    return "auto";
  });
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);
  const [preview, setPreview] = useState<ParsedQuestionDraft | null>(null);
  const [parsedLocally, setParsedLocally] = useState(false);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const pasteTextareaRef = useRef<HTMLTextAreaElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    requestAnimationFrame(() => {
      pasteTextareaRef.current?.focus();
    });
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSeconds]);

  const analyzeQuestionText = async (
    textOverride?: string,
    typeOverride?: SmartPasteNoteType,
    forceAi = false
  ) => {
    const textToAnalyze = (textOverride !== undefined ? textOverride : rawText).trim();
    const activeType = typeOverride ?? preferredType;
    if (textToAnalyze.length < 2) {
      setErrorMsg("Paste a question, term, or study note first.");
      return;
    }

    // Try instant local parsing first to save Gemini quota & eliminate latency
    if (!forceAi) {
      const localParsed = tryParseLocally(textToAnalyze, activeType);
      if (localParsed) {
        abortRef.current?.abort();
        setIsAnalyzing(false);
        setErrorMsg(null);
        setSavedBanner(null);
        setParsedLocally(true);
        setPreview(localParsed);
        return;
      }
    }

    if (cooldownSeconds > 0) {
      setErrorMsg(`Gemini rate limit active. Please wait ${cooldownSeconds}s before retrying.`);
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsAnalyzing(true);
    setErrorMsg(null);
    setSavedBanner(null);
    setParsedLocally(false);

    try {
      const res = await fetch("/api/coach/parse-question", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          rawText: textToAnalyze,
          goalTitle,
          goalCategory,
          preferredType: activeType
        })
      });
      const data = await res.json().catch(() => ({}));
      if (controller.signal.aborted) return;
      if (!res.ok) {
        const msg = data?.error || "Could not parse this text. Check the pasted content and try again.";
        if (res.status === 429 || /rate\s*limit|quota|resource_exhausted|429/i.test(msg)) {
          setCooldownSeconds(extractRetryAfterSeconds(msg, 45));
        }
        setErrorMsg(msg);
        return;
      }
      if (!data?.parsed) {
        setErrorMsg("AI returned an unexpected format. Please try again.");
        return;
      }
      setParsedLocally(false);
      setPreview(data.parsed as ParsedQuestionDraft);
    } catch (err: any) {
      if (err?.name === "AbortError") return;
      setErrorMsg("Network error while analyzing. Please try again.");
    } finally {
      if (abortRef.current === controller) {
        setIsAnalyzing(false);
      }
    }
  };

  const handleSelectPreferredType = (nextType: SmartPasteNoteType) => {
    setPreferredType(nextType);
    try {
      localStorage.setItem(PREFERRED_TYPE_STORAGE_KEY, nextType);
    } catch {}
    if (errorMsg) setErrorMsg(null);
    if (savedBanner) setSavedBanner(null);
    requestAnimationFrame(() => {
      pasteTextareaRef.current?.focus();
    });
  };

  const handleTypeSwitch = (nextType: ParsedQuestionDraft["questionType"]) => {
    if (!preview || preview.questionType === nextType) return;

    if (nextType === "definition") {
      setPreview({
        ...preview,
        questionType: "definition",
        term: preview.term || preview.title || preview.question || "",
        definition: preview.definition || preview.answer || preview.content || preview.explanation || ""
      });
      return;
    }

    if (nextType === "concept") {
      setPreview({
        ...preview,
        questionType: "concept",
        title: preview.title || preview.term || preview.question || "",
        content: preview.content || preview.answer || preview.definition || preview.explanation || ""
      });
      return;
    }

    const fallbackQuestion = preview.question || preview.term || preview.title || "";

    if (nextType === "qa") {
      const selectedChoice =
        preview.options[preview.correctOptionIndex] || preview.options.find(Boolean) || "";
      setPreview({
        ...preview,
        questionType: "qa",
        question: fallbackQuestion,
        answer: preview.answer || selectedChoice || preview.definition || preview.content || preview.explanation || ""
      });
      return;
    }

    if (nextType === "true_false") {
      setPreview({
        ...preview,
        questionType: "true_false",
        question: fallbackQuestion,
        options: ["True", "False"],
        correctOptionIndex: preview.trueFalseAnswer === "false" ? 1 : 0,
        correctOptionIndices: [preview.trueFalseAnswer === "false" ? 1 : 0]
      });
      return;
    }

    const baseOptions =
      preview.questionType === "true_false" ||
      preview.questionType === "qa" ||
      preview.questionType === "definition" ||
      preview.questionType === "concept" ||
      preview.options.length < 2
        ? [preview.answer || "", "", "", ""]
        : preview.options;
    const validIdx = Math.min(Math.max(0, preview.correctOptionIndex), Math.max(0, baseOptions.length - 1));
    const validIndices =
      preview.correctOptionIndices.length > 0
        ? preview.correctOptionIndices.filter((i) => i >= 0 && i < baseOptions.length)
        : [validIdx];
    setPreview({
      ...preview,
      questionType: nextType,
      question: fallbackQuestion,
      options: baseOptions,
      correctOptionIndex: validIndices[0] ?? validIdx,
      correctOptionIndices: validIndices.length > 0 ? validIndices : [validIdx]
    });
  };

  const handleSavePreview = async () => {
    if (!preview || isSaving) return;

    if (preview.questionType === "definition") {
      if (!(preview.term || "").trim() || !(preview.definition || "").trim()) {
        setErrorMsg("Both term and definition are required.");
        return;
      }
    } else if (preview.questionType === "concept") {
      if (!(preview.title || "").trim() || !(preview.content || "").trim()) {
        setErrorMsg("Both concept title and content are required.");
        return;
      }
    } else if (preview.questionType === "qa") {
      if (!preview.question.trim() || !(preview.answer || "").trim()) {
        setErrorMsg("Both question and answer are required.");
        return;
      }
    } else {
      if (!preview.question.trim()) {
        setErrorMsg("Question text cannot be empty.");
        return;
      }
      if (preview.questionType !== "true_false") {
        const filledCount = preview.options.filter((o) => o.trim().length > 0).length;
        if (filledCount < 2) {
          setErrorMsg("Please keep at least 2 filled answer choices.");
          return;
        }
      }
    }

    setIsSaving(true);
    setErrorMsg(null);
    try {
      const saved = await onSaveDirect(preview);
      if (saved) {
        setRawText("");
        setPreview(null);
        setParsedLocally(false);
        setSavedBanner("Saved! Paste another question, definition, or concept below.");
        requestAnimationFrame(() => {
          pasteTextareaRef.current?.focus();
        });
      }
    } finally {
      setIsSaving(false);
    }
  };

  const detectedTypeLabel =
    preview?.questionType === "definition"
      ? "Definition"
      : preview?.questionType === "concept"
      ? "Concept Breakdown"
      : preview?.questionType === "qa"
      ? "Question & Answer"
      : preview?.questionType === "true_false"
      ? "True / False"
      : preview?.questionType === "multiple_select"
      ? "Multiple Select"
      : "Multiple Choice";

  const isNoteStyle =
    preview?.questionType === "definition" || preview?.questionType === "concept";

  const saveButtonLabel =
    preview?.questionType === "definition"
      ? "Save Definition"
      : preview?.questionType === "concept"
      ? "Save Concept"
      : preview?.questionType === "qa"
      ? "Save Q&A"
      : "Save Question";

  const selectedTypeMeta =
    NOTE_TYPE_OPTIONS.find((o) => o.id === preferredType) || NOTE_TYPE_OPTIONS[0];

  return (
    <div
      className={`rounded-xl border border-violet-300 dark:border-violet-500/40 bg-violet-50/70 dark:bg-[#17192b] ${
        compact ? "p-3 space-y-2.5" : "p-4 space-y-3"
      } animate-fadeIn`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Sparkles className="w-4 h-4 text-violet-600 dark:text-violet-400 shrink-0" />
          <span className="text-xs font-semibold text-slate-900 dark:text-white whitespace-nowrap">
            AI Smart Paste
          </span>
          <span className="hidden sm:inline text-[11px] text-slate-500 dark:text-slate-400 truncate">
            · {preferredType === "auto" ? "Auto-detects type & answer" : `Parsing as ${selectedTypeMeta.fullLabel}`}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white rounded-md hover:bg-slate-200/70 dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0"
          title="Close AI Paste"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {savedBanner && (
        <div className="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-emerald-800 dark:text-emerald-300 text-xs font-medium flex items-center gap-1.5">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>{savedBanner}</span>
        </div>
      )}

      {/* User-guided Note Type selector */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400 shrink-0">
          Note type:
        </span>
        <div
          className="flex flex-wrap items-center gap-0.5 bg-white/90 dark:bg-[#0b0e18] p-0.5 rounded-lg border border-slate-300/80 dark:border-white/15"
          role="radiogroup"
          aria-label="Tell AI which type of note this is"
        >
          {NOTE_TYPE_OPTIONS.map((opt) => {
            const isSelected = preferredType === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={isSelected}
                onClick={() => handleSelectPreferredType(opt.id)}
                title={
                  opt.id === "auto"
                    ? "Let AI automatically detect the note type"
                    : `Tell AI to parse pasted text as ${opt.fullLabel}`
                }
                className={`px-2 py-0.5 rounded-md text-[11px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  isSelected
                    ? "keep-white bg-violet-600 text-white !text-white shadow-xs"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-1.5">
        <textarea
          ref={pasteTextareaRef}
          rows={compact ? 4 : 5}
          placeholder={getPlaceholderForType(preferredType)}
          value={rawText}
          onChange={(e) => {
            setRawText(e.target.value);
            if (errorMsg) setErrorMsg(null);
            if (savedBanner) setSavedBanner(null);
          }}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
              e.preventDefault();
              e.stopPropagation();
              void analyzeQuestionText();
            }
          }}
          className="w-full text-xs p-2.5 rounded-lg bg-white dark:bg-[#0b0e18] border border-slate-300 dark:border-white/15 text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-violet-500 custom-scrollbar"
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            {preferredType === "auto"
              ? "Click Detect Type & Preview or press Ctrl+Enter to save quota"
              : `Click Parse as ${selectedTypeMeta.label} or press Ctrl+Enter to save quota`}
          </span>
          <div className="flex items-center gap-1.5">
            {(rawText.trim() || preview) && (
              <button
                type="button"
                onClick={() => {
                  setRawText("");
                  setPreview(null);
                  setParsedLocally(false);
                  setErrorMsg(null);
                  setSavedBanner(null);
                  pasteTextareaRef.current?.focus();
                }}
                className="px-2.5 py-1 rounded-lg text-[11px] font-medium text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-white/10 transition-colors cursor-pointer"
              >
                Clear
              </button>
            )}
            <button
              type="button"
              onClick={() => void analyzeQuestionText()}
              disabled={isAnalyzing || rawText.trim().length < 2 || cooldownSeconds > 0}
              className="keep-white px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-45 !text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              {isAnalyzing ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>{preferredType === "auto" ? "Detecting..." : "Parsing..."}</span>
                </>
              ) : cooldownSeconds > 0 ? (
                <span className="tabular-nums">Retry in {cooldownSeconds}s</span>
              ) : (
                <>
                  <ClipboardPaste className="w-3.5 h-3.5" />
                  <span>
                    {preferredType === "auto"
                      ? preview
                        ? "Re-detect & Preview"
                        : "Detect Type & Preview"
                      : preview
                      ? `Re-parse as ${selectedTypeMeta.label}`
                      : `Parse as ${selectedTypeMeta.label}`}
                  </span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="px-2.5 py-2 rounded-lg bg-rose-500/12 border border-rose-500/35 text-rose-700 dark:text-rose-300 text-xs flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {preview && (
        <div className="rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0e1120] p-3 space-y-2.5 shadow-xs">
          {/* Preview Header: Detected Type + Source Badge + Quick Override */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-white/10">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Preview:
              </span>
              <span className="px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-500/20 border border-indigo-200 dark:border-indigo-500/35 text-[11px] font-semibold text-indigo-700 dark:text-indigo-200">
                {detectedTypeLabel}
              </span>
              <span
                className={`px-2 py-0.5 rounded-md border text-[11px] font-medium ${
                  parsedLocally
                    ? "bg-teal-50 dark:bg-teal-500/15 border-teal-200 dark:border-teal-500/35 text-teal-700 dark:text-teal-300"
                    : preview.answerSource === "explicit_in_text"
                    ? "bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/35 text-emerald-700 dark:text-emerald-300"
                    : "bg-violet-50 dark:bg-violet-500/15 border-violet-200 dark:border-violet-500/35 text-violet-700 dark:text-violet-300"
                }`}
              >
                {parsedLocally
                  ? "Parsed locally · 0 AI calls"
                  : preview.answerSource === "explicit_in_text"
                  ? isNoteStyle
                    ? "Extracted from pasted text"
                    : "Answer found in pasted text"
                  : isNoteStyle
                  ? `AI-generated (${preview.confidence} confidence)`
                  : `AI-identified (${preview.confidence} confidence)`}
              </span>
              {parsedLocally && rawText.trim().length >= 2 && (
                <button
                  type="button"
                  disabled={isAnalyzing || cooldownSeconds > 0}
                  onClick={() => void analyzeQuestionText(undefined, undefined, true)}
                  className="px-2 py-0.5 rounded-md border border-violet-300 dark:border-violet-500/35 bg-violet-50 hover:bg-violet-100 dark:bg-violet-500/15 dark:hover:bg-violet-500/25 text-[11px] font-semibold text-violet-700 dark:text-violet-200 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {cooldownSeconds > 0 ? `Wait ${cooldownSeconds}s` : "Re-parse with AI"}
                </button>
              )}
            </div>

            {/* Quick Type Override */}
            <div className="flex items-center gap-0.5 bg-slate-100 dark:bg-white/5 p-0.5 rounded-lg border border-slate-200 dark:border-white/10 overflow-x-auto">
              {(
                [
                  { id: "multiple_choice", label: "MCQ" },
                  { id: "multiple_select", label: "Multi" },
                  { id: "true_false", label: "T/F" },
                  { id: "qa", label: "Q&A" },
                  { id: "definition", label: "Def" },
                  { id: "concept", label: "Concept" }
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => handleTypeSwitch(t.id)}
                  className={`px-2 py-0.5 rounded text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    preview.questionType === t.id
                      ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs"
                      : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {preview.questionType === "definition" ? (
            <div className="space-y-2">
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-sky-700 dark:text-sky-300">
                  Term / Concept
                </label>
                <input
                  type="text"
                  value={preview.term || ""}
                  onChange={(e) => setPreview({ ...preview, term: e.target.value })}
                  placeholder="Term or concept..."
                  className="w-full text-xs px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#090c15] border border-sky-300 dark:border-sky-700/50 text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                  Definition
                </label>
                <textarea
                  rows={3}
                  value={preview.definition || ""}
                  onChange={(e) => setPreview({ ...preview, definition: e.target.value })}
                  placeholder="Definition..."
                  className="w-full text-xs p-2 rounded-lg bg-slate-50 dark:bg-[#090c15] border border-emerald-300 dark:border-emerald-700/50 text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500 custom-scrollbar"
                />
              </div>
            </div>
          ) : preview.questionType === "concept" ? (
            <div className="space-y-2">
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-violet-700 dark:text-violet-300">
                  Concept Title
                </label>
                <input
                  type="text"
                  value={preview.title || ""}
                  onChange={(e) => setPreview({ ...preview, title: e.target.value })}
                  placeholder="Concept title..."
                  className="w-full text-xs px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#090c15] border border-slate-200 dark:border-white/12 text-slate-900 dark:text-white focus:outline-none focus:border-violet-500"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  Concept Breakdown / Study Note
                </label>
                <textarea
                  rows={4}
                  value={preview.content || ""}
                  onChange={(e) => setPreview({ ...preview, content: e.target.value })}
                  placeholder="Structured concept notes..."
                  className="w-full text-xs p-2 rounded-lg bg-slate-50 dark:bg-[#090c15] border border-slate-200 dark:border-white/12 text-slate-900 dark:text-white focus:outline-none focus:border-violet-500 custom-scrollbar"
                />
              </div>
            </div>
          ) : preview.questionType === "qa" ? (
            <div className="space-y-2">
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-amber-700 dark:text-amber-300">
                  Question
                </label>
                <textarea
                  rows={2}
                  value={preview.question}
                  onChange={(e) => setPreview({ ...preview, question: e.target.value })}
                  placeholder="Study question..."
                  className="w-full text-xs p-2 rounded-lg bg-slate-50 dark:bg-[#090c15] border border-amber-300 dark:border-amber-700/50 text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 custom-scrollbar"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                  Answer
                </label>
                <textarea
                  rows={3}
                  value={preview.answer || ""}
                  onChange={(e) => setPreview({ ...preview, answer: e.target.value })}
                  placeholder="Answer..."
                  className="w-full text-xs p-2 rounded-lg bg-slate-50 dark:bg-[#090c15] border border-emerald-300 dark:border-emerald-700/50 text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500 custom-scrollbar"
                />
              </div>
            </div>
          ) : (
            <>
              {/* Editable Question Stem Preview */}
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  {preview.questionType === "true_false" ? "Statement" : "Detected Question"}
                </label>
                <textarea
                  rows={2}
                  value={preview.question}
                  onChange={(e) => setPreview({ ...preview, question: e.target.value })}
                  className="w-full text-xs p-2 rounded-lg bg-slate-50 dark:bg-[#090c15] border border-slate-200 dark:border-white/12 text-slate-900 dark:text-white focus:outline-none focus:border-violet-500 custom-scrollbar"
                />
              </div>

              {/* Interactive Choices / True-False Answer Preview */}
              {preview.questionType === "true_false" ? (
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                    Detected Answer (Click to change)
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {(["true", "false"] as const).map((val) => {
                      const active = preview.trueFalseAnswer === val;
                      return (
                        <button
                          key={val}
                          type="button"
                          onClick={() =>
                            setPreview({
                              ...preview,
                              trueFalseAnswer: val,
                              correctOptionIndex: val === "true" ? 0 : 1,
                              correctOptionIndices: [val === "true" ? 0 : 1]
                            })
                          }
                          className={`py-1.5 px-3 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                            active
                              ? val === "true"
                                ? "keep-white bg-emerald-600 border-emerald-600 text-white !text-white shadow-xs"
                                : "keep-white bg-rose-600 border-rose-600 text-white !text-white shadow-xs"
                              : "bg-slate-50 dark:bg-[#090c15] border-slate-200 dark:border-white/12 text-slate-700 dark:text-slate-300 hover:border-emerald-400"
                          }`}
                        >
                          {val === "true" ? (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          ) : (
                            <XCircle className="w-3.5 h-3.5" />
                          )}
                          <span>{val === "true" ? "True" : "False"}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <label className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                    {preview.questionType === "multiple_select"
                      ? "Detected Choices & Correct Answers (Click letters to toggle)"
                      : "Detected Choices & Correct Answer (Click letter to change)"}
                  </label>
                  <div className="space-y-1.5">
                    {preview.options.map((opt, idx) => {
                      const isCorrect =
                        preview.questionType === "multiple_select"
                          ? preview.correctOptionIndices.includes(idx)
                          : preview.correctOptionIndex === idx;
                      return (
                        <div key={idx} className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              if (preview.questionType === "multiple_select") {
                                const exists = preview.correctOptionIndices.includes(idx);
                                const nextIndices = exists
                                  ? preview.correctOptionIndices.length > 1
                                    ? preview.correctOptionIndices.filter((i) => i !== idx)
                                    : preview.correctOptionIndices
                                  : [...preview.correctOptionIndices, idx].sort((a, b) => a - b);
                                setPreview({
                                  ...preview,
                                  correctOptionIndices: nextIndices,
                                  correctOptionIndex: nextIndices[0] ?? 0
                                });
                              } else {
                                setPreview({
                                  ...preview,
                                  correctOptionIndex: idx,
                                  correctOptionIndices: [idx]
                                });
                              }
                            }}
                            title={isCorrect ? "Marked correct" : "Mark as correct"}
                            className={`h-7 min-w-[28px] px-1.5 rounded-lg border text-xs font-mono font-bold flex items-center justify-center gap-1 shrink-0 transition-colors cursor-pointer ${
                              isCorrect
                                ? "keep-white bg-emerald-600 border-emerald-600 text-white !text-white shadow-xs"
                                : "bg-slate-50 dark:bg-[#090c15] border-slate-300 dark:border-white/15 text-slate-600 dark:text-slate-300 hover:border-emerald-400"
                            }`}
                          >
                            {preview.questionType === "multiple_select" && isCorrect && (
                              <Check className="w-2.5 h-2.5 text-white" />
                            )}
                            <span>{String.fromCharCode(65 + idx)}</span>
                          </button>
                          <input
                            type="text"
                            value={opt}
                            onChange={(e) => {
                              const nextOpts = [...preview.options];
                              nextOpts[idx] = e.target.value;
                              setPreview({ ...preview, options: nextOpts });
                            }}
                            className={`flex-1 min-w-0 text-xs px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#090c15] border text-slate-900 dark:text-white focus:outline-none ${
                              isCorrect
                                ? "border-emerald-400 dark:border-emerald-500/60 focus:border-emerald-500 font-medium"
                                : "border-slate-200 dark:border-white/12 focus:border-violet-500"
                            }`}
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Explanation Preview */}
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  Explanation (Optional)
                </label>
                <textarea
                  rows={2}
                  value={preview.explanation}
                  placeholder="Optional explanation..."
                  onChange={(e) => setPreview({ ...preview, explanation: e.target.value })}
                  className="w-full text-xs p-2 rounded-lg bg-slate-50 dark:bg-[#090c15] border border-slate-200 dark:border-white/12 text-slate-800 dark:text-slate-200 focus:outline-none focus:border-violet-500 custom-scrollbar"
                />
              </div>
            </>
          )}

          {/* Preview Footer Actions */}
          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => onApplyToForm(preview)}
              className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-white/8 dark:hover:bg-white/15 border border-slate-200 dark:border-white/15 text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Edit in Form</span>
            </button>
            <button
              type="button"
              onClick={() => void handleSavePreview()}
              disabled={isSaving}
              className="keep-white px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 !text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs"
            >
              {isSaving ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Saving...</span>
                </>
              ) : (
                <>
                  <Save className="w-3.5 h-3.5" />
                  <span>{saveButtonLabel}</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
