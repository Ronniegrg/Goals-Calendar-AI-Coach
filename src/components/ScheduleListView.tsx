import React from "react";
import {
  Calendar as CalendarIcon,
  CalendarCheck,
  Check,
  CheckCircle2,
  Clock,
  Play,
  Sparkles,
  StickyNote,
  Target,
  Trash2
} from "lucide-react";
import { CalendarEvent, Goal } from "../types";

interface ScheduleListViewProps {
  events: CalendarEvent[];
  goals: Goal[];
  now: Date;
  listSearchQuery: string;
  setListSearchQuery: (q: string) => void;
  listCategoryFilter: "all" | "workout" | "study" | "personal" | "pending" | "completed";
  setListCategoryFilter: (f: "all" | "workout" | "study" | "personal" | "pending" | "completed") => void;
  spotlightEventId: string | null;
  activeShiftMenuId: string | null;
  setActiveShiftMenuId: (id: string | null) => void;
  exportStatus: { [id: string]: "idle" | "syncing" | "success" | "error" };
  isEventActiveInTimer: (evt: CalendarEvent) => boolean;
  isEventHappeningNow: (evt: CalendarEvent, s: Date, e: Date, nowTime: number) => boolean;
  getEventColorStyles: (evt: CalendarEvent) => {
    borderLeftColor: string;
    cardBorder: string;
    backgroundColor: string;
    hoverBg: string;
    color: string;
    dotColor: string;
    isCustom: boolean;
  };
  getEventIcon: (evt: CalendarEvent) => React.ReactNode;
  handleTriggerEditEvent: (evt: CalendarEvent) => void;
  handleOpenTimerForEvent: (evt: CalendarEvent, e?: React.MouseEvent, overrideDuration?: number) => void;
  handleCascadingDelayEvent: (targetEvt: CalendarEvent, delayMs: number | "now", delayLabel: string) => void;
  onToggleCompleteEvent: (eventId: string) => void;
  setEventSyncMenuEvt: (evt: CalendarEvent | null) => void;
  onDeleteEvent: (eventId: string) => void;
}

