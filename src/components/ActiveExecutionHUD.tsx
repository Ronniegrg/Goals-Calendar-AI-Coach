import React, { useState, useEffect, useMemo } from "react";
import { 
  Play, 
  Pause,
  CheckCircle2, 
  Clock, 
  Sparkles, 
  ListTodo, 
  ChevronDown, 
  ChevronUp, 
  Plus, 
  Check, 
  Zap, 
  Calendar,
  Maximize2,
  RotateCcw,
  Target,
  ArrowRight,
  Flame,
  AlertTriangle,
  Sliders,
  Timer,
  Trash2,
  Hourglass,
  Layers,
  BookOpen,
  Pencil,
  ArrowUp,
  ArrowDown,
  Wand2,
  Loader2,
  RefreshCw,
  X,
  StickyNote,
  GripVertical,
  ClipboardCheck
} from "lucide-react";
import { CalendarEvent, Goal, SubTask, SessionSubStep, GoalStepType } from "../types";
import { isStepActive, isKnowledgeTesterStep, reorderSteps, subTaskToSessionSubStep, sessionSubStepToSubTask } from "../lib/stepOrdering";
import { 
  triggerFocusTimer, 
  pauseFocusTimer, 
  resumeFocusTimer, 
  finishFocusTimer, 
  updateActiveTimerSubSteps,
  setActiveTimerDuration,
  jumpFocusTimerToStep,
  getActiveTimerSnapshot, 
  ActiveTimerData,
  playPhaseEndChime 
} from "./FocusTimerModal";
import { renderGoalIcon } from "../lib/goalIcons";
import GoalStartBriefingModal from "./GoalStartBriefingModal";
import { isDateShielded, getStreakShieldBank } from "../lib/streakProtection";

interface ActiveExecutionHUDProps {
  events: CalendarEvent[];
  goals: Goal[];
  onToggleCompleteEvent: (eventId: string) => void;
  onCompleteSession?: (
    eventId?: string,
    goalId?: string,
    note?: string,
    sessionTitle?: string,
    options?: { savedStepKeys?: string[]; sessionStartedAt?: number }
  ) => void;
  onEditEvent?: (eventId: string, updates: Partial<CalendarEvent>) => void;
  onEditGoal?: (goalId: string, updates: Partial<Goal>) => void;
  onNavigateToCalendar?: (date?: Date, eventId?: string) => void;
}

