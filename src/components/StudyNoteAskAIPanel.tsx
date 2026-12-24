import React, { useEffect, useRef, useState } from "react";
import {
  Sparkles,
  Send,
  Loader2,
  BookmarkPlus,
  FilePlus2,
  Check,
  X,
  Trash2,
  AlertCircle,
  MessageSquarePlus
} from "lucide-react";
import { StudyArtifactNote } from "../types";
import { FormattedStudyText } from "./StudyNoteTextEditor";
import { extractRetryAfterSeconds } from "../lib/localSmartPasteParser";

export interface StudyNoteAiTurn {
  id: string;
  role: "user" | "assistant";
  text: string;
  /** For assistant messages, remembers the exact question that prompted this answer */
  promptQuestion?: string;
  savedAsQa?: boolean;
  appendedToNote?: boolean;
  createdAt: string;
}

const STORAGE_PREFIX = "study_note_ai_chat_v1:";
const MAX_STORED_TURNS = 20;

function loadStoredTurns(noteId: string): StudyNoteAiTurn[] {
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + noteId);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter(
        (t) =>
          t &&
          typeof t.id === "string" &&
          (t.role === "user" || t.role === "assistant") &&
          typeof t.text === "string"
      );
    }
  } catch {
    // Ignore storage read errors
  }
  return [];
}

