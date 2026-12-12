import React, { useEffect, useRef, useState } from "react";
import { Bookmark, Check, Pencil, Trash2, X } from "lucide-react";

export function formatReadingProgressDate(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) return "Today";
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

interface ReadingProgressTriggerButtonProps {
  hasNote: boolean;
  isEditing?: boolean;
  onClick: () => void;
  tone?: "auto" | "dark";
}

export const ReadingProgressTriggerButton: React.FC<ReadingProgressTriggerButtonProps> = ({
  hasNote,
  isEditing = false,
  onClick,
  tone = "auto"
}) => {
  const isDarkOnly = tone === "dark";
  return (
    <button
      type="button"
      onClick={onClick}
      className={`px-2 py-1 rounded-md text-[11px] font-medium inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
        hasNote || isEditing
          ? isDarkOnly
            ? "bg-amber-500/20 text-amber-200 hover:bg-amber-500/30"
            : "bg-amber-50 text-amber-800 hover:bg-amber-100 dark:bg-amber-500/15 dark:text-amber-200 dark:hover:bg-amber-500/25"
          : isDarkOnly
          ? "text-slate-300 hover:text-amber-200 hover:bg-white/10"
          : "text-slate-500 hover:text-amber-800 hover:bg-amber-50 dark:text-slate-400 dark:hover:text-amber-200 dark:hover:bg-white/10"
      }`}
      title={hasNote ? "Edit where you stopped reading" : "Save where you stopped so you can continue next time"}
    >
      <Bookmark className="w-3 h-3 shrink-0" />
      <span>{hasNote ? "Edit spot" : "Left off"}</span>
    </button>
  );
};

interface ReadingProgressNoteBarProps {
  noteId: string;
  progressNote?: string;
  updatedAt?: string;
  itemTitle?: string;
  onSaveProgress: (noteId: string, progressText: string) => void;
  /** Controlled editing override (optional). If omitted, component manages editing internally. */
  isEditing?: boolean;
  onStartEdit?: () => void;
  onCloseEdit?: () => void;
  /** When true and no note exists yet, shows a compact "+ Bookmark where you stopped" button. */
  showEmptyTrigger?: boolean;
  tone?: "auto" | "dark";
  className?: string;
}