function formatClockTime(dateOrMs: Date | number): string {
  const d = typeof dateOrMs === "number" ? new Date(dateOrMs) : dateOrMs;
  return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function formatCountdown(totalSeconds: number): string {
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  if (hrs > 0) {
    return `${hrs}h ${String(mins).padStart(2, "0")}m ${String(secs).padStart(2, "0")}s`;
  }
  return `${mins}m ${String(secs).padStart(2, "0")}s`;
}

export default function ActiveExecutionHUD({
  events: rawEvents,
  goals: rawGoals,
  onToggleCompleteEvent,
  onCompleteSession,
  onEditEvent,
  onEditGoal,
  onNavigateToCalendar
}: ActiveExecutionHUDProps) {
  // Match CalendarView's on-hold filtering so paused goals (and their uncompleted events)
  // never appear in Study Ahead, Today's queue, or the Other Goals picker.
  const { goals, events } = useMemo(() => {
    const nowMs = Date.now();
    const isOnHold = (g: Goal) => {
      if (!g.isPaused) return false;
      if (!g.pauseUntil) return true;
      const untilMs = new Date(g.pauseUntil).getTime();
      return Number.isNaN(untilMs) ? true : untilMs > nowMs;
    };
    const active = rawGoals.filter(g => !isOnHold(g));
    const paused = rawGoals.filter(g => isOnHold(g));
    if (paused.length === 0) {
      return { goals: active, events: rawEvents };
    }
    const pausedIds = new Set(paused.map(g => g.id));
    const activeIds = new Set(active.map(g => g.id));
    const pausedNames = paused
      .map(g => (g.name || "").trim().toLowerCase())
      .filter(n => n.length >= 2);
    const activeExactNames = new Set(
      active.map(g => (g.name || "").trim().toLowerCase()).filter(Boolean)
    );
    const filteredEvents = rawEvents.filter(evt => {
      if (evt.completed) return true; // Keep completed history & streak intact
      if (evt.type === "external") return true;
      if (evt.goalId) {
        if (pausedIds.has(evt.goalId)) return false;
        if (activeIds.has(evt.goalId)) return true;
      }
      const titleLower = (evt.title || "").trim().toLowerCase();
      if (titleLower && !activeExactNames.has(titleLower)) {
        if (pausedNames.some(name => titleLower === name || titleLower.includes(name))) {
          return false;
        }
      }
      return true;
    });
    return { goals: active, events: filteredEvents };
  }, [rawGoals, rawEvents]);

  // 1. Live Active Timer State (tracks actual start, pause, finish time)
  const [activeTimer, setActiveTimer] = useState<ActiveTimerData | null>(() => getActiveTimerSnapshot());
  
  // Real-time ticking clock for exact finish and countdown computation
  const [tickerNow, setTickerNow] = useState<number>(Date.now());
  const [showSubtasks, setShowSubtasks] = useState(false);
  const [showGoalPicker, setShowGoalPicker] = useState(false);
  const [newSubtaskTitle, setNewSubtaskTitle] = useState("");
  const [newSubtaskMinutes, setNewSubtaskMinutes] = useState<number>(15);
  const [newSubtaskIsTester, setNewSubtaskIsTester] = useState(false);
  const [newSubtaskCarryoverNote, setNewSubtaskCarryoverNote] = useState("");
  const [showNewSubtaskNote, setShowNewSubtaskNote] = useState(false);
  const [editingSubtaskId, setEditingSubtaskId] = useState<string | null>(null);
  const [editingSubtaskTitle, setEditingSubtaskTitle] = useState<string>("");
  const [editingSubtaskNoteId, setEditingSubtaskNoteId] = useState<string | null>(null);
  const [editingSubtaskNoteText, setEditingSubtaskNoteText] = useState<string>("");
  const [isGeneratingAiSteps, setIsGeneratingAiSteps] = useState(false);
  const [showTemplatesMenu, setShowTemplatesMenu] = useState(false);
  const [showStepTools, setShowStepTools] = useState(false);
  const [draggedHudStepIdx, setDraggedHudStepIdx] = useState<number | null>(null);
  const [dragOverHudStepIdx, setDragOverHudStepIdx] = useState<number | null>(null);

  // Compact HUD mode for minimal vertical footprint on laptop screens
  const [isCompact, setIsCompact] = useState<boolean>(() => {
    try {
      return localStorage.getItem("hud_compact_mode") === "true";
    } catch {
      return false;
    }
  });

  const toggleCompact = () => {
    setIsCompact(prev => {
      const next = !prev;
      try {
        localStorage.setItem("hud_compact_mode", String(next));
      } catch {}
      return next;
    });
  };

  useEffect(() => {
    const handleToggleCompact = () => {
      queueMicrotask(() => toggleCompact());
    };
    window.addEventListener("toggle_hud_compact", handleToggleCompact);
    return () => window.removeEventListener("toggle_hud_compact", handleToggleCompact);
  }, []);

  // Active target session & target goal synchronized from the calendar (e.g. React)
  const [targetedEventId, setTargetedEventId] = useState<string | null>(() => {
    try {
      return localStorage.getItem("calendar_spotlight_event_id");
    } catch {
      return null;
    }
  });
  const [targetedGoalId, setTargetedGoalId] = useState<string | null>(() => {
    try {
      return localStorage.getItem("calendar_spotlight_goal_id");
    } catch {
      return null;
    }
  });

  // User-selected goal from "Other Goals" picker (in-memory override for this study session, not persisted across sessions)
  const [selectedGoalId, setSelectedGoalId] = useState<string | null>(null);

  // Target goal and session for goal step carryover briefing popup
  const [briefingTarget, setBriefingTarget] = useState<{
    goal: Goal;
    event?: CalendarEvent | null;
    isStudyAhead: boolean;
  } | null>(null);

  // Sync with global timer events (dispatched by FocusTimerModal on start, pause, resume, tick, finish)
  useEffect(() => {
    const handleTimerChange = (e: any) => {
      const detail = e.detail || null;
      queueMicrotask(() => {
        setActiveTimer(detail);
      });
    };

    window.addEventListener("focus_timer_state_change" as any, handleTimerChange);
    return () => {
      window.removeEventListener("focus_timer_state_change" as any, handleTimerChange);
    };
  }, []);

  // Listen for calendar target session changes (e.g. when user clicks Focus Today's Goal or clicks a target session)
  useEffect(() => {
    const handleTargetChange = (e: any) => {
      const eventId = e.detail?.eventId || null;
      const goalId = e.detail?.goalId || null;
      try {
        localStorage.removeItem("hud_selected_goal_id");
      } catch {}
      queueMicrotask(() => {
        setTargetedEventId(eventId);
        setTargetedGoalId(goalId);
        // Clear manual goal override so the targeted calendar session/goal (React) takes immediate priority
        setSelectedGoalId(null);
      });
    };

    window.addEventListener("calendar_target_session_change" as any, handleTargetChange);
    return () => {
      window.removeEventListener("calendar_target_session_change" as any, handleTargetChange);
    };
  }, []);

  // Listen for session completion events (from FocusTimerModal finish button or calendar check toggle)
  useEffect(() => {
    const handleSessionCompleted = (e: any) => {
      const detail = e.detail || {};
      const completedEvtId = detail.eventId || detail.id;
      const completedGoalId = detail.goalId;

      queueMicrotask(() => {
        // Clear targeted event if it's the one that finished
        if (completedEvtId && targetedEventId === completedEvtId) {
          setTargetedEventId(null);
          try {
            localStorage.removeItem("calendar_spotlight_event_id");
          } catch {}
        }

        // Clear targeted goal if it's the one that finished
        if (completedGoalId && targetedGoalId === completedGoalId) {
          setTargetedGoalId(null);
          try {
            localStorage.removeItem("calendar_spotlight_goal_id");
          } catch {}
        }

        // Also reset manual goal picker if the finished goal was selected
        if (selectedGoalId && (selectedGoalId === completedGoalId || selectedGoalId === targetedGoalId)) {
          setSelectedGoalId(null);
        }

        // Immediately refresh the ticking time to force HUD re-evaluation
        setTickerNow(Date.now());
      });
    };

    window.addEventListener("session_completed_event" as any, handleSessionCompleted);
    window.addEventListener("focus_session_completed" as any, handleSessionCompleted);
    return () => {
      window.removeEventListener("session_completed_event" as any, handleSessionCompleted);
      window.removeEventListener("focus_session_completed" as any, handleSessionCompleted);
    };
  }, [targetedEventId, targetedGoalId, selectedGoalId]);

  // Purge any completed target IDs from localStorage and state
  useEffect(() => {
    if (targetedEventId) {
      const ev = events.find(e => e.id === targetedEventId);
      if (!ev || ev.completed) {
        setTargetedEventId(null);
        try {
          localStorage.removeItem("calendar_spotlight_event_id");
        } catch {}
      }
    }

    if (targetedGoalId) {
      const todayStr = new Date(tickerNow).toDateString();
      const uncompletedGoalEvt = events.find(e => 
        !e.completed && 
        (e.goalId === targetedGoalId || goals.find(g => g.id === targetedGoalId && e.title?.toLowerCase().includes(g.name.toLowerCase()))) &&
        new Date(e.start).toDateString() === todayStr
      );
      if (!uncompletedGoalEvt) {
        setTargetedGoalId(null);
        try {
          localStorage.removeItem("calendar_spotlight_goal_id");
        } catch {}
      }
    }
  }, [events, targetedEventId, targetedGoalId, goals, tickerNow]);

  // Update ticker every second when timer is running or active
  useEffect(() => {
    const interval = setInterval(() => {
      setTickerNow(Date.now());
      // Self-refresh timer snapshot in case tab was backgrounded
      const snap = getActiveTimerSnapshot();
      if (snap) {
        setActiveTimer(snap);
      }
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  // Find corresponding goal if active timer has goalId (check rawGoals so an already-running session still resolves)
  const activeGoal = useMemo(() => {
    if (!activeTimer?.goalId) return undefined;
    return rawGoals.find(g => g.id === activeTimer.goalId);
  }, [activeTimer?.goalId, rawGoals]);

  // If no timer running, inspect today's scheduled events to know what's ready to study
  const { currentEvent, matchedGoal, nextEvent } = useMemo(() => {
    const nowObj = new Date(tickerNow);
    const todayStr = nowObj.toDateString();
    const nowMs = tickerNow;

    const todayEvents = events
      .filter(e => new Date(e.start).toDateString() === todayStr)
      .sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime());

    // 1. Explicit calendar target session (e.g. when spotlighted on calendar) - ONLY if uncompleted and scheduled for today!
    if (targetedEventId) {
      const targeted = todayEvents.find(e => e.id === targetedEventId && !e.completed);
      if (targeted) {
        const g = targeted.goalId ? goals.find(item => item.id === targeted.goalId) : undefined;
        return { currentEvent: targeted, matchedGoal: g, nextEvent: null };
      }
    }

    // 2. Explicit calendar target goal - ONLY if that goal still has an uncompleted session TODAY!
    if (targetedGoalId) {
      const g = goals.find(item => item.id === targetedGoalId);
      if (g) {
        const matchingEvt = todayEvents.find(e => !e.completed && (
          e.goalId === g.id ||
          (e.title && g.name && (
            e.title.toLowerCase().includes(g.name.toLowerCase()) ||
            g.name.toLowerCase().includes(e.title.toLowerCase())
          ))
        ));

        // CRITICAL FIX: Only lock onto targetedGoalId if it actually has an uncompleted session today!
        if (matchingEvt) {
          return { currentEvent: matchingEvt, matchedGoal: g, nextEvent: null };
        }
      }
    }

    // 3. Check if an event is currently slotted on the calendar right now (current clock time)
    const slotted = todayEvents.find(e => {
      if (e.completed) return false;
      const startMs = new Date(e.start).getTime();
      const endMs = new Date(e.end).getTime();
      return nowMs >= startMs && nowMs <= endMs;
    });

    if (slotted) {
      const g = slotted.goalId ? goals.find(item => item.id === slotted.goalId) : undefined;
      return { currentEvent: slotted, matchedGoal: g, nextEvent: null };
    }

    // 4. Check upcoming today (starts in the future today)
    const upcoming = todayEvents.find(e => {
      if (e.completed) return false;
      return new Date(e.start).getTime() > nowMs;
    });

    if (upcoming) {
      const g = upcoming.goalId ? goals.find(item => item.id === upcoming.goalId) : undefined;
      return { currentEvent: upcoming, matchedGoal: g, nextEvent: upcoming };
    }

    // 5. Fallback: uncompleted today that has passed its scheduled end (overdue / pending today)
    const pendingToday = todayEvents.find(e => !e.completed);
    if (pendingToday) {
      const g = pendingToday.goalId ? goals.find(item => item.id === pendingToday.goalId) : undefined;
      return { currentEvent: pendingToday, matchedGoal: g, nextEvent: null };
    }

    return { currentEvent: null, matchedGoal: undefined, nextEvent: null };
  }, [events, goals, tickerNow, targetedEventId, targetedGoalId]);

  // Upcoming sessions for the "Study Ahead" feature (tomorrow or next upcoming scheduled day)
  const { allTodayCompleted, tomorrowEvents, nextTomorrowEvent, matchedTomorrowGoal, isNextDayTomorrow, nextUpcomingDateLabel } = useMemo(() => {
    const nowObj = new Date(tickerNow);
    const todayStr = nowObj.toDateString();

    const tomorrowObj = new Date(nowObj);
    tomorrowObj.setDate(nowObj.getDate() + 1);
    const tomorrowStr = tomorrowObj.toDateString();

    const todayEvents = events.filter(e => new Date(e.start).toDateString() === todayStr);
    const allTodayCompleted = todayEvents.length > 0 && todayEvents.every(e => e.completed);

    // 1. Check tomorrow specifically
    const tomorrowEvts = events
      .filter(e => new Date(e.start).toDateString() === tomorrowStr && !e.completed)
      .sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime());

    // 2. If tomorrow has no sessions scheduled, find the nearest upcoming future day with sessions
    const futureUpcomingEvts = events
      .filter(e => new Date(e.start).getTime() > nowObj.getTime() && new Date(e.start).toDateString() !== todayStr && !e.completed)
      .sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime());

    const nextUpcomingDayStr = futureUpcomingEvts[0] ? new Date(futureUpcomingEvts[0].start).toDateString() : null;
    const nextDayEvts = nextUpcomingDayStr
      ? futureUpcomingEvts.filter(e => new Date(e.start).toDateString() === nextUpcomingDayStr)
      : [];

    const isNextTomorrow = tomorrowEvts.length > 0;
    const effectiveUpcomingEvts = isNextTomorrow ? tomorrowEvts : nextDayEvts;
    const nextUpcoming = effectiveUpcomingEvts[0] || null;
    const upcomingGoal = nextUpcoming?.goalId ? goals.find(g => g.id === nextUpcoming.goalId) : undefined;
    const dateLabel = nextUpcoming
      ? (isNextTomorrow ? "Tomorrow" : new Date(nextUpcoming.start).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }))
      : "Tomorrow";

    return {
      allTodayCompleted,
      tomorrowEvents: effectiveUpcomingEvts,
      nextTomorrowEvent: nextUpcoming,
      matchedTomorrowGoal: upcomingGoal,
      isNextDayTomorrow: isNextTomorrow,
      nextUpcomingDateLabel: dateLabel
    };
  }, [events, goals, tickerNow]);

  const [selectedTomorrowEventId, setSelectedTomorrowEventId] = useState<string | null>(null);
  const [showTomorrowPicker, setShowTomorrowPicker] = useState(false);

  // Proactively clean up any stale hud_selected_goal_id from localStorage
  useEffect(() => {
    try {
      localStorage.removeItem("hud_selected_goal_id");
    } catch {}
  }, []);

  const activeTomorrowEvent = selectedTomorrowEventId
    ? (tomorrowEvents.find(e => e.id === selectedTomorrowEventId) || nextTomorrowEvent)
    : nextTomorrowEvent;
  const activeTomorrowGoal = activeTomorrowEvent?.goalId
    ? goals.find(g => g.id === activeTomorrowEvent.goalId)
    : matchedTomorrowGoal;

  // Find goal explicitly chosen via "Other Goals"
  const userSelectedGoal = useMemo(() => {
    if (!selectedGoalId) return undefined;
    return goals.find(g => g.id === selectedGoalId);
  }, [selectedGoalId, goals]);

  // If a goal was chosen via "Other Goals", find an event that genuinely belongs to that goal (if one exists today)
  const userSelectedGoalEvent = useMemo(() => {
    if (!userSelectedGoal) return null;
    const nowObj = new Date(tickerNow);
    const todayStr = nowObj.toDateString();
    const todayEvents = events.filter(e => new Date(e.start).toDateString() === todayStr);
    return todayEvents.find(e => 
      !e.completed && (
        (e.goalId && e.goalId === userSelectedGoal.id) ||
        (e.title && userSelectedGoal.name && (
          e.title.toLowerCase() === userSelectedGoal.name.toLowerCase() ||
          e.title.toLowerCase().includes(userSelectedGoal.name.toLowerCase()) ||
          userSelectedGoal.name.toLowerCase().includes(e.title.toLowerCase())
        ))
      )
    ) || null;
  }, [userSelectedGoal, events, tickerNow]);

  // Daily Study Momentum & Streak Calculations
  const dailyMomentum = useMemo(() => {
    const today = new Date(tickerNow);
    const todayStr = today.toDateString();

    const todayEvents = events.filter(e => new Date(e.start).toDateString() === todayStr);
    const completedTodayEvents = todayEvents.filter(e => e.completed);
    const totalTodayCount = todayEvents.length;
    const completedTodayCount = completedTodayEvents.length;
    const todayProgressPct = totalTodayCount > 0 ? Math.round((completedTodayCount / totalTodayCount) * 100) : 0;

    const completedTodayMinutes = completedTodayEvents.reduce((acc, e) => {
      const dur = Math.max(15, Math.round((new Date(e.end).getTime() - new Date(e.start).getTime()) / 60000));
      return acc + dur;
    }, 0);

    const plannedTodayMinutes = todayEvents.reduce((acc, e) => {
      const dur = Math.max(15, Math.round((new Date(e.end).getTime() - new Date(e.start).getTime()) / 60000));
      return acc + dur;
    }, 0);

    // Calculate streak across past 30 days
    const streakBank = getStreakShieldBank();
    const completedAllEvents = events.filter(e => e.completed);

    const past30Days = Array.from({ length: 30 }, (_, idx) => {
      const d = new Date(tickerNow);
      d.setDate(d.getDate() - (29 - idx));
      d.setHours(0, 0, 0, 0);

      const dayEvents = completedAllEvents.filter(e => {
        const eDate = new Date(e.start);
        eDate.setHours(0, 0, 0, 0);
        return eDate.getTime() === d.getTime();
      });

      const isShielded = isDateShielded(d, streakBank);
      const dayEffectiveCount = dayEvents.length + (isShielded ? 1 : 0);

      return {
        date: d,
        count: dayEffectiveCount,
        realCount: dayEvents.length
      };
    });

    let currentStreak = 0;
    for (let i = 29; i >= 0; i--) {
      if (past30Days[i].count > 0) {
        currentStreak++;
      } else {
        if (i === 29) {
          // Today hasn't finished yet; don't break streak if yesterday was completed
          continue;
        }
        break;
      }
    }

    // Determine streak milestone
    let nextMilestone = 3;
    if (currentStreak >= 30) nextMilestone = 60;
    else if (currentStreak >= 14) nextMilestone = 30;
    else if (currentStreak >= 7) nextMilestone = 14;
    else if (currentStreak >= 3) nextMilestone = 7;

    const daysToMilestone = Math.max(0, nextMilestone - currentStreak);

    return {
      totalTodayCount,
      completedTodayCount,
      remainingCount: Math.max(0, totalTodayCount - completedTodayCount),
      todayProgressPct,
      completedTodayMinutes,
      plannedTodayMinutes,
      currentStreak,
      nextMilestone,
      daysToMilestone,
      hasStudiedToday: completedTodayCount > 0
    };
  }, [events, tickerNow]);

  // Study Ahead mode triggers when user has no active timer and no remaining uncompleted events today, but has upcoming sessions!
  const isStudyAheadMode = Boolean(!activeTimer && (!currentEvent || allTodayCompleted) && activeTomorrowEvent);

  const currentEventGoal = useMemo(() => {
    if (!currentEvent) return undefined;
    return goals.find(g => 
      (currentEvent.goalId && g.id === currentEvent.goalId) ||
      (currentEvent.title && g.name && (
        currentEvent.title.toLowerCase().includes(g.name.toLowerCase()) ||
        g.name.toLowerCase().includes(currentEvent.title.toLowerCase())
      ))
    );
  }, [currentEvent, goals]);

  // If a scheduled target session exists on the calendar, it ALWAYS takes priority in the HUD!
  const hasTarget = Boolean(currentEvent || matchedGoal);

  const effectiveEvent = (hasTarget ? currentEvent : null) 
    || (userSelectedGoal ? userSelectedGoalEvent : null) 
    || (isStudyAheadMode ? activeTomorrowEvent : null)
    || currentEvent;

  const effectiveGoal = (hasTarget ? (matchedGoal || currentEventGoal) : null) 
    || (userSelectedGoal ? (userSelectedGoalEvent ? userSelectedGoal : undefined) : null) 
    || matchedGoal 
    || currentEventGoal
    || (isStudyAheadMode ? activeTomorrowGoal : undefined);

  // Compute total planned duration of this study session in minutes
  const totalSessionMinutes = useMemo(() => {
    if (activeTimer) {
      return Math.max(1, Math.round(activeTimer.totalSec / 60));
    }
    if (effectiveEvent) {
      return Math.max(15, Math.round((new Date(effectiveEvent.end).getTime() - new Date(effectiveEvent.start).getTime()) / 60000));
    }
    if (effectiveGoal?.durationMinutes) {
      return effectiveGoal.durationMinutes;
    }
    if (userSelectedGoal) {
      if (userSelectedGoalEvent) {
        return Math.max(15, Math.round((new Date(userSelectedGoalEvent.end).getTime() - new Date(userSelectedGoalEvent.start).getTime()) / 60000));
      }
      return userSelectedGoal.durationMinutes || 45;
    }
    return 45;
  }, [activeTimer, effectiveEvent, effectiveGoal, userSelectedGoal, userSelectedGoalEvent]);

  // Subtasks logic (merging active timer subtasks, event subtasks, or goal subtasks while preserving carryover notes)
  const activeSubtasks: SubTask[] = useMemo(() => {
    const fallbackNotesSource = [
      ...(effectiveGoal?.subtasks || []),
      ...(effectiveGoal?.subSteps || []),
      ...(effectiveEvent?.subtasks || []),
      ...(effectiveEvent?.subSteps || [])
    ];
    const enrichStep = <T extends { id: string; title: string; carryoverNote?: string; carryoverNoteDate?: string }>(step: T) => {
      const match = fallbackNotesSource.find(
        f => (f.id === step.id || f.title.trim().toLowerCase() === step.title.trim().toLowerCase())
      );
      return {
        carryoverNote: step.carryoverNote ?? match?.carryoverNote,
        carryoverNoteDate: step.carryoverNoteDate ?? match?.carryoverNoteDate,
        enabled: (step as any).enabled ?? match?.enabled,
        stepType: (step as any).stepType ?? match?.stepType,
        assignedLinkNoteId: (step as any).assignedLinkNoteId ?? match?.assignedLinkNoteId,
        assignedLinkUrl: (step as any).assignedLinkUrl ?? match?.assignedLinkUrl,
        assignedLinkTitle: (step as any).assignedLinkTitle ?? match?.assignedLinkTitle,
        lastTestScore: (step as any).lastTestScore ?? match?.lastTestScore
      };
    };

    if (activeTimer?.subSteps && activeTimer.subSteps.length > 0) {
      return activeTimer.subSteps.map(s => ({
        ...sessionSubStepToSubTask(s),
        ...enrichStep(s)
      }));
    }
    if (effectiveEvent?.subSteps && effectiveEvent.subSteps.length > 0) {
      return effectiveEvent.subSteps.map(s => ({
        ...sessionSubStepToSubTask(s),
        ...enrichStep(s)
      }));
    }
    if (effectiveEvent?.subtasks && effectiveEvent.subtasks.length > 0) {
      return effectiveEvent.subtasks.map(s => ({ ...s, ...enrichStep(s) }));
    }
    if (effectiveGoal?.subSteps && effectiveGoal.subSteps.length > 0) {
      return effectiveGoal.subSteps.map(s => ({
        ...sessionSubStepToSubTask(s),
        ...enrichStep(s)
      }));
    }
    if (effectiveGoal?.subtasks && effectiveGoal.subtasks.length > 0) {
      return effectiveGoal.subtasks.map(s => ({ ...s, ...enrichStep(s) }));
    }
    return [];
  }, [activeTimer, effectiveEvent, effectiveGoal]);

  const activeEnabledSubtasks = useMemo(
    () => activeSubtasks.filter(t => isStepActive(t)),
    [activeSubtasks]
  );

  const completedSubtasksCount = activeEnabledSubtasks.filter(t => t.completed).length;

  // Time-budget calculations for micro-tasks (active steps only)
  const allocatedMinutes = useMemo(() => {
    return activeEnabledSubtasks.reduce((sum, t) => sum + (t.durationMinutes || 0), 0);
  }, [activeEnabledSubtasks]);

  const unallocatedMinutes = totalSessionMinutes - allocatedMinutes;
  const isOverallocated = allocatedMinutes > totalSessionMinutes;
  const hasTimingOnSteps = activeEnabledSubtasks.some(t => typeof t.durationMinutes === "number" && t.durationMinutes > 0);

  const hudSessionSavedStepKeysRef = React.useRef<Set<string>>(new Set());
  const briefingSavedStepKeysRef = React.useRef<Record<string, string[]>>({});
  const hudStudyStartRef = React.useRef<number>(Date.now());

  const recordStepNoteSavedForSession = (goalId: string | undefined, stepId: string, stepTitle: string, isSaved: boolean) => {
    const normTitleKey = stepTitle.trim() ? `title:${stepTitle.trim().toLowerCase()}` : "";
    if (!goalId || goalId === effectiveGoal?.id) {
      if (isSaved) {
        hudSessionSavedStepKeysRef.current.add(stepId);
        if (normTitleKey) hudSessionSavedStepKeysRef.current.add(normTitleKey);
      } else {
        hudSessionSavedStepKeysRef.current.delete(stepId);
        if (normTitleKey) hudSessionSavedStepKeysRef.current.delete(normTitleKey);
      }
    }
    if (goalId) {
      const existing = new Set(briefingSavedStepKeysRef.current[goalId] || []);
      if (isSaved) {
        existing.add(stepId);
        if (normTitleKey) existing.add(normTitleKey);
      } else {
        existing.delete(stepId);
        if (normTitleKey) existing.delete(normTitleKey);
      }
      briefingSavedStepKeysRef.current[goalId] = Array.from(existing);
    }
  };

  useEffect(() => {
    hudSessionSavedStepKeysRef.current = new Set();
    hudStudyStartRef.current = Date.now();
  }, [effectiveGoal?.id, effectiveEvent?.id]);

  // Synchronize subtasks cleanly to goal (which also syncs uncompleted events), standalone event, and active timer
  const persistSubtasks = (updated: SubTask[]) => {
    const convertedSteps: SessionSubStep[] = updated.map(subTaskToSessionSubStep);

    if (effectiveGoal?.id && onEditGoal) {
      onEditGoal(effectiveGoal.id, { subtasks: updated, subSteps: convertedSteps });
    } else if (effectiveEvent?.id && onEditEvent) {
      onEditEvent(effectiveEvent.id, { subtasks: updated, subSteps: convertedSteps });
    }

    if (activeTimer) {
      updateActiveTimerSubSteps(convertedSteps);
    }
  };

  const handleSaveSubtaskCarryoverNote = (taskId: string, noteText: string) => {
    const trimmed = noteText.trim();
    const nowIso = new Date().toISOString();
    const targetTask = activeSubtasks.find(t => t.id === taskId);
    const normTitleKey = targetTask?.title?.trim() ? `title:${targetTask.title.trim().toLowerCase()}` : "";

    if (trimmed) {
      hudSessionSavedStepKeysRef.current.add(taskId);
      if (normTitleKey) hudSessionSavedStepKeysRef.current.add(normTitleKey);
    } else {
      hudSessionSavedStepKeysRef.current.delete(taskId);
      if (normTitleKey) hudSessionSavedStepKeysRef.current.delete(normTitleKey);
    }

    const updated = activeSubtasks.map(t =>
      t.id === taskId
        ? {
            ...t,
            carryoverNote: trimmed || undefined,
            carryoverNoteDate: trimmed ? nowIso : undefined
          }
        : t
    );
    persistSubtasks(updated);

    try {
      window.dispatchEvent(new CustomEvent("focus_timer_step_note_saved", {
        detail: {
          goalId: effectiveGoal?.id,
          stepId: taskId,
          stepTitle: targetTask?.title || "",
          saved: Boolean(trimmed)
        }
      }));
    } catch {}

    setEditingSubtaskNoteId(null);
    setEditingSubtaskNoteText("");
  };

  const [hudStepDonePrompt, setHudStepDonePrompt] = useState<{
    stepId: string;
    stepTitle: string;
    stepIndex: number;
    existingCarryoverNote?: string;
    nextStepId: string | null;
    nextStepTitle?: string;
    isLastStep: boolean;
    wasRunning: boolean;
  } | null>(null);
  const [hudStepDoneNoteDraft, setHudStepDoneNoteDraft] = useState<string>("");

  const handleToggleSubtask = (taskId: string) => {
    const target = activeSubtasks.find(t => t.id === taskId);
    const willBeCompleted = target ? !target.completed : false;
    const updated = activeSubtasks.map(t => t.id === taskId ? { ...t, completed: !t.completed } : t);
    persistSubtasks(updated);
    if (willBeCompleted && target) {
      try {
        const soundPref = localStorage.getItem("focus_timer_sound_enabled_v2");
        const phasePref = localStorage.getItem("focus_timer_phase_sound_enabled_v2");
        const volPref = localStorage.getItem("focus_timer_volume_v2");
        const soundEnabled = soundPref !== "false";
        const phaseEnabled = phasePref !== "false";
        const vol = volPref ? Number(volPref) : 90;
        if (soundEnabled && phaseEnabled) {
          playPhaseEndChime(vol);
        }
      } catch {}

      const completedIdx = activeEnabledSubtasks.findIndex(t => t.id === taskId);
      const nextStep = completedIdx >= 0 && completedIdx + 1 < activeEnabledSubtasks.length
        ? activeEnabledSubtasks[completedIdx + 1]
        : null;
      const wasRunning = Boolean(activeTimer?.isRunning);
      if (wasRunning) {
        pauseFocusTimer();
      }
      setHudStepDoneNoteDraft("");
      setHudStepDonePrompt({
        stepId: target.id,
        stepTitle: target.title,
        stepIndex: completedIdx >= 0 ? completedIdx : 0,
        existingCarryoverNote: target.carryoverNote,
        nextStepId: nextStep?.id || null,
        nextStepTitle: nextStep?.title,
        isLastStep: !nextStep,
        wasRunning
      });
    }
  };

  const handleConfirmHudStepDone = (saveNewNote: boolean) => {
    if (!hudStepDonePrompt) return;
    const prompt = hudStepDonePrompt;
    const trimmed = saveNewNote ? hudStepDoneNoteDraft.trim() : "";
    const normTitleKey = prompt.stepTitle.trim() ? `title:${prompt.stepTitle.trim().toLowerCase()}` : "";

    if (trimmed) {
      handleSaveSubtaskCarryoverNote(prompt.stepId, trimmed);
    } else if (prompt.existingCarryoverNote) {
      const alreadySavedThisSession =
        hudSessionSavedStepKeysRef.current.has(prompt.stepId) ||
        (normTitleKey ? hudSessionSavedStepKeysRef.current.has(normTitleKey) : false);
      if (!alreadySavedThisSession) {
        handleSaveSubtaskCarryoverNote(prompt.stepId, "");
      }
    }

    setHudStepDonePrompt(null);
    setHudStepDoneNoteDraft("");

    if (!prompt.isLastStep && prompt.nextStepId) {
      if (activeTimer) {
        jumpFocusTimerToStep(prompt.nextStepId, prompt.wasRunning);
      }
      return;
    }

    if (prompt.isLastStep && (activeTimer || (effectiveEvent && !effectiveEvent.completed))) {
      handleFinishSession();
    } else if (prompt.wasRunning && activeTimer) {
      resumeFocusTimer();
    }
  };

  const handleDismissHudStepDone = () => {
    if (!hudStepDonePrompt) return;
    const wasRunning = hudStepDonePrompt.wasRunning;
    setHudStepDonePrompt(null);
    setHudStepDoneNoteDraft("");
    if (wasRunning && activeTimer) {
      resumeFocusTimer();
    }
  };

  const handleAdjustSubtaskDuration = (taskId: string, deltaMinutes: number) => {
    const updated = activeSubtasks.map(t => {
      if (t.id !== taskId) return t;
      const current = t.durationMinutes || 10;
      const nextVal = Math.max(1, Math.min(180, current + deltaMinutes));
      return { ...t, durationMinutes: nextVal };
    });
    persistSubtasks(updated);
  };

  const handleDeleteSubtask = (taskId: string) => {
    const updated = activeSubtasks.filter(t => t.id !== taskId);
    persistSubtasks(updated);
  };

  const handleAddSubtask = (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedTitle = newSubtaskTitle.trim() || (newSubtaskIsTester ? "Knowledge Tester" : "");
    if (!resolvedTitle) return;
    const dur = Math.max(1, Number(newSubtaskMinutes) || (newSubtaskIsTester ? 10 : 15));
    const trimmedNote = newSubtaskCarryoverNote.trim();
    const newTask: SubTask = {
      id: `task_${Date.now()}`,
      title: resolvedTitle,
      durationMinutes: dur,
      completed: false,
      enabled: true,
      ...(newSubtaskIsTester ? { stepType: "self_test" as GoalStepType } : {}),
      ...(trimmedNote ? {
        carryoverNote: trimmedNote,
        carryoverNoteDate: new Date().toISOString()
      } : {})
    };
    const nextList = [...activeSubtasks, newTask];
    if (trimmedNote) {
      recordStepNoteSavedForSession(effectiveGoal?.id, newTask.id, resolvedTitle, true);
      try {
        window.dispatchEvent(new CustomEvent("focus_timer_step_note_saved", {
          detail: {
            goalId: effectiveGoal?.id,
            stepId: newTask.id,
            stepTitle: resolvedTitle,
            saved: true
          }
        }));
      } catch {}
    }
    setNewSubtaskTitle("");
    setNewSubtaskIsTester(false);
    setNewSubtaskCarryoverNote("");
    setShowNewSubtaskNote(false);
    persistSubtasks(nextList);
  };

  const handleRenameSubtask = (taskId: string, newTitle: string) => {
    if (!newTitle.trim()) return;
    const updated = activeSubtasks.map(t => t.id === taskId ? { ...t, title: newTitle.trim() } : t);
    persistSubtasks(updated);
    setEditingSubtaskId(null);
  };

  const handleMoveSubtask = (taskId: string, direction: "up" | "down") => {
    const idx = activeSubtasks.findIndex(t => t.id === taskId);
    if (idx === -1) return;
    if (direction === "up" && idx === 0) return;
    if (direction === "down" && idx === activeSubtasks.length - 1) return;
    const targetIdx = direction === "up" ? idx - 1 : idx + 1;
    persistSubtasks(reorderSteps(activeSubtasks, idx, targetIdx));
  };

  const handleReorderSubtasks = (fromIndex: number, toIndex: number) => {
    persistSubtasks(reorderSteps(activeSubtasks, fromIndex, toIndex));
  };

  const handleToggleSubtaskEnabled = (taskId: string) => {
    const updated = activeSubtasks.map(t =>
      t.id === taskId ? { ...t, enabled: !isStepActive(t) } : t
    );
    persistSubtasks(updated);
  };

  const handleResetAllSubtasks = () => {
    const updated = activeSubtasks.map(t => ({ ...t, completed: false }));
    persistSubtasks(updated);
  };

  const handleClearCompletedSubtasks = () => {
    const updated = activeSubtasks.filter(t => !t.completed);
    persistSubtasks(updated);
  };

  const handleApplyStudyTemplate = (templateType: "three_phase" | "pomodoro" | "problem_solving" | "flashcard") => {
    const total = totalSessionMinutes || 45;
    let newSteps: SubTask[] = [];
    const timestamp = Date.now();

    if (templateType === "pomodoro") {
      if (total >= 50) {
        newSteps = [
          { id: `step_${timestamp}_1`, title: "Block 1: Deep Focus Sprint", durationMinutes: 25, completed: false },
          { id: `step_${timestamp}_2`, title: "Short Rest & Active Recall", durationMinutes: 5, completed: false },
          { id: `step_${timestamp}_3`, title: "Block 2: Applied Practice", durationMinutes: 25, completed: false },
          { id: `step_${timestamp}_4`, title: "Wrap-up & Key Findings", durationMinutes: Math.max(5, total - 55), completed: false },
        ];
      } else {
        const focusM = Math.max(15, total - 5);
        newSteps = [
          { id: `step_${timestamp}_1`, title: "Focused Pomodoro Sprint", durationMinutes: focusM, completed: false },
          { id: `step_${timestamp}_2`, title: "Reflection & Quick Break", durationMinutes: Math.max(3, total - focusM), completed: false },
        ];
      }
    } else if (templateType === "problem_solving") {
      const warm = Math.max(5, Math.round(total * 0.2));
      const challenge = Math.max(15, Math.round(total * 0.6));
      const debrief = Math.max(5, total - (warm + challenge));
      newSteps = [
        { id: `step_${timestamp}_1`, title: "Warm-Up Drills & Core Formulas", durationMinutes: warm, completed: false },
        { id: `step_${timestamp}_2`, title: "Complex Challenge Problems", durationMinutes: challenge, completed: false },
        { id: `step_${timestamp}_3`, title: "Error Analysis & Key Solutions", durationMinutes: debrief, completed: false },
      ];
    } else if (templateType === "flashcard") {
      const part1 = Math.max(10, Math.round(total * 0.45));
      const part2 = Math.max(10, Math.round(total * 0.4));
      const recap = Math.max(5, total - (part1 + part2));
      newSteps = [
        { id: `step_${timestamp}_1`, title: "Flashcard Spaced Repetition", durationMinutes: part1, completed: false },
        { id: `step_${timestamp}_2`, title: "Speed Drill & Blind Testing", durationMinutes: part2, completed: false },
        { id: `step_${timestamp}_3`, title: "Tough Terms Review & Notes", durationMinutes: recap, completed: false },
      ];
    } else {
      // three_phase default
      const p1 = Math.max(5, Math.round(total * 0.2));
      const p2 = Math.max(15, Math.round(total * 0.65));
      const p3 = Math.max(5, total - (p1 + p2));
      newSteps = [
        { id: `step_${timestamp}_1`, title: "Review Past Notes & Outline", durationMinutes: p1, completed: false },
        { id: `step_${timestamp}_2`, title: "Core Learning & Exercise Work", durationMinutes: p2, completed: false },
        { id: `step_${timestamp}_3`, title: "Synthesis, Summary & Prep Note", durationMinutes: p3, completed: false },
      ];
    }

    persistSubtasks(newSteps);
    setShowTemplatesMenu(false);
  };

  const handleGenerateAiSubtasks = async () => {
    setIsGeneratingAiSteps(true);
    try {
      const res = await fetch("/api/coach/suggest-substeps", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          goalName: primaryTitle || "Deep Study Session",
          goalType: effectiveGoal?.type || "study",
          category: primaryCategory || "Study",
          durationMinutes: totalSessionMinutes || 45,
          difficulty: "intermediate",
          focusStyle: "balanced"
        })
      });

      if (res.ok) {
        const data = await res.json();
        if (data.subSteps && Array.isArray(data.subSteps) && data.subSteps.length > 0) {
          const generated: SubTask[] = data.subSteps.map((s: any, idx: number) => ({
            id: s.id || `ai_step_${Date.now()}_${idx}`,
            title: s.title || `Phase ${idx + 1}`,
            durationMinutes: Number(s.durationMinutes) || 15,
            completed: false
          }));
          persistSubtasks(generated);
          return;
        }
      }
      // Heuristic fallback if offline or error
      handleApplyStudyTemplate("three_phase");
    } catch (err) {
      console.error("AI sub-steps generation failed, falling back to smart template:", err);
      handleApplyStudyTemplate("three_phase");
    } finally {
      setIsGeneratingAiSteps(false);
    }
  };

  // Quick Action: Distribute total session minutes evenly across all subtasks
  const handleDistributeEvenly = () => {
    if (activeSubtasks.length === 0) return;
    const count = activeSubtasks.length;
    const base = Math.max(1, Math.floor(totalSessionMinutes / count));
    const remainder = totalSessionMinutes - (base * count);

    const updated = activeSubtasks.map((task, idx) => ({
      ...task,
      durationMinutes: idx === count - 1 ? base + remainder : base
    }));
    persistSubtasks(updated);
  };

  // Quick Action: Proportionally scale all steps so they sum to totalSessionMinutes
  const handleAutoScaleToSession = () => {
    if (activeSubtasks.length === 0) return;
    const currentSum = allocatedMinutes;
    if (currentSum <= 0) {
      handleDistributeEvenly();
      return;
    }

    let allocated = 0;
    const count = activeSubtasks.length;
    const scaled = activeSubtasks.map((step, idx) => {
      if (idx === count - 1) {
        const rem = Math.max(1, totalSessionMinutes - allocated);
        return { ...step, durationMinutes: rem };
      }
      const proportional = Math.max(1, Math.round(((step.durationMinutes || 10) / currentSum) * totalSessionMinutes));
      allocated += proportional;
      return { ...step, durationMinutes: proportional };
    });
    persistSubtasks(scaled);
  };

  // Quick Action: Match total session duration to the sum of steps
  const handleMatchSessionToSteps = () => {
    if (allocatedMinutes <= 0) return;
    if (activeTimer) {
      setActiveTimerDuration(allocatedMinutes);
    } else if (effectiveEvent?.id && onEditEvent) {
      const startMs = new Date(effectiveEvent.start).getTime();
      const newEnd = new Date(startMs + allocatedMinutes * 60000).toISOString();
      onEditEvent(effectiveEvent.id, { end: newEnd });
    } else if (effectiveGoal?.id && onEditGoal) {
      onEditGoal(effectiveGoal.id, { durationMinutes: allocatedMinutes });
    }
  };

  // Actual execution of study timer
  const executeStartStudying = (
    g?: Goal,
    evt?: CalendarEvent | null,
    noteOverride?: string,
    initialStepId?: string
  ) => {
    // Only use evt if it genuinely belongs to g, never an unrelated scheduled event from another goal (e.g. Python when studying Cybersecurity)
    const isMatchingEvent = evt && (!g || evt.goalId === g.id || (evt.title && g.name && (
      evt.title.toLowerCase().includes(g.name.toLowerCase()) ||
      g.name.toLowerCase().includes(evt.title.toLowerCase())
    )));
    const matchedEvt = isMatchingEvent ? evt : null;

    const title = matchedEvt?.title || g?.name || "Focus Study Session";
    const duration = matchedEvt 
      ? Math.max(15, Math.round((new Date(matchedEvt.end).getTime() - new Date(matchedEvt.start).getTime()) / 60000)) 
      : (g?.durationMinutes || 45);

    // Convert active subtasks to sessionSubSteps with their duration
    const rawGoalSubtasks = g?.subtasks || matchedEvt?.subtasks || (effectiveGoal?.id === g?.id ? effectiveGoal?.subtasks : undefined);
    const rawGoalSubSteps = g?.subSteps || matchedEvt?.subSteps;

    const subStepsToPass: SessionSubStep[] | undefined =
      activeSubtasks.length > 0 && (!g || !effectiveGoal || g.id === effectiveGoal.id)
        ? activeSubtasks.map((t) => ({
            id: t.id,
            title: t.title,
            durationMinutes: t.durationMinutes || Math.max(5, Math.round(duration / activeSubtasks.length)),
            completed: t.completed,
            enabled: t.enabled,
            stepType: t.stepType,
            assignedLinkNoteId: t.assignedLinkNoteId,
            assignedLinkUrl: t.assignedLinkUrl,
            assignedLinkTitle: t.assignedLinkTitle,
            lastTestScore: t.lastTestScore,
            carryoverNote: t.carryoverNote,
            carryoverNoteDate: t.carryoverNoteDate
          }))
        : (rawGoalSubSteps && rawGoalSubSteps.length > 0
            ? rawGoalSubSteps.map(s => {
                const matchingTask = rawGoalSubtasks?.find(t => t.id === s.id || t.title.toLowerCase() === s.title.toLowerCase());
                return {
                  ...s,
                  enabled: s.enabled ?? matchingTask?.enabled,
                  stepType: s.stepType ?? matchingTask?.stepType,
                  carryoverNote: (s.carryoverNote && s.carryoverNote.trim()) ? s.carryoverNote : matchingTask?.carryoverNote,
                  carryoverNoteDate: (s.carryoverNote && s.carryoverNote.trim()) ? s.carryoverNoteDate : matchingTask?.carryoverNoteDate
                };
              })
            : (rawGoalSubtasks && rawGoalSubtasks.length > 0
                ? rawGoalSubtasks.map(t => ({
                    id: t.id,
                    title: t.title,
                    durationMinutes: t.durationMinutes || 15,
                    completed: t.completed || false,
                    enabled: t.enabled,
                    stepType: t.stepType,
                    carryoverNote: t.carryoverNote,
                    carryoverNoteDate: t.carryoverNoteDate
                  }))
                : undefined));

    // Suppress upcoming pre-session alerts because user is studying now
    try {
      const existing: string[] = JSON.parse(localStorage.getItem("notified_event_alert_ids") || "[]");
      let changed = false;
      if (matchedEvt?.id && !existing.includes(matchedEvt.id)) {
        existing.push(matchedEvt.id);
        changed = true;
      }
      const goalToMatch = g || (matchedEvt?.goalId ? goals.find(item => item.id === matchedEvt.goalId) : undefined);
      if (goalToMatch) {
        const todayStr = new Date().toDateString();
        events.forEach(e => {
          if (!existing.includes(e.id) && new Date(e.start).toDateString() === todayStr) {
            if (e.goalId === goalToMatch.id || (e.title && e.title.toLowerCase().includes(goalToMatch.name.toLowerCase()))) {
              existing.push(e.id);
              changed = true;
            }
          }
        });
      }
      if (changed) {
        localStorage.setItem("notified_event_alert_ids", JSON.stringify(existing));
      }
    } catch {}

    const targetGoalId = g?.id || matchedEvt?.goalId;
    const initialSavedStepKeys = Array.from(new Set([
      ...((!targetGoalId || targetGoalId === effectiveGoal?.id) ? Array.from(hudSessionSavedStepKeysRef.current) : []),
      ...(targetGoalId ? (briefingSavedStepKeysRef.current[targetGoalId] || []) : [])
    ]));
    if (targetGoalId) {
      delete briefingSavedStepKeysRef.current[targetGoalId];
    }

    triggerFocusTimer({
      title,
      duration,
      eventId: matchedEvt?.id,
      goalId: targetGoalId,
      category: g?.category || matchedEvt?.type,
      color: g?.color || "#6366f1",
      previousSessionNote: noteOverride,
      subSteps: subStepsToPass,
      initialStepId,
      initialSavedStepKeys,
      autoStart: true,
      openModal: false
    });
    setSelectedGoalId(null);
    try {
      localStorage.removeItem("hud_selected_goal_id");
    } catch {}
    setShowGoalPicker(false);
    setShowTomorrowPicker(false);
  };

  // User Actions for Timer:
  // When user clicks "Start Studying Now" or "Study Ahead Now":
  // If any of the goal's steps have a carryover note saved, show the step notes briefing first!
  // Otherwise, start normally without interruption.
  const handleStartStudying = (overrideGoal?: Goal, overrideEvent?: CalendarEvent) => {
    // When called from the main "Start Studying Now" button with no override, ALWAYS study the scheduled target session (e.g. React)!
    const targetGoal = overrideGoal || effectiveGoal || matchedGoal || userSelectedGoal;

    // Find event specifically matching targetGoal
    let targetEvent: CalendarEvent | null | undefined = overrideEvent;
    if (!targetEvent && targetGoal) {
      const nowObj = new Date(tickerNow);
      const todayStr = nowObj.toDateString();
      const todayEvents = events.filter(e => new Date(e.start).toDateString() === todayStr);
      targetEvent = todayEvents.find(e => 
        !e.completed && (
          (e.goalId && e.goalId === targetGoal.id) ||
          (e.title && targetGoal.name && (
            e.title.toLowerCase() === targetGoal.name.toLowerCase() ||
            e.title.toLowerCase().includes(targetGoal.name.toLowerCase()) ||
            targetGoal.name.toLowerCase().includes(e.title.toLowerCase())
          ))
        )
      ) || null;
    }
    if (!targetEvent && !overrideGoal) {
      targetEvent = effectiveEvent;
    }

    const isAhead = Boolean(
      isStudyAheadMode || 
      (targetGoal && activeTomorrowGoal && targetGoal.id === activeTomorrowGoal.id) ||
      (targetEvent && tomorrowEvents.some(te => te.id === targetEvent.id))
    );

    // Check if any of the goal or event steps has a saved carryover note
    const hasStepNotes = Boolean(
      (targetGoal && (
        (targetGoal.subtasks || []).some(s => s.carryoverNote && s.carryoverNote.trim().length > 0) ||
        (targetGoal.subSteps || []).some(s => s.carryoverNote && s.carryoverNote.trim().length > 0)
      )) ||
      (targetEvent && (
        (targetEvent.subtasks || []).some(s => s.carryoverNote && s.carryoverNote.trim().length > 0) ||
        (targetEvent.subSteps || []).some(s => s.carryoverNote && s.carryoverNote.trim().length > 0)
      ))
    );
    if (targetGoal && hasStepNotes) {
      setBriefingTarget({
        goal: targetGoal,
        event: targetEvent,
        isStudyAhead: isAhead
      });
      return;
    }

    // Otherwise, works normally
    executeStartStudying(targetGoal, targetEvent, undefined);
  };

  const handlePullTomorrowEventToToday = (evt: CalendarEvent) => {
    if (!onEditEvent) return;
    const now = new Date();
    const origDurationMs = new Date(evt.end).getTime() - new Date(evt.start).getTime();
    const durationMs = Math.max(15 * 60000, origDurationMs);
    const newEnd = new Date(now.getTime() + durationMs);

    onEditEvent(evt.id, {
      start: now.toISOString(),
      end: newEnd.toISOString()
    });

    handleStartStudying(activeTomorrowGoal, {
      ...evt,
      start: now.toISOString(),
      end: newEnd.toISOString()
    });
  };

  const handlePause = () => {
    pauseFocusTimer();
  };

  const handleResume = () => {
    resumeFocusTimer();
  };

  const handleOpenFullscreen = () => {
    if (activeTimer) {
      triggerFocusTimer({
        title: activeTimer.title,
        duration: Math.max(1, Math.round(activeTimer.totalSec / 60)),
        eventId: activeTimer.eventId,
        goalId: activeTimer.goalId,
        category: activeTimer.category,
        color: activeTimer.color,
        previousSessionNote: activeTimer.previousSessionNote,
        subSteps: activeTimer.subSteps,
        autoStart: activeTimer.isRunning,
        openModal: true
      });
    } else if (effectiveGoal || effectiveEvent) {
      const stepsToPass = activeSubtasks.length > 0
        ? activeSubtasks.map(t => ({
            id: t.id,
            title: t.title,
            durationMinutes: t.durationMinutes || 15,
            completed: t.completed,
            carryoverNote: t.carryoverNote,
            carryoverNoteDate: t.carryoverNoteDate
          }))
        : (effectiveGoal?.subSteps || (effectiveGoal?.subtasks ? effectiveGoal.subtasks.map(s => ({
            id: s.id,
            title: s.title,
            durationMinutes: s.durationMinutes || 15,
            completed: s.completed,
            carryoverNote: s.carryoverNote,
            carryoverNoteDate: s.carryoverNoteDate
          })) : undefined));

      const initialSavedStepKeys = Array.from(new Set([
        ...Array.from(hudSessionSavedStepKeysRef.current),
        ...(effectiveGoal?.id ? (briefingSavedStepKeysRef.current[effectiveGoal.id] || []) : [])
      ]));
      if (effectiveGoal?.id) {
        delete briefingSavedStepKeysRef.current[effectiveGoal.id];
      }

      triggerFocusTimer({
        title: primaryTitle,
        duration: totalSessionMinutes,
        eventId: effectiveEvent?.id,
        goalId: effectiveGoal?.id,
        category: primaryCategory,
        color: primaryColor,
        subSteps: stepsToPass,
        initialSavedStepKeys,
        openModal: true
      });
    }
  };

  const handleFinishSession = () => {
    if (activeTimer) {
      finishFocusTimer();
    } else if (effectiveEvent) {
      if (!effectiveEvent.completed && onCompleteSession) {
        onCompleteSession(effectiveEvent.id, effectiveGoal?.id, undefined, effectiveEvent.title, {
          savedStepKeys: Array.from(hudSessionSavedStepKeysRef.current),
          sessionStartedAt: hudStudyStartRef.current
        });
        hudSessionSavedStepKeysRef.current = new Set();
        hudStudyStartRef.current = Date.now();
      } else {
        onToggleCompleteEvent(effectiveEvent.id);
      }
    }
  };

  // Compute live metrics if timer exists
  const isTimerRunning = Boolean(activeTimer?.isRunning);
  const isTimerPaused = Boolean(activeTimer && !activeTimer.isRunning && activeTimer.timeRemaining > 0 && !activeTimer.isCompleted);
  const hasActiveSession = isTimerRunning || isTimerPaused;

  // Real elapsed calculations
  let realTimeRemainingSec = 0;
  let realElapsedSec = 0;
  let realProgressPercent = 0;
  let finishingTimeString = "";
  let startedTimeString = "";
  let pausedTimeString = "";

  if (activeTimer) {
    if (isTimerRunning && activeTimer.targetEndTime) {
      realTimeRemainingSec = Math.max(0, Math.round((activeTimer.targetEndTime - tickerNow) / 1000));
      finishingTimeString = formatClockTime(activeTimer.targetEndTime);
    } else {
      realTimeRemainingSec = activeTimer.timeRemaining;
      const projectedFinish = tickerNow + activeTimer.timeRemaining * 1000;
      finishingTimeString = `~${formatClockTime(projectedFinish)} once resumed`;
    }

    realElapsedSec = Math.max(0, activeTimer.totalSec - realTimeRemainingSec);
    realProgressPercent = Math.min(100, Math.max(0, Math.round((realElapsedSec / Math.max(1, activeTimer.totalSec)) * 100)));

    if (activeTimer.startedAt) {
      startedTimeString = formatClockTime(activeTimer.startedAt);
    }
    if (activeTimer.lastPausedAt) {
      pausedTimeString = formatClockTime(activeTimer.lastPausedAt);
    }
  }

  // Calculate live pacing and which micro-task should be active now based on elapsed time (active steps only)
  const subtasksTimeline = useMemo(() => {
    let runningSec = 0;
    return activeEnabledSubtasks.map((task, idx) => {
      const durMins = task.durationMinutes || Math.max(5, Math.floor(totalSessionMinutes / Math.max(1, activeEnabledSubtasks.length)));
      const durSec = durMins * 60;
      const startSec = runningSec;
      const endSec = runningSec + durSec;
      runningSec = endSec;
      return {
        ...task,
        idx,
        durMins,
        startSec,
        endSec,
        durSec
      };
    });
  }, [activeEnabledSubtasks, totalSessionMinutes]);

  // Current paced step
  const currentPacedStep = useMemo(() => {
    if (!hasActiveSession || subtasksTimeline.length === 0) return null;
    let found = subtasksTimeline.find(s => realElapsedSec >= s.startSec && realElapsedSec < s.endSec);
    if (!found) {
      if (realElapsedSec >= (subtasksTimeline[subtasksTimeline.length - 1]?.endSec || 0)) {
        found = subtasksTimeline[subtasksTimeline.length - 1];
      } else {
        found = subtasksTimeline[0];
      }
    }
    const stepRemainingSec = found ? Math.max(0, found.endSec - realElapsedSec) : 0;
    const stepElapsedSec = found ? Math.min(found.durSec, Math.max(0, realElapsedSec - found.startSec)) : 0;
    const stepProgressPercent = found && found.durSec > 0 ? Math.min(100, Math.round((stepElapsedSec / found.durSec) * 100)) : 0;
    return {
      step: found,
      remainingSec: stepRemainingSec,
      elapsedSec: stepElapsedSec,
      progressPercent: stepProgressPercent
    };
  }, [hasActiveSession, subtasksTimeline, realElapsedSec]);

  // Find the most recently completed session by real completion timestamp (falling back to non-future scheduled time)
  const latestCompletedSession = useMemo(() => {
    const completedList = events.filter(e => e.completed);
    if (completedList.length === 0) return null;

    let lastStored: { id?: string; eventId?: string; timestamp?: number } | null = null;
    try {
      const raw = localStorage.getItem("last_completed_session");
      if (raw) lastStored = JSON.parse(raw);
    } catch {}

    const nowMs = Date.now();
    const getSortRank = (evt: CalendarEvent) => {
      if (evt.completedAt) {
        const ts = new Date(evt.completedAt).getTime();
        if (!Number.isNaN(ts)) return { tier: 2, ts };
      }
      if (
        lastStored &&
        typeof lastStored.timestamp === "number" &&
        (lastStored.eventId === evt.id || lastStored.id === evt.id)
      ) {
        return { tier: 2, ts: lastStored.timestamp };
      }
      const endMs = new Date(evt.end).getTime();
      if (!Number.isNaN(endMs) && endMs <= nowMs) {
        return { tier: 1, ts: endMs };
      }
      return { tier: 0, ts: Number.isNaN(endMs) ? 0 : endMs };
    };

    return [...completedList].sort((a, b) => {
      const ra = getSortRank(a);
      const rb = getSortRank(b);
      if (rb.tier !== ra.tier) return rb.tier - ra.tier;
      return rb.ts - ra.ts;
    })[0];
  }, [events, tickerNow]);

  // If no timer active and no scheduled event today and no tomorrow event, and no goals, show nothing
  if (!hasActiveSession && !effectiveEvent && goals.length === 0) {
    return null;
  }

  const primaryTitle = activeTimer 
    ? activeTimer.title 
    : (effectiveEvent 
        ? effectiveEvent.title 
        : (effectiveGoal 
            ? effectiveGoal.name 
            : (userSelectedGoal 
                ? (userSelectedGoalEvent ? userSelectedGoalEvent.title : userSelectedGoal.name) 
                : "Daily Focus Goal")));
  const primaryColor = activeTimer?.color || effectiveGoal?.color || userSelectedGoal?.color || "#6366f1";
  const primaryCategory = activeTimer?.category || effectiveGoal?.category || userSelectedGoal?.category || effectiveEvent?.type;

  const hudStepDonePromptModal = hudStepDonePrompt ? (
    <div
      id="hud_step_done_prompt_backdrop"
      className="fixed inset-0 z-[120] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="hud_step_done_title"
        className="w-full max-w-md rounded-2xl bg-white dark:bg-[#121624] border border-slate-200 dark:border-indigo-500/35 shadow-2xl p-5 space-y-4 text-slate-900 dark:text-white"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0 text-emerald-500">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                Step {hudStepDonePrompt.stepIndex + 1} Done
              </p>
              <h3 id="hud_step_done_title" className="text-sm font-extrabold truncate">
                {hudStepDonePrompt.stepTitle}
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={handleDismissHudStepDone}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition cursor-pointer"
            aria-label="Close popup"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {hudStepDonePrompt.existingCarryoverNote && (
          <div className="px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/25 text-xs space-y-0.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
              Previous Note Reviewed
            </p>
            <p className="italic text-amber-900 dark:text-amber-100/90 break-words">
              "{hudStepDonePrompt.existingCarryoverNote}"
            </p>
          </div>
        )}

        <div className="space-y-1.5">
          <label className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
            <StickyNote className="w-3.5 h-3.5 text-amber-500" />
            <span>Add a new note for next time on "{hudStepDonePrompt.stepTitle}"</span>
          </label>
          <textarea
            rows={3}
            autoFocus
            value={hudStepDoneNoteDraft}
            onChange={(e) => setHudStepDoneNoteDraft(e.target.value)}
            placeholder={`Optional: where to pick up next time for Step ${hudStepDonePrompt.stepIndex + 1}...`}
            className="w-full text-xs p-2.5 rounded-xl bg-slate-50 dark:bg-black/40 border border-slate-200 dark:border-white/15 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
          />
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Leave empty if you don&apos;t need a note for next time and want to move straight on.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          {hudStepDoneNoteDraft.trim() ? (
            <>
              <button
                type="button"
                onClick={() => handleConfirmHudStepDone(false)}
                className="px-3 py-2 rounded-xl text-xs font-semibold border border-slate-200 dark:border-white/15 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 transition cursor-pointer"
              >
                {hudStepDonePrompt.isLastStep ? "Skip Note & Finish" : "Skip Note & Next Step"}
              </button>
              <button
                type="button"
                onClick={() => handleConfirmHudStepDone(true)}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-amber-600 hover:bg-amber-500 text-white shadow-sm flex items-center gap-1.5 transition cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>
                  {hudStepDonePrompt.isLastStep
                    ? (activeTimer || (effectiveEvent && !effectiveEvent.completed) ? "Save Note & Finish Session" : "Save Note & Done")
                    : "Save Note & Go to Next Step"}
                </span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => handleConfirmHudStepDone(false)}
              className="w-full sm:w-auto px-4 py-2.5 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm flex items-center justify-center gap-1.5 transition cursor-pointer"
            >
              <span>
                {hudStepDonePrompt.isLastStep
                  ? (activeTimer || (effectiveEvent && !effectiveEvent.completed) ? "Finish Session" : "Done")
                  : `Go to Next Step${hudStepDonePrompt.nextStepTitle ? `: ${hudStepDonePrompt.nextStepTitle}` : ""}`}
              </span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  ) : null;

  if (isCompact) {
    return (
      <>
        {hudStepDonePromptModal}
        {briefingTarget && (
          <GoalStartBriefingModal
            isOpen={Boolean(briefingTarget)}
            onClose={() => {
              setBriefingTarget(null);
              setSelectedGoalId(null);
            }}
            goal={briefingTarget.goal}
            event={briefingTarget.event}
            isStudyAhead={briefingTarget.isStudyAhead}
            onConfirmStart={(startStepId) => {
              executeStartStudying(
                briefingTarget.goal,
                briefingTarget.event,
                undefined,
                startStepId
              );
              setBriefingTarget(null);
              setSelectedGoalId(null);
            }}
            onUpdateStepNote={(goalId, stepId, stepTitle, updatedNote) => {
              const gObj = rawGoals.find(item => item.id === goalId);
              if (!gObj || !onEditGoal) return;
              const trimmed = updatedNote.trim();
              recordStepNoteSavedForSession(goalId, stepId, stepTitle, Boolean(trimmed));
              const nowIso = new Date().toISOString();
              const normTitle = stepTitle.trim().toLowerCase();
              const matches = (s: { id: string; title: string }) =>
                s.id === stepId || (normTitle.length > 0 && s.title.trim().toLowerCase() === normTitle);
              const updatedSubtasks = gObj.subtasks?.map(s =>
                matches(s) ? { ...s, carryoverNote: trimmed || undefined, carryoverNoteDate: trimmed ? nowIso : undefined } : s
              );
              const updatedSubSteps = gObj.subSteps?.map(s =>
                matches(s) ? { ...s, carryoverNote: trimmed || undefined, carryoverNoteDate: trimmed ? nowIso : undefined } : s
              );
              onEditGoal(goalId, {
                ...(updatedSubtasks ? { subtasks: updatedSubtasks } : {}),
                ...(updatedSubSteps ? { subSteps: updatedSubSteps } : {})
              });
            }}
          />
        )}
        <div 
          id="active_execution_hud_compact"
          className={`relative rounded-xl border transition-all duration-200 shadow-sm px-3.5 py-2 flex items-center justify-between gap-3 ${
            isTimerRunning 
              ? "bg-[#0b0f19] border-emerald-500/40 text-white shadow-emerald-950/30" 
              : isTimerPaused
                ? "bg-[#13110e] border-amber-500/40 text-white shadow-amber-950/20"
                : isStudyAheadMode
                  ? "bg-slate-900/95 dark:bg-[#0c101a] border-emerald-500/30 text-white"
                  : "bg-white/95 dark:bg-[#0c0e17] border-slate-200 dark:border-white/10 text-slate-900 dark:text-white"
          }`}
          style={{ zIndex: 30 }}
        >
          {/* Left: Icon, Title & Status */}
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div 
              className="w-7 h-7 rounded-lg flex items-center justify-center text-white shrink-0 shadow-2xs"
              style={{ backgroundColor: primaryColor }}
            >
              {renderGoalIcon(activeGoal?.icon || effectiveGoal?.icon, activeGoal?.type || effectiveGoal?.type, "w-4 h-4")}
            </div>

            <div className="flex items-center gap-2 min-w-0 flex-1 truncate">
              <span className="font-extrabold text-xs sm:text-sm truncate">
                {primaryTitle}
              </span>

              {/* Status indicator */}
              {isTimerRunning ? (
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 shrink-0">
                  <span className="inline-flex rounded-full h-1.5 w-1.5 bg-emerald-400 shrink-0" />
                  LIVE · {formatCountdown(realTimeRemainingSec)}
                </span>
              ) : isTimerPaused ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-amber-500/20 text-amber-300 border border-amber-500/30 shrink-0">
                  <Pause className="w-2.5 h-2.5" />
                  PAUSED • {formatCountdown(realTimeRemainingSec)}
                </span>
              ) : isStudyAheadMode ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 shrink-0">
                  <Sparkles className="w-2.5 h-2.5 text-amber-300" />
                  STUDY AHEAD
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-indigo-50 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/30 shrink-0">
                  <Clock className="w-2.5 h-2.5" />
                  READY • {totalSessionMinutes}M
                </span>
              )}

              {finishingTimeString && isTimerRunning && (
                <span className="hidden md:inline-flex text-[10px] text-slate-400 font-medium">
                  Ends {finishingTimeString}
                </span>
              )}
            </div>
          </div>

          {/* Compact Daily Momentum & Streak Pill */}
          <div 
            id="hud_compact_momentum_pill"
            className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/20 text-[11px] font-mono shrink-0"
            title={`${dailyMomentum.currentStreak}-day streak • ${dailyMomentum.completedTodayCount} of ${dailyMomentum.totalTodayCount} sessions completed today`}
          >
            <span className="flex items-center gap-1 text-amber-500 font-bold">
              <Flame className={`w-3.5 h-3.5 ${dailyMomentum.currentStreak > 0 ? "fill-amber-500" : ""}`} />
              {dailyMomentum.currentStreak}d
            </span>
            <span className="text-slate-300 dark:text-white/20">•</span>
            <span className="font-bold text-slate-700 dark:text-slate-200">
              {dailyMomentum.completedTodayCount}/{dailyMomentum.totalTodayCount} Done
            </span>
          </div>

          {/* Right: Actions & Expand Button */}
          <div className="flex items-center gap-1.5 shrink-0">
            {isTimerRunning ? (
              <>
                <button
                  type="button"
                  id="hud_compact_pause_btn"
                  onClick={handlePause}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/30 transition cursor-pointer"
                  title="Pause active timer (Space)"
                >
                  <Pause className="w-3 h-3" />
                  <span className="hidden sm:inline">Pause</span>
                </button>
                <button
                  type="button"
                  id="hud_compact_done_btn"
                  onClick={handleFinishSession}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white transition cursor-pointer shadow-xs"
                  title="Mark Finished Now"
                >
                  <CheckCircle2 className="w-3 h-3" />
                  <span className="hidden sm:inline">Done</span>
                </button>
              </>
            ) : isTimerPaused ? (
              <>
                <button
                  type="button"
                  id="hud_compact_resume_btn"
                  onClick={handleResume}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white transition cursor-pointer shadow-xs"
                  title="Resume study timer (Space)"
                >
                  <Play className="w-3 h-3 fill-white" />
                  <span className="hidden sm:inline">Resume</span>
                </button>
                <button
                  type="button"
                  id="hud_compact_done_btn"
                  onClick={handleFinishSession}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-emerald-700/80 hover:bg-emerald-700 text-white transition cursor-pointer"
                  title="Mark Finished"
                >
                  <CheckCircle2 className="w-3 h-3" />
                  <span className="hidden sm:inline">Done</span>
                </button>
              </>
            ) : isStudyAheadMode ? (
              <button
                type="button"
                id="hud_compact_study_ahead_btn"
                onClick={() => handleStartStudying(activeTomorrowGoal, activeTomorrowEvent)}
                className="flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white transition cursor-pointer shadow-xs"
                title="Study Ahead Now"
              >
                <Zap className="w-3 h-3 fill-amber-300 text-amber-300" />
                <span>Study Ahead</span>
              </button>
            ) : (
              <button
                type="button"
                id="hud_compact_start_btn"
                onClick={() => handleStartStudying()}
                className="flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white transition cursor-pointer shadow-xs"
                title="Start Studying Now (Space)"
              >
                <Play className="w-3 h-3 fill-white" />
                <span>Start</span>
              </button>
            )}

            {/* Fullscreen focus button */}
            <button
              type="button"
              id="hud_compact_fullscreen_btn"
              onClick={handleOpenFullscreen}
              className="p-1.5 rounded-lg border border-slate-200 dark:border-white/10 hover:bg-slate-100 dark:hover:bg-white/10 text-slate-600 dark:text-slate-300 transition cursor-pointer"
              title="Expand Fullscreen Focus Room"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>

            {/* Expand to full cockpit */}
            <button
              type="button"
              id="hud_compact_expand_btn"
              onClick={toggleCompact}
              className="flex items-center gap-1 px-2 py-1 rounded-lg border border-indigo-400/30 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-400 text-xs font-bold transition cursor-pointer"
              title="Expand to Full Cockpit (Press C)"
            >
              <ChevronDown className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Cockpit</span>
            </button>
          </div>
        </div>
      </>
    );
  }

  return (
    <div 
      id="active_execution_hud"
      className={`relative rounded-2xl border transition-all duration-300 shadow-md ${
        isTimerRunning 
          ? "bg-[#0b0f19] border-emerald-500/40 shadow-emerald-950/40 dark:shadow-emerald-950/50" 
          : isTimerPaused
            ? "bg-[#13110e] border-amber-500/40 shadow-amber-950/30"
            : isStudyAheadMode
              ? "bg-slate-900/95 dark:bg-[#0c101a] border-emerald-500/40 shadow-xl shadow-emerald-950/20"
              : "bg-white dark:bg-[#0c0e17] border-slate-200/90 dark:border-indigo-500/30 shadow-slate-200/40 dark:shadow-indigo-950/30"
      }`}
      style={{ zIndex: 30 }}
    >
      {/* Top glowing status bar */}
      <div 
        className="h-1.5 w-full rounded-t-2xl overflow-hidden transition-all duration-500"
        style={{
          background: isTimerRunning 
            ? "linear-gradient(90deg, #10b981 0%, #06b6d4 50%, #6366f1 100%)"
            : isTimerPaused
              ? "linear-gradient(90deg, #f59e0b 0%, #d97706 100%)"
              : isStudyAheadMode
                ? "linear-gradient(90deg, #10b981 0%, #34d399 50%, #f59e0b 100%)"
                : "linear-gradient(90deg, #6366f1 0%, #a855f7 100%)"
        }}
      />

      <div className="p-4 sm:p-5">
        {/* Recently Finished Session Indicator */}
        {latestCompletedSession && !hasActiveSession && (
          <div className="mb-3.5 p-2.5 px-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-600/40 flex items-center justify-between gap-3 text-xs shadow-2xs">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-5 h-5 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                <Check className="w-3 h-3 stroke-[3]" />
              </span>
              <span className="text-slate-700 dark:text-slate-200 truncate">
                <span className="text-emerald-700 dark:text-emerald-400 font-extrabold uppercase text-[10px] tracking-wide mr-1.5">Recently Finished:</span>
                <strong className="font-bold text-slate-900 dark:text-white">{latestCompletedSession.title}</strong>
                <span className="text-slate-500 dark:text-slate-400 text-[11px] ml-1.5">
                  ({new Date(latestCompletedSession.completedAt || latestCompletedSession.start).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" })} at {new Date(latestCompletedSession.completedAt || latestCompletedSession.start).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })})
                </span>
              </span>
            </div>
            <button
              type="button"
              onClick={() => onNavigateToCalendar?.(new Date(latestCompletedSession.start), latestCompletedSession.id)}
              className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 hover:text-emerald-800 dark:hover:text-emerald-300 flex items-center gap-1 shrink-0 cursor-pointer hover:underline"
              title="Highlight this completed session in the Calendar"
            >
              <span>View in Calendar</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        )}

        <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
          
          {/* LEFT: Live Status Indicator, Goal Title & Real Timing Breakdown */}
          <div className="flex items-start sm:items-center gap-3.5 min-w-0 flex-1 pr-4 lg:pr-8">
            {/* Goal Icon */}
            <div 
              className="w-12 h-12 rounded-xl flex items-center justify-center text-white shrink-0 shadow-md transition-transform"
              style={{ backgroundColor: primaryColor }}
            >
              {renderGoalIcon(activeGoal?.icon || effectiveGoal?.icon, activeGoal?.type || effectiveGoal?.type, "w-6 h-6")}
            </div>

            <div className="min-w-0 flex-1 space-y-1">
              {/* Badges / Context row (Zero-pill discipline: unboxed clean typographic metadata) */}
              <div className="flex items-center gap-2 flex-wrap">
                {isTimerRunning ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                    <span className="inline-flex rounded-full h-2 w-2 bg-emerald-400 shrink-0" />
                    STUDYING NOW
                  </span>
                ) : isTimerPaused ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-500/20 text-amber-300 border border-amber-500/30">
                    <Pause className="w-2.5 h-2.5" />
                    STUDY SESSION PAUSED
                  </span>
                ) : isStudyAheadMode ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 shrink-0 shadow-xs">
                    <Sparkles className="w-2.5 h-2.5 text-amber-300 shrink-0" />
                    <span>STUDY AHEAD</span>
                  </span>
                ) : hasTarget ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-indigo-50 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/30">
                    <Clock className="w-2.5 h-2.5" />
                    TARGET SESSION • READY TO START
                  </span>
                ) : userSelectedGoal ? (
                  userSelectedGoalEvent ? (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-indigo-50 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/30">
                      <Clock className="w-2.5 h-2.5" />
                      SCHEDULED TODAY • READY TO START
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-50 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30">
                      <Target className="w-2.5 h-2.5" />
                      SELECTED GOAL • {userSelectedGoal.durationMinutes || 45}M TARGET
                    </span>
                  )
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-indigo-50 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/30">
                    <Clock className="w-2.5 h-2.5" />
                    SCHEDULED TODAY • READY TO START
                  </span>
                )}

                {/* EXACT START TIMESTAMP */}
                {startedTimeString ? (
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-white/10 text-slate-200 flex items-center gap-1">
                    <Play className="w-3 h-3 text-emerald-400 fill-emerald-400" />
                    Started at {startedTimeString}
                  </span>
                ) : effectiveEvent && !isStudyAheadMode ? (
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Scheduled: {formatClockTime(new Date(effectiveEvent.start))} – {formatClockTime(new Date(effectiveEvent.end))}
                  </span>
                ) : userSelectedGoal ? (
                  userSelectedGoalEvent ? (
                    <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Scheduled: {formatClockTime(new Date(userSelectedGoalEvent.start))} – {formatClockTime(new Date(userSelectedGoalEvent.end))}
                    </span>
                  ) : null
                ) : null}

                {/* PAUSED TIMESTAMP IF APPLICABLE */}
                {isTimerPaused && pausedTimeString && (
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-amber-500/20 text-amber-200 flex items-center gap-1 border border-amber-500/30">
                    Paused at {pausedTimeString}
                  </span>
                )}

                {/* EXACT ESTIMATED FINISHING TIME */}
                {finishingTimeString && (
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-200 flex items-center gap-1 border border-indigo-500/30">
                    <Clock className="w-3 h-3 text-indigo-400" />
                    Finishing: {finishingTimeString}
                  </span>
                )}
              </div>

              {/* Title & Live Countdown */}
              <div className="flex items-baseline gap-2.5 flex-wrap min-w-0">
                <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white truncate">
                  {primaryTitle}
                </h3>
                {primaryCategory && (
                  <span className="text-xs text-slate-400 font-medium shrink-0">
                    • {primaryCategory}
                  </span>
                )}

                {isStudyAheadMode && activeTomorrowEvent && (
                  <span className="text-xs font-medium text-slate-400 dark:text-slate-300 flex items-center gap-1.5 shrink-0">
                    <span className="text-slate-500" aria-hidden="true">•</span>
                    <Calendar className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                      {isNextDayTomorrow ? "Tomorrow" : nextUpcomingDateLabel} {formatClockTime(new Date(activeTomorrowEvent.start))} – {formatClockTime(new Date(activeTomorrowEvent.end))}
                    </span>
                    <span className="text-slate-400 dark:text-slate-500 font-mono text-[11px]">({totalSessionMinutes}m)</span>
                  </span>
                )}

                {hasActiveSession && (
                  <span className={`text-sm font-mono font-black ${
                    isTimerRunning ? "text-emerald-400" : "text-amber-400"
                  }`}>
                    [{formatCountdown(realTimeRemainingSec)} left of {totalSessionMinutes}m]
                  </span>
                )}
              </div>

              {/* CURRENT ACTIVE PACED STEP CALLOUT */}
              {isTimerRunning && currentPacedStep?.step && (
                <div className="space-y-1 pt-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                      <Timer className="w-3 h-3 text-indigo-400" />
                      Step {currentPacedStep.step.idx + 1} of {subtasksTimeline.length}: {currentPacedStep.step.title}
                    </span>
                    <span className="text-[11px] font-mono text-emerald-400 font-bold">
                      {formatCountdown(currentPacedStep.remainingSec)} left of {currentPacedStep.step.durMins}m
                    </span>
                  </div>
                  {currentPacedStep.step.carryoverNote && (
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/30 text-[11px] text-amber-200 font-medium italic">
                      <StickyNote className="w-3 h-3 text-amber-400 shrink-0" />
                      <span>Step Note: "{currentPacedStep.step.carryoverNote}"</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* RIGHT: Primary Controls for Start, Pause, Resume, and Finish */}
          <div className="flex items-center gap-2 w-full lg:w-auto justify-end flex-wrap shrink-0">
            
            {/* Toggle Micro-tasks Checklist */}
            {(hasActiveSession || Boolean(effectiveGoal) || Boolean(effectiveEvent) || activeSubtasks.length > 0) && (
              <button
                type="button"
                id="hud_toggle_subtasks_btn"
                onClick={() => setShowSubtasks(!showSubtasks)}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                  showSubtasks || activeSubtasks.length > 0
                    ? "bg-slate-100 dark:bg-white/10 text-slate-800 dark:text-white border-slate-300 dark:border-white/10 shadow-xs"
                    : "bg-transparent text-slate-600 dark:text-slate-400 border-dashed border-indigo-400/40 hover:bg-indigo-500/10 hover:text-indigo-300 hover:border-indigo-400"
                }`}
                title="Micro-task steps with time budgeting & AI breakdown"
              >
                <ListTodo className="w-3.5 h-3.5 text-indigo-400" />
                <span>{activeSubtasks.length > 0 ? "Micro-Tasks" : "+ Plan Steps"}</span>
                {activeSubtasks.length > 0 && (
                  <span className="ml-0.5 px-1.5 py-0.2 rounded-full text-[10px] font-mono bg-indigo-500/20 text-indigo-300 font-bold border border-indigo-500/30">
                    {completedSubtasksCount}/{activeSubtasks.length}
                  </span>
                )}
                {allocatedMinutes > 0 && (
                  <span className={`text-[10px] font-mono font-bold ${
                    isOverallocated ? "text-amber-400" : "text-emerald-400"
                  }`}>
                    ({allocatedMinutes}m)
                  </span>
                )}
                {showSubtasks ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
            )}

            {/* LIVE STUDY CONTROLS */}
            {isTimerRunning ? (
              <button
                type="button"
                id="hud_pause_session_btn"
                onClick={handlePause}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 transition active:scale-95 cursor-pointer"
                title="Pause study session timer"
              >
                <Pause className="w-3.5 h-3.5" />
                <span>Pause</span>
              </button>
            ) : isTimerPaused ? (
              <button
                type="button"
                id="hud_resume_session_btn"
                onClick={handleResume}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white shadow-md shadow-emerald-950/40 transition active:scale-95 cursor-pointer"
                title="Resume study session"
              >
                <Play className="w-3.5 h-3.5 fill-white" />
                <span>Resume Studying</span>
              </button>
            ) : isStudyAheadMode ? (
              <>
                {/* Secondary: Pull to Today */}
                {onEditEvent && activeTomorrowEvent && (
                  <button
                    type="button"
                    id="hud_pull_to_today_btn"
                    onClick={() => handlePullTomorrowEventToToday(activeTomorrowEvent)}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/10 transition active:scale-95 cursor-pointer shadow-xs"
                    title={`Move this session from ${isNextDayTomorrow ? "Tomorrow" : nextUpcomingDateLabel}'s calendar to Today and start now`}
                  >
                    <Calendar className="w-3.5 h-3.5 text-indigo-400" />
                    <span>Pull to Today</span>
                  </button>
                )}

                {/* Primary Hero: Study Ahead Now */}
                <button
                  type="button"
                  id="hud_study_ahead_btn"
                  onClick={() => handleStartStudying(activeTomorrowGoal, activeTomorrowEvent)}
                  className="flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-extrabold bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white shadow-md shadow-emerald-950/40 transition active:scale-95 cursor-pointer"
                  title={`Jump ahead and start studying ${isNextDayTomorrow ? "tomorrow" : nextUpcomingDateLabel}'s session right now`}
                >
                  <Zap className="w-3.5 h-3.5 fill-amber-300 text-amber-300" />
                  <span>Study Ahead Now</span>
                </button>

                {/* Tomorrow / Next Day Agenda Dropdown */}
                {tomorrowEvents.length > 1 && (
                  <div className="relative">
                    <button
                      type="button"
                      id="hud_switch_tomorrow_btn"
                      onClick={() => setShowTomorrowPicker(!showTomorrowPicker)}
                      className="px-2.5 py-2 rounded-xl border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-white text-xs font-semibold flex items-center gap-1 transition cursor-pointer"
                      title={`Pick from ${isNextDayTomorrow ? "tomorrow" : nextUpcomingDateLabel}'s scheduled sessions`}
                    >
                      <Layers className="w-3.5 h-3.5 text-emerald-500" />
                      <span>{isNextDayTomorrow ? "Tomorrow" : nextUpcomingDateLabel} ({tomorrowEvents.length})</span>
                      <ChevronDown className="w-3 h-3" />
                    </button>

                    {showTomorrowPicker && (
                      <>
                        <div 
                          className="fixed inset-0 z-40" 
                          onClick={() => setShowTomorrowPicker(false)} 
                        />
                        <div className="absolute right-0 top-full mt-2 w-72 p-2 bg-white dark:bg-[#121624] border border-slate-200 dark:border-slate-700/80 rounded-xl shadow-2xl z-50 space-y-1 backdrop-blur-md">
                          <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider px-2 py-1 block border-b border-slate-100 dark:border-slate-800/80 pb-1.5 mb-1">
                            {isNextDayTomorrow ? "Tomorrow's Sessions" : `${nextUpcomingDateLabel} Sessions`} ({tomorrowEvents.length}):
                          </span>
                          <div className="max-h-60 overflow-y-auto space-y-1 pr-0.5">
                            {tomorrowEvents.map(evt => {
                              const dur = Math.round((new Date(evt.end).getTime() - new Date(evt.start).getTime()) / 60000);
                              const isSelected = activeTomorrowEvent?.id === evt.id;
                              return (
                                <button
                                  key={evt.id}
                                  type="button"
                                  onClick={() => {
                                    setSelectedTomorrowEventId(evt.id);
                                    setShowTomorrowPicker(false);
                                  }}
                                  className={`w-full flex items-center justify-between p-2 rounded-lg text-left text-xs transition cursor-pointer ${
                                    isSelected 
                                      ? "bg-emerald-50 dark:bg-emerald-500/20 text-emerald-900 dark:text-emerald-200 font-bold border border-emerald-300 dark:border-emerald-500/30" 
                                      : "hover:bg-slate-100 dark:hover:bg-white/10 text-slate-800 dark:text-white"
                                  }`}
                                >
                                  <div className="min-w-0 flex-1 pr-2">
                                    <div className="truncate font-medium">{evt.title}</div>
                                    <div className="text-[10px] text-slate-500 dark:text-slate-400">
                                      {formatClockTime(new Date(evt.start))} • {dur}m
                                    </div>
                                  </div>
                                  <Play className="w-3 h-3 text-emerald-500 shrink-0" />
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                )}
              </>
            ) : (
              <button
                type="button"
                id="hud_start_studying_btn"
                onClick={() => handleStartStudying()}
                className="flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white shadow-md shadow-emerald-950/40 transition active:scale-95 cursor-pointer"
                title="Click to start studying now - tracks start time, pauses, and exact finishing time"
              >
                <Play className="w-3.5 h-3.5 fill-white" />
                <span>Start Studying Now</span>
              </button>
            )}

            {/* Open Fullscreen Focus Room */}
            <button
              type="button"
              id="hud_expand_fullscreen_btn"
              onClick={handleOpenFullscreen}
              className="p-2 rounded-xl border border-slate-200 dark:border-white/10 hover:bg-slate-100 dark:hover:bg-white/10 text-slate-600 dark:text-slate-300 transition cursor-pointer"
              title="Expand full-screen ambient focus room"
            >
              <Maximize2 className="w-4 h-4" />
            </button>

            {/* Collapse to Slim Bar */}
            <button
              type="button"
              id="hud_collapse_compact_btn"
              onClick={toggleCompact}
              className="p-2 px-2.5 rounded-xl border border-slate-200 dark:border-white/10 hover:bg-slate-100 dark:hover:bg-white/10 text-slate-600 dark:text-slate-300 transition cursor-pointer flex items-center gap-1 text-xs font-semibold"
              title="Collapse to Slim Bar (Press C)"
            >
              <ChevronUp className="w-4 h-4" />
              <span className="hidden sm:inline">Compact</span>
            </button>

            {/* Quick Done / Finish Button: ONLY shown when an active session is in progress or today's scheduled event */}
            {(hasActiveSession || (currentEvent && !isStudyAheadMode)) && (
              <button
                type="button"
                id="hud_mark_complete_btn"
                onClick={handleFinishSession}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 transition active:scale-95 cursor-pointer"
                title="Finish and log this session"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Done</span>
              </button>
            )}

            {/* Switch goal quick dropdown */}
            {!hasActiveSession && goals.length > 1 && (
              <div className="relative">
                <button
                  type="button"
                  id="hud_switch_goal_btn"
                  onClick={() => setShowGoalPicker(!showGoalPicker)}
                  className={`px-2.5 py-2 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                    userSelectedGoal
                      ? "border-indigo-400 dark:border-indigo-500/50 bg-indigo-50/80 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300"
                      : "border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-400 hover:text-white"
                  }`}
                  title="Switch to studying another goal"
                >
                  <Target className="w-3.5 h-3.5" />
                  <span>Other Goals</span>
                  {userSelectedGoal && (
                    <span className="w-1.5 h-1.5 rounded-full bg-indigo-500" />
                  )}
                </button>

                {showGoalPicker && (
                  <>
                    <div 
                      className="fixed inset-0 z-40" 
                      onClick={() => setShowGoalPicker(false)} 
                    />
                    <div className="absolute right-0 top-full mt-2 w-72 p-2 bg-white dark:bg-[#121624] border border-slate-200 dark:border-slate-700/80 rounded-xl shadow-2xl z-50 space-y-1 backdrop-blur-md">
                      <div className="flex items-center justify-between px-2 py-1 border-b border-slate-100 dark:border-slate-800/80 pb-1.5 mb-1">
                        <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                          Choose Goal to Study:
                        </span>
                        {selectedGoalId && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedGoalId(null);
                              try {
                                localStorage.removeItem("hud_selected_goal_id");
                              } catch {}
                              setShowGoalPicker(false);
                            }}
                            className="text-[10px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                          >
                            Reset to Scheduled
                          </button>
                        )}
                      </div>
                      <div className="max-h-60 overflow-y-auto space-y-1 pr-0.5">
                        {goals.map(g => {
                          const isSelected = (activeTimer?.goalId === g.id) || (userSelectedGoal?.id === g.id);
                          return (
                            <div
                              key={g.id}
                              className={`w-full flex items-center justify-between gap-1.5 p-2 rounded-lg text-left text-xs transition ${
                                isSelected 
                                  ? "bg-indigo-50 dark:bg-indigo-500/20 text-indigo-900 dark:text-indigo-200 font-bold border border-indigo-200 dark:border-indigo-500/30" 
                                  : "hover:bg-slate-100 dark:hover:bg-white/10 text-slate-800 dark:text-white"
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setShowGoalPicker(false);
                                  handleStartStudying(g);
                                }}
                                className="min-w-0 flex-1 flex items-center justify-between pr-1 text-left cursor-pointer"
                              >
                                <div className="min-w-0 flex-1 pr-2">
                                  <div className="truncate font-medium">{g.name}</div>
                                  <div className="text-[10px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
                                    <span>{g.category || "Study"}</span>
                                    <span>•</span>
                                    <span>{g.durationMinutes || 45}m</span>
                                    {(g.subtasks?.some(s => s.carryoverNote) || g.subSteps?.some(s => s.carryoverNote)) && (
                                      <span className="text-amber-600 dark:text-amber-300 font-semibold">• Step Notes</span>
                                    )}
                                    {isSelected && (
                                      <span className="text-emerald-500 font-semibold">• Active</span>
                                    )}
                                  </div>
                                </div>
                                <Play className="w-3 h-3 text-emerald-400 shrink-0" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}

          </div>

        </div>

        {/* Compact "Where You Left Off" Step Carryover Strip (visible even when Micro-Tasks drawer is collapsed) */}
        {(() => {
          const notedSteps = activeSubtasks
            .map((t, idx) => ({ ...t, stepIndex: idx + 1 }))
            .filter(t => t.carryoverNote && t.carryoverNote.trim().length > 0);
          if (notedSteps.length === 0 || showSubtasks) return null;
          return (
            <div className="mt-3 p-2.5 rounded-xl bg-amber-50/90 dark:bg-amber-500/10 border border-amber-300/70 dark:border-amber-500/30 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                  <StickyNote className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                  <span>Where You Left Off ({notedSteps.length} Step Note{notedSteps.length === 1 ? "" : "s"})</span>
                </span>
                <button
                  type="button"
                  onClick={() => setShowSubtasks(true)}
                  className="text-[10px] font-bold text-indigo-700 dark:text-indigo-300 hover:underline cursor-pointer"
                >
                  Open Micro-Tasks
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {notedSteps.map((ns) => (
                  <div
                    key={`hud_note_preview_${ns.id}`}
                    className="p-2 rounded-lg bg-white/80 dark:bg-black/30 border border-amber-200/80 dark:border-amber-500/20 flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-1.5 text-[10px]">
                        <span className="px-1 py-0.2 rounded bg-indigo-500/15 dark:bg-indigo-500/25 text-indigo-700 dark:text-indigo-200 font-mono font-bold shrink-0">
                          Step {ns.stepIndex}
                        </span>
                        <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">{ns.title}</span>
                      </div>
                      <p className="text-[11px] italic text-amber-900 dark:text-amber-200/95 break-words leading-snug">
                        "{ns.carryoverNote}"
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {isStepActive(ns) && (
                        <button
                          type="button"
                          onClick={() => executeStartStudying(effectiveGoal || undefined, effectiveEvent, undefined, ns.id)}
                          className="px-2 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold flex items-center gap-0.5 cursor-pointer shrink-0"
                          title={`Start study timer at Step ${ns.stepIndex}`}
                        >
                          <span>Start Here</span>
                          <ArrowRight className="w-2.5 h-2.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleSaveSubtaskCarryoverNote(ns.id, "")}
                        className="p-1 rounded-md text-amber-700/70 dark:text-amber-300/70 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 transition cursor-pointer"
                        title="Remove preview note"
                        aria-label={`Remove preview note for ${ns.title}`}
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })()}

        {/* Real Study Progress Bar (elapsed time vs planned duration) */}
        {hasActiveSession && (
          <div className="mt-3.5 pt-3 border-t border-white/10">
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-300 mb-1.5">
              <span className="flex items-center gap-1.5">
                <Flame className={`w-3.5 h-3.5 ${isTimerRunning ? "text-emerald-400" : "text-amber-400"}`} />
                {isTimerRunning ? "Active Study Time Elapsed" : "Session Paused"}
              </span>
              <span className="font-mono font-bold text-white">
                {Math.floor(realElapsedSec / 60)}m elapsed • {realProgressPercent}% complete
              </span>
            </div>
            
            {/* Multi-segment step bar if subtasks exist, else solid bar */}
            {subtasksTimeline.length > 0 && allocatedMinutes > 0 ? (
              <div className="h-2 w-full bg-white/10 rounded-full overflow-hidden flex gap-0.5 p-0.5">
                {subtasksTimeline.map((step) => {
                  const stepWeight = (step.durSec / Math.max(1, totalSessionMinutes * 60)) * 100;
                  const isCurrent = currentPacedStep?.step?.id === step.id;
                  const isPassed = realElapsedSec >= step.endSec;
                  return (
                    <div 
                      key={step.id} 
                      className="h-full rounded-sm relative overflow-hidden transition-all duration-300"
                      style={{ width: `${stepWeight}%` }}
                      title={`${step.title} (${step.durMins}m)`}
                    >
                      <div 
                        className={`h-full w-full ${
                          isPassed 
                            ? "bg-emerald-500" 
                            : isCurrent 
                              ? "bg-indigo-400" 
                              : "bg-white/20"
                        }`}
                      />
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="h-1.5 w-full bg-white/10 rounded-full overflow-hidden">
                <div 
                  className={`h-full transition-all duration-500 rounded-full ${
                    isTimerRunning 
                      ? "bg-gradient-to-r from-emerald-500 to-cyan-400" 
                      : "bg-amber-500"
                  }`}
                  style={{ width: `${realProgressPercent}%` }}
                />
              </div>
            )}
          </div>
        )}

        {/* Daily Study Momentum & Consistency Streak Bar */}
        <div 
          id="hud_daily_momentum_bar"
          className="mt-3.5 pt-3.5 border-t border-slate-200 dark:border-white/10"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2">
            
            {/* Left: Streak Flame, Count & Milestone Status */}
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-gradient-to-r from-amber-500/15 via-orange-500/15 to-rose-500/15 border border-amber-500/30 text-amber-950 dark:text-amber-200 font-extrabold text-xs shadow-2xs">
                <Flame className={`w-3.5 h-3.5 text-amber-500 ${dailyMomentum.currentStreak > 0 ? "fill-amber-500" : ""}`} />
                <span>{dailyMomentum.currentStreak > 0 ? `${dailyMomentum.currentStreak}-Day Streak` : "Start a Daily Streak"}</span>
              </div>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                {dailyMomentum.hasStudiedToday ? (
                  <span className="text-emerald-600 dark:text-emerald-400 font-semibold flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3 inline" /> Extended today
                  </span>
                ) : (
                  <span>
                    {dailyMomentum.daysToMilestone > 0 
                      ? `${dailyMomentum.daysToMilestone}d to ${dailyMomentum.nextMilestone}-day milestone` 
                      : "Ready to study"}
                  </span>
                )}
              </span>
            </div>

            {/* Right: Daily Target Pace & Time Studied */}
            <div className="flex items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
              <div className="flex items-center gap-1.5">
                <Target className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-400 shrink-0" />
                <span className="font-bold text-slate-900 dark:text-white">
                  {dailyMomentum.totalTodayCount > 0 
                    ? `${dailyMomentum.completedTodayCount} of ${dailyMomentum.totalTodayCount} sessions completed`
                    : "No sessions scheduled today"}
                </span>
                {dailyMomentum.totalTodayCount > 0 && (
                  <span className="font-mono text-xs font-bold text-indigo-600 dark:text-indigo-400">
                    ({dailyMomentum.todayProgressPct}%)
                  </span>
                )}
              </div>

              {dailyMomentum.completedTodayMinutes > 0 && (
                <span className="hidden md:inline-flex items-center gap-1 text-[11px] font-mono text-emerald-600 dark:text-emerald-400 font-bold bg-emerald-500/10 px-2 py-0.5 rounded-md">
                  <Clock className="w-3 h-3" />
                  {Math.floor(dailyMomentum.completedTodayMinutes / 60) > 0 
                    ? `${Math.floor(dailyMomentum.completedTodayMinutes / 60)}h ${dailyMomentum.completedTodayMinutes % 60}m` 
                    : `${dailyMomentum.completedTodayMinutes}m`} studied today
                </span>
              )}
            </div>

          </div>

          {/* Progress Bar Container */}
          {dailyMomentum.totalTodayCount > 0 ? (
            <div className="space-y-1">
              <div className="h-2 w-full bg-slate-100 dark:bg-white/10 rounded-full overflow-hidden p-0.5 border border-slate-200/50 dark:border-white/5">
                <div 
                  className={`h-full rounded-full transition-all duration-700 ease-out ${
                    dailyMomentum.todayProgressPct === 100 
                      ? "bg-gradient-to-r from-emerald-500 via-teal-400 to-cyan-400 shadow-xs shadow-emerald-500/50" 
                      : "bg-gradient-to-r from-indigo-500 via-purple-500 to-pink-500"
                  }`}
                  style={{ width: `${Math.max(dailyMomentum.todayProgressPct > 0 ? 4 : 0, dailyMomentum.todayProgressPct)}%` }}
                />
              </div>

              <div className="flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400 px-0.5">
                <span>
                  {dailyMomentum.remainingCount === 0 && dailyMomentum.totalTodayCount > 0
                    ? "🎉 All daily scheduled study sessions completed! Fantastic consistency."
                    : `${dailyMomentum.remainingCount} session${dailyMomentum.remainingCount === 1 ? "" : "s"} remaining today`}
                </span>
                {dailyMomentum.plannedTodayMinutes > 0 && (
                  <span className="font-mono">
                    Planned: {Math.floor(dailyMomentum.plannedTodayMinutes / 60) > 0 
                      ? `${Math.floor(dailyMomentum.plannedTodayMinutes / 60)}h ${dailyMomentum.plannedTodayMinutes % 60}m` 
                      : `${dailyMomentum.plannedTodayMinutes}m`} total
                  </span>
                )}
              </div>
            </div>
          ) : (
            <div className="h-1.5 w-full bg-slate-100 dark:bg-white/5 rounded-full overflow-hidden" />
          )}
        </div>

        {/* Collapsible Micro-Tasks Drawer with Time Budgeting */}
        {showSubtasks && (
          <div className="mt-4 pt-3.5 border-t border-slate-100 dark:border-white/5 space-y-3.5">
            
            {/* Goal Syllabus Modules Progress */}
            {effectiveGoal?.chapters && effectiveGoal.chapters.length > 0 && (
              <div className="p-3 rounded-xl bg-indigo-500/10 border border-indigo-500/20 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-indigo-300 flex items-center gap-1.5">
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>Syllabus Checkpoints ({effectiveGoal.chapters.filter(c => c.completed).length}/{effectiveGoal.chapters.length})</span>
                  </span>
                  <span className="text-[10px] text-slate-400 font-mono">
                    {Math.round((effectiveGoal.chapters.filter(c => c.completed).length / effectiveGoal.chapters.length) * 100)}% complete
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {effectiveGoal.chapters.map((ch, idx) => (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => {
                        if (effectiveGoal && onEditGoal) {
                          const updated = effectiveGoal.chapters?.map(c => c.id === ch.id ? { ...c, completed: !c.completed } : c) || [];
                          onEditGoal(effectiveGoal.id, { chapters: updated });
                        }
                      }}
                      className={`px-2 py-1 rounded-lg text-[10px] font-medium border flex items-center gap-1 transition cursor-pointer ${
                        ch.completed 
                          ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/30 line-through" 
                          : "bg-white/5 hover:bg-white/10 text-slate-200 border-white/10"
                      }`}
                      title={ch.completed ? "Mark incomplete" : "Mark chapter complete"}
                    >
                      <Check className={`w-3 h-3 ${ch.completed ? "text-emerald-400" : "opacity-40"}`} />
                      <span>{idx + 1}. {ch.title}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Header with Total Allocation, AI Breakdown, Templates & Budgeting Status */}
            <div className="flex flex-col gap-2.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5">
                    <ListTodo className="w-4 h-4 text-indigo-400" />
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                      Micro-Tasks & Step Budgeting
                    </h4>
                  </div>
                  {activeSubtasks.length > 0 && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-indigo-500/20 text-indigo-300 font-bold border border-indigo-500/30">
                      {completedSubtasksCount} of {activeSubtasks.length} Done
                    </span>
                  )}
                </div>

                {/* Top Action Buttons: Compact Time Summary + Step Planning Tools Toggle */}
                <div className="flex items-center gap-1.5 flex-wrap">
                  <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 text-xs font-mono tabular-nums">
                    <Hourglass className="w-3.5 h-3.5 text-indigo-400" />
                    <span className="text-slate-300 font-bold">
                      <span className={isOverallocated ? "text-amber-400" : "text-emerald-400"}>{allocatedMinutes}m</span> / {totalSessionMinutes}m
                    </span>
                    {isOverallocated && (
                      <span className="text-amber-400 text-[10px] flex items-center gap-0.5">
                        <AlertTriangle className="w-3 h-3" /> +{allocatedMinutes - totalSessionMinutes}m
                      </span>
                    )}
                  </div>

                  {activeSubtasks.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowStepTools(prev => !prev)}
                      className={`flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition cursor-pointer ${
                        showStepTools
                          ? "bg-indigo-600/25 border-indigo-400/50 text-indigo-200"
                          : "bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white border-white/10"
                      }`}
                    >
                      <Sliders className="w-3 h-3" />
                      <span>Step Tools</span>
                      <ChevronDown className={`w-3 h-3 transition-transform ${showStepTools ? "rotate-180" : ""}`} />
                    </button>
                  )}
                </div>
              </div>

              {/* Expanded Planning Tools (shown automatically when no steps exist, or when toggled open) */}
              {(activeSubtasks.length === 0 || showStepTools) && (
                <div className="flex items-center justify-between gap-2 flex-wrap pt-1.5 border-t border-white/5">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {/* AI Smart Breakdown Button */}
                    <button
                      type="button"
                      onClick={handleGenerateAiSubtasks}
                      disabled={isGeneratingAiSteps}
                      className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600/30 hover:bg-indigo-600 text-indigo-200 hover:text-white border border-indigo-400/40 text-[11px] font-bold transition cursor-pointer disabled:opacity-50 shadow-xs"
                      title="Use AI to automatically break down this session into timed study phases"
                    >
                      {isGeneratingAiSteps ? (
                        <>
                          <Loader2 className="w-3 h-3 animate-spin text-indigo-300" />
                          <span>Generating...</span>
                        </>
                      ) : (
                        <>
                          <Wand2 className="w-3 h-3 text-amber-300" />
                          <span>AI Breakdown</span>
                        </>
                      )}
                    </button>

                    {/* Study Templates Dropdown Menu */}
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => setShowTemplatesMenu(!showTemplatesMenu)}
                        className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white border border-white/10 text-[11px] font-semibold transition cursor-pointer"
                        title="Load standard study method step templates"
                      >
                        <Sparkles className="w-3 h-3 text-indigo-400" />
                        <span>Templates</span>
                        <ChevronDown className="w-3 h-3" />
                      </button>

                      {showTemplatesMenu && (
                        <div className="absolute left-0 sm:right-0 sm:left-auto top-full mt-1.5 w-64 p-1.5 bg-[#0e1220] border border-white/15 rounded-xl shadow-xl z-50 space-y-1">
                          <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                            Study Method Templates
                          </div>
                          <button
                            type="button"
                            onClick={() => handleApplyStudyTemplate("three_phase")}
                            className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-white/10 text-slate-200 transition cursor-pointer flex flex-col"
                          >
                            <span className="text-xs font-bold text-indigo-300">🎓 3-Phase Master</span>
                            <span className="text-[10px] text-slate-400">Review (20%) • Deep Practice (65%) • Recap (15%)</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleApplyStudyTemplate("pomodoro")}
                            className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-white/10 text-slate-200 transition cursor-pointer flex flex-col"
                          >
                            <span className="text-xs font-bold text-amber-300">🍅 Pomodoro Sprint</span>
                            <span className="text-[10px] text-slate-400">25m Focused Blocks + 5m Active Recall</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleApplyStudyTemplate("problem_solving")}
                            className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-white/10 text-slate-200 transition cursor-pointer flex flex-col"
                          >
                            <span className="text-xs font-bold text-emerald-300">💡 Problem Solving</span>
                            <span className="text-[10px] text-slate-400">Warm-up (20%) • Challenge Drills (60%) • Debrief</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleApplyStudyTemplate("flashcard")}
                            className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-white/10 text-slate-200 transition cursor-pointer flex flex-col"
                          >
                            <span className="text-xs font-bold text-cyan-300">⚡ Flashcards & Recall</span>
                            <span className="text-[10px] text-slate-400">Spaced Review • Speed Testing • Tough Concepts</span>
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Reset & Clear Helpers if tasks are completed */}
                    {completedSubtasksCount > 0 && (
                      <>
                        <button
                          type="button"
                          onClick={handleResetAllSubtasks}
                          className="flex items-center gap-1 px-2 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white border border-white/10 text-[10px] font-bold transition cursor-pointer"
                          title="Uncheck all completed steps to re-run this session"
                        >
                          <RefreshCw className="w-2.5 h-2.5" />
                          <span>Reset</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleClearCompletedSubtasks}
                          className="flex items-center gap-1 px-2 py-1 rounded-lg bg-white/5 hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 border border-white/10 text-[10px] font-bold transition cursor-pointer"
                          title="Remove finished steps"
                        >
                          <X className="w-2.5 h-2.5" />
                          <span>Clear Done</span>
                        </button>
                      </>
                    )}
                  </div>

                  {activeSubtasks.length > 0 && (
                    <div className="flex items-center gap-1 flex-wrap">
                      <button
                        type="button"
                        onClick={handleDistributeEvenly}
                        className="px-2 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[10px] font-bold text-slate-300 hover:text-white transition cursor-pointer"
                        title={`Split ${totalSessionMinutes}m equally across all ${activeSubtasks.length} steps`}
                      >
                        Split Evenly
                      </button>
                      {isOverallocated && (
                        <button
                          type="button"
                          onClick={handleAutoScaleToSession}
                          className="px-2 py-1 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-500/30 text-[10px] font-bold text-indigo-300 transition cursor-pointer"
                          title="Proportionally scale down all steps to fit session"
                        >
                          Auto-Fit to {totalSessionMinutes}m
                        </button>
                      )}
                      {allocatedMinutes > 0 && allocatedMinutes !== totalSessionMinutes && (
                        <button
                          type="button"
                          onClick={handleMatchSessionToSteps}
                          className="px-2 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/30 text-[10px] font-bold text-emerald-300 transition cursor-pointer"
                          title="Adjust total session duration to match step sum"
                        >
                          Set Session to {allocatedMinutes}m
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* List of subtasks with drag-and-drop reordering, Knowledge Tester toggles & duration controls */}
            {activeSubtasks.length > 0 ? (() => {
              const firstPendingTaskId = activeSubtasks.find(t => isStepActive(t) && !t.completed)?.id || null;
              return (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {activeSubtasks.map((task, idx) => {
                  const isStepEnabled = isStepActive(task);
                  const isTesterStep = isKnowledgeTesterStep(task);
                  const isCurrentPaced = isStepEnabled && isTimerRunning && currentPacedStep?.step?.id === task.id;
                  const isFirstPendingStep = !isCurrentPaced && task.id === firstPendingTaskId;
                  const isEditingThis = editingSubtaskId === task.id;
                  const isEditingThisNote = editingSubtaskNoteId === task.id;
                  const hasStepNote = Boolean(task.carryoverNote && task.carryoverNote.trim().length > 0);
                  const isDraggingThis = draggedHudStepIdx === idx;
                  const isDropTarget = dragOverHudStepIdx === idx && draggedHudStepIdx !== null && draggedHudStepIdx !== idx;

                  return (
                    <div
                      key={task.id}
                      onDragOver={(e) => {
                        e.preventDefault();
                        e.dataTransfer.dropEffect = "move";
                        if (dragOverHudStepIdx !== idx) {
                          setDragOverHudStepIdx(idx);
                        }
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        if (draggedHudStepIdx !== null && draggedHudStepIdx !== idx) {
                          handleReorderSubtasks(draggedHudStepIdx, idx);
                        }
                        setDraggedHudStepIdx(null);
                        setDragOverHudStepIdx(null);
                      }}
                      onDragEnd={() => {
                        setDraggedHudStepIdx(null);
                        setDragOverHudStepIdx(null);
                      }}
                      className={`relative flex flex-col gap-2 p-2.5 rounded-xl border transition group ${
                        !isStepEnabled
                          ? "bg-slate-100/50 dark:bg-slate-900/40 border-dashed border-slate-300/60 dark:border-white/10 opacity-60 text-slate-400"
                          : task.completed
                          ? "bg-slate-50/60 dark:bg-white/5 border-slate-200/60 dark:border-white/5 text-slate-400 dark:text-slate-500"
                          : isCurrentPaced
                            ? "bg-indigo-950/40 border-indigo-500/50 shadow-sm shadow-indigo-500/20 text-white"
                            : isFirstPendingStep
                            ? "bg-indigo-50/70 dark:bg-indigo-950/25 border-indigo-300 dark:border-indigo-400/45 text-slate-800 dark:text-slate-100"
                            : isTesterStep
                            ? "bg-violet-950/25 border-violet-500/35 text-slate-800 dark:text-slate-200 hover:border-violet-400/60"
                            : "bg-white dark:bg-white/5 border-slate-200 dark:border-white/10 text-slate-800 dark:text-slate-200 hover:border-indigo-400/50"
                      } ${isDraggingThis ? "opacity-40 scale-[0.99]" : ""} ${
                        isDropTarget ? "ring-2 ring-indigo-400/80 border-indigo-400 bg-indigo-950/30" : ""
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2.5">
                        {/* Drag Handle, Checkbox, Step Number & Title */}
                        <div className="flex items-center gap-1.5 min-w-0 flex-1">
                          <span
                            draggable={!isEditingThis && !isEditingThisNote}
                            onDragStart={(e) => {
                              setDraggedHudStepIdx(idx);
                              e.dataTransfer.effectAllowed = "move";
                              e.dataTransfer.setData("text/plain", String(idx));
                            }}
                            className="p-0.5 text-slate-400 hover:text-indigo-400 cursor-grab active:cursor-grabbing shrink-0 opacity-60 group-hover:opacity-100"
                            title="Drag step to reorder"
                          >
                            <GripVertical className="w-3.5 h-3.5" />
                          </span>

                          {/* Step Sequence Badge */}
                          <span className="w-4 text-center font-mono text-[10px] font-bold text-slate-400 shrink-0">
                            {idx + 1}
                          </span>

                          {/* Completion Checkbox */}
                          <div 
                            onClick={() => {
                              if (isStepEnabled) handleToggleSubtask(task.id);
                            }}
                            className={`w-4 h-4 rounded-md flex items-center justify-center border transition shrink-0 ${
                              !isStepEnabled
                                ? "border-slate-400/30 opacity-40 cursor-not-allowed"
                                : task.completed
                                ? "bg-emerald-500 border-emerald-500 text-white cursor-pointer"
                                : "border-slate-300 dark:border-white/20 hover:border-indigo-400 cursor-pointer"
                            }`}
                          >
                            {task.completed && <Check className="w-3 h-3 stroke-[3]" />}
                          </div>

                          {/* Title Display or Inline Editing */}
                          <div className="min-w-0 flex-1">
                            {isEditingThis ? (
                              <form
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  handleRenameSubtask(task.id, editingSubtaskTitle);
                                }}
                                className="flex items-center gap-1"
                              >
                                <input
                                  type="text"
                                  autoFocus
                                  value={editingSubtaskTitle}
                                  onChange={(e) => setEditingSubtaskTitle(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === "Escape") setEditingSubtaskId(null);
                                  }}
                                  className="w-full text-xs bg-slate-900 border border-indigo-500 rounded px-1.5 py-0.5 text-white focus:outline-none font-semibold"
                                />
                                <button
                                  type="submit"
                                  className="p-1 rounded bg-emerald-600 text-white hover:bg-emerald-500 cursor-pointer shrink-0"
                                  title="Save"
                                >
                                  <Check className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingSubtaskId(null)}
                                  className="p-1 rounded bg-white/10 text-slate-400 hover:text-white cursor-pointer shrink-0"
                                  title="Cancel"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </form>
                            ) : (
                              <div 
                                onDoubleClick={() => {
                                  setEditingSubtaskId(task.id);
                                  setEditingSubtaskTitle(task.title);
                                }}
                                className="cursor-pointer select-none"
                                title="Double click to edit title"
                              >
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  {isTesterStep && (
                                    <span className={`px-1.5 py-0.2 rounded text-[9px] font-bold uppercase tracking-wider border shrink-0 ${
                                      isStepEnabled
                                        ? "bg-violet-500/25 text-violet-200 border-violet-400/40"
                                        : "bg-slate-800 text-slate-400 border-white/10"
                                    }`}>
                                      Knowledge Tester
                                    </span>
                                  )}
                                  <span className={`text-xs font-semibold truncate ${
                                    !isStepEnabled
                                      ? "text-slate-400"
                                      : task.completed
                                      ? "line-through text-slate-400"
                                      : ""
                                  }`}>
                                    {task.title}
                                  </span>
                                  {isCurrentPaced && (
                                    <span className="px-1.5 py-0.2 rounded text-[9px] font-black uppercase tracking-wider bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shrink-0">
                                      ACTIVE NOW
                                    </span>
                                  )}
                                  {isFirstPendingStep && (
                                    <span className="px-1.5 py-0.2 rounded text-[9px] font-bold uppercase tracking-wider bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 shrink-0">
                                      Up Next
                                    </span>
                                  )}
                                </div>
                                
                                {/* If current paced step, display time remaining on this specific step */}
                                {isCurrentPaced && (
                                  <div className="text-[10px] font-mono text-indigo-300 mt-0.5">
                                    {formatCountdown(currentPacedStep.remainingSec)} remaining on this step
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Right: Tester Toggle, Note, Reorder, Edit, Time Badge & Delete */}
                        <div className="flex items-center gap-1 shrink-0">
                          {isTesterStep && (
                            <button
                              type="button"
                              role="switch"
                              aria-checked={isStepEnabled}
                              onClick={() => handleToggleSubtaskEnabled(task.id)}
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-bold border transition cursor-pointer shrink-0 ${
                                isStepEnabled
                                  ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/40"
                                  : "bg-slate-800 text-slate-400 border-white/10 hover:text-white"
                              }`}
                              title={isStepEnabled ? "Active — click to inactivate" : "Inactive — click to activate"}
                            >
                              <span className={`relative inline-flex h-2.5 w-4 shrink-0 rounded-full transition-colors ${
                                isStepEnabled ? "bg-emerald-500" : "bg-slate-600"
                              }`}>
                                <span className={`inline-block h-1.5 w-1.5 mt-0.5 rounded-full bg-white shadow transition-transform ${
                                  isStepEnabled ? "translate-x-2" : "translate-x-0.5"
                                }`} />
                              </span>
                              <span>{isStepEnabled ? "On" : "Off"}</span>
                            </button>
                          )}
                          {/* Per-Step Carryover Note Button */}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (isEditingThisNote) {
                                setEditingSubtaskNoteId(null);
                              } else {
                                setEditingSubtaskNoteId(task.id);
                                setEditingSubtaskNoteText(task.carryoverNote || "");
                              }
                            }}
                            className={`min-h-[26px] px-1.5 py-0.5 rounded-md text-[10px] font-bold border transition cursor-pointer flex items-center gap-1 shrink-0 ${
                              hasStepNote || isEditingThisNote
                                ? "bg-amber-500/20 text-amber-700 dark:text-amber-300 border-amber-500/40"
                                : "bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-300 hover:text-amber-600 dark:hover:text-amber-300 hover:bg-amber-500/10 border-slate-200 dark:border-white/10"
                            }`}
                            title={hasStepNote ? "Edit session carryover note for this step" : "Add session carryover note for this step"}
                          >
                            <StickyNote className="w-3 h-3 shrink-0" />
                            <span>{hasStepNote ? "Note" : "+ Note"}</span>
                          </button>

                          {/* Move Up */}
                          {idx > 0 && (
                            <button
                              type="button"
                              onClick={() => handleMoveSubtask(task.id, "up")}
                              className="p-1 rounded text-slate-400 hover:text-white hover:bg-white/10 opacity-60 group-hover:opacity-100 transition cursor-pointer"
                              title="Move step up"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </button>
                          )}

                          {/* Move Down */}
                          {idx < activeSubtasks.length - 1 && (
                            <button
                              type="button"
                              onClick={() => handleMoveSubtask(task.id, "down")}
                              className="p-1 rounded text-slate-400 hover:text-white hover:bg-white/10 opacity-60 group-hover:opacity-100 transition cursor-pointer"
                              title="Move step down"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </button>
                          )}

                          {/* Edit Title Button */}
                          {!isEditingThis && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingSubtaskId(task.id);
                                setEditingSubtaskTitle(task.title);
                              }}
                              className="p-1 rounded text-slate-400 hover:text-indigo-300 hover:bg-white/10 opacity-0 group-hover:opacity-100 transition cursor-pointer"
                              title="Edit step title"
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                          )}

                          {/* -5 min */}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleAdjustSubtaskDuration(task.id, -5);
                            }}
                            className="w-5 h-5 rounded flex items-center justify-center text-[10px] font-bold bg-white/5 hover:bg-white/15 text-slate-400 hover:text-white transition cursor-pointer"
                            title="Subtract 5 mins"
                          >
                            -5
                          </button>

                          {/* Duration Pill */}
                          <div 
                            className="px-2 py-0.5 rounded-md text-[11px] font-mono font-bold bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 flex items-center gap-1"
                            title="Minutes allocated for this step"
                          >
                            <Clock className="w-3 h-3 text-indigo-400" />
                            <span>{task.durationMinutes || 10}m</span>
                          </div>

                          {/* +5 min */}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleAdjustSubtaskDuration(task.id, +5);
                            }}
                            className="w-5 h-5 rounded flex items-center justify-center text-[10px] font-bold bg-white/5 hover:bg-white/15 text-slate-400 hover:text-white transition cursor-pointer"
                            title="Add 5 mins"
                          >
                            +5
                          </button>

                          {/* Delete subtask */}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteSubtask(task.id);
                            }}
                            className="text-slate-500 hover:text-red-400 opacity-0 group-hover:opacity-100 transition p-1 cursor-pointer"
                            title="Delete step"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>

                      {/* Per-Step Carryover Note Inline Editor or Saved Strip */}
                      {isEditingThisNote ? (
                        <div className="pl-6 space-y-1.5 pt-1 border-t border-slate-200/60 dark:border-white/10">
                          <textarea
                            rows={2}
                            autoFocus
                            value={editingSubtaskNoteText}
                            onChange={(e) => setEditingSubtaskNoteText(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Escape") {
                                setEditingSubtaskNoteId(null);
                                setEditingSubtaskNoteText("");
                              }
                            }}
                            placeholder={`Session carryover note for "${task.title}" (where to start next time)...`}
                            className="w-full text-[11px] p-2 rounded-lg bg-slate-50 dark:bg-slate-900/90 border border-amber-400/60 text-slate-900 dark:text-amber-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-1 focus:ring-amber-400"
                          />
                          <div className="flex items-center justify-between gap-2">
                            {hasStepNote ? (
                              <button
                                type="button"
                                onClick={() => handleSaveSubtaskCarryoverNote(task.id, "")}
                                className="text-[10px] font-semibold text-rose-500 dark:text-rose-400 hover:underline cursor-pointer"
                              >
                                Clear Note
                              </button>
                            ) : <span />}
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingSubtaskNoteId(null);
                                  setEditingSubtaskNoteText("");
                                }}
                                className="px-2 py-0.5 text-[10px] font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSaveSubtaskCarryoverNote(task.id, editingSubtaskNoteText)}
                                className="px-2.5 py-0.5 rounded-md bg-amber-600 hover:bg-amber-500 text-white text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                              >
                                <Check className="w-3 h-3" />
                                <span>Save Step Note</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      ) : hasStepNote ? (
                        <div
                          onClick={() => {
                            setEditingSubtaskNoteId(task.id);
                            setEditingSubtaskNoteText(task.carryoverNote || "");
                          }}
                          className="ml-6 px-2.5 py-1.5 rounded-lg bg-amber-50/90 dark:bg-amber-500/10 border border-amber-300/60 dark:border-amber-500/25 text-[11px] text-amber-900 dark:text-amber-200 flex items-start justify-between gap-2 cursor-pointer hover:bg-amber-100/70 dark:hover:bg-amber-500/15 transition"
                          title="Click to edit carryover note for this step"
                        >
                          <div className="flex items-start gap-1.5 min-w-0">
                            <StickyNote className="w-3 h-3 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                            <span className="italic break-words leading-snug">"{task.carryoverNote}"</span>
                          </div>
                          {task.carryoverNoteDate && (
                            <span className="text-[9px] font-mono text-amber-700/75 dark:text-amber-300/75 shrink-0">
                              {new Date(task.carryoverNoteDate).toLocaleDateString([], { month: "short", day: "numeric" })}
                            </span>
                          )}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
              );
            })() : (
              <div className="p-3 rounded-xl bg-white/5 border border-white/10 space-y-2">
                <p className="text-xs text-slate-300">
                  No micro-tasks added yet for this {totalSessionMinutes}-minute session. Choose a template or click AI Breakdown to start:
                </p>
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={handleGenerateAiSubtasks}
                    className="px-2.5 py-1.5 rounded-lg bg-indigo-600/30 hover:bg-indigo-600 text-indigo-200 hover:text-white border border-indigo-400/40 text-xs font-bold transition cursor-pointer flex items-center gap-1"
                  >
                    <Wand2 className="w-3.5 h-3.5 text-amber-300" />
                    <span>✨ AI Breakdown</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApplyStudyTemplate("three_phase")}
                    className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 text-xs font-semibold transition cursor-pointer"
                  >
                    🎓 3-Phase Review
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApplyStudyTemplate("pomodoro")}
                    className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 text-xs font-semibold transition cursor-pointer"
                  >
                    🍅 Pomodoro 25/5
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApplyStudyTemplate("problem_solving")}
                    className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 text-xs font-semibold transition cursor-pointer"
                  >
                    💡 Problem Solving
                  </button>
                </div>
              </div>
            )}

            {/* Quick 1-Click Preset Step Chips */}
            <div className="flex items-center gap-1.5 flex-wrap pt-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mr-0.5">Quick Add:</span>
              {[
                { title: "Review Prior Notes", mins: 10, stepType: "review" as GoalStepType },
                { title: "Practice Problems", mins: 20 },
                { title: "Active Recall / Flashcards", mins: 15, stepType: "review" as GoalStepType },
                { title: "Knowledge Tester", mins: 10, stepType: "self_test" as GoalStepType },
                { title: "Summary Notes & Recap", mins: 5, stepType: "review" as GoalStepType }
              ].map((chip, cIdx) => (
                <button
                  key={cIdx}
                  type="button"
                  onClick={() => {
                    const newTask: SubTask = {
                      id: `task_${Date.now()}_${cIdx}`,
                      title: chip.title,
                      durationMinutes: chip.mins,
                      completed: false,
                      enabled: true,
                      ...(chip.stepType ? { stepType: chip.stepType } : {})
                    };
                    persistSubtasks([...activeSubtasks, newTask]);
                  }}
                  className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border transition cursor-pointer flex items-center gap-1 ${
                    chip.stepType === "self_test"
                      ? "bg-violet-500/15 hover:bg-violet-500/30 text-violet-300 border-violet-500/35"
                      : chip.stepType === "review"
                      ? "bg-cyan-500/15 hover:bg-cyan-500/30 text-cyan-300 border-cyan-500/35"
                      : "bg-white/5 hover:bg-indigo-500/20 text-slate-400 hover:text-indigo-300 border-white/10 hover:border-indigo-500/30"
                  }`}
                  title={`Add "${chip.title}" (${chip.mins}m)`}
                >
                  <Plus className="w-2.5 h-2.5" />
                  <span>{chip.title} ({chip.mins}m)</span>
                </button>
              ))}
            </div>

            {/* Quick add custom subtask form with minute allocation + optional step carryover note */}
            <form onSubmit={handleAddSubtask} className="space-y-1.5 pt-1">
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <div className="flex items-center gap-1.5 flex-1">
                  <button
                    type="button"
                    onClick={() => setNewSubtaskIsTester(prev => !prev)}
                    className={`px-2.5 py-2 rounded-xl border text-[11px] font-bold transition cursor-pointer flex items-center gap-1 shrink-0 ${
                      newSubtaskIsTester
                        ? "bg-violet-600/35 text-violet-200 border-violet-400/50"
                        : "bg-slate-50 dark:bg-white/5 text-slate-500 dark:text-slate-400 hover:text-violet-300 border-slate-200 dark:border-white/10"
                    }`}
                    title="Toggle between regular Step and Knowledge Tester step"
                  >
                    <ClipboardCheck className="w-3.5 h-3.5" />
                    <span>{newSubtaskIsTester ? "Tester" : "Step"}</span>
                  </button>
                  <input
                    type="text"
                    value={newSubtaskTitle}
                    onChange={e => setNewSubtaskTitle(e.target.value)}
                    placeholder={newSubtaskIsTester ? "Knowledge Tester step title (optional)..." : "Add custom step (e.g. 'Read Chapter 4', 'Solve LeetCode #206')..."}
                    className="flex-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                  />
                </div>

                {/* Minute budget input + Note toggle */}
                <div className="flex items-center gap-1.5 self-end sm:self-auto">
                  <button
                    type="button"
                    onClick={() => setShowNewSubtaskNote(prev => !prev)}
                    className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-bold transition cursor-pointer flex items-center gap-1 ${
                      showNewSubtaskNote || newSubtaskCarryoverNote.trim()
                        ? "bg-amber-500/20 text-amber-600 dark:text-amber-300 border-amber-500/40"
                        : "bg-slate-50 dark:bg-white/5 text-slate-500 dark:text-slate-400 hover:text-amber-500 dark:hover:text-amber-300 border-slate-200 dark:border-white/10"
                    }`}
                    title="Attach a session carryover note to this step"
                  >
                    <StickyNote className="w-3.5 h-3.5" />
                    <span>+ Note</span>
                  </button>

                  <div className="flex items-center bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl px-2.5 py-1.5">
                    <Clock className="w-3.5 h-3.5 text-indigo-400 mr-1" />
                    <input
                      type="number"
                      value={newSubtaskMinutes}
                      onChange={e => setNewSubtaskMinutes(Math.max(1, Number(e.target.value) || 1))}
                      min={1}
                      max={180}
                      className="w-8 text-xs font-mono font-bold text-center text-slate-900 dark:text-white bg-transparent focus:outline-none"
                      title="Allocated minutes"
                    />
                    <span className="text-[11px] font-mono text-slate-400">mins</span>
                  </div>

                  {/* Quick chip for remaining buffer if available */}
                  {unallocatedMinutes > 0 && unallocatedMinutes !== newSubtaskMinutes && (
                    <button
                      type="button"
                      onClick={() => setNewSubtaskMinutes(unallocatedMinutes)}
                      className="px-2 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-[10px] font-mono text-slate-300 transition cursor-pointer"
                      title="Use remaining session buffer"
                    >
                      Use rest ({unallocatedMinutes}m)
                    </button>
                  )}

                  <button
                    type="submit"
                    disabled={!newSubtaskTitle.trim() && !newSubtaskIsTester}
                    className={`px-3.5 py-2 rounded-xl disabled:opacity-50 text-white text-xs font-bold transition flex items-center gap-1 cursor-pointer ${
                      newSubtaskIsTester
                        ? "bg-violet-600 hover:bg-violet-500"
                        : "bg-indigo-600 hover:bg-indigo-500"
                    }`}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{newSubtaskIsTester ? "Add Tester" : "Add Step"}</span>
                  </button>
                </div>
              </div>

              {showNewSubtaskNote && (
                <input
                  type="text"
                  value={newSubtaskCarryoverNote}
                  onChange={e => setNewSubtaskCarryoverNote(e.target.value)}
                  placeholder="Optional carryover note for this step (where to pick up next session)..."
                  className="w-full px-3 py-1.5 rounded-xl border border-amber-400/50 bg-amber-50/70 dark:bg-slate-900/70 text-xs text-slate-900 dark:text-amber-100 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-amber-400"
                />
              )}
            </form>

          </div>
        )}

      </div>

      {/* Goal Carryover Note "Where to Start" Briefing Modal */}
      {briefingTarget && (
        <GoalStartBriefingModal
          isOpen={Boolean(briefingTarget)}
          onClose={() => {
            setBriefingTarget(null);
            setSelectedGoalId(null);
          }}
          goal={briefingTarget.goal}
          event={briefingTarget.event}
          isStudyAhead={briefingTarget.isStudyAhead}
          onConfirmStart={(startStepId) => {
            executeStartStudying(
              briefingTarget.goal,
              briefingTarget.event,
              undefined,
              startStepId
            );
            setBriefingTarget(null);
            setSelectedGoalId(null);
          }}
          onUpdateStepNote={(goalId, stepId, stepTitle, updatedNote) => {
            const gObj = rawGoals.find(item => item.id === goalId);
            if (!gObj || !onEditGoal) return;
            const trimmed = updatedNote.trim();
            recordStepNoteSavedForSession(goalId, stepId, stepTitle, Boolean(trimmed));
            const nowIso = new Date().toISOString();
            const normTitle = stepTitle.trim().toLowerCase();
            const matches = (s: { id: string; title: string }) =>
              s.id === stepId || (normTitle.length > 0 && s.title.trim().toLowerCase() === normTitle);
            const updatedSubtasks = gObj.subtasks?.map(s =>
              matches(s) ? { ...s, carryoverNote: trimmed || undefined, carryoverNoteDate: trimmed ? nowIso : undefined } : s
            );
            const updatedSubSteps = gObj.subSteps?.map(s =>
              matches(s) ? { ...s, carryoverNote: trimmed || undefined, carryoverNoteDate: trimmed ? nowIso : undefined } : s
            );
            onEditGoal(goalId, {
              ...(updatedSubtasks ? { subtasks: updatedSubtasks } : {}),
              ...(updatedSubSteps ? { subSteps: updatedSubSteps } : {})
            });
          }}
        />
      )}
      {hudStepDonePromptModal}
    </div>
  );
}
