import React, { useEffect, useMemo, useRef, useState } from "react";
import { CornerDownLeft, Keyboard, Search, X } from "lucide-react";
import {
  NOTE_TYPE_PICKER_OPTIONS,
  type NoteTypePickerOption,
  type NoteTypePickerValue
} from "../lib/keyboardShortcuts";

interface NoteTypePickerModalProps {
  isOpen: boolean;
  currentValue: NoteTypePickerValue;
  onSelect: (value: NoteTypePickerValue) => void;
  onClose: () => void;
}

export default function NoteTypePickerModal({
  isOpen,
  currentValue,
  onSelect,
  onClose
}: NoteTypePickerModalProps) {
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [...NOTE_TYPE_PICKER_OPTIONS];
    return NOTE_TYPE_PICKER_OPTIONS.filter((opt) => {
      const hay = `${opt.label} ${opt.description} ${opt.keywords} ${opt.id}`.toLowerCase();
      return hay.includes(q);
    });
  }, [query]);

  useEffect(() => {
    if (!isOpen) return;
    setQuery("");
    const currentIdx = NOTE_TYPE_PICKER_OPTIONS.findIndex((o) => o.id === currentValue);
    setActiveIndex(currentIdx >= 0 ? currentIdx : 0);
    requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  }, [isOpen, currentValue]);

  useEffect(() => {
    if (activeIndex >= filteredOptions.length) {
      setActiveIndex(Math.max(0, filteredOptions.length - 1));
    }
  }, [filteredOptions.length, activeIndex]);

  useEffect(() => {
    if (!isOpen) return;
    itemRefs.current[activeIndex]?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.key === "ArrowDown" || (e.ctrlKey && e.key.toLowerCase() === "n")) {
        e.preventDefault();
        e.stopPropagation();
        if (filteredOptions.length > 0) {
          setActiveIndex((prev) => (prev + 1) % filteredOptions.length);
        }
        return;
      }
      if (e.key === "ArrowUp" || (e.ctrlKey && e.key.toLowerCase() === "p")) {
        e.preventDefault();
        e.stopPropagation();
        if (filteredOptions.length > 0) {
          setActiveIndex((prev) => (prev - 1 + filteredOptions.length) % filteredOptions.length);
        }
        return;
      }
      if (e.key === "Enter" && !e.shiftKey) {
        const picked = filteredOptions[activeIndex];
        if (picked) {
          e.preventDefault();
          e.stopPropagation();
          onSelect(picked.id);
          onClose();
        }
        return;
      }
      // Number keys 1-7 jump directly when search box is empty
      if (
        !query.trim() &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        /^[1-7]$/.test(e.key)
      ) {
        const match = NOTE_TYPE_PICKER_OPTIONS.find((o) => o.quickKey === e.key);
        if (match) {
          e.preventDefault();
          e.stopPropagation();
          onSelect(match.id);
          onClose();
        }
      }
    };
    window.addEventListener("keydown", handleKey, true);
    return () => window.removeEventListener("keydown", handleKey, true);
  }, [isOpen, filteredOptions, activeIndex, onSelect, onClose, query]);

  if (!isOpen) return null;

  const grouped: { title: NoteTypePickerOption["group"]; items: { option: NoteTypePickerOption; flatIndex: number }[] }[] = [];
  filteredOptions.forEach((option, flatIndex) => {
    let section = grouped.find((g) => g.title === option.group);
    if (!section) {
      section = { title: option.group, items: [] };
      grouped.push(section);
    }
    section.items.push({ option, flatIndex });
  });

  return (
    <div
      className="fixed inset-0 z-[120] flex items-start justify-center pt-16 sm:pt-24 px-4 bg-slate-950/60 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Pick Note Type"
    >
      <div
        className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#111524] border border-slate-200 dark:border-white/15 shadow-2xl overflow-hidden flex flex-col max-h-[75vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search header */}
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-slate-200 dark:border-white/10">
          <Search className="w-4 h-4 text-violet-500 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            placeholder="Type a note type (e.g. fill, table, abbrev, quick, code)..."
            className="flex-1 bg-transparent text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                inputRef.current?.focus();
              }}
              className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              aria-label="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 text-[10px] font-mono font-semibold rounded border border-slate-300 dark:border-white/15 bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-300">
            Esc
          </kbd>
        </div>

        {/* Results */}
        <div className="overflow-y-auto custom-scrollbar p-2 space-y-2">
          {grouped.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              No note types match &ldquo;{query}&rdquo;.
            </div>
          ) : (
            grouped.map((section) => (
              <div key={section.title} className="space-y-0.5">
                <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {section.title}
                </div>
                {section.items.map(({ option, flatIndex }) => {
                  const isHighlighted = flatIndex === activeIndex;
                  const isCurrent = option.id === currentValue;
                  return (
                    <button
                      key={option.id}
                      ref={(el) => {
                        itemRefs.current[flatIndex] = el;
                      }}
                      type="button"
                      onMouseEnter={() => setActiveIndex(flatIndex)}
                      onClick={() => {
                        onSelect(option.id);
                        onClose();
                      }}
                      className={`w-full flex items-center justify-between gap-3 px-3 py-2 rounded-xl text-left transition-colors cursor-pointer ${
                        isHighlighted
                          ? "bg-violet-100 dark:bg-violet-500/20 text-slate-900 dark:text-white"
                          : "hover:bg-slate-100 dark:hover:bg-white/5 text-slate-800 dark:text-slate-200"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold truncate">{option.label}</span>
                          {isCurrent && (
                            <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 shrink-0">
                              Active
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {option.description}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {option.quickKey && (
                          <kbd className="px-1.5 py-0.5 text-[10px] font-mono font-semibold rounded border border-slate-300 dark:border-white/15 bg-white dark:bg-black/40 text-slate-600 dark:text-slate-300 tabular-nums">
                            Alt+{option.quickKey}
                          </kbd>
                        )}
                        {isHighlighted && (
                          <CornerDownLeft className="w-3.5 h-3.5 text-violet-500 dark:text-violet-400" />
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        {/* Footer hints */}
        <div className="flex items-center justify-between gap-2 px-4 py-2 border-t border-slate-200 dark:border-white/10 bg-slate-50/80 dark:bg-white/[0.02] text-[10px] text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-1.5">
            <Keyboard className="w-3 h-3 text-violet-500" />
            <span>Use ↑↓ to navigate, Enter to select</span>
          </div>
          <span>Press 1–7 when empty for quick tabs</span>
        </div>
      </div>
    </div>
  );
}
