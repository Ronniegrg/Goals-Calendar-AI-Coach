import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Brain,
  Code2,
  CornerDownLeft,
  FileText,
  Layers,
  Palette,
  Search,
  Target,
  X
} from "lucide-react";
import { Goal } from "../types";
import {
  GlobalSearchFilterKind,
  GlobalSearchItem,
  searchAcrossWorkspace
} from "../lib/globalSearch";
import { FormattedStudyText } from "./StudyNoteTextEditor";

interface GlobalSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  goals: Goal[];
  onSelectResult: (item: GlobalSearchItem) => void;
}

const FILTER_TABS: { id: GlobalSearchFilterKind; label: string }[] = [
  { id: "all", label: "All" },
  { id: "goal", label: "Goals" },
  { id: "note", label: "Notes" },
  { id: "code", label: "Code" },
  { id: "flashcard", label: "Flashcards" },
  { id: "test", label: "Tests" }
];

function KindIcon({ kind }: { kind: GlobalSearchItem["kind"] }) {
  switch (kind) {
    case "goal":
      return <Target className="w-4 h-4 text-emerald-500 dark:text-emerald-400 shrink-0" />;
    case "code":
      return <Code2 className="w-4 h-4 text-cyan-600 dark:text-cyan-400 shrink-0" />;
    case "flashcard":
      return <Layers className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />;
    case "test":
      return <Brain className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />;
    case "note":
    default:
      return <FileText className="w-4 h-4 text-violet-600 dark:text-violet-400 shrink-0" />;
  }
}

