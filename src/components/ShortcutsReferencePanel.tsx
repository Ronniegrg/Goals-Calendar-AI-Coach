import React, { useMemo, useState } from "react";
import { Keyboard, Search, X } from "lucide-react";
import {
  KEYBOARD_SHORTCUT_GROUPS,
  type ShortcutGroupId
} from "../lib/keyboardShortcuts";

interface ShortcutsReferencePanelProps {
  compact?: boolean;
}

const FILTER_TABS: ReadonlyArray<{ id: "all" | ShortcutGroupId; label: string }> = [
  { id: "all", label: "All" },
  { id: "notes", label: "Notes" },
  { id: "editor", label: "Formatting" },
  { id: "navigation", label: "Navigation" },
  { id: "timer", label: "Timer" },
  { id: "drills", label: "Drills" }
];

export default function ShortcutsReferencePanel({
  compact = false
}: ShortcutsReferencePanelProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState<"all" | ShortcutGroupId>("all");

  const filteredGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return KEYBOARD_SHORTCUT_GROUPS.filter(
      (g) => activeFilter === "all" || g.id === activeFilter
    )
      .map((group) => {
        if (!q) return group;
        const items = group.items.filter((item) => {
          const hay = `${group.title} ${item.description} ${item.context || ""} ${item.keys.join(" ")}`.toLowerCase();
          return hay.includes(q);
        });
        return { ...group, items };
      })
      .filter((group) => group.items.length > 0);
  }, [searchQuery, activeFilter]);

  const totalMatches = filteredGroups.reduce((acc, g) => acc + g.items.length, 0);

  return (
    <div className={compact ? "space-y-3" : "space-y-5"}>
      {/* Search + category filter */}
      <div className="flex flex-col gap-2.5">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search shortcuts (e.g. quick, clear, blank, bold, Alt+T, timer)..."
            className="w-full pl-9 pr-9 py-2 rounded-xl bg-slate-50 dark:bg-black/30 border border-slate-200 dark:border-white/10 text-xs sm:text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-white absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
              aria-label="Clear shortcut search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {FILTER_TABS.map((tab) => {
              const isSelected = activeFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveFilter(tab.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                    isSelected
                      ? "bg-violet-600 text-white shadow-xs"
                      : "bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-white/10"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
          <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {totalMatches} {totalMatches === 1 ? "shortcut" : "shortcuts"}
          </span>
        </div>
      </div>

      {/* Grouped shortcut tables */}
      {filteredGroups.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-white/15 py-10 px-4 text-center space-y-1.5">
          <Keyboard className="w-6 h-6 text-slate-400 mx-auto" />
          <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            No matching shortcuts
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Try a different keyword or switch back to the All tab.
          </p>
        </div>
      ) : (
        <div className={compact ? "space-y-4" : "grid grid-cols-1 xl:grid-cols-2 gap-4"}>
          {filteredGroups.map((group) => (
            <div
              key={group.id}
              className="rounded-2xl bg-slate-50/70 dark:bg-white/[0.03] border border-slate-200/80 dark:border-white/10 overflow-hidden flex flex-col"
            >
              <div className="px-4 py-2.5 border-b border-slate-200/80 dark:border-white/10 bg-white/70 dark:bg-white/[0.02]">
                <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                  {group.title}
                </h4>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {group.subtitle}
                </p>
              </div>
              <div className="divide-y divide-slate-200/60 dark:divide-white/5">
                {group.items.map((item, idx) => (
                  <div
                    key={`${group.id}-${idx}-${item.keys.join("+")}`}
                    className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-white/60 dark:hover:bg-white/[0.03] transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-slate-800 dark:text-slate-200 leading-snug">
                        {item.description}
                      </p>
                      {item.context && (
                        <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {item.context}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {item.keys.map((keyLabel, keyIdx) => {
                        const isSeparator = keyLabel === "–";
                        return isSeparator ? (
                          <span
                            key={`${keyIdx}-${keyLabel}`}
                            className="text-[11px] text-slate-400 px-0.5"
                          >
                            –
                          </span>
                        ) : (
                          <React.Fragment key={`${keyIdx}-${keyLabel}`}>
                            {keyIdx > 0 && item.keys[keyIdx - 1] !== "–" && (
                              <span className="text-[10px] text-slate-400">+</span>
                            )}
                            <kbd className="px-2 py-0.5 bg-white dark:bg-black/50 border border-slate-300 dark:border-white/20 rounded-md font-mono text-[11px] font-bold text-slate-800 dark:text-slate-100 shadow-2xs tabular-nums">
                              {keyLabel}
                            </kbd>
                          </React.Fragment>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Helpful tip footer */}
      <div className="rounded-xl bg-indigo-50/70 dark:bg-indigo-500/10 border border-indigo-200/80 dark:border-indigo-500/20 px-3.5 py-2.5 text-[11px] text-indigo-800 dark:text-indigo-200 leading-relaxed">
        <strong>Tip:</strong> On macOS, use <kbd className="px-1.5 py-0.5 rounded bg-white/80 dark:bg-black/30 border border-indigo-300 dark:border-indigo-400/30 font-mono text-[10px] font-bold">Option</kbd> in place of <kbd className="px-1.5 py-0.5 rounded bg-white/80 dark:bg-black/30 border border-indigo-300 dark:border-indigo-400/30 font-mono text-[10px] font-bold">Alt</kbd> and <kbd className="px-1.5 py-0.5 rounded bg-white/80 dark:bg-black/30 border border-indigo-300 dark:border-indigo-400/30 font-mono text-[10px] font-bold">Cmd</kbd> in place of <kbd className="px-1.5 py-0.5 rounded bg-white/80 dark:bg-black/30 border border-indigo-300 dark:border-indigo-400/30 font-mono text-[10px] font-bold">Ctrl</kbd>. You can also press <kbd className="px-1.5 py-0.5 rounded bg-white/80 dark:bg-black/30 border border-indigo-300 dark:border-indigo-400/30 font-mono text-[10px] font-bold">?</kbd> anytime outside text boxes to open this reference.
      </div>
    </div>
  );
}