export const ReadingProgressNoteBar: React.FC<ReadingProgressNoteBarProps> = ({
  noteId,
  progressNote,
  updatedAt,
  itemTitle,
  onSaveProgress,
  isEditing: controlledEditing,
  onStartEdit,
  onCloseEdit,
  showEmptyTrigger = false,
  tone = "auto",
  className = ""
}) => {
  const [internalEditing, setInternalEditing] = useState(false);
  const isEditing = controlledEditing !== undefined ? controlledEditing : internalEditing;
  const [draft, setDraft] = useState(progressNote || "");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isEditing) {
      setDraft(progressNote || "");
    }
  }, [progressNote, noteId, isEditing]);

  useEffect(() => {
    if (isEditing) {
      const t = window.setTimeout(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      }, 15);
      return () => window.clearTimeout(t);
    }
  }, [isEditing]);

  const openEditor = () => {
    setDraft(progressNote || "");
    if (onStartEdit) {
      onStartEdit();
    } else {
      setInternalEditing(true);
    }
  };

  const closeEditor = () => {
    setDraft(progressNote || "");
    if (onCloseEdit) {
      onCloseEdit();
    } else {
      setInternalEditing(false);
    }
  };

  const handleSave = () => {
    onSaveProgress(noteId, draft);
    if (onCloseEdit) {
      onCloseEdit();
    } else {
      setInternalEditing(false);
    }
  };

  const handleClear = () => {
    setDraft("");
    onSaveProgress(noteId, "");
    if (onCloseEdit) {
      onCloseEdit();
    } else {
      setInternalEditing(false);
    }
  };

  const isDarkOnly = tone === "dark";
  const dateLabel = formatReadingProgressDate(updatedAt);

  if (isEditing) {
    return (
      <div
        className={`rounded-lg border p-2 space-y-1.5 ${
          isDarkOnly
            ? "bg-slate-950/90 border-amber-400/45"
            : "bg-amber-50/80 border-amber-300 dark:bg-slate-950/80 dark:border-amber-500/45"
        } ${className}`}
      >
        <div className="flex items-center gap-1.5">
          <Bookmark
            className={`w-3.5 h-3.5 shrink-0 ${
              isDarkOnly ? "text-amber-300" : "text-amber-600 dark:text-amber-400"
            }`}
          />
          <input
            ref={inputRef}
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleSave();
              } else if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                closeEditor();
              }
            }}
            placeholder={
              itemTitle
                ? `Where did you stop in "${itemTitle}"? (e.g. Task 4, section 3, 12:40)`
                : "Where did you stop? (e.g. Task 4, paragraph 3, page 12)"
            }
            className={`flex-1 min-w-0 px-2.5 py-1.5 rounded-md border text-[11px] focus:outline-none ${
              isDarkOnly
                ? "bg-slate-900 border-white/15 text-slate-100 placeholder:text-slate-500 focus:border-amber-400"
                : "bg-white border-amber-200 text-slate-900 placeholder:text-slate-400 focus:border-amber-500 dark:bg-slate-900 dark:border-white/15 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-amber-400"
            }`}
          />
        </div>

        <div className="flex items-center justify-between gap-2 pl-5">
          {progressNote ? (
            <button
              type="button"
              onClick={handleClear}
              className={`text-[10px] font-medium inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${
                isDarkOnly
                  ? "text-rose-300 hover:text-rose-200"
                  : "text-rose-600 hover:text-rose-700 dark:text-rose-400 dark:hover:text-rose-300"
              }`}
            >
              <Trash2 className="w-3 h-3" />
              <span>Clear</span>
            </button>
          ) : (
            <span
              className={`text-[10px] ${
                isDarkOnly ? "text-slate-400" : "text-slate-500 dark:text-slate-400"
              }`}
            >
              Saved for your next review
            </span>
          )}

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={closeEditor}
              className={`px-2 py-1 rounded text-[10px] font-medium whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1 ${
                isDarkOnly
                  ? "text-slate-300 hover:text-white hover:bg-white/10"
                  : "text-slate-600 hover:text-slate-900 hover:bg-amber-100/80 dark:text-slate-300 dark:hover:text-white dark:hover:bg-white/10"
              }`}
            >
              <X className="w-3 h-3" />
              <span>Cancel</span>
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="keep-white px-2.5 py-1 rounded bg-amber-600 hover:bg-amber-500 text-white !text-white text-[10px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <Check className="w-3 h-3" />
              <span>Save Spot</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (progressNote && progressNote.trim().length > 0) {
    return (
      <div
        className={`rounded-lg border px-2.5 py-1.5 flex items-start justify-between gap-2 text-[11px] ${
          isDarkOnly
            ? "bg-amber-500/15 border-amber-400/35 text-amber-100"
            : "bg-amber-50 border-amber-200 text-amber-950 dark:bg-amber-500/10 dark:border-amber-400/35 dark:text-amber-100"
        } ${className}`}
      >
        <button
          type="button"
          onClick={openEditor}
          className="flex items-start gap-1.5 min-w-0 flex-1 text-left cursor-pointer group"
          title="Click to update where you stopped"
        >
          <Bookmark
            className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
              isDarkOnly ? "text-amber-300" : "text-amber-600 dark:text-amber-400"
            }`}
          />
          <span className="min-w-0 break-words leading-snug">
            <span
              className={`font-semibold ${
                isDarkOnly ? "text-amber-200" : "text-amber-800 dark:text-amber-300"
              }`}
            >
              Left off:
            </span>{" "}
            <span>{progressNote}</span>
            {dateLabel && (
              <span
                className={`ml-1.5 text-[10px] font-normal tabular-nums ${
                  isDarkOnly ? "text-amber-200/75" : "text-amber-700/80 dark:text-amber-300/75"
                }`}
              >
                · {dateLabel}
              </span>
            )}
          </span>
        </button>

        <div className="flex items-center gap-1.5 shrink-0 pt-0.5">
          <button
            type="button"
            onClick={openEditor}
            className={`text-[10px] font-semibold inline-flex items-center gap-0.5 whitespace-nowrap cursor-pointer ${
              isDarkOnly
                ? "text-amber-200 hover:text-white"
                : "text-amber-800 hover:text-amber-950 dark:text-amber-300 dark:hover:text-white"
            }`}
            title="Edit where you stopped"
          >
            <Pencil className="w-2.5 h-2.5" />
            <span>Edit</span>
          </button>
          <span
            aria-hidden="true"
            className={isDarkOnly ? "text-amber-300/40" : "text-amber-400 dark:text-amber-500/40"}
          >
            ·
          </span>
          <button
            type="button"
            onClick={handleClear}
            className={`text-[10px] font-medium whitespace-nowrap cursor-pointer ${
              isDarkOnly
                ? "text-amber-200/80 hover:text-rose-200"
                : "text-amber-700/80 hover:text-rose-700 dark:text-amber-300/80 dark:hover:text-rose-300"
            }`}
            title="Clear bookmark note (finished reading)"
          >
            Clear
          </button>
        </div>
      </div>
    );
  }

  if (showEmptyTrigger) {
    return (
      <div className={className}>
        <button
          type="button"
          onClick={openEditor}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
            isDarkOnly
              ? "bg-white/5 border-white/15 text-slate-300 hover:text-amber-200 hover:border-amber-400/40"
              : "bg-slate-50 border-slate-200 text-slate-600 hover:text-amber-900 hover:border-amber-300 hover:bg-amber-50/70 dark:bg-white/5 dark:border-white/15 dark:text-slate-300 dark:hover:text-amber-200 dark:hover:border-amber-400/40"
          }`}
        >
          <Bookmark className="w-3 h-3 shrink-0" />
          <span>Bookmark where you stopped</span>
        </button>
      </div>
    );
  }

  return null;
};