function saveStoredTurns(noteId: string, turns: StudyNoteAiTurn[]) {
  try {
    if (turns.length === 0) {
      localStorage.removeItem(STORAGE_PREFIX + noteId);
    } else {
      localStorage.setItem(STORAGE_PREFIX + noteId, JSON.stringify(turns.slice(-MAX_STORED_TURNS)));
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function getStudyNoteAiTurnCount(noteId: string): number {
  return loadStoredTurns(noteId).filter((t) => t.role === "assistant").length;
}

interface StudyNoteAskAIPanelProps {
  note: StudyArtifactNote;
  goalTitle?: string;
  goalCategory?: string;
  onSaveAsQaNote: (question: string, answer: string, sourceNote: StudyArtifactNote) => void;
  onAppendToNote: (question: string, answer: string, sourceNote: StudyArtifactNote) => void;
  onClose?: () => void;
  compact?: boolean;
  headerTitle?: string;
  appendButtonLabel?: string;
  appendButtonDoneLabel?: string;
  isDraftComposer?: boolean;
  hasDraftContent?: boolean;
}

const QUESTION_STARTERS = [
  "Why is this the answer?",
  "Explain this simpler",
  "Give a real example",
  "Common mistake to avoid"
];

const NOTE_STARTERS = [
  "Explain this simpler",
  "Give a real example",
  "Key takeaway in 1 line",
  "How might this be tested?"
];

const GENERAL_STUDY_STARTERS = [
  "Explain a concept simply",
  "Give a real-world example",
  "Quiz me on this topic",
  "Summarize the key points"
];

const FOLLOW_UP_CHIPS = [
  "Give another example",
  "Break that down step by step",
  "Quiz me on this"
];

export const StudyNoteAskAIPanel: React.FC<StudyNoteAskAIPanelProps> = ({
  note,
  goalTitle = "Study Goal",
  goalCategory = "General",
  onSaveAsQaNote,
  onAppendToNote,
  onClose,
  compact = false,
  headerTitle,
  appendButtonLabel = "Append to Note",
  appendButtonDoneLabel = "Added to Note",
  isDraftComposer = false,
  hasDraftContent = true
}) => {
  const [turns, setTurns] = useState<StudyNoteAiTurn[]>(() => loadStoredTurns(note.id));
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const scrollEndRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSeconds]);

  // Sync turns if note.id changes
  useEffect(() => {
    setTurns(loadStoredTurns(note.id));
    setErrorMsg(null);
    setInput("");
    return () => {
      abortRef.current?.abort();
    };
  }, [note.id]);

  // Focus input on mount
  useEffect(() => {
    requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  }, [note.id]);

  // Persist thread changes
  useEffect(() => {
    saveStoredTurns(note.id, turns);
  }, [note.id, turns]);

  // Auto-scroll to latest message
  useEffect(() => {
    if (turns.length > 0 || isLoading) {
      scrollEndRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [turns.length, isLoading]);

  const isQuizOrQaNote = [
    "multiple_choice",
    "multiple_select",
    "true_false",
    "qa",
    "fill_in_blank"
  ].includes(note.category);

  const sendQuestion = async (questionText?: string) => {
    const trimmed = (questionText ?? input).trim();
    if (trimmed.length < 2 || isLoading) return;
    if (cooldownSeconds > 0) {
      setErrorMsg(`Gemini rate limit active. Please wait ${cooldownSeconds}s before asking again.`);
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const userTurn: StudyNoteAiTurn = {
      id: `u_${Date.now()}`,
      role: "user",
      text: trimmed,
      createdAt: new Date().toISOString()
    };

    const historySnapshot = turns.map((t) => ({ role: t.role, text: t.text }));
    setTurns((prev) => [...prev, userTurn]);
    setInput("");
    setErrorMsg(null);
    setIsLoading(true);

    try {
      const res = await fetch("/api/coach/ask-about-note", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          question: trimmed,
          goalTitle,
          goalCategory,
          history: historySnapshot,
          note: {
            id: note.id,
            title: note.title,
            category: note.category,
            chapterTitle: note.chapterTitle,
            question: note.question,
            answer: note.answer,
            explanation: note.explanation,
            term: note.term,
            definition: note.definition,
            options: note.options,
            content: note.content,
            url: note.url,
            urlNotes: note.urlNotes
          }
        })
      });

      const data = await res.json().catch(() => ({}));
      if (controller.signal.aborted) return;

      if (!res.ok || !data?.answer) {
        const msg = data?.error || "Could not get an AI response. Please try again.";
        if (res.status === 429 || /rate\s*limit|quota|resource_exhausted|429/i.test(msg)) {
          setCooldownSeconds(extractRetryAfterSeconds(msg, 45));
        }
        setErrorMsg(msg);
        return;
      }

      const aiTurn: StudyNoteAiTurn = {
        id: `a_${Date.now()}`,
        role: "assistant",
        text: String(data.answer).trim(),
        promptQuestion: trimmed,
        createdAt: new Date().toISOString()
      };
      setTurns((prev) => [...prev, aiTurn]);
    } catch (err: any) {
      if (err?.name === "AbortError") return;
      setErrorMsg("Network error while asking AI. Please try again.");
    } finally {
      if (abortRef.current === controller) {
        setIsLoading(false);
        requestAnimationFrame(() => {
          inputRef.current?.focus();
        });
      }
    }
  };

  const handleSaveAsQa = (turn: StudyNoteAiTurn) => {
    const qText =
      turn.promptQuestion ||
      `Question about "${note.question || note.term || note.title}"`;
    onSaveAsQaNote(qText, turn.text, note);
    setTurns((prev) =>
      prev.map((t) => (t.id === turn.id ? { ...t, savedAsQa: true } : t))
    );
  };

  const handleAppend = (turn: StudyNoteAiTurn) => {
    const qText =
      turn.promptQuestion ||
      `Follow-up on "${note.question || note.term || note.title}"`;
    onAppendToNote(qText, turn.text, note);
    setTurns((prev) =>
      prev.map((t) => (t.id === turn.id ? { ...t, appendedToNote: true } : t))
    );
  };

  const handleClearThread = () => {
    abortRef.current?.abort();
    setIsLoading(false);
    setTurns([]);
    setErrorMsg(null);
    saveStoredTurns(note.id, []);
    requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  };

  const starters =
    isDraftComposer && !hasDraftContent
      ? GENERAL_STUDY_STARTERS
      : isQuizOrQaNote
      ? QUESTION_STARTERS
      : NOTE_STARTERS;

  const resolvedHeaderTitle =
    headerTitle ||
    (isDraftComposer
      ? hasDraftContent
        ? "Ask AI about your draft"
        : "Ask AI while studying"
      : `Ask AI about this ${isQuizOrQaNote ? "question" : "note"}`);

  return (
    <div
      className={`${isDraftComposer ? "" : "mt-3"} rounded-xl border border-violet-300/80 dark:border-violet-500/35 bg-violet-50/60 dark:bg-[#14172a] ${
        compact ? "p-2.5 space-y-2" : "p-3.5 space-y-2.5"
      } animate-fadeIn`}
      onClick={(e) => e.stopPropagation()}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-violet-200/80 dark:border-violet-500/20">
        <div className="flex items-center gap-1.5 min-w-0">
          <Sparkles className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400 shrink-0" />
          <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
            {resolvedHeaderTitle}
          </span>
          {turns.length > 0 && (
            <span className="text-[10px] font-medium text-violet-700 dark:text-violet-300 shrink-0 tabular-nums">
              · {turns.filter((t) => t.role === "assistant").length} {turns.filter((t) => t.role === "assistant").length === 1 ? "reply" : "replies"}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {turns.length > 0 && (
            <button
              type="button"
              onClick={handleClearThread}
              className="px-1.5 py-0.5 rounded-md text-[10.5px] font-medium text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:text-slate-400 dark:hover:text-rose-300 dark:hover:bg-rose-950/40 inline-flex items-center gap-1 transition-colors cursor-pointer"
              title="Clear AI conversation for this note"
            >
              <Trash2 className="w-3 h-3" />
              <span className="hidden sm:inline">Clear</span>
            </button>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white rounded-md hover:bg-slate-200/70 dark:hover:bg-white/10 transition-colors cursor-pointer"
              title="Close Ask AI"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Starter prompt chips when thread is empty */}
      {turns.length === 0 && (
        <div className="flex flex-wrap gap-1.5">
          {starters.map((chip) => (
            <button
              key={chip}
              type="button"
              disabled={isLoading || cooldownSeconds > 0}
              onClick={() => void sendQuestion(chip)}
              className="px-2.5 py-1 rounded-lg bg-white hover:bg-violet-100/80 dark:bg-slate-900/80 dark:hover:bg-violet-900/40 border border-violet-200 dark:border-violet-500/30 text-[11px] font-medium text-violet-800 dark:text-violet-200 transition-colors cursor-pointer disabled:opacity-50"
            >
              {chip}
            </button>
          ))}
        </div>
      )}

      {/* Conversation thread */}
      {(turns.length > 0 || isLoading) && (
        <div className="max-h-72 overflow-y-auto pr-1 space-y-2.5 custom-scrollbar">
          {turns.map((turn) =>
            turn.role === "user" ? (
              <div key={turn.id} className="flex justify-end">
                <div className="max-w-[88%] px-3 py-2 rounded-xl rounded-br-sm bg-violet-600 text-white text-xs leading-relaxed whitespace-pre-wrap keep-white !text-white shadow-xs">
                  {turn.text}
                </div>
              </div>
            ) : (
              <div
                key={turn.id}
                className="rounded-xl rounded-bl-sm bg-white dark:bg-[#0d1020] border border-slate-200 dark:border-white/10 p-3 space-y-2.5 shadow-xs"
              >
                <div className="text-xs text-slate-800 dark:text-slate-100 leading-relaxed">
                  <FormattedStudyText text={turn.text} />
                </div>

                {/* Save options for this specific AI answer */}
                <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100 dark:border-white/10">
                  <button
                    type="button"
                    onClick={() => handleSaveAsQa(turn)}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                      turn.savedAsQa
                        ? "bg-emerald-50 border-emerald-300 text-emerald-800 dark:bg-emerald-950/40 dark:border-emerald-500/40 dark:text-emerald-300"
                        : "bg-emerald-600/10 hover:bg-emerald-600/20 border-emerald-300 dark:border-emerald-500/35 text-emerald-800 dark:text-emerald-200"
                    }`}
                    title="Save this question and AI answer as a new Q&A note in your Study Hub"
                  >
                    {turn.savedAsQa ? (
                      <>
                        <Check className="w-3 h-3" />
                        <span>Saved as Q&amp;A</span>
                      </>
                    ) : (
                      <>
                        <BookmarkPlus className="w-3 h-3" />
                        <span>Save as Q&amp;A</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleAppend(turn)}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                      turn.appendedToNote
                        ? "bg-indigo-50 border-indigo-300 text-indigo-800 dark:bg-indigo-950/40 dark:border-indigo-500/40 dark:text-indigo-300"
                        : "bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-700 dark:bg-white/5 dark:hover:bg-white/10 dark:border-white/15 dark:text-slate-200"
                    }`}
                    title="Append this question and AI answer directly into this note"
                  >
                    {turn.appendedToNote ? (
                      <>
                        <Check className="w-3 h-3" />
                        <span>{appendButtonDoneLabel}</span>
                      </>
                    ) : (
                      <>
                        <FilePlus2 className="w-3 h-3" />
                        <span>{appendButtonLabel}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )
          )}

          {isLoading && (
            <div className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-white dark:bg-[#0d1020] border border-slate-200 dark:border-white/10 text-xs text-slate-600 dark:text-slate-300">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-violet-600 dark:text-violet-400" />
              <span>Thinking...</span>
            </div>
          )}
          <div ref={scrollEndRef} />
        </div>
      )}

      {/* Quick follow-up chips after at least one reply */}
      {turns.some((t) => t.role === "assistant") && !isLoading && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10.5px] font-medium text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
            <MessageSquarePlus className="w-3 h-3" />
            <span>Follow up:</span>
          </span>
          {FOLLOW_UP_CHIPS.map((chip) => (
            <button
              key={chip}
              type="button"
              disabled={cooldownSeconds > 0}
              onClick={() => void sendQuestion(chip)}
              className="px-2 py-0.5 rounded-md bg-white/90 hover:bg-violet-100/80 dark:bg-slate-900/70 dark:hover:bg-violet-900/40 border border-slate-200 dark:border-violet-500/25 text-[10.5px] font-medium text-slate-700 dark:text-violet-200 transition-colors cursor-pointer disabled:opacity-50"
            >
              {chip}
            </button>
          ))}
        </div>
      )}

      {errorMsg && (
        <div className="px-2.5 py-1.5 rounded-lg bg-rose-500/12 border border-rose-500/35 text-rose-700 dark:text-rose-300 text-xs flex items-start gap-2">
          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Input box for asking initial or follow-up questions */}
      <div className="flex items-end gap-1.5">
        <textarea
          ref={inputRef}
          rows={1}
          value={input}
          onChange={(e) => {
            setInput(e.target.value);
            if (errorMsg) setErrorMsg(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              e.stopPropagation();
              void sendQuestion();
            }
          }}
          placeholder={
            turns.length > 0
              ? "Ask a follow-up question about this note..."
              : `Ask a question about this ${isQuizOrQaNote ? "question" : "note"}...`
          }
          className="flex-1 min-w-0 text-xs px-3 py-2 rounded-lg bg-white dark:bg-[#090c15] border border-slate-300 dark:border-white/15 text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-violet-500 resize-none custom-scrollbar"
        />
        <button
          type="button"
          onClick={() => void sendQuestion()}
          disabled={isLoading || input.trim().length < 2 || cooldownSeconds > 0}
          className="keep-white h-[34px] px-3 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-45 !text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer"
          title="Send question (Enter)"
        >
          {cooldownSeconds > 0 ? (
            <span className="tabular-nums">{cooldownSeconds}s</span>
          ) : (
            <>
              {isLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{turns.length > 0 ? "Ask Follow-Up" : "Ask"}</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
};