export const GlobalSearchModal: React.FC<GlobalSearchModalProps> = ({
  isOpen,
  onClose,
  goals,
  onSelectResult
}) => {
  const [query, setQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState<GlobalSearchFilterKind>("all");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const { results, counts } = useMemo(
    () => searchAcrossWorkspace(goals, query, activeFilter),
    [goals, query, activeFilter]
  );

  useEffect(() => {
    if (!isOpen) return;
    setActiveIndex(0);
    const focusTimer = window.setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 20);
    return () => window.clearTimeout(focusTimer);
  }, [isOpen]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, activeFilter]);

  useEffect(() => {
    if (!isOpen || !listRef.current) return;
    const activeEl = listRef.current.querySelector<HTMLElement>(`[data-search-index="${activeIndex}"]`);
    if (activeEl) {
      activeEl.scrollIntoView({ block: "nearest" });
    }
  }, [isOpen, activeIndex]);

  if (!isOpen) return null;

  const selectedItem = results[activeIndex] || null;

  const handleOpenItem = (item: GlobalSearchItem) => {
    onSelectResult(item);
    onClose();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      onClose();
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (results.length > 0) {
        setActiveIndex(prev => (prev + 1) % results.length);
      }
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      if (results.length > 0) {
        setActiveIndex(prev => (prev - 1 + results.length) % results.length);
      }
      return;
    }
    if (e.key === "Enter" && selectedItem) {
      e.preventDefault();
      handleOpenItem(selectedItem);
      return;
    }
    if (e.key === "Tab") {
      e.preventDefault();
      const idx = FILTER_TABS.findIndex(t => t.id === activeFilter);
      const dir = e.shiftKey ? -1 : 1;
      const nextIdx = (idx + dir + FILTER_TABS.length) % FILTER_TABS.length;
      setActiveFilter(FILTER_TABS[nextIdx].id);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[75] flex items-start justify-center pt-10 sm:pt-16 px-3 sm:px-4 bg-slate-950/70 backdrop-blur-sm animate-fadeIn"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Global quick search"
      onKeyDown={handleKeyDown}
    >
      <div
        className="w-full max-w-2xl bg-white dark:bg-[#111422] border border-slate-200 dark:border-white/15 rounded-2xl shadow-2xl overflow-hidden text-slate-900 dark:text-slate-100 flex flex-col max-h-[82vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Input Header */}
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-slate-200 dark:border-white/10">
          <Search className="w-4 h-4 text-indigo-500 dark:text-indigo-400 shrink-0" />
          <input
            ref={inputRef}
            id="global_quick_search_input"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search goals, study notes, colored code, flashcards, or tests..."
            className="flex-1 bg-transparent text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none min-w-0"
            autoComplete="off"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                inputRef.current?.focus();
              }}
              className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-white transition-colors cursor-pointer"
              title="Clear search"
            >
              <X className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-2 py-1 rounded-md text-[11px] font-mono text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 hover:text-slate-800 dark:hover:text-white transition-colors cursor-pointer shrink-0"
          >
            Esc
          </button>
        </div>

        {/* Category Filter Bar */}
        <div className="flex items-center gap-1 px-3 py-2 border-b border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.02] overflow-x-auto scrollbar-none">
          {FILTER_TABS.map((tab) => {
            const isSelected = activeFilter === tab.id;
            const count = counts[tab.id];
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveFilter(tab.id)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                  isSelected
                    ? "bg-indigo-600 text-white shadow-xs"
                    : "text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/10"
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`text-[10px] font-mono ${
                    isSelected ? "text-indigo-100" : "text-slate-400 dark:text-slate-500"
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Results List */}
        <div ref={listRef} className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-white/5">
          {results.length === 0 ? (
            <div className="py-12 px-6 text-center space-y-2">
              <Search className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                No matching items found
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                {query
                  ? "Try fewer words, check another category tab, or clear your search to browse recent items."
                  : "Create a goal or save study notes, code snippets, flashcards, or tests to search them here."}
              </p>
            </div>
          ) : (
            results.map((item, idx) => {
              const isHighlighted = idx === activeIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-search-index={idx}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => handleOpenItem(item)}
                  className={`w-full text-left px-4 py-3 transition-colors flex items-start justify-between gap-3 cursor-pointer ${
                    isHighlighted
                      ? "bg-indigo-50/90 dark:bg-indigo-500/15"
                      : "hover:bg-slate-50 dark:hover:bg-white/[0.03]"
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <div className="mt-0.5 flex items-center gap-2 shrink-0">
                      <span
                        className="w-1.5 h-4 rounded-full shrink-0"
                        style={{ backgroundColor: item.goalColor }}
                        aria-hidden="true"
                      />
                      <KindIcon kind={item.kind} />
                    </div>
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {item.title}
                        </span>
                        {item.hasRichCode && (
                          <span
                            className="inline-flex items-center gap-1 text-[10px] font-medium text-cyan-700 dark:text-cyan-300 shrink-0"
                            title="Contains saved syntax-colored code"
                          >
                            <Palette className="w-3 h-3" />
                            <span>Colors</span>
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1">
                        {item.snippet}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate tabular-nums">
                        {item.metaParts.join(" · ")}
                      </p>
                    </div>
                  </div>

                  <div className="shrink-0 self-center flex items-center gap-1.5 text-xs font-medium text-indigo-600 dark:text-indigo-300">
                    {isHighlighted && (
                      <>
                        <span className="hidden sm:inline text-[11px]">Open</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Syntax-Colored Code Preview Strip for Highlighted Code Results */}
        {selectedItem && selectedItem.hasRichCode && selectedItem.richContentHtml && (
          <div className="border-t border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0d101b] px-4 py-2.5 max-h-36 overflow-y-auto">
            <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 mb-1.5">
              <span className="font-semibold text-cyan-700 dark:text-cyan-300 flex items-center gap-1.5">
                <Code2 className="w-3.5 h-3.5" />
                <span>Saved Code Preview</span>
              </span>
              <span className="truncate max-w-[240px]">{selectedItem.goalName}</span>
            </div>
            <FormattedStudyText
              text={selectedItem.rawPreviewText || selectedItem.snippet}
              richContent={selectedItem.richContentHtml}
              preserveCodeWhitespace={Boolean(selectedItem.preserveCodeWhitespace)}
              className="text-xs"
            />
          </div>
        )}

        {/* Footer Keyboard Legend */}
        <div className="px-4 py-2 border-t border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0b0e18] flex items-center justify-between gap-3 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
          <div className="flex items-center gap-3 flex-wrap">
            <span className="inline-flex items-center gap-1">
              <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-white/10 border border-slate-200 dark:border-white/15 font-mono text-[10px]">
                ↑↓
              </kbd>
              <span>Navigate</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-white/10 border border-slate-200 dark:border-white/15 font-mono text-[10px] inline-flex items-center">
                <CornerDownLeft className="w-2.5 h-2.5" />
              </kbd>
              <span>Open</span>
            </span>
            <span className="hidden sm:inline-flex items-center gap-1">
              <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-white/10 border border-slate-200 dark:border-white/15 font-mono text-[10px]">
                Tab
              </kbd>
              <span>Filter</span>
            </span>
          </div>
          <span>
            {results.length} {results.length === 1 ? "result" : "results"}
          </span>
        </div>
      </div>
    </div>
  );
};
