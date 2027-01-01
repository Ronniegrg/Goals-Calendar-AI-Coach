import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Check,
  Clock,
  Edit3,
  History,
  Lock,
  Search,
  Trash2,
  X
} from "lucide-react";
import { StudyArtifactNote } from "../types";
import { formatStudyNoteTypeLabel } from "../lib/noteDuplicateCheck";
import { StudyNoteTextEditor } from "./StudyNoteTextEditor";
import { TableNoteEditor } from "./TableNoteEditor";
import { createEmptyTableHeaders, createEmptyTableRows, formatTableAsMarkdown, normalizeTableDraft, resolveNoteTableData } from "../lib/tableNote";

export function deriveQuickNoteTitle(rawContent: string, hasScreenshots = false): string {
  const firstLine = (rawContent || "")
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)]|#{1,6})\s+/, "").trim())
    .find(Boolean);
  if (!firstLine) return hasScreenshots ? "Quick Screenshot Note" : "Quick Note";
  const stripped = firstLine
    .replace(/\*\*/g, "")
    .replace(/__/g, "")
    .replace(/~~/g, "")
    .replace(/==/g, "")
    .replace(/\{color:[a-z]+\}|\{\/color\}/gi, "")
    .replace(/`/g, "")
    .trim();
  if (!stripped) return hasScreenshots ? "Quick Screenshot Note" : "Quick Note";
  return stripped.length > 80 ? `${stripped.slice(0, 77).trimEnd()}...` : stripped;
}

function formatRelativeTime(iso?: string): string {
  if (!iso) return "";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "";
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 45) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} min ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} hr${diffHr === 1 ? "" : "s"} ago`;
  const d = new Date(ms);
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function getNoteTimestampMs(note: StudyArtifactNote): number {
  const updated = Date.parse(note.updatedAt || "");
  if (Number.isFinite(updated)) return updated;
  const created = Date.parse(note.createdAt || "");
  return Number.isFinite(created) ? created : 0;
}

function getNotePreview(note: StudyArtifactNote): string {
  if (note.category === "quick_note") {
    return (note.content || note.title || "").replace(/\s+/g, " ").trim();
  }
  if (note.category === "definition" || note.category === "abbreviation") {
    return `${note.term || note.title}: ${note.definition || note.content}`.replace(/\s+/g, " ").trim();
  }
  if (
    note.category === "qa" ||
    note.category === "fill_in_blank" ||
    note.category === "multiple_choice" ||
    note.category === "multiple_select" ||
    note.category === "true_false"
  ) {
    return `${note.question || note.title}${note.answer ? ` — ${note.answer}` : ""}`
      .replace(/\s+/g, " ")
      .trim();
  }
  if (note.category === "url") {
    return (note.urlNotes || note.url || note.content || "").replace(/\s+/g, " ").trim();
  }
  return (note.content || note.title || "").replace(/\s+/g, " ").trim();
}

function getCategoryBadgeTone(cat: StudyArtifactNote["category"]): string {
  switch (cat) {
    case "quick_note":
      return "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/45 dark:text-emerald-300 dark:border-emerald-700/40";
    case "ai_organized":
      return "bg-indigo-50 text-indigo-800 border-indigo-200 dark:bg-indigo-950/45 dark:text-indigo-300 dark:border-indigo-700/40";
    case "abbreviation":
      return "bg-fuchsia-50 text-fuchsia-800 border-fuchsia-200 dark:bg-fuchsia-950/45 dark:text-fuchsia-300 dark:border-fuchsia-700/40";
    case "definition":
      return "bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-950/45 dark:text-sky-300 dark:border-sky-700/40";
    case "qa":
      return "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/45 dark:text-amber-300 dark:border-amber-700/40";
    case "table":
      return "bg-teal-50 text-teal-800 border-teal-200 dark:bg-teal-950/45 dark:text-teal-300 dark:border-teal-700/40";
    case "url":
    case "reading_passage":
      return "bg-cyan-50 text-cyan-800 border-cyan-200 dark:bg-cyan-950/45 dark:text-cyan-300 dark:border-cyan-700/40";
    default:
      return "bg-violet-50 text-violet-800 border-violet-200 dark:bg-violet-950/45 dark:text-violet-300 dark:border-violet-700/40";
  }
}

interface RecentNotesHistoryModalProps {
  notes: StudyArtifactNote[];
  initialEditNoteId?: string | null;
  onClose: () => void;
  onUpdateNote: (updated: StudyArtifactNote) => void;
  onDeleteNote?: (noteId: string) => void;
  onLockItIn?: (note: StudyArtifactNote) => void;
}

export const RecentNotesHistoryModal: React.FC<RecentNotesHistoryModalProps> = ({
  notes,
  initialEditNoteId = null,
  onClose,
  onUpdateNote,
  onDeleteNote,
  onLockItIn
}) => {
  const [timeFilter, setTimeFilter] = useState<"all" | "30m" | "2h">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [editingNote, setEditingNote] = useState<StudyArtifactNote | null>(() => {
    if (!initialEditNoteId) return null;
    return notes.find((n) => n.id === initialEditNoteId) || null;
  });

  // Edit form fields
  const [editTitle, setEditTitle] = useState("");
  const [editContent, setEditContent] = useState("");
  const [editRichHtml, setEditRichHtml] = useState<string | undefined>(undefined);
  const [editTerm, setEditTerm] = useState("");
  const [editDefinition, setEditDefinition] = useState("");
  const [editQuestion, setEditQuestion] = useState("");
  const [editAnswer, setEditAnswer] = useState("");
  const [editExplanation, setEditExplanation] = useState("");
  const [editUrl, setEditUrl] = useState("");
  const [editUrlNotes, setEditUrlNotes] = useState("");
  const [editOptions, setEditOptions] = useState<string[]>(["", "", "", ""]);
  const [editCorrectIndex, setEditCorrectIndex] = useState(0);
  const [editCorrectIndices, setEditCorrectIndices] = useState<number[]>([0]);
  const [editTableHeaders, setEditTableHeaders] = useState<string[]>(createEmptyTableHeaders(3));
  const [editTableRows, setEditTableRows] = useState<string[][]>(createEmptyTableRows(3, 3));
  const [savedToast, setSavedToast] = useState<string | null>(null);

  const loadNoteIntoEditor = (note: StudyArtifactNote) => {
    setEditingNote(note);
    setEditTitle(note.title || "");
    setEditContent(note.content || "");
    setEditRichHtml(note.richContentHtml);
    setEditTerm(note.term || "");
    setEditDefinition(note.definition || "");
    setEditQuestion(note.question || "");
    setEditAnswer(note.answer || "");
    setEditExplanation(note.explanation || "");
    setEditUrl(note.url || "");
    setEditUrlNotes(note.urlNotes || "");
    setEditOptions(
      Array.isArray(note.options) && note.options.length >= 2
        ? [...note.options]
        : ["", "", "", ""]
    );
    setEditCorrectIndex(typeof note.correctOptionIndex === "number" ? note.correctOptionIndex : 0);
    setEditCorrectIndices(
      Array.isArray(note.correctOptionIndices) && note.correctOptionIndices.length > 0
        ? [...note.correctOptionIndices]
        : [0]
    );
    if (note.category === "table") {
      const td = resolveNoteTableData(note);
      if (td) {
        setEditTableHeaders(td.headers);
        setEditTableRows(td.rows);
      } else {
        setEditTableHeaders(createEmptyTableHeaders(3));
        setEditTableRows(createEmptyTableRows(3, 3));
      }
    }
  };

  useEffect(() => {
    if (initialEditNoteId) {
      const match = notes.find((n) => n.id === initialEditNoteId);
      if (match) loadNoteIntoEditor(match);
    }
  }, [initialEditNoteId]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        if (editingNote && !initialEditNoteId) {
          setEditingNote(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [editingNote, initialEditNoteId, onClose]);

  const sortedFilteredNotes = useMemo(() => {
    const now = Date.now();
    const q = searchQuery.trim().toLowerCase();
    return [...notes]
      .sort((a, b) => getNoteTimestampMs(b) - getNoteTimestampMs(a))
      .filter((n) => {
        if (timeFilter === "30m") {
          const ts = getNoteTimestampMs(n);
          if (!ts || now - ts > 30 * 60 * 1000) return false;
        } else if (timeFilter === "2h") {
          const ts = getNoteTimestampMs(n);
          if (!ts || now - ts > 2 * 60 * 60 * 1000) return false;
        }
        if (!q) return true;
        const hay = `${n.title} ${n.content} ${n.term || ""} ${n.definition || ""} ${n.question || ""} ${n.answer || ""} ${n.urlNotes || ""} ${n.category}`.toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 60);
  }, [notes, searchQuery, timeFilter]);

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingNote) return;
    const cat = editingNote.category;
    const nowIso = new Date().toISOString();
    let updated: StudyArtifactNote = {
      ...editingNote,
      updatedAt: nowIso
    };

    if (cat === "quick_note") {
      const trimmed = editContent.trim();
      if (!trimmed && !(editingNote.screenshots?.length)) return;
      updated = {
        ...updated,
        title: deriveQuickNoteTitle(trimmed, Boolean(editingNote.screenshots?.length)),
        content: trimmed || "Quick Screenshot Note",
        richContentHtml: editRichHtml
      };
    } else if (cat === "definition" || cat === "abbreviation") {
      const term = editTerm.trim();
      const def = editDefinition.trim();
      if (!term || !def) return;
      updated = {
        ...updated,
        title: term,
        term,
        definition: def,
        content: `${term}: ${def}`,
        richContentHtml: editRichHtml
      };
    } else if (cat === "qa" || cat === "fill_in_blank") {
      const q = editQuestion.trim();
      const a = editAnswer.trim();
      const exp = editExplanation.trim();
      if (!q || !a) return;
      updated = {
        ...updated,
        title: q,
        question: q,
        answer: a,
        explanation: exp || undefined,
        content: `${cat === "fill_in_blank" ? "Prompt" : "Q"}: ${q}\n\n${cat === "fill_in_blank" ? "Answer" : "A"}: ${a}${exp ? `\n\nExplanation: ${exp}` : ""}`,
        richContentHtml: editRichHtml
      };
    } else if (cat === "true_false") {
      const q = editQuestion.trim();
      if (!q) return;
      const ans = editCorrectIndex === 1 ? "False" : "True";
      const exp = editExplanation.trim();
      updated = {
        ...updated,
        title: q,
        question: q,
        answer: ans,
        correctOptionIndex: editCorrectIndex === 1 ? 1 : 0,
        explanation: exp || undefined,
        content: `Statement: ${q}\n\nAnswer: ${ans}${exp ? `\n\nExplanation: ${exp}` : ""}`,
        richContentHtml: editRichHtml
      };
    } else if (cat === "multiple_choice" || cat === "multiple_select") {
      const q = editQuestion.trim();
      const cleanedOpts: string[] = [];
      const mappedMulti: number[] = [];
      let mappedSingle = 0;
      editOptions.forEach((opt, idx) => {
        const t = opt.trim();
        if (!t) return;
        const nextIdx = cleanedOpts.length;
        cleanedOpts.push(t);
        if (idx === editCorrectIndex) mappedSingle = nextIdx;
        if (editCorrectIndices.includes(idx)) mappedMulti.push(nextIdx);
      });
      if (!q || cleanedOpts.length < 2) return;
      const isMulti = cat === "multiple_select";
      const finalMulti = mappedMulti.length > 0 ? mappedMulti : [0];
      const answerText = isMulti
        ? finalMulti.map((i) => cleanedOpts[i]).join(", ")
        : cleanedOpts[mappedSingle] || cleanedOpts[0];
      const exp = editExplanation.trim();
      const choicesText = cleanedOpts.map((o, i) => `${String.fromCharCode(65 + i)}) ${o}`).join("\n");
      updated = {
        ...updated,
        title: q,
        question: q,
        options: cleanedOpts,
        correctOptionIndex: isMulti ? finalMulti[0] : mappedSingle,
        correctOptionIndices: isMulti ? finalMulti : undefined,
        answer: answerText,
        explanation: exp || undefined,
        content: `Q: ${q}\n\n${choicesText}\n\n${isMulti ? "Correct Answers" : "Correct Answer"}: ${answerText}${exp ? `\n\nExplanation: ${exp}` : ""}`,
        richContentHtml: editRichHtml
      };
    } else if (cat === "table") {
      const resolved = normalizeTableDraft(editTableHeaders, editTableRows);
      if (!resolved.hasContent) return;
      const title = editTitle.trim() || "Study Reference Table";
      updated = {
        ...updated,
        title,
        tableHeaders: resolved.headers,
        tableRows: resolved.rows,
        content: formatTableAsMarkdown(resolved.headers, resolved.rows)
      };
    } else if (cat === "url") {
      const u = editUrl.trim();
      const un = editUrlNotes.trim();
      if (!u) return;
      updated = {
        ...updated,
        title: editTitle.trim() || u,
        url: u,
        urlNotes: un || undefined,
        content: un ? `${u}\n\n${un}` : u,
        richContentHtml: editRichHtml
      };
    } else {
      const title = editTitle.trim();
      const body = editContent.trim();
      if (!title && !body) return;
      updated = {
        ...updated,
        title: title || deriveQuickNoteTitle(body),
        content: body,
        richContentHtml: editRichHtml
      };
    }

    onUpdateNote(updated);
    setSavedToast("Changes saved!");
    setTimeout(() => setSavedToast(null), 2000);
    if (initialEditNoteId) {
      setTimeout(() => onClose(), 350);
    } else {
      setEditingNote(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[80] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 animate-fadeIn"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={editingNote ? "Edit saved note" : "Recent notes history"}
    >
      <div
        className="w-full max-w-2xl max-h-[90vh] bg-white dark:bg-[#101322] border border-slate-200 dark:border-white/12 rounded-2xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-white/10 flex items-center justify-between gap-3 bg-slate-50/70 dark:bg-[#0c0f1b]">
          <div className="flex items-center gap-2.5 min-w-0">
            {editingNote && !initialEditNoteId && (
              <button
                type="button"
                onClick={() => setEditingNote(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-white/10 cursor-pointer"
                aria-label="Back to history list"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                {editingNote ? (
                  <>
                    <Edit3 className="w-4 h-4 text-violet-600 dark:text-violet-400 shrink-0" />
                    <span className="truncate">
                      Edit {formatStudyNoteTypeLabel(editingNote.category)}
                    </span>
                  </>
                ) : (
                  <>
                    <History className="w-4 h-4 text-violet-600 dark:text-violet-400 shrink-0" />
                    <span>Recent Notes History</span>
                    <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                      ({sortedFilteredNotes.length})
                    </span>
                  </>
                )}
              </div>
              {!editingNote && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Pick any recently added note to edit or fix typos right away.
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close history modal"
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {savedToast && (
          <div className="px-5 py-2 bg-emerald-50 dark:bg-emerald-950/40 border-b border-emerald-200 dark:border-emerald-700/40 text-xs font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
            <Check className="w-3.5 h-3.5" />
            <span>{savedToast}</span>
          </div>
        )}

        {editingNote ? (
          <form onSubmit={handleSaveEdit} className="flex-1 overflow-y-auto p-5 space-y-4">
            {editingNote.category === "quick_note" ? (
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                  Quick Note
                </label>
                <StudyNoteTextEditor
                  rows={5}
                  value={editContent}
                  onChange={setEditContent}
                  richHtml={editRichHtml}
                  onRichHtmlChange={setEditRichHtml}
                  placeholder="Write your short note..."
                />
              </div>
            ) : editingNote.category === "definition" || editingNote.category === "abbreviation" ? (
              <>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {editingNote.category === "abbreviation" ? "Abbreviation / Acronym" : "Term / Concept"}
                  </label>
                  <input
                    type="text"
                    value={editTerm}
                    onChange={(e) => setEditTerm(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0b0e18] text-sm text-slate-900 dark:text-white focus:outline-none focus:border-violet-500"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {editingNote.category === "abbreviation" ? "Full Form / Meaning" : "Definition"}
                  </label>
                  <StudyNoteTextEditor
                    rows={4}
                    value={editDefinition}
                    onChange={setEditDefinition}
                    richHtml={editRichHtml}
                    onRichHtmlChange={setEditRichHtml}
                    required
                  />
                </div>
              </>
            ) : editingNote.category === "qa" || editingNote.category === "fill_in_blank" ? (
              <>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {editingNote.category === "fill_in_blank" ? "Fill-in-the-Blank Prompt" : "Question"}
                  </label>
                  <textarea
                    rows={2}
                    value={editQuestion}
                    onChange={(e) => setEditQuestion(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0b0e18] text-sm text-slate-900 dark:text-white focus:outline-none focus:border-violet-500"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Answer
                  </label>
                  <StudyNoteTextEditor
                    rows={3}
                    value={editAnswer}
                    onChange={setEditAnswer}
                    richHtml={editRichHtml}
                    onRichHtmlChange={setEditRichHtml}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Explanation (Optional)
                  </label>
                  <StudyNoteTextEditor
                    rows={2}
                    value={editExplanation}
                    onChange={setEditExplanation}
                    compact
                  />
                </div>
              </>
            ) : editingNote.category === "true_false" ? (
              <>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Statement
                  </label>
                  <textarea
                    rows={2}
                    value={editQuestion}
                    onChange={(e) => setEditQuestion(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0b0e18] text-sm text-slate-900 dark:text-white focus:outline-none focus:border-violet-500"
                    required
                  />
                </div>
                <div className="flex items-center gap-2">
                  {[0, 1].map((idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setEditCorrectIndex(idx)}
                      className={`px-4 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                        editCorrectIndex === idx
                          ? "bg-emerald-600 border-emerald-600 text-white"
                          : "border-slate-300 dark:border-white/15 text-slate-700 dark:text-slate-300"
                      }`}
                    >
                      {idx === 0 ? "True" : "False"}
                    </button>
                  ))}
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Explanation (Optional)
                  </label>
                  <StudyNoteTextEditor rows={2} value={editExplanation} onChange={setEditExplanation} compact />
                </div>
              </>
            ) : editingNote.category === "multiple_choice" || editingNote.category === "multiple_select" ? (
              <>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Question
                  </label>
                  <textarea
                    rows={2}
                    value={editQuestion}
                    onChange={(e) => setEditQuestion(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0b0e18] text-sm text-slate-900 dark:text-white focus:outline-none focus:border-violet-500"
                    required
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Choices {editingNote.category === "multiple_select" ? "(check all correct)" : "(select correct)"}
                  </label>
                  {editOptions.map((opt, idx) => {
                    const isMulti = editingNote.category === "multiple_select";
                    const checked = isMulti ? editCorrectIndices.includes(idx) : editCorrectIndex === idx;
                    return (
                      <div key={idx} className="flex items-center gap-2">
                        <input
                          type={isMulti ? "checkbox" : "radio"}
                          name="history_edit_correct"
                          checked={checked}
                          onChange={() => {
                            if (isMulti) {
                              setEditCorrectIndices((prev) =>
                                prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx]
                              );
                            } else {
                              setEditCorrectIndex(idx);
                            }
                          }}
                          className="cursor-pointer"
                        />
                        <input
                          type="text"
                          value={opt}
                          onChange={(e) =>
                            setEditOptions((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))
                          }
                          placeholder={`Choice ${String.fromCharCode(65 + idx)}`}
                          className="flex-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0b0e18] text-xs text-slate-900 dark:text-white"
                        />
                      </div>
                    );
                  })}
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Explanation (Optional)
                  </label>
                  <StudyNoteTextEditor rows={2} value={editExplanation} onChange={setEditExplanation} compact />
                </div>
              </>
            ) : editingNote.category === "table" ? (
              <>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Table Title
                  </label>
                  <input
                    type="text"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0b0e18] text-sm text-slate-900 dark:text-white focus:outline-none focus:border-violet-500"
                  />
                </div>
                <TableNoteEditor
                  headers={editTableHeaders}
                  rows={editTableRows}
                  onChange={(headers, rows) => {
                    setEditTableHeaders(headers);
                    setEditTableRows(rows);
                  }}
                />
              </>
            ) : editingNote.category === "url" ? (
              <>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Title</label>
                  <input
                    type="text"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0b0e18] text-sm text-slate-900 dark:text-white"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">URL</label>
                  <input
                    type="url"
                    value={editUrl}
                    onChange={(e) => setEditUrl(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0b0e18] text-sm text-slate-900 dark:text-white"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Highlights / Notes
                  </label>
                  <StudyNoteTextEditor
                    rows={3}
                    value={editUrlNotes}
                    onChange={setEditUrlNotes}
                    richHtml={editRichHtml}
                    onRichHtmlChange={setEditRichHtml}
                  />
                </div>
              </>
            ) : (
              <>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Title</label>
                  <input
                    type="text"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0b0e18] text-sm text-slate-900 dark:text-white"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Content</label>
                  <StudyNoteTextEditor
                    rows={5}
                    value={editContent}
                    onChange={setEditContent}
                    richHtml={editRichHtml}
                    onRichHtmlChange={setEditRichHtml}
                    enableAiOrganize
                    aiOrganizeContext={{
                      title: editTitle,
                      noteType: editingNote?.category || "concept"
                    }}
                    onAiOrganizeApply={(res) => {
                      if (res.title && !editTitle.trim()) {
                        setEditTitle(res.title);
                      }
                    }}
                  />
                </div>
              </>
            )}

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-white/10">
              <button
                type="button"
                onClick={() => (initialEditNoteId ? onClose() : setEditingNote(null))}
                className="px-4 py-2 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="keep-white px-5 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 !text-white text-xs font-semibold shadow-sm cursor-pointer"
              >
                Save Changes
              </button>
            </div>
          </form>
        ) : (
          <>
            {/* Filters */}
            <div className="px-5 py-3 border-b border-slate-200/80 dark:border-white/8 flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[180px]">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter recent notes..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/12 bg-slate-50 dark:bg-[#0b0e18] text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-violet-500"
                />
              </div>
              <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-[11px]">
                {(
                  [
                    { id: "30m", label: "30 min" },
                    { id: "2h", label: "2 hrs" },
                    { id: "all", label: "All Recent" }
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setTimeFilter(f.id)}
                    className={`px-2.5 py-1 rounded-md font-medium cursor-pointer transition-colors ${
                      timeFilter === f.id
                        ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs"
                        : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {/* History List */}
            <div className="flex-1 overflow-y-auto p-4 space-y-2">
              {sortedFilteredNotes.length === 0 ? (
                <div className="text-center py-10 space-y-1">
                  <Clock className="w-6 h-6 mx-auto text-slate-400" />
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                    No matching notes in this timeframe
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Try switching to &quot;All Recent&quot; or clearing the search box.
                  </p>
                </div>
              ) : (
                sortedFilteredNotes.map((n) => (
                  <div
                    key={n.id}
                    className="p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#14182a] hover:border-violet-300 dark:hover:border-violet-500/40 transition-colors flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]">
                        <span className={`px-1.5 py-0.5 rounded border font-semibold ${getCategoryBadgeTone(n.category)}`}>
                          {formatStudyNoteTypeLabel(n.category)}
                        </span>
                        <span className="text-slate-500 dark:text-slate-400 inline-flex items-center gap-1 tabular-nums">
                          <Clock className="w-3 h-3" />
                          {formatRelativeTime(n.updatedAt || n.createdAt)}
                        </span>
                      </div>
                      <p className="text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100 line-clamp-2 leading-snug">
                        {getNotePreview(n)}
                      </p>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {onLockItIn && (
                        <button
                          type="button"
                          onClick={() => onLockItIn(n)}
                          title="Lock It In"
                          aria-label={`Lock in ${n.title}`}
                          className="p-1.5 rounded-lg text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 cursor-pointer"
                        >
                          <Lock className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => loadNoteIntoEditor(n)}
                        className="px-2.5 py-1.5 rounded-lg bg-violet-50 hover:bg-violet-100 border border-violet-200 text-violet-700 dark:bg-violet-950/45 dark:hover:bg-violet-900/50 dark:border-violet-500/35 dark:text-violet-200 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Edit3 className="w-3 h-3" />
                        <span>Edit</span>
                      </button>
                      {onDeleteNote && (
                        confirmDeleteId === n.id ? (
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteNote(n.id);
                              setConfirmDeleteId(null);
                            }}
                            className="px-2 py-1.5 rounded-lg bg-rose-600 text-white text-[10.5px] font-semibold cursor-pointer"
                          >
                            Confirm
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(n.id)}
                            title="Delete note"
                            aria-label={`Delete ${n.title}`}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