export default function ScheduleListView({
  events,
  goals,
  now,
  listSearchQuery,
  setListSearchQuery,
  listCategoryFilter,
  setListCategoryFilter,
  spotlightEventId,
  activeShiftMenuId,
  setActiveShiftMenuId,
  exportStatus,
  isEventActiveInTimer,
  isEventHappeningNow,
  getEventColorStyles,
  getEventIcon,
  handleTriggerEditEvent,
  handleOpenTimerForEvent,
  handleCascadingDelayEvent,
  onToggleCompleteEvent,
  setEventSyncMenuEvt,
  onDeleteEvent
}: ScheduleListViewProps) {
  const filtered = events.filter((evt) => {
    if (listSearchQuery.trim()) {
      const q = listSearchQuery.toLowerCase();
      const titleMatch = evt.title.toLowerCase().includes(q);
      const notesMatch = evt.notes ? evt.notes.toLowerCase().includes(q) : false;
      const typeMatch = evt.type.toLowerCase().includes(q);
      if (!titleMatch && !notesMatch && !typeMatch) return false;
    }
    if (listCategoryFilter === "workout") return evt.type === "workout";
    if (listCategoryFilter === "study") return evt.type === "study";
    if (listCategoryFilter === "personal") return evt.type === "personal" || evt.type === "external";
    if (listCategoryFilter === "pending") return !evt.completed;
    if (listCategoryFilter === "completed") return evt.completed;
    return true;
  });

  const nowTime = now.getTime();

  const getPriorityScore = (evtItem: CalendarEvent) => {
    const g = goals.find((item) => item.id === evtItem.goalId);
    const p = g?.priority || "normal";
    return p === "critical" ? 3 : p === "important" ? 2 : 1;
  };

  // Group 0: Active or upcoming uncompleted sessions (soonest first)
  // Group 1: Overdue uncompleted sessions (newest first so most recent missed shows first)
  // Group 2: Completed sessions (newest first at the bottom)
  const getListGroup = (evt: CalendarEvent) => {
    if (evt.completed) return 2;
    const endMs = new Date(evt.end).getTime();
    return endMs >= nowTime ? 0 : 1;
  };

  const sorted = [...filtered].sort((a, b) => {
    const groupA = getListGroup(a);
    const groupB = getListGroup(b);
    if (groupA !== groupB) return groupA - groupB;

    const aStart = new Date(a.start).getTime();
    const bStart = new Date(b.start).getTime();
    if (aStart !== bStart) {
      return groupA === 0 ? aStart - bStart : bStart - aStart;
    }

    return getPriorityScore(b) - getPriorityScore(a);
  });

  const currentActiveEvent = sorted.find((evt) => {
    if (evt.completed) return false;
    const s = new Date(evt.start);
    const e = new Date(evt.end);
    return isEventHappeningNow(evt, s, e, nowTime);
  });

  const firstFutureIdx = sorted.findIndex((evt) => {
    if (evt.completed) return false;
    const s = new Date(evt.start);
    const e = new Date(evt.end);
    if (isEventHappeningNow(evt, s, e, nowTime)) return false;
    return s.getTime() > nowTime;
  });

  const timeMarker = (
    <div
      key="current_time_list_marker"
      id="current_time_list_marker"
      className="py-2 my-2 flex items-center gap-2.5 bg-red-100 dark:bg-red-500/10 border-y border-red-300 dark:border-red-500/30 px-3 rounded-xl z-20 shadow-md"
    >
      <div className="w-3 h-3 bg-red-500 rounded-full shadow-lg shadow-red-500/80 shrink-0 flex items-center justify-center animate-pulse">
        <div className="w-1 h-1 bg-white rounded-full"></div>
      </div>
      <div className="h-[2px] bg-red-500 flex-1 shadow-sm shadow-red-500/50"></div>
      <span className="text-[10px] font-mono font-black text-red-900 dark:text-red-400 bg-red-200 dark:bg-red-500/20 border border-red-300 dark:border-red-500/40 px-2.5 py-0.5 rounded-full shrink-0 flex items-center gap-1.5 shadow-xs">
        <span className="w-1.5 h-1.5 rounded-full bg-red-500 dark:bg-red-400 animate-ping"></span>
        NOW • {now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
      </span>
    </div>
  );

  return (
    <div className="p-2.5 sm:p-5 space-y-3 sm:space-y-4 max-w-3xl mx-auto">
      {/* Compact Header & Search Bar */}
      <div className="space-y-2.5 bg-white/5 border border-white/10 p-3 sm:p-4 rounded-2xl shadow-lg">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="font-sans font-bold text-white text-sm sm:text-base flex items-center gap-2 truncate">
              <CalendarCheck className="w-4 h-4 text-indigo-400 shrink-0" />
              <span className="truncate">Upcoming Schedule Blocks</span>
            </h3>
            <p className="text-[11px] sm:text-xs text-slate-400 font-medium hidden sm:block mt-0.5">
              Chronological agenda for quick review and task execution.
            </p>
          </div>
          <span className="text-[10px] bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 font-mono font-bold px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-full shrink-0">
            {events.length} Total
          </span>
        </div>

        {/* Search input & filter chips */}
        <div className="space-y-2">
          <input
            type="text"
            placeholder="🔍 Search schedule events or notes..."
            value={listSearchQuery}
            onChange={(e) => setListSearchQuery(e.target.value)}
            className="w-full text-xs p-2 sm:p-2.5 bg-slate-900/60 text-white border border-white/10 rounded-xl focus:outline-none focus:border-indigo-400 focus:bg-slate-900 transition placeholder:text-slate-500"
          />

          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none py-0.5">
            {(
              [
                { id: "all", label: "All Items" },
                { id: "workout", label: "🏋️ Workouts" },
                { id: "study", label: "📚 Study" },
                { id: "personal", label: "⚙️ Personal" },
                { id: "pending", label: "⏳ Pending" },
                { id: "completed", label: "✅ Completed" }
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                onClick={() => setListCategoryFilter(f.id)}
                className={`text-[11px] px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-xl font-bold whitespace-nowrap transition cursor-pointer shrink-0 min-h-[30px] sm:min-h-[32px] ${
                  listCategoryFilter === f.id
                    ? "bg-indigo-600 text-white shadow-md shadow-indigo-600/20"
                    : "bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white border border-white/5"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="text-center p-8 border-2 border-dashed border-white/10 bg-white/5 rounded-2xl space-y-2">
          <CalendarIcon className="w-8 h-8 text-slate-500 mx-auto" />
          <p className="text-xs text-slate-300 font-semibold">No schedule items match your current filter.</p>
          <p className="text-[11px] text-slate-500">Try clearing your search query or add a new event using "+ Event".</p>
        </div>
      ) : (
        <div className="space-y-3">
          {sorted.map((evt, idx) => {
            const s = new Date(evt.start);
            const e = new Date(evt.end);
            const isCurrent = isEventHappeningNow(evt, s, e, nowTime);
            const isTimerActiveOnThis = isEventActiveInTimer(evt);

            const showMarkerBefore = currentActiveEvent
              ? evt.id === currentActiveEvent.id
              : firstFutureIdx !== -1
              ? idx === firstFutureIdx
              : false;

            return (
              <React.Fragment key={evt.id}>
                {showMarkerBefore && timeMarker}
                <div
                  id={`event_card_list_${evt.id}`}
                  onClick={() => handleTriggerEditEvent(evt)}
                  className={`p-3.5 sm:p-4 border rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition cursor-pointer ${
                    evt.completed
                      ? "bg-emerald-50/70 dark:bg-emerald-950/25 border-emerald-300 dark:border-emerald-600/40 border-l-4 border-l-emerald-500 shadow-xs"
                      : isCurrent
                      ? "bg-indigo-50/90 dark:bg-indigo-500/15 border-red-500 dark:border-red-500/60 shadow-lg shadow-red-500/10 ring-2 ring-red-400 dark:ring-red-500/40"
                      : spotlightEventId === evt.id
                      ? "bg-amber-50 dark:bg-amber-500/15 border-amber-400 dark:border-amber-400/60 shadow-xl ring-2 ring-amber-400 scale-[1.01]"
                      : "bg-white dark:bg-white/5 border-slate-200 dark:border-white/10 hover:bg-slate-50 dark:hover:bg-white/10"
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <span
                      className="w-3.5 h-3.5 rounded-full shrink-0 mt-0.5"
                      style={{ backgroundColor: evt.completed ? "#10b981" : getEventColorStyles(evt).dotColor }}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5 truncate">
                          {getEventIcon(evt)}
                          <span className={`truncate ${evt.completed ? "font-bold text-emerald-950 dark:text-emerald-100" : ""}`}>
                            {evt.title}
                          </span>
                        </h4>
                        {evt.completed && (
                          <span
                            className="cal-completed-badge text-[9px] bg-emerald-600 text-white font-black px-2 py-0.5 rounded shadow-xs flex items-center gap-1 shrink-0"
                            title="Study Session Completed"
                          >
                            <Check className="w-2.5 h-2.5 stroke-[3]" /> DONE
                          </span>
                        )}
                        {isEventActiveInTimer(evt) && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className="text-[9px] bg-amber-400 text-black font-black px-2 py-0.5 rounded shadow-xs flex items-center gap-1 animate-pulse"
                              title="Currently studying this target in Focus Timer!"
                            >
                              <Target className="w-2.5 h-2.5" /> CURRENT TARGET
                            </span>
                          </div>
                        )}
                        {(() => {
                          const tiedGoal = goals.find((g) => g.id === evt.goalId);
                          if (tiedGoal?.priority === "critical") {
                            return (
                              <span className="text-[9px] font-extrabold px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-700 dark:text-rose-300 border border-rose-500/30 flex items-center gap-1 shrink-0">
                                <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" />
                                CRITICAL
                              </span>
                            );
                          } else if (tiedGoal?.priority === "important") {
                            return (
                              <span className="text-[9px] font-extrabold px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/30 flex items-center gap-1 shrink-0">
                                <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                                IMPORTANT
                              </span>
                            );
                          }
                          return null;
                        })()}
                        {isCurrent && (
                          <span className="text-[9px] font-extrabold px-2 py-0.5 rounded-md bg-red-500 text-white animate-pulse flex items-center gap-1 shrink-0 shadow-xs">
                            <span className="w-1.5 h-1.5 rounded-full bg-white animate-ping"></span>
                            {isTimerActiveOnThis ? "HAPPENING NOW • STUDYING" : "HAPPENING NOW"}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-700 dark:text-slate-300 flex flex-wrap items-center gap-1.5 mt-1 font-medium">
                        <span className="font-bold text-slate-900 dark:text-slate-200">
                          {s.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}
                        </span>
                        <span className="text-slate-400 dark:text-slate-500">•</span>
                        <span className="font-mono text-indigo-700 dark:text-indigo-300 font-bold">
                          {s.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} -{" "}
                          {e.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                        </span>
                      </p>
                      {evt.notes && (
                        <p className="text-[10px] text-slate-600 dark:text-slate-400 italic mt-1 line-clamp-2">
                          "{evt.notes}"
                        </p>
                      )}
                      {evt.completionNote ? (
                        <p className="text-[10px] text-amber-900 dark:text-amber-300 font-bold italic mt-1.5 flex items-start gap-1 bg-amber-100 dark:bg-amber-500/10 p-1.5 rounded border border-amber-300 dark:border-amber-500/20">
                          <Sparkles className="w-3 h-3 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                          <span>Logged Takeaway: "{evt.completionNote}"</span>
                        </p>
                      ) : (
                        (() => {
                          const tiedGoal = goals.find((g) => g.id === evt.goalId);
                          if (tiedGoal?.lastSessionNote) {
                            return (
                              <p className="text-[10px] text-amber-900 dark:text-amber-300/90 font-bold italic mt-1.5 flex items-start gap-1 bg-amber-100 dark:bg-amber-500/10 p-1.5 rounded border border-amber-300 dark:border-amber-500/20">
                                <Sparkles className="w-3 h-3 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                                <span>Prep Note for Next Session: "{tiedGoal.lastSessionNote}"</span>
                              </p>
                            );
                          }
                          return null;
                        })()
                      )}

                      {(() => {
                        const tiedGoal = goals.find((g) => g.id === evt.goalId);
                        const mergedSteps: { id: string; title: string; completed?: boolean; carryoverNote?: string; stepNumber: number }[] = [];
                        const seen = new Set<string>();
                        const rawSteps = [
                          ...(evt.subtasks || []),
                          ...(evt.subSteps || []),
                          ...(tiedGoal?.subtasks || []),
                          ...(tiedGoal?.subSteps || [])
                        ];
                        rawSteps.forEach((st) => {
                          const norm = st.title.trim().toLowerCase();
                          const k = st.id || norm;
                          if (seen.has(k) || (norm && seen.has(norm))) {
                            const existing = mergedSteps.find(m => m.id === st.id || m.title.trim().toLowerCase() === norm);
                            if (existing && !existing.carryoverNote && st.carryoverNote && st.carryoverNote.trim()) {
                              existing.carryoverNote = st.carryoverNote;
                            }
                            return;
                          }
                          seen.add(k);
                          if (norm) seen.add(norm);
                          mergedSteps.push({
                            id: st.id,
                            title: st.title,
                            completed: st.completed,
                            carryoverNote: st.carryoverNote,
                            stepNumber: mergedSteps.length + 1
                          });
                        });

                        const notedSteps = mergedSteps.filter(s => s.carryoverNote && s.carryoverNote.trim().length > 0);
                        const doneCount = mergedSteps.filter((t) => t.completed).length;

                        if (mergedSteps.length === 0 && notedSteps.length === 0) return null;

                        return (
                          <div className="space-y-1.5 mt-2">
                            {notedSteps.length > 0 && !evt.completed && (
                              <div className="p-2 rounded-lg bg-amber-50 dark:bg-amber-500/10 border border-amber-300/70 dark:border-amber-500/25 space-y-1">
                                <span className="text-[9px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300 flex items-center gap-1">
                                  <StickyNote className="w-3 h-3 text-amber-500 shrink-0" />
                                  <span>Where You Left Off ({notedSteps.length} Step Note{notedSteps.length === 1 ? "" : "s"})</span>
                                </span>
                                {notedSteps.slice(0, 2).map(ns => (
                                  <p key={`list_sn_${ns.id}`} className="text-[10px] text-amber-950 dark:text-amber-100 leading-snug">
                                    <span className="font-bold">Step {ns.stepNumber} ({ns.title}):</span>{" "}
                                    <span className="italic">"{ns.carryoverNote}"</span>
                                  </p>
                                ))}
                                {notedSteps.length > 2 && (
                                  <p className="text-[9px] font-semibold text-amber-700 dark:text-amber-300/80">
                                    +{notedSteps.length - 2} more noted step{notedSteps.length - 2 === 1 ? "" : "s"} (tap Timer to view all)
                                  </p>
                                )}
                              </div>
                            )}

                            {mergedSteps.length > 0 && (
                              <div className="flex items-center gap-1.5">
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/30">
                                  <CheckCircle2 className="w-3 h-3 text-indigo-500" />
                                  <span>
                                    {doneCount}/{mergedSteps.length} Micro-Tasks
                                  </span>
                                </span>
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  </div>

                  {/* Action Buttons Row */}
                  <div className="flex items-center justify-between sm:justify-end gap-2 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-200 dark:border-white/5 w-full sm:w-auto shrink-0">
                    <button
                      type="button"
                      id={`timer_event_btn_list_${evt.id}`}
                      onClick={(e) => handleOpenTimerForEvent(evt, e)}
                      className={`text-[11px] px-3 py-2 rounded-xl font-bold flex items-center gap-1.5 cursor-pointer transition min-h-[38px] flex-1 sm:flex-none justify-center ${
                        isTimerActiveOnThis
                          ? "bg-emerald-600 hover:bg-emerald-700 text-white border border-emerald-500 shadow-md animate-pulse"
                          : isCurrent
                          ? "bg-indigo-600 hover:bg-indigo-700 text-white border border-indigo-500 shadow-md"
                          : "bg-indigo-100 dark:bg-indigo-500/20 hover:bg-indigo-200 dark:hover:bg-indigo-500/30 text-indigo-900 dark:text-indigo-300 border border-indigo-300 dark:border-indigo-500/30"
                      }`}
                      title={
                        isTimerActiveOnThis
                          ? "Focus Timer Running - Click to View"
                          : isCurrent
                          ? "Currently Happening - Click to Open Timer"
                          : "Start Focus Timer"
                      }
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>{isTimerActiveOnThis ? "Studying Now" : isCurrent ? "Start Timer" : "Timer"}</span>
                    </button>

                    {!evt.completed && evt.type !== "external" && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          id={`cal_list_shift_1d_${evt.id}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleCascadingDelayEvent(evt, 24 * 60 * 60 * 1000, "1d");
                          }}
                          className="text-[11px] px-2.5 py-2 rounded-xl font-mono font-black bg-amber-100 dark:bg-amber-500/15 hover:bg-amber-200 dark:hover:bg-amber-500/25 text-amber-900 dark:text-amber-300 border border-amber-300 dark:border-amber-500/30 flex items-center justify-center cursor-pointer transition min-h-[38px] active:scale-95 shadow-2xs"
                          title="Shift event forward by 1 day"
                        >
                          +1d
                        </button>
                        <button
                          type="button"
                          id={`cal_list_shift_1w_${evt.id}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleCascadingDelayEvent(evt, 7 * 24 * 60 * 60 * 1000, "1w");
                          }}
                          className="text-[11px] px-2.5 py-2 rounded-xl font-mono font-black bg-amber-100 dark:bg-amber-500/15 hover:bg-amber-200 dark:hover:bg-amber-500/25 text-amber-900 dark:text-amber-300 border border-amber-300 dark:border-amber-500/30 flex items-center justify-center cursor-pointer transition min-h-[38px] active:scale-95 shadow-2xs"
                          title="Shift event forward by 1 week"
                        >
                          +1w
                        </button>
                      </div>
                    )}

                    {!evt.completed && evt.type !== "external" && (
                      <div className="relative cascade-shift-container">
                        <button
                          type="button"
                          id={`delay_event_btn_list_${evt.id}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveShiftMenuId(activeShiftMenuId === evt.id ? null : evt.id);
                          }}
                          className="text-[11px] px-2.5 py-2 rounded-xl font-bold bg-amber-100 dark:bg-amber-500/15 hover:bg-amber-200 dark:hover:bg-amber-500/25 text-amber-900 dark:text-amber-300 border border-amber-300 dark:border-amber-500/30 flex items-center gap-1 cursor-pointer transition min-h-[38px] flex-1 sm:flex-none justify-center"
                          title="Delay or shift this event forward"
                        >
                          <Clock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                          <span>Delay</span>
                        </button>

                        {activeShiftMenuId === evt.id && (
                          <div
                            className="absolute right-0 top-full sm:bottom-full sm:top-auto mt-1 sm:mt-0 sm:mb-1 w-48 bg-white dark:bg-[#121320] border border-slate-200 dark:border-white/20 rounded-xl shadow-2xl p-2 z-[100] text-left space-y-1"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <p className="text-[10px] font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider px-2 py-0.5">
                              Cascade Shift Forward:
                            </p>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleCascadingDelayEvent(
                                  evt,
                                  "now",
                                  `Now @ ${now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`
                                );
                                setActiveShiftMenuId(null);
                              }}
                              className="w-full text-left px-2.5 py-1.5 hover:bg-emerald-50 dark:hover:bg-emerald-500/20 bg-emerald-500/10 border border-emerald-500/30 rounded-lg text-xs text-emerald-900 dark:text-emerald-300 font-bold flex items-center justify-between cursor-pointer mb-1 shadow-xs"
                            >
                              <div className="flex items-center gap-1.5">
                                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                                <span>Start Now</span>
                              </div>
                              <span className="text-[10px] text-emerald-800 dark:text-emerald-300 font-mono font-bold">
                                {now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
                              </span>
                            </button>
                            <div className="border-t border-slate-200 dark:border-white/10 my-1"></div>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleCascadingDelayEvent(evt, 15 * 60 * 1000, "15m");
                                setActiveShiftMenuId(null);
                              }}
                              className="w-full text-left px-2.5 py-1.5 hover:bg-slate-100 dark:hover:bg-white/10 rounded-lg text-xs text-slate-900 dark:text-white font-medium flex items-center justify-between cursor-pointer"
                            >
                              <span>+15 Minutes</span>
                              <span className="text-[10px] text-amber-600 dark:text-amber-300 font-bold">⏩</span>
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleCascadingDelayEvent(evt, 30 * 60 * 1000, "30m");
                                setActiveShiftMenuId(null);
                              }}
                              className="w-full text-left px-2.5 py-1.5 hover:bg-slate-100 dark:hover:bg-white/10 rounded-lg text-xs text-slate-900 dark:text-white font-medium flex items-center justify-between cursor-pointer"
                            >
                              <span>+30 Minutes</span>
                              <span className="text-[10px] text-amber-600 dark:text-amber-300 font-bold">⏩</span>
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleCascadingDelayEvent(evt, 60 * 60 * 1000, "1h");
                                setActiveShiftMenuId(null);
                              }}
                              className="w-full text-left px-2.5 py-1.5 hover:bg-slate-100 dark:hover:bg-white/10 rounded-lg text-xs text-slate-900 dark:text-white font-medium flex items-center justify-between cursor-pointer"
                            >
                              <span>+1 Hour</span>
                              <span className="text-[10px] text-amber-600 dark:text-amber-300 font-bold">⏩</span>
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleCascadingDelayEvent(evt, 24 * 60 * 60 * 1000, "1d");
                                setActiveShiftMenuId(null);
                              }}
                              className="w-full text-left px-2.5 py-1.5 hover:bg-amber-50 dark:hover:bg-amber-500/20 rounded-lg text-xs text-amber-900 dark:text-amber-200 font-bold flex items-center justify-between cursor-pointer"
                            >
                              <span>+1 Day</span>
                              <span className="text-[10px] text-amber-600 dark:text-amber-300 font-bold">📅</span>
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleCascadingDelayEvent(evt, 2 * 24 * 60 * 60 * 1000, "2d");
                                setActiveShiftMenuId(null);
                              }}
                              className="w-full text-left px-2.5 py-1.5 hover:bg-amber-50 dark:hover:bg-amber-500/20 rounded-lg text-xs text-amber-900 dark:text-amber-200 font-bold flex items-center justify-between cursor-pointer"
                            >
                              <span>+2 Days</span>
                              <span className="text-[10px] text-amber-600 dark:text-amber-300 font-bold">📅</span>
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleCascadingDelayEvent(evt, 7 * 24 * 60 * 60 * 1000, "1w");
                                setActiveShiftMenuId(null);
                              }}
                              className="w-full text-left px-2.5 py-1.5 hover:bg-amber-50 dark:hover:bg-amber-500/20 rounded-lg text-xs text-amber-900 dark:text-amber-200 font-bold flex items-center justify-between cursor-pointer"
                            >
                              <span>+1 Week</span>
                              <span className="text-[10px] text-amber-600 dark:text-amber-300 font-bold">🗓️</span>
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    <button
                      id={`complete_event_btn_list_${evt.id}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleCompleteEvent(evt.id);
                      }}
                      className={`text-[11px] px-3.5 py-2 rounded-xl font-bold cursor-pointer transition min-h-[38px] flex items-center gap-1.5 justify-center flex-1 sm:flex-none ${
                        evt.completed
                          ? "bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs"
                          : "bg-indigo-600 hover:bg-indigo-700 text-white border border-indigo-600 shadow-xs"
                      }`}
                    >
                      {evt.completed ? (
                        <>
                          <Check className="w-3.5 h-3.5 stroke-[3]" />
                          <span>Completed</span>
                        </>
                      ) : (
                        <span>Complete</span>
                      )}
                    </button>

                    {evt.type !== "external" && (
                      <button
                        id={`sync_event_btn_list_${evt.id}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setEventSyncMenuEvt(evt);
                        }}
                        disabled={exportStatus[evt.id] === "syncing"}
                        className={`p-2 border rounded-xl transition cursor-pointer min-h-[38px] min-w-[38px] flex items-center justify-center ${
                          exportStatus[evt.id] === "success"
                            ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
                            : exportStatus[evt.id] === "error"
                            ? "bg-red-500/10 text-red-400 border-red-500/20"
                            : exportStatus[evt.id] === "syncing"
                            ? "bg-indigo-600/10 text-indigo-400 animate-spin border-indigo-500/20"
                            : "bg-white/5 hover:bg-white/10 text-slate-300 hover:text-indigo-400 border-white/10"
                        }`}
                        title="Sync to Apple, Google, or Outlook Calendar"
                      >
                        {exportStatus[evt.id] === "success" ? (
                          <CheckCircle2 className="w-4 h-4 animate-pulse" />
                        ) : (
                          <CalendarCheck className="w-4 h-4" />
                        )}
                      </button>
                    )}

                    <button
                      id={`delete_event_btn_list_${evt.id}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteEvent(evt.id);
                      }}
                      className="bg-white/5 hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 p-2 rounded-xl transition border border-white/10 cursor-pointer min-h-[38px] min-w-[38px] flex items-center justify-center"
                      title="Delete event"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </React.Fragment>
            );
          })}
          {!currentActiveEvent && firstFutureIdx === -1 && timeMarker}
        </div>
      )}
    </div>
  );
}
