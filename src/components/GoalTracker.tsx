import React, { useState, useEffect } from "react";
import { 
  Plus, 
  Trash2, 
  Activity, 
  BookOpen, 
  Clock, 
  Sparkles, 
  Check, 
  Calendar,
  Layers,
  Settings,
  Pencil,
  Briefcase,
  Laptop,
  RotateCw,
  Smile,
  X,
  Play,
  AlertTriangle,
  Filter,
  ArrowUpDown,
  ShieldAlert,
  CheckCircle2,
  Pause,
  PauseCircle,
  ShieldCheck,
  CalendarOff,
  ArrowRight,
  Bot,
  Shield,
  ExternalLink,
  ArrowUp,
  ArrowDown,
  ChevronUp,
  ChevronDown,
  Wand2,
  Loader2,
  Brain,
  Award,
  Zap,
  BatteryCharging,
  StickyNote,
  ClipboardCheck,
  Link2,
  GripVertical,
  RefreshCw,
  Lock
} from "lucide-react";
import { Goal, GoalType, TimePreference, AvailabilityWindow, CalendarEvent, SubTask, SessionSubStep, GoalPriority, EnergyLevel, UserEnergyProfile, DailyBurnoutLimits, GoalKnowledgeHub, GoalStepType, GoalSchedulingMode } from "../types";
import { isStepActive, isKnowledgeTesterStep, isReviewStep, reorderSteps, subTaskToSessionSubStep, sessionSubStepToSubTask } from "../lib/stepOrdering";
import { GoalIconPicker, renderGoalIcon } from "../lib/goalIcons";
import FocusTimerModal, { triggerFocusTimer, getSavedProgress } from "./FocusTimerModal";
import GoalStartBriefingModal from "./GoalStartBriefingModal";
import { GoalKnowledgeHubModal } from "./GoalKnowledgeHubModal";
import { getStreakShieldBank } from "../lib/streakProtection";
import { isFlashcardDue, isReadingLinkDue, isTrackedReadingNote } from "../lib/spacedRepetition";
import { 
  alignDailyEventsByPriority, 
  deduplicateDailyGoalEvents, 
  findGoalForEvent, 
  getPriorityScore,
  runUnifiedAutoScheduler
} from "../lib/scheduleOptimizer";
import { inferGoalEnergyLevel, getEnergyBadgeData } from "../lib/energyProfile";
import { analyzeUserStudyFlow, buildDefaultDynamicTimingFromFlow, formatDecimalHour } from "../lib/studyFlow";
import DynamicGoalCoachPanel from "./DynamicGoalCoachPanel";
import GoalRecommendationEngine from "./GoalRecommendationEngine";
import HabitConsistencyHeatmap from "./HabitConsistencyHeatmap";
import GoalCatalogBar from "./GoalCatalogBar";

// Premium Goal Quick-Add Templates Presets
const PRESET_TEMPLATES = [
  {
    name: "Job Applications & Networking",
    type: GoalType.JOB_SEARCH,
    category: "Job Applications",
    weeklyTarget: 5,
    durationMinutes: 60,
    timePreference: TimePreference.MORNING,
    color: "#3b82f6",
    priority: "critical" as GoalPriority,
    energyLevel: "deep_focus" as EnergyLevel,
    description: "Submit applications, tailor resumes, and connect with recruiters."
  },
  {
    name: "Python & AI Engineering Masterclass",
    type: GoalType.STUDY,
    category: "Python Dev",
    weeklyTarget: 4,
    durationMinutes: 60,
    timePreference: TimePreference.EVENING,
    color: "#3b82f6",
    priority: "critical" as GoalPriority,
    energyLevel: "deep_focus" as EnergyLevel,
    description: "Master Python syntax, data structures, async workflows, and AI model integrations."
  },
  {
    name: "Interview Prep & Mocking",
    type: GoalType.JOB_SEARCH,
    category: "Career Prep",
    weeklyTarget: 3,
    durationMinutes: 90,
    timePreference: TimePreference.AFTERNOON,
    color: "#8b5cf6",
    priority: "critical" as GoalPriority,
    energyLevel: "deep_focus" as EnergyLevel,
    description: "Practice technical challenges and mock behavioral sessions."
  },
  {
    name: "Couch to 5K Workout",
    type: GoalType.WORKOUT,
    category: "Cardio",
    weeklyTarget: 3,
    durationMinutes: 30,
    timePreference: TimePreference.MORNING,
    color: "#f43f5e",
    priority: "important" as GoalPriority,
    energyLevel: "moderate" as EnergyLevel,
    description: "Build stamina with walk-run sequences 3x a week."
  },
  {
    name: "Full Stack Coding Block",
    type: GoalType.STUDY,
    category: "Dev Skills",
    weeklyTarget: 4,
    durationMinutes: 90,
    timePreference: TimePreference.AFTERNOON,
    color: "#06b6d4",
    priority: "important" as GoalPriority,
    energyLevel: "deep_focus" as EnergyLevel,
    description: "Deep-dive intensive learning sessions."
  },
  {
    name: "SaaS Side Project Dev",
    type: GoalType.SIDE_PROJECT,
    category: "Side Project",
    weeklyTarget: 4,
    durationMinutes: 120,
    timePreference: TimePreference.EVENING,
    color: "#ec4899",
    priority: "normal" as GoalPriority,
    energyLevel: "deep_focus" as EnergyLevel,
    description: "Design modules, write clean code, and ship features."
  },
  {
    name: "Weekly Household Care",
    type: GoalType.ROUTINE,
    category: "Routine Care",
    weeklyTarget: 2,
    durationMinutes: 45,
    timePreference: TimePreference.AFTERNOON,
    color: "#10b981",
    priority: "normal" as GoalPriority,
    energyLevel: "light_recharge" as EnergyLevel,
    description: "Deep clean spaces, digital decluttering, and organizing."
  },
  {
    name: "Read Non-Fiction Books",
    type: GoalType.PERSONAL,
    category: "Intellectual",
    weeklyTarget: 7,
    durationMinutes: 30,
    timePreference: TimePreference.EVENING,
    color: "#f59e0b",
    priority: "normal" as GoalPriority,
    energyLevel: "light_recharge" as EnergyLevel,
    description: "Immersive reading to broaden professional and life acumen."
  },
  {
    name: "Cybersecurity & Network Defense",
    type: GoalType.STUDY,
    category: "Cybersecurity",
    weeklyTarget: 4,
    durationMinutes: 60,
    timePreference: TimePreference.EVENING,
    color: "#eab308",
    priority: "important" as GoalPriority,
    energyLevel: "deep_focus" as EnergyLevel,
    description: "Ethical hacking, threat analysis, SIEM lab practice, and Security+ certification prep."
  }
];

interface GoalTrackerProps {
  goals: Goal[];
  availability: AvailabilityWindow[];
  events: CalendarEvent[];
  onAddGoal: (goal: Omit<Goal, "id" | "completedCount" | "createdAt">) => void;
  onDeleteGoal: (goalId: string) => void;
  onEditGoal: (goalId: string, updatedFields: Partial<Omit<Goal, "id" | "createdAt">>) => void;
  onEditEvent?: (eventId: string, updatedFields: Partial<Omit<CalendarEvent, "id">>) => void;
  onUpdateAvailability: (avail: AvailabilityWindow[]) => void;
  onBulkAddEvents: (newEvents: CalendarEvent[]) => void;
  onBulkEditEvents?: (updates: { id: string; fields: Partial<Omit<CalendarEvent, "id">> }[]) => void;
  onAddNotification: (title: string, message: string, type: "upcoming" | "warning" | "motivation" | "success" | "sync", action?: { label: string; onClick: () => void }) => void;
  onNavigateToCalendar?: (date?: Date, eventId?: string) => void;
  autoScheduleEnabled?: boolean;
  onToggleAutoSchedule?: (val: boolean) => void;
  onCompleteSession?: (eventId?: string, goalId?: string, note?: string) => void;
  onPauseGoal?: (goalId: string, pauseReason: string, pauseUntil?: string, clearFutureEvents?: boolean) => void;
  onResumeGoal?: (goalId: string) => void;
  energyProfile?: UserEnergyProfile;
  onOpenEnergyModal?: () => void;
  onNavigateToAiSchedule?: () => void;
  onOpenStreakShield?: () => void;
  burnoutLimits?: DailyBurnoutLimits;
  onUpdateBurnoutLimits?: (limits: DailyBurnoutLimits) => void;
  onUpdateGoalKnowledgeHub?: (goalId: string, updatedHub: GoalKnowledgeHub) => void;
  onOptimizeSchedule?: () => void;
  onReevaluateDynamicGoals?: (goalId?: string) => Promise<void> | void;
  aiCoachExclusiveGoals?: boolean;
  onOpenAiCoachSettings?: () => void;
}

export default function GoalTracker({
  goals,
  availability,
  events,
  onAddGoal,
  onDeleteGoal,
  onEditGoal,
  onEditEvent,
  onBulkEditEvents,
  onNavigateToCalendar,
  onUpdateAvailability,
  onBulkAddEvents,
  onAddNotification,
  autoScheduleEnabled = true,
  onToggleAutoSchedule,
  onCompleteSession,
  onPauseGoal,
  onResumeGoal,
  energyProfile,
  onOpenEnergyModal,
  onNavigateToAiSchedule,
  onOpenStreakShield,
  burnoutLimits,
  onUpdateBurnoutLimits,
  onUpdateGoalKnowledgeHub,
  onOptimizeSchedule,
  onReevaluateDynamicGoals,
  aiCoachExclusiveGoals = false,
  onOpenAiCoachSettings
}: GoalTrackerProps) {
  const streakBank = getStreakShieldBank();
  // Goal Form State
  const [showAddGoal, setShowAddGoal] = useState(false);
  const [creationMode, setCreationMode] = useState<"manual" | "coach">(
    aiCoachExclusiveGoals ? "coach" : "manual"
  );
  const [schedulingMode, setSchedulingMode] = useState<GoalSchedulingMode>("static");
  const [expandedDynamicHistoryGoalId, setExpandedDynamicHistoryGoalId] = useState<string | null>(null);
  const [reevaluatingGoalId, setReevaluatingGoalId] = useState<string | null>(null);
  const [editingGoalId, setEditingGoalId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [knowledgeHubGoal, setKnowledgeHubGoal] = useState<Goal | null>(null);
  const [knowledgeHubInitialTab, setKnowledgeHubInitialTab] = useState<"notes" | "tester" | "flashcards" | "overview">("notes");
  const [editingMilestoneId, setEditingMilestoneId] = useState<string | null>(null);
  const [editingMilestoneText, setEditingMilestoneText] = useState<string>("");
  const [editingSubtaskNote, setEditingSubtaskNote] = useState<{ goalId: string; stepId: string; text: string } | null>(null);
  const [showNewSubtaskNoteForGoal, setShowNewSubtaskNoteForGoal] = useState<Record<string, boolean>>({});
  const [newSubtaskNoteForGoal, setNewSubtaskNoteForGoal] = useState<Record<string, string>>({});
  const [generatingMilestonesGoalId, setGeneratingMilestonesGoalId] = useState<string | null>(null);
  const [draggedGoalMilestone, setDraggedGoalMilestone] = useState<{ goalId: string; index: number } | null>(null);
  const [dragOverGoalMilestone, setDragOverGoalMilestone] = useState<{ goalId: string; index: number } | null>(null);

  // Goal Hold / Freeze Modal State
  const [pauseModalGoal, setPauseModalGoal] = useState<Goal | null>(null);
  const [pausePreset, setPausePreset] = useState<"1_week" | "2_weeks" | "1_month" | "2_months" | "indefinite" | "custom">("1_week");
  const [pauseReason, setPauseReason] = useState<string>("exam_week");
  const [customPauseUntil, setCustomPauseUntil] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() + 7);
    return d.toISOString().split("T")[0];
  });
  const [clearFutureEvents, setClearFutureEvents] = useState<boolean>(true);

  // Status Filter in Catalog ("all" | "active" | "on_hold")
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "on_hold">("all");

  // AI Recommendation Engine state
  const [showRecommendations, setShowRecommendations] = useState<boolean>(true);

  // In-card transient feedback for shift / schedule actions
  const [shiftFeedback, setShiftFeedback] = useState<Record<string, { message: string; timestamp: number }>>({});

  // Active Timer Tracker for live studying pulse and saved study progress
  const [activeTimerData, setActiveTimerData] = useState<{ 
    goalId?: string; 
    title?: string; 
    isRunning: boolean; 
    timeRemaining: number; 
    totalSec: number;
    isCompleted?: boolean;
  } | null>(null);

  useEffect(() => {
    const checkActiveTimer = () => {
      try {
        const raw = localStorage.getItem("active_focus_timer_v2");
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && (parsed.isRunning || (parsed.timeRemaining < parsed.totalSec && parsed.timeRemaining > 0 && !parsed.isCompleted))) {
            setActiveTimerData(parsed);
            return;
          }
        }
      } catch {}
      setActiveTimerData(null);
    };

    checkActiveTimer();
    const interval = setInterval(checkActiveTimer, 1000);
    window.addEventListener("storage", checkActiveTimer);
    return () => {
      clearInterval(interval);
      window.removeEventListener("storage", checkActiveTimer);
    };
  }, []);

  useEffect(() => {
    if (aiCoachExclusiveGoals && !editingGoalId) {
      setCreationMode("coach");
    }
  }, [aiCoachExclusiveGoals, editingGoalId]);

  // Focus Timer Modal State
  const [timerOpen, setTimerOpen] = useState(false);
  const [timerGoal, setTimerGoal] = useState<Goal | null>(null);

  // Target goal for "Where to start" briefing note popup
  const [briefingTarget, setBriefingTarget] = useState<{
    goal: Goal;
    isStudyAhead: boolean;
  } | null>(null);
  const [editingGoalNoteState, setEditingGoalNoteState] = useState<{ goalId: string; text: string } | null>(null);

  const getPauseReasonLabel = (reason?: string) => {
    switch (reason) {
      case "exam_week": return "📝 Exam Week";
      case "school_term": return "🎒 School Term";
      case "vacation": return "✈️ Vacation / Travel";
      case "project_crunch": return "💼 Project Crunch";
      case "personal": return "🌿 Personal Break";
      default: return reason ? `🏷️ ${reason}` : "⏸️ On Hold";
    }
  };

  const executeStartTimer = (g: Goal, noteOverride?: string, isStudyAhead = false, initialStepId?: string) => {
    // Suppress pre-session alerts for matching today events of this goal
    try {
      const todayStr = new Date().toDateString();
      const existing: string[] = JSON.parse(localStorage.getItem("notified_event_alert_ids") || "[]");
      let changed = false;
      events.forEach(ev => {
        if (!existing.includes(ev.id) && new Date(ev.start).toDateString() === todayStr) {
          if (ev.goalId === g.id || (ev.title && ev.title.toLowerCase().includes(g.name.toLowerCase()))) {
            existing.push(ev.id);
            changed = true;
          }
        }
      });
      if (changed) {
        localStorage.setItem("notified_event_alert_ids", JSON.stringify(existing));
      }
    } catch {}

    const rawSubSteps = g.subSteps;
    const rawSubtasks = g.subtasks;
    let resolvedSubSteps: SessionSubStep[] | undefined = rawSubSteps && rawSubSteps.length > 0
      ? rawSubSteps.map(s => {
          const matchingTask = rawSubtasks?.find(t => t.id === s.id || t.title.toLowerCase() === s.title.toLowerCase());
          return {
            ...s,
            stepType: s.stepType ?? matchingTask?.stepType,
            assignedLinkNoteId: s.assignedLinkNoteId ?? matchingTask?.assignedLinkNoteId,
            assignedLinkUrl: s.assignedLinkUrl ?? matchingTask?.assignedLinkUrl,
            assignedLinkTitle: s.assignedLinkTitle ?? matchingTask?.assignedLinkTitle,
            lastTestScore: s.lastTestScore ?? matchingTask?.lastTestScore,
            carryoverNote: (s.carryoverNote && s.carryoverNote.trim()) ? s.carryoverNote : matchingTask?.carryoverNote,
            carryoverNoteDate: (s.carryoverNote && s.carryoverNote.trim()) ? s.carryoverNoteDate : matchingTask?.carryoverNoteDate
          };
        })
      : undefined;
    if (!resolvedSubSteps && rawSubtasks && rawSubtasks.length > 0) {
      resolvedSubSteps = rawSubtasks.map(s => ({
        id: s.id,
        title: s.title,
        durationMinutes: s.durationMinutes || 15,
        completed: s.completed || false,
        enabled: s.enabled,
        stepType: s.stepType,
        assignedLinkNoteId: s.assignedLinkNoteId,
        assignedLinkUrl: s.assignedLinkUrl,
        assignedLinkTitle: s.assignedLinkTitle,
        lastTestScore: s.lastTestScore,
        carryoverNote: s.carryoverNote,
        carryoverNoteDate: s.carryoverNoteDate
      }));
    }

    triggerFocusTimer({
      title: g.name,
      duration: isStudyAhead ? (g.durationMinutes || 45) : (g.durationMinutes || 60),
      goalId: g.id,
      category: g.category || g.type,
      color: g.color || "#6366f1",
      previousSessionNote: noteOverride,
      subSteps: resolvedSubSteps,
      initialStepId,
      autoStart: true,
      openModal: !isStudyAhead
    });
  };

  const hasStepCarryoverNotes = (g: Goal) => {
    if ((g.subtasks || []).some(s => s.carryoverNote && s.carryoverNote.trim().length > 0)) return true;
    if ((g.subSteps || []).some(s => s.carryoverNote && s.carryoverNote.trim().length > 0)) return true;
    return false;
  };

  const handleStartTimer = (g: Goal) => {
    // If any step has a saved carryover note, show step notes briefing
    if (hasStepCarryoverNotes(g)) {
      setBriefingTarget({ goal: g, isStudyAhead: false });
      return;
    }
    executeStartTimer(g, undefined, false);
  };

  const handleStartStudyAhead = (g: Goal) => {
    // If any step has a saved carryover note, show step notes briefing
    if (hasStepCarryoverNotes(g)) {
      setBriefingTarget({ goal: g, isStudyAhead: true });
      return;
    }
    executeStartTimer(g, undefined, true);
  };

  const handleCompleteTimerSession = (_eventId?: string, goalId?: string, note?: string) => {
    let targetEvtId = _eventId;

    if (!targetEvtId && goalId && events) {
      const todayStr = new Date().toDateString();
      const g = goals.find(item => item.id === goalId);
      const matchingEvt = events.find(e => 
        !e.completed && 
        (e.goalId === goalId || (g && e.title?.toLowerCase().includes(g.name.toLowerCase()))) &&
        new Date(e.start).toDateString() === todayStr
      );
      if (matchingEvt) {
        targetEvtId = matchingEvt.id;
      }
    }

    if (targetEvtId && onEditEvent) {
      onEditEvent(targetEvtId, { completed: true, ...(note ? { completionNote: note } : {}) });
    }

    if (goalId) {
      const g = goals.find(item => item.id === goalId);
      if (g) {
        onEditGoal(g.id, {
          ...(!targetEvtId ? { completedCount: g.completedCount + 1 } : {}),
          ...(note ? { lastSessionNote: note, lastSessionNoteDate: new Date().toISOString() } : {})
        });
      }
    }
  };

  const getPreferredTimeWindowForGoal = (goal: Goal | undefined, fallbackStartHour: number) => {
    if (!goal || !goal.timePreference || goal.timePreference === TimePreference.ANY) {
      return { startHour: fallbackStartHour, endHour: Math.min(22, fallbackStartHour + 4) };
    }
    if (goal.timePreference === TimePreference.EARLY_MORNING) {
      return { startHour: 5, endHour: 8 };
    }
    if (goal.timePreference === TimePreference.MORNING) {
      return { startHour: 8, endHour: 12 };
    }
    if (goal.timePreference === TimePreference.AFTERNOON) {
      return { startHour: 12, endHour: 17 };
    }
    if (goal.timePreference === TimePreference.EVENING) {
      return { startHour: 17, endHour: 22 };
    }
    if (goal.timePreference === TimePreference.NIGHT) {
      return { startHour: 21, endHour: 24 };
    }
    if (goal.timePreference === TimePreference.CUSTOM && goal.customTimeStart) {
      const [h, m] = goal.customTimeStart.split(":").map(Number);
      const startH = (h || 9) + (m || 0) / 60;
      let endH = startH + (goal.durationMinutes || 60) / 60;
      if (goal.customTimeEnd) {
        const [eh, em] = goal.customTimeEnd.split(":").map(Number);
        endH = (eh || startH + 1) + (em || 0) / 60;
      }
      return { startHour: startH, endHour: Math.max(endH, startH + 0.5) };
    }
    return { startHour: fallbackStartHour, endHour: Math.min(22, fallbackStartHour + 4) };
  };

  // Helper to schedule sessions for a goal starting at a specific day offset from today
  const scheduleSessionsForGoal = (goal: Goal, startDayOffset: number) => {
    const targetCount = Math.max(1, Math.min(goal.weeklyTarget || 3, 3));
    const newScheduledEvents: CalendarEvent[] = [];
    const now = new Date();
    const goalNameLower = goal.name.toLowerCase();
    let booked = 0;

    for (let dayOffset = startDayOffset; dayOffset <= startDayOffset + 14; dayOffset++) {
      if (booked >= targetCount) break;

      const targetDay = new Date(now);
      targetDay.setDate(now.getDate() + dayOffset);
      const dayOfWeek = targetDay.getDay();

      let availDay = availability.find(a => a.dayOfWeek === dayOfWeek && a.active);
      if (!availDay) {
        availDay = { dayOfWeek, startTime: "08:00", endTime: "22:00", active: true };
      }

      const targetDayString = targetDay.toDateString();
      const sessionsOnTargetDay = [...events, ...newScheduledEvents].filter(evt => {
        const isThisGoal = evt.goalId === goal.id || (evt.title && evt.title.toLowerCase().includes(goalNameLower));
        return isThisGoal && new Date(evt.start).toDateString() === targetDayString;
      }).length;

      if (sessionsOnTargetDay >= 1) continue;

      let [availStartHour] = availDay.startTime.split(":").map(Number);
      let [availEndHour] = availDay.endTime.split(":").map(Number);

      const fallbackStart = 10;
      const { startHour, endHour } = getPreferredTimeWindowForGoal(goal, fallbackStart);
      const prefStart = Math.max(availStartHour, startHour);
      const prefEnd = Math.min(availEndHour, endHour);

      const blockDurationHours = (goal.durationMinutes || 60) / 60;
      const windowsToTry = [
        { start: prefStart < prefEnd ? prefStart : availStartHour, end: prefStart < prefEnd ? prefEnd : availEndHour },
        { start: Math.max(8, availStartHour), end: Math.min(22, availEndHour) }
      ];

      let slotFound = false;
      for (const win of windowsToTry) {
        if (slotFound) break;
        if (win.start >= win.end) continue;

        for (let hrs = win.start; hrs <= win.end - blockDurationHours; hrs += 0.5) {
          if (booked >= targetCount) break;

          const slotStart = new Date(targetDay);
          slotStart.setHours(Math.floor(hrs), Math.round((hrs % 1) * 60), 0, 0);

          if (dayOffset === 0 && slotStart.getTime() <= now.getTime() + 15 * 60 * 1000) {
            continue;
          }

          const slotEnd = new Date(slotStart.getTime() + (goal.durationMinutes || 60) * 60 * 1000);

          const overlap = [...events, ...newScheduledEvents].some(evt => {
            const evtStart = new Date(evt.start);
            const evtEnd = new Date(evt.end);
            return slotStart < evtEnd && slotEnd > evtStart;
          });

          if (!overlap) {
            newScheduledEvents.push({
              id: `${goal.id}_sch_${Date.now()}_${booked}`,
              title: goal.name,
              type: goal.type === GoalType.WORKOUT ? "workout" :
                    goal.type === GoalType.STUDY ? "study" :
                    goal.type === GoalType.JOB_SEARCH ? "job_search" :
                    goal.type === GoalType.SIDE_PROJECT ? "side_project" :
                    goal.type === GoalType.ROUTINE ? "routine" :
                    "personal",
              start: slotStart.toISOString(),
              end: slotEnd.toISOString(),
              goalId: goal.id,
              completed: false,
              notes: `Scheduled session for ${goal.name}`,
              icon: goal.icon,
              subtasks: goal.subtasks && goal.subtasks.length > 0 ? goal.subtasks : undefined,
              subSteps: goal.subSteps || (goal.subtasks && goal.subtasks.length > 0 ? goal.subtasks.map(s => ({
                id: s.id,
                title: s.title,
                durationMinutes: s.durationMinutes || 15,
                completed: s.completed || false,
                stepType: s.stepType,
                assignedLinkNoteId: s.assignedLinkNoteId,
                assignedLinkUrl: s.assignedLinkUrl,
                assignedLinkTitle: s.assignedLinkTitle,
                lastTestScore: s.lastTestScore,
                carryoverNote: s.carryoverNote,
                carryoverNoteDate: s.carryoverNoteDate
              })) : undefined)
            });
            booked++;
            slotFound = true;
            break;
          }
        }
      }
    }

    if (newScheduledEvents.length > 0) {
      onBulkAddEvents(newScheduledEvents);
      const startText = startDayOffset === 1 ? "tomorrow" : "next week";
      const firstTargetDate = new Date(newScheduledEvents[0].start);
      onAddNotification(
        "📅 Goal Scheduled",
        `Scheduled ${newScheduledEvents.length} session(s) for "${goal.name}" starting ${startText}!`,
        "success",
        {
          label: "View in Calendar",
          onClick: () => {
            onNavigateToCalendar?.(firstTargetDate);
          }
        }
      );
      setShiftFeedback(prev => ({
        ...prev,
        [goal.id]: { message: `Scheduled ${newScheduledEvents.length} session(s) starting ${startText}!`, timestamp: Date.now() }
      }));
    } else {
      onAddNotification(
        "Schedule Notice",
        `Could not find an open slot for "${goal.name}". Check your availability settings or clear conflicts.`,
        "warning"
      );
    }
  };

  // Helper to format the next upcoming session info for a goal card
  const getNextSessionForGoal = (goal: Goal) => {
    const goalNameLower = goal.name.toLowerCase();
    const uncompleted = events.filter(e => 
      !e.completed && (e.goalId === goal.id || (e.title && e.title.toLowerCase().includes(goalNameLower)))
    );
    if (uncompleted.length === 0) return null;

    uncompleted.sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime());
    
    const now = new Date();
    // Prioritize upcoming events ending after now
    const nextEvt = uncompleted.find(e => new Date(e.end).getTime() >= now.getTime()) || uncompleted[0];
    const startDate = new Date(nextEvt.start);

    const isToday = startDate.toDateString() === now.toDateString();
    const tomorrow = new Date(now);
    tomorrow.setDate(now.getDate() + 1);
    const isTomorrow = startDate.toDateString() === tomorrow.toDateString();

    const timeStr = startDate.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    let dayStr = startDate.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
    if (isToday) dayStr = "Today";
    else if (isTomorrow) dayStr = "Tomorrow";

    return {
      formatted: `${dayStr}, ${timeStr}`,
      totalPending: uncompleted.length,
      isPast: startDate.getTime() < now.getTime(),
      date: startDate,
      upcomingList: uncompleted.slice(0, 3),
      event: nextEvt
    };
  };

  // Helper to format the most recent completed session info for a goal card
  const getLastCompletedSessionForGoal = (goal: Goal) => {
    const goalNameLower = goal.name.toLowerCase();
    const completed = events.filter(e => 
      e.completed && (e.goalId === goal.id || (e.title && e.title.toLowerCase().includes(goalNameLower)))
    );
    if (completed.length === 0) return null;

    completed.sort((a, b) => new Date(b.end).getTime() - new Date(a.end).getTime());
    const lastEvt = completed[0];
    const startDate = new Date(lastEvt.start);
    const now = new Date();
    const isToday = startDate.toDateString() === now.toDateString();
    const timeStr = startDate.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    const dayStr = isToday ? "Today" : startDate.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });

    return {
      formatted: `${dayStr} at ${timeStr}`,
      date: startDate,
      event: lastEvt,
      totalCompleted: completed.length
    };
  };

  const handleGenerateGoalMilestones = async (goal: Goal) => {
    setGeneratingMilestonesGoalId(goal.id);
    try {
      const res = await fetch("/api/coach/suggest-substeps", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          goalName: goal.name,
          goalType: goal.type,
          category: goal.category || "Study",
          durationMinutes: goal.durationMinutes || 45,
          difficulty: "intermediate",
          focusStyle: "balanced"
        })
      });

      if (res.ok) {
        const data = await res.json();
        if (data.subSteps && Array.isArray(data.subSteps) && data.subSteps.length > 0) {
          const generated: SubTask[] = data.subSteps.map((s: any, idx: number) => ({
            id: s.id || `milestone_${Date.now()}_${idx}`,
            title: s.title || `Milestone ${idx + 1}`,
            durationMinutes: Number(s.durationMinutes) || 15,
            completed: false
          }));
          handleUpdateGoalSubtasksSynced(goal.id, generated);
          return;
        }
      }

      // Fallback 3-step default milestones
      const total = goal.durationMinutes || 45;
      const s1 = Math.max(5, Math.round(total * 0.25));
      const s2 = Math.max(10, Math.round(total * 0.55));
      const s3 = Math.max(5, total - (s1 + s2));
      const fallbackSteps: SubTask[] = [
        { id: `milestone_${Date.now()}_1`, title: "Foundations & Notes Review", durationMinutes: s1, completed: false },
        { id: `milestone_${Date.now()}_2`, title: "Deep Practice & Exercises", durationMinutes: s2, completed: false },
        { id: `milestone_${Date.now()}_3`, title: "Knowledge Check & Wrap-up", durationMinutes: s3, completed: false }
      ];
      handleUpdateGoalSubtasksSynced(goal.id, fallbackSteps);
    } catch (err) {
      console.error("Failed to generate milestones:", err);
    } finally {
      setGeneratingMilestonesGoalId(null);
    }
  };

  const handleMoveMilestone = (goal: Goal, milestoneId: string, direction: "up" | "down") => {
    const list = [...(goal.subtasks || [])];
    const idx = list.findIndex(s => s.id === milestoneId);
    if (idx === -1) return;
    if (direction === "up" && idx === 0) return;
    if (direction === "down" && idx === list.length - 1) return;
    const targetIdx = direction === "up" ? idx - 1 : idx + 1;
    const reordered = reorderSteps(list, idx, targetIdx);
    onEditGoal(goal.id, { subtasks: reordered, subSteps: reordered.map(subTaskToSessionSubStep) });
  };

  const handleReorderGoalMilestones = (goal: Goal, fromIdx: number, toIdx: number) => {
    const list = [...(goal.subtasks || [])];
    if (fromIdx === toIdx || fromIdx < 0 || toIdx < 0 || fromIdx >= list.length || toIdx >= list.length) return;
    const reordered = reorderSteps(list, fromIdx, toIdx);
    onEditGoal(goal.id, { subtasks: reordered, subSteps: reordered.map(subTaskToSessionSubStep) });
  };

  const handleUpdateGoalSubtasksSynced = (goalId: string, updatedSubtasks: SubTask[]) => {
    const mappedSubSteps: SessionSubStep[] = updatedSubtasks.map(subTaskToSessionSubStep);
    onEditGoal(goalId, { subtasks: updatedSubtasks, subSteps: mappedSubSteps });
  };

  const handleToggleStepEnabled = (goal: Goal, stepId: string) => {
    const baseTasks: SubTask[] = goal.subtasks && goal.subtasks.length > 0
      ? goal.subtasks
      : (goal.subSteps || []).map(sessionSubStepToSubTask);
    const updated = baseTasks.map(s =>
      s.id === stepId ? { ...s, enabled: !isStepActive(s) } : s
    );
    handleUpdateGoalSubtasksSynced(goal.id, updated);
  };

  const handleToggleKnowledgeTesterStep = (goal: Goal) => {
    const baseTasks: SubTask[] = goal.subtasks && goal.subtasks.length > 0
      ? goal.subtasks
      : (goal.subSteps || []).map(sessionSubStepToSubTask);
    const testerIndex = baseTasks.findIndex(s => isKnowledgeTesterStep(s));
    if (testerIndex !== -1) {
      const currentlyActive = isStepActive(baseTasks[testerIndex]);
      const updated = baseTasks.map((s, idx) =>
        idx === testerIndex
          ? { ...s, stepType: "self_test" as GoalStepType, enabled: !currentlyActive }
          : s
      );
      handleUpdateGoalSubtasksSynced(goal.id, updated);
      return;
    }
    const testDur = Math.min(15, Math.max(5, Math.round((goal.durationMinutes || 60) * 0.2)));
    const testerStep: SubTask = {
      id: `sub_tester_${Date.now()}`,
      title: "Knowledge Tester",
      durationMinutes: testDur,
      completed: false,
      enabled: true,
      stepType: "self_test"
    };
    handleUpdateGoalSubtasksSynced(goal.id, [...baseTasks, testerStep]);
  };

  const handleSaveGoalStepCarryoverNote = (goal: Goal, stepId: string, stepTitle: string, noteText: string) => {
    const trimmed = noteText.trim();
    const nowIso = new Date().toISOString();
    const normTitle = stepTitle.trim().toLowerCase();
    const matches = (s: { id: string; title: string }) =>
      s.id === stepId || (normTitle.length > 0 && s.title.trim().toLowerCase() === normTitle);

    const updatedSubtasks: SubTask[] = (goal.subtasks || []).map(s =>
      matches(s)
        ? { ...s, carryoverNote: trimmed || undefined, carryoverNoteDate: trimmed ? nowIso : undefined }
        : s
    );
    const updatedSubSteps: SessionSubStep[] = (goal.subSteps && goal.subSteps.length > 0 ? goal.subSteps : updatedSubtasks.map(s => ({
      id: s.id,
      title: s.title,
      durationMinutes: s.durationMinutes || 15,
      completed: s.completed || false,
      stepType: s.stepType,
      assignedLinkNoteId: s.assignedLinkNoteId,
      assignedLinkUrl: s.assignedLinkUrl,
      assignedLinkTitle: s.assignedLinkTitle,
      lastTestScore: s.lastTestScore,
      carryoverNote: s.carryoverNote,
      carryoverNoteDate: s.carryoverNoteDate
    }))).map(s =>
      matches(s)
        ? { ...s, carryoverNote: trimmed || undefined, carryoverNoteDate: trimmed ? nowIso : undefined }
        : s
    );

    onEditGoal(goal.id, {
      ...(goal.subtasks ? { subtasks: updatedSubtasks } : {}),
      subSteps: updatedSubSteps
    });
  };

  // Delay Goal Agenda: Shifts all uncompleted sessions associated with this goal forward by delayDays
  const handleDelayGoalAgenda = (goal: Goal, delayDays: number) => {
    const goalNameLower = goal.name.toLowerCase();

    // Find uncompleted events belonging to this goal
    const goalEvents = events.filter(e => {
      if (e.completed) return false;
      if (e.goalId === goal.id) return true;
      if (e.title && e.title.toLowerCase().includes(goalNameLower)) return true;
      return false;
    });

    // If no sessions are scheduled on calendar, schedule them starting tomorrow (+1d) or next week (+1w)
    if (goalEvents.length === 0) {
      scheduleSessionsForGoal(goal, delayDays);
      return;
    }

    const sortedEvents = [...goalEvents].sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime());
    const now = new Date();
    const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    // Minimum target date must be in the future: today + delayDays
    const minTargetDate = new Date(todayMidnight);
    minTargetDate.setDate(todayMidnight.getDate() + delayDays);

    let updatedCount = 0;
    const occupiedByDay: Record<string, { start: Date; end: Date }[]> = {};
    const updates: { id: string; fields: Partial<Omit<CalendarEvent, "id">> }[] = [];

    // Filter out the events being moved when checking occupied slots to avoid self-collision
    const movingIds = new Set(sortedEvents.map(e => e.id));

    sortedEvents.forEach((evt, idx) => {
      const oldStart = new Date(evt.start);
      const oldEnd = new Date(evt.end);
      const duration = oldEnd.getTime() - oldStart.getTime() > 0 
        ? oldEnd.getTime() - oldStart.getTime() 
        : (goal.durationMinutes || 60) * 60 * 1000;

      let targetDate: Date;
      if (oldStart.getTime() < todayMidnight.getTime()) {
        // Event was in the past (overdue). Move it to the future starting at minTargetDate!
        targetDate = new Date(minTargetDate);
        targetDate.setDate(minTargetDate.getDate() + idx);
      } else {
        // Event was today or in future: shift forward by delayDays
        targetDate = new Date(oldStart.getFullYear(), oldStart.getMonth(), oldStart.getDate() + delayDays);
        if (targetDate.getTime() < minTargetDate.getTime()) {
          targetDate = new Date(minTargetDate);
        }
      }

      const dayKey = targetDate.toDateString();
      if (!occupiedByDay[dayKey]) {
        occupiedByDay[dayKey] = events
          .filter(e => !movingIds.has(e.id) && new Date(e.start).toDateString() === dayKey)
          .map(e => ({ start: new Date(e.start), end: new Date(e.end) }));
      }

      // 1. First priority: Try exact same time of day on the shifted date!
      const testSameS = new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate());
      testSameS.setHours(oldStart.getHours(), oldStart.getMinutes(), 0, 0);
      const testSameE = new Date(testSameS.getTime() + duration);

      let slotFound = false;
      let candStart = testSameS;
      let candEnd = testSameE;

      const hasSameOverlap = occupiedByDay[dayKey].some(occ => testSameS < occ.end && testSameE > occ.start);
      if (!hasSameOverlap) {
        slotFound = true;
      }

      // 2. If same time has a conflict, look for preferred window or open slots
      if (!slotFound) {
        const fallbackStartHour = oldStart.getHours() + oldStart.getMinutes() / 60;
        const { startHour, endHour } = getPreferredTimeWindowForGoal(goal, fallbackStartHour);

        const windowsToTry = [
          { startH: startHour, endH: endHour },
          { startH: 8, endH: 22 }
        ];

        for (const win of windowsToTry) {
          if (slotFound) break;
          const durHours = duration / (3600 * 1000);
          const maxStartH = Math.max(win.startH, win.endH - durHours);
          for (let h = win.startH; h <= maxStartH + 0.01; h += 0.5) {
            const testS = new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate());
            testS.setHours(Math.floor(h), Math.round((h % 1) * 60), 0, 0);
            const testE = new Date(testS.getTime() + duration);

            const overlap = occupiedByDay[dayKey].some(occ => testS < occ.end && testE > occ.start);
            if (!overlap) {
              candStart = testS;
              candEnd = testE;
              slotFound = true;
              break;
            }
          }
        }

        if (!slotFound) {
          candStart = new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate());
          candStart.setHours(Math.floor(startHour), Math.round((startHour % 1) * 60), 0, 0);
          candEnd = new Date(candStart.getTime() + duration);
        }
      }

      occupiedByDay[dayKey].push({ start: candStart, end: candEnd });

      const cleanNotes = evt.notes ? evt.notes.replace(/\s*\(Agenda (Delayed|Shifted)[^)]*\)/g, "") : "";
      updates.push({
        id: evt.id,
        fields: {
          start: candStart.toISOString(),
          end: candEnd.toISOString(),
          notes: `${cleanNotes} (Shifted +${delayDays === 7 ? "1w" : "1d"})`.trim()
        }
      });
      updatedCount++;
    });

    if (onBulkEditEvents) {
      onBulkEditEvents(updates);
    } else if (onEditEvent) {
      updates.forEach(u => onEditEvent(u.id, u.fields));
    }

    const firstShiftedDate = updates.length > 0 && updates[0].fields?.start ? new Date(updates[0].fields.start) : undefined;
    const dayLabel = delayDays === 7 ? "1 week" : `${delayDays} day(s)`;
    onAddNotification(
      "⏩ Goal Agenda Shifted",
      `Shifted ${updatedCount} session(s) for "${goal.name}" forward by ${dayLabel}!`,
      "sync",
      {
        label: "View in Calendar",
        onClick: () => {
          onNavigateToCalendar?.(firstShiftedDate);
        }
      }
    );

    setShiftFeedback(prev => ({
      ...prev,
      [goal.id]: { message: `Shifted +${delayDays === 7 ? "1w" : "1d"} (${updatedCount} session${updatedCount > 1 ? "s" : ""})`, timestamp: Date.now() }
    }));
  };
  const [name, setName] = useState("");
  const [type, setType] = useState<GoalType>(GoalType.WORKOUT);
  const [category, setCategory] = useState("");
  const [weeklyTarget, setWeeklyTarget] = useState(3);
  const [isCustomTarget, setIsCustomTarget] = useState(false);
  const [customTargetVal, setCustomTargetVal] = useState("10");
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [timePreference, setTimePreference] = useState<TimePreference>(TimePreference.ANY);
  const [customTimeStart, setCustomTimeStart] = useState("14:00");
  const [customTimeEnd, setCustomTimeEnd] = useState("16:00");
  const [isCustomDuration, setIsCustomDuration] = useState(false);
  const [customDurationVal, setCustomDurationVal] = useState("25");
  const [color, setColor] = useState("#f43f5e");
  const [icon, setIcon] = useState("target");
  const [priority, setPriority] = useState<GoalPriority>("normal");
  const [energyLevel, setEnergyLevel] = useState<EnergyLevel>("moderate");
  const [resourceLink, setResourceLink] = useState("");
  const [resourceLabel, setResourceLabel] = useState("");
  const [targetTotalHours, setTargetTotalHours] = useState<number>(40);
  const [targetCompletionDate, setTargetCompletionDate] = useState("");
  const [targetExamDate, setTargetExamDate] = useState("");
  const [targetExamTitle, setTargetExamTitle] = useState("");
  const [chapters, setChapters] = useState<{ id: string; title: string; completed: boolean }[]>([]);
  const [newChapterInput, setNewChapterInput] = useState("");
  const [enableKnowledgeHub, setEnableKnowledgeHub] = useState<boolean>(true);

  // Default Session Phases & Routine for this Goal (Reorderable)
  const [formPhases, setFormPhases] = useState<SessionSubStep[]>([
    { id: "phase_rev", title: "15m Concept Review & Carryover Notes", durationMinutes: 15, completed: false },
    { id: "phase_core", title: "Core Focus & Practice", durationMinutes: 45, completed: false }
  ]);
  const [newPhaseTitle, setNewPhaseTitle] = useState("");
  const [newPhaseDuration, setNewPhaseDuration] = useState<number>(15);
  const [newPhaseType, setNewPhaseType] = useState<GoalStepType>("study");
  const [newPhaseAssignedLinkId, setNewPhaseAssignedLinkId] = useState("");
  const [newPhaseAssignedLinkUrl, setNewPhaseAssignedLinkUrl] = useState("");
  const [newPhaseAssignedLinkTitle, setNewPhaseAssignedLinkTitle] = useState("");
  const [newPhaseCarryoverNote, setNewPhaseCarryoverNote] = useState("");
  const [showNewPhaseNoteInput, setShowNewPhaseNoteInput] = useState(false);
  const [expandedFormPhaseNoteIdx, setExpandedFormPhaseNoteIdx] = useState<number | null>(null);
  const [newSubtaskIsSelfTestForGoal, setNewSubtaskIsSelfTestForGoal] = useState<Record<string, boolean>>({});
  const [newSubtaskLinkForGoal, setNewSubtaskLinkForGoal] = useState<Record<string, string>>({});
  const [draggedFormPhaseIdx, setDraggedFormPhaseIdx] = useState<number | null>(null);
  const [dragOverFormPhaseIdx, setDragOverFormPhaseIdx] = useState<number | null>(null);

  const editingGoalObj = editingGoalId ? goals.find(g => g.id === editingGoalId) : undefined;
  const availableFormLinks = [
    ...(editingGoalObj?.knowledgeHub?.notes?.filter(n => n.category === "url" && n.url) || []).map(n => ({
      id: n.id,
      title: n.title,
      url: n.url!,
      requiresLogin: Boolean(n.requiresLogin)
    })),
    ...(resourceLink.trim()
      ? [{
          id: "goal_portal",
          title: resourceLabel.trim() || "Course Portal",
          url: resourceLink.trim(),
          requiresLogin: true
        }]
      : [])
  ];

  const totalPhasesDuration = formPhases.reduce(
    (acc, p) => acc + (isStepActive(p) ? (Number(p.durationMinutes) || 0) : 0),
    0
  );

  const handleMovePhase = (index: number, direction: "up" | "down") => {
    const targetIndex = direction === "up" ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= formPhases.length) return;
    setFormPhases(prev => reorderSteps(prev, index, targetIndex));
  };

  const handleReorderFormPhases = (fromIndex: number, toIndex: number) => {
    setFormPhases(prev => reorderSteps(prev, fromIndex, toIndex));
  };

  const handleUpdatePhase = (index: number, updates: Partial<SessionSubStep>) => {
    setFormPhases(prev => prev.map((p, i) => i === index ? { ...p, ...updates } : p));
  };

  const handleDeletePhase = (index: number) => {
    setFormPhases(prev => prev.filter((_, i) => i !== index));
  };

  const handleAddPhase = (
    title?: string,
    duration?: number,
    explicitType?: GoalStepType,
    explicitLink?: { id?: string; url?: string; title?: string }
  ) => {
    const stepTypeToUse = explicitType || newPhaseType;
    const phaseTitle = (title || newPhaseTitle || (stepTypeToUse === "self_test" ? "Self Test & Link Review" : "")).trim();
    if (!phaseTitle) return;
    const phaseDur = duration !== undefined ? duration : (Number(newPhaseDuration) || 15);
    const trimmedNote = newPhaseCarryoverNote.trim();
    const matchedSavedLink = explicitLink?.id
      ? availableFormLinks.find(l => l.id === explicitLink.id)
      : newPhaseAssignedLinkId
      ? availableFormLinks.find(l => l.id === newPhaseAssignedLinkId)
      : undefined;
    const resolvedLinkUrl = explicitLink?.url || matchedSavedLink?.url || (stepTypeToUse === "self_test" ? newPhaseAssignedLinkUrl.trim() : "");
    const resolvedLinkTitle = explicitLink?.title || matchedSavedLink?.title || (stepTypeToUse === "self_test" ? newPhaseAssignedLinkTitle.trim() : "");
    const resolvedLinkId = matchedSavedLink?.id || explicitLink?.id;

    const newPhase: SessionSubStep = {
      id: `phase_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      title: phaseTitle,
      durationMinutes: Math.max(1, phaseDur),
      completed: false,
      enabled: true,
      stepType: stepTypeToUse,
      ...(stepTypeToUse === "self_test" && resolvedLinkId ? { assignedLinkNoteId: resolvedLinkId } : {}),
      ...(stepTypeToUse === "self_test" && resolvedLinkUrl ? { assignedLinkUrl: resolvedLinkUrl } : {}),
      ...(stepTypeToUse === "self_test" && resolvedLinkTitle ? { assignedLinkTitle: resolvedLinkTitle } : {}),
      ...(trimmedNote ? { carryoverNote: trimmedNote, carryoverNoteDate: new Date().toISOString() } : {})
    };
    setFormPhases(prev => [...prev, newPhase]);
    setNewPhaseTitle("");
    setNewPhaseType("study");
    setNewPhaseAssignedLinkId("");
    setNewPhaseAssignedLinkUrl("");
    setNewPhaseAssignedLinkTitle("");
    setNewPhaseCarryoverNote("");
    setShowNewPhaseNoteInput(false);
  };

  const handleQuickAddSelfTestPhase = () => {
    const defaultLink = availableFormLinks.find(l => l.requiresLogin) || availableFormLinks[0];
    const testDur = Math.min(15, Math.max(5, Math.round((durationMinutes || 60) * 0.2)));
    handleAddPhase(
      `Knowledge Tester (${testDur}m): Material Quiz & Link Review`,
      testDur,
      "self_test",
      defaultLink ? { id: defaultLink.id, url: defaultLink.url, title: defaultLink.title } : undefined
    );
  };

  const handleApplyPhasePreset = (presetType: "review_focus" | "pomodoro" | "spaced_recall" | "lab_practice") => {
    const total = durationMinutes || 60;
    let newSteps: SessionSubStep[] = [];
    if (presetType === "review_focus") {
      const revMins = Math.min(15, Math.max(5, Math.floor(total * 0.25)));
      const recapMins = Math.min(10, Math.max(5, Math.floor(total * 0.15)));
      const coreMins = Math.max(10, total - revMins - recapMins);
      newSteps = [
        { id: `phase_rev_${Date.now()}`, title: "15m Concept Review & Carryover Notes", durationMinutes: revMins, completed: false, stepType: "review" },
        { id: `phase_core_${Date.now()}`, title: "Core Focus & Hands-on Deep Work", durationMinutes: coreMins, completed: false, stepType: "study" },
        { id: `phase_recap_${Date.now()}`, title: "Recap, Flashcards & Key Takeaways", durationMinutes: recapMins, completed: false, stepType: "review" }
      ];
    } else if (presetType === "pomodoro") {
      newSteps = [
        { id: `phase_pomo1_${Date.now()}`, title: "Sprint 1: Deep Immersion", durationMinutes: 25, completed: false },
        { id: `phase_break1_${Date.now()}`, title: "Cognitive Breath & Quick Break", durationMinutes: 5, completed: false },
        { id: `phase_pomo2_${Date.now()}`, title: "Sprint 2: Application & Problem Solving", durationMinutes: 25, completed: false },
        { id: `phase_review_${Date.now()}`, title: "Synthesis & Wrap-up", durationMinutes: Math.max(5, total - 55), completed: false, stepType: "review" }
      ];
    } else if (presetType === "spaced_recall") {
      const recallMins = Math.min(10, Math.floor(total * 0.2));
      const recapMins = Math.min(10, Math.floor(total * 0.2));
      const mainMins = Math.max(15, total - recallMins - recapMins);
      newSteps = [
        { id: `phase_recall_${Date.now()}`, title: "Active Recall: Quiz & Previous Mistakes", durationMinutes: recallMins, completed: false, stepType: "review" },
        { id: `phase_deep_${Date.now()}`, title: "Deep Practice & New Material", durationMinutes: mainMins, completed: false, stepType: "study" },
        { id: `phase_synth_${Date.now()}`, title: "Knowledge Tester: Material MCQs & Link Review", durationMinutes: recapMins, completed: false, enabled: true, stepType: "self_test" }
      ];
    } else if (presetType === "lab_practice") {
      newSteps = [
        { id: `phase_setup_${Date.now()}`, title: "Lab Setup & Environment Check", durationMinutes: 10, completed: false },
        { id: `phase_lab_${Date.now()}`, title: "Hands-on Lab Exercises & Scenarios", durationMinutes: Math.max(20, total - 25), completed: false },
        { id: `phase_docs_${Date.now()}`, title: "Documentation & Findings Recap", durationMinutes: 15, completed: false }
      ];
    }
    setFormPhases(newSteps);
  };

  const handleAddRemainderPhase = () => {
    const currentTotal = formPhases.reduce((acc, p) => acc + (isStepActive(p) ? (Number(p.durationMinutes) || 0) : 0), 0);
    const remainder = durationMinutes - currentTotal;
    if (remainder > 0) {
      handleAddPhase(name ? `${name} Core Practice` : "Core Deep Work", remainder);
    }
  };

  const handleScalePhasesToDuration = () => {
    const activePhases = formPhases.filter(p => isStepActive(p));
    const currentTotal = activePhases.reduce((acc, p) => acc + (Number(p.durationMinutes) || 0), 0);
    if (currentTotal <= 0 || activePhases.length === 0) return;
    const target = durationMinutes || 60;
    let remaining = target;
    let activeSeen = 0;
    const scaled = formPhases.map((p) => {
      if (!isStepActive(p)) return p;
      activeSeen += 1;
      if (activeSeen === activePhases.length) {
        return { ...p, durationMinutes: Math.max(1, remaining) };
      }
      const ratio = (Number(p.durationMinutes) || 1) / currentTotal;
      const dur = Math.max(1, Math.round(target * ratio));
      remaining -= dur;
      return { ...p, durationMinutes: dur };
    });
    setFormPhases(scaled);
  };

  // Catalog filter and sort state
  const [priorityFilter, setPriorityFilter] = useState<"all" | GoalPriority>("all");
  const [sortByPriority, setSortByPriority] = useState<boolean>(true);
  const [showConsistencyHeatmap, setShowConsistencyHeatmap] = useState<boolean>(false);

  const handleApplyPresetTemplate = (preset: typeof PRESET_TEMPLATES[number]) => {
    if (aiCoachExclusiveGoals) {
      setEditingGoalId(null);
      setCreationMode("coach");
      setShowAddGoal(true);
      onAddNotification(
        "Manual Presets Locked",
        "AI Coach Exclusive Mode is ON in Settings. Pitch this goal to the AI Coach to approve and schedule it.",
        "warning"
      );
      setTimeout(() => {
        document.getElementById("add_goal_form_anchor")?.scrollIntoView({ behavior: "smooth" });
      }, 100);
      return;
    }
    setFormError(null);
    setName(preset.name);
    setType(preset.type);
    setCategory(preset.category);
    setWeeklyTarget(preset.weeklyTarget);
    setIsCustomTarget(false);
    setDurationMinutes(preset.durationMinutes);
    setIsCustomDuration(false);
    setCustomDurationVal("25");
    setTimePreference(preset.timePreference);
    setCustomTimeStart("14:00");
    setCustomTimeEnd("16:00");
    setColor(preset.color);
    setPriority(preset.priority || "normal");
    setEnergyLevel(preset.energyLevel || "moderate");
    setIcon(preset.type === GoalType.WORKOUT ? "dumbbell" : preset.type === GoalType.STUDY ? "book" : preset.type === GoalType.JOB_SEARCH ? "briefcase" : preset.type === GoalType.SIDE_PROJECT ? "laptop" : preset.type === GoalType.ROUTINE ? "coffee" : "smile");

    const presetDur = preset.durationMinutes || 60;
    const revMins = Math.min(15, Math.max(5, Math.floor(presetDur * 0.25)));
    const coreMins = Math.max(10, presetDur - revMins);
    setFormPhases([
      { id: `phase_rev_${Date.now()}`, title: "15m Concept Review & Carryover Notes", durationMinutes: revMins, completed: false },
      { id: `phase_core_${Date.now()}`, title: `${preset.name} Core Practice`, durationMinutes: coreMins, completed: false }
    ]);

    setEditingGoalId(null);
    setShowAddGoal(true);
    
    // Smooth scroll down to the form anchor
    setTimeout(() => {
      document.getElementById("add_goal_form_anchor")?.scrollIntoView({ behavior: "smooth" });
      document.getElementById("goal_name_input")?.focus();
    }, 100);
  };

  const handleGenerateSyllabusChapters = () => {
    const query = `${name} ${targetExamTitle} ${category}`.toLowerCase();
    let generatedTitles: string[] = [];

    if (query.includes("security") || query.includes("cyber") || query.includes("comptia") || query.includes("cissp") || query.includes("ceh")) {
      generatedTitles = [
        "1. Threats, Attacks & Vulnerability Surface Analysis",
        "2. Security Architecture, Zero Trust & Cryptography",
        "3. Implementation: Identity, Access & Endpoint Controls",
        "4. Operations, Incident Response & Digital Forensics",
        "5. Governance, Risk Management & Compliance Drills"
      ];
    } else if (query.includes("python") || query.includes("javascript") || query.includes("react") || query.includes("code") || query.includes("develop") || query.includes("programm") || query.includes("software")) {
      generatedTitles = [
        "1. Syntax, Data Types & Control Structures",
        "2. Modular Architecture, Functions & Standard Libraries",
        "3. Object-Oriented Design & Data Structures",
        "4. Asynchronous Patterns, APIs & Error Handling",
        "5. Full Project Implementation & Automated Testing"
      ];
    } else if (query.includes("aws") || query.includes("cloud") || query.includes("azure") || query.includes("gcp") || query.includes("devops")) {
      generatedTitles = [
        "1. Cloud Core Fundamentals & Global Infrastructure",
        "2. Identity & Access Management (IAM) & Security Models",
        "3. Compute Services & Serverless Architecture",
        "4. Virtual Networking, VPC Peering & DNS Routing",
        "5. Storage, High Availability & Practice Mock Exams"
      ];
    } else if (query.includes("math") || query.includes("calculus") || query.includes("algebra") || query.includes("physic") || query.includes("chemist")) {
      generatedTitles = [
        "1. Foundational Axioms, Definitions & Formulas",
        "2. Core Theorems & Standard Problem Sets",
        "3. Advanced Methods & Complex Application Scenarios",
        "4. Timed Problem-Solving & Error Analysis Drills",
        "5. Comprehensive Final Review & Mock Exam"
      ];
    } else if (query.includes("run") || query.includes("marathon") || query.includes("workout") || query.includes("gym") || query.includes("fitness")) {
      generatedTitles = [
        "1. Base Aerobic Capacity & Form Diagnostics",
        "2. Progressive Overload & Volume Building Phase",
        "3. Threshold Tempo & High-Intensity Intervals",
        "4. Tapering, Mobility & Active Recovery",
        "5. Race Day / Peak Performance Benchmarking"
      ];
    } else if (query.includes("spanish") || query.includes("french") || query.includes("german") || query.includes("language") || query.includes("japan")) {
      generatedTitles = [
        "1. Phonetics, Common Vocabulary & Everyday Phrases",
        "2. Essential Grammar & Present/Past Conjugations",
        "3. Conversational Dialogue & Listening Comprehension",
        "4. Reading Articles & Intermediate Sentence Construction",
        "5. Fluency Drills, Speech Practice & Idiomatic Mastery"
      ];
    } else {
      const subject = name.trim() || targetExamTitle.trim() || "Course";
      generatedTitles = [
        `1. Introduction & Foundational Concepts of ${subject}`,
        `2. Core Principles, Methodologies & Tooling`,
        `3. Intermediate Applications & Guided Case Studies`,
        `4. Hands-on Exercises & Problem-Solving Drills`,
        `5. Advanced Synthesis, Final Review & Assessment`
      ];
    }

    const newModules = generatedTitles.map((t, idx) => ({
      id: `ch_${Date.now()}_${idx}_${Math.random().toString(36).substring(2, 5)}`,
      title: t,
      completed: false
    }));
    setChapters(newModules);
  };

  const handleCustomizeRecommendation = (rec: Partial<Goal>) => {
    if (aiCoachExclusiveGoals) {
      setEditingGoalId(null);
      setCreationMode("coach");
      setShowAddGoal(true);
      onAddNotification(
        "Manual Form Locked",
        "AI Coach Exclusive Mode is active. Discuss new goals with the AI Coach or unlock Manual Form in Settings.",
        "warning"
      );
      return;
    }
    setFormError(null);
    setName(rec.name || "");
    setType(rec.type || GoalType.STUDY);
    setCategory(rec.category || "");
    setWeeklyTarget(rec.weeklyTarget || 3);
    setIsCustomTarget(false);
    setDurationMinutes(rec.durationMinutes || 45);
    setIsCustomDuration(false);
    setTimePreference(rec.timePreference || TimePreference.MORNING);
    setColor(rec.color || "#6366f1");
    setPriority(rec.priority || "normal");
    setEnergyLevel(rec.energyLevel || "deep_focus");
    setIcon(rec.icon || (rec.type === GoalType.STUDY ? "book" : "target"));
    setEditingGoalId(null);
    setShowAddGoal(true);

    setTimeout(() => {
      document.getElementById("add_goal_form_anchor")?.scrollIntoView({ behavior: "smooth" });
      document.getElementById("goal_name_input")?.focus();
    }, 100);
  };

  // State to manage availability input edits
  const [editAvailability, setEditAvailability] = useState<AvailabilityWindow[]>([...availability]);
  const [isEditingAvail, setIsEditingAvail] = useState(false);

  // Quick preset colors
  const presetColors = [
    "#f43f5e", // Rose / Crimson
    "#ef4444", // Red / Coral
    "#f97316", // Orange
    "#f59e0b", // Amber / Gold
    "#eab308", // Yellow
    "#84cc16", // Lime
    "#10b981", // Emerald / Mint
    "#14b8a6", // Teal
    "#06b6d4", // Cyan / Sky
    "#3b82f6", // Blue / Sapphire
    "#6366f1", // Indigo
    "#8b5cf6", // Purple / Violet
    "#d946ef", // Fuchsia / Magenta
    "#ec4899", // Pink
    "#64748b"  // Slate / Steel
  ];

  const handleSubmitGoalForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingGoalId && aiCoachExclusiveGoals) {
      setFormError("Manual goal creation is locked while AI Coach Mode is ON in Settings.");
      setCreationMode("coach");
      return;
    }
    if (!name.trim()) {
      setFormError("Goal name is required. Please type a name for your goal.");
      document.getElementById("goal_name_input")?.focus();
      return;
    }
    setFormError(null);

    const customStartVal = timePreference === TimePreference.CUSTOM ? customTimeStart : undefined;
    const customEndVal = timePreference === TimePreference.CUSTOM ? customTimeEnd : undefined;

    const finalSubSteps = formPhases.length > 0 ? formPhases : undefined;
    const finalSubtasks = formPhases.length > 0 ? formPhases.map(p => ({
      ...sessionSubStepToSubTask(p),
      completed: false
    })) : undefined;

    if (editingGoalId) {
      const existingGoal = goals.find((item) => item.id === editingGoalId);
      const nextDynamicStrategy =
        schedulingMode === "dynamic"
          ? existingGoal?.dynamicTimingStrategy ||
            buildDefaultDynamicTimingFromFlow(
              analyzeUserStudyFlow({
                events,
                goals,
                availability,
                energyProfile,
                burnoutLimits
              })
            )
          : undefined;
      onEditGoal(editingGoalId, {
        name,
        type,
        category: category.trim() || (
          type === GoalType.WORKOUT ? "Fitness" : 
          type === GoalType.STUDY ? "Learning" : 
          type === GoalType.JOB_SEARCH ? "Career Applications" : 
          type === GoalType.SIDE_PROJECT ? "Side Project" : 
          type === GoalType.ROUTINE ? "Routine Habits" : 
          "Self Care"
        ),
        weeklyTarget,
        durationMinutes,
        timePreference,
        customTimeStart: customStartVal,
        customTimeEnd: customEndVal,
        color,
        icon,
        priority,
        energyLevel,
        schedulingMode,
        ...(nextDynamicStrategy ? { dynamicTimingStrategy: nextDynamicStrategy } : {}),
        resourceLink: resourceLink.trim() || undefined,
        resourceLabel: resourceLabel.trim() || undefined,
        targetTotalHours: Number(targetTotalHours) || undefined,
        targetCompletionDate: targetCompletionDate || undefined,
        targetExamDate: targetExamDate || undefined,
        targetExamTitle: targetExamTitle.trim() || undefined,
        chapters: chapters.length > 0 ? chapters : undefined,
        enableKnowledgeHub: enableKnowledgeHub,
        subSteps: finalSubSteps,
        subtasks: finalSubtasks
      });

      onAddNotification(
        "Goal Updated Successfully",
        `Goal "${name}" (${priority.toUpperCase()} priority, ${energyLevel.replace("_", " ").toUpperCase()}) updated with ${formPhases.length} default phase(s).`,
        "success"
      );
    } else {
      onAddGoal({
        name,
        type,
        category: category.trim() || (
          type === GoalType.WORKOUT ? "Fitness" : 
          type === GoalType.STUDY ? "Learning" : 
          type === GoalType.JOB_SEARCH ? "Career Applications" : 
          type === GoalType.SIDE_PROJECT ? "Side Project" : 
          type === GoalType.ROUTINE ? "Routine Habits" : 
          "Self Care"
        ),
        weeklyTarget,
        durationMinutes,
        timePreference,
        customTimeStart: customStartVal,
        customTimeEnd: customEndVal,
        color,
        icon,
        priority,
        energyLevel,
        resourceLink: resourceLink.trim() || undefined,
        resourceLabel: resourceLabel.trim() || undefined,
        targetTotalHours: Number(targetTotalHours) || undefined,
        targetCompletionDate: targetCompletionDate || undefined,
        targetExamDate: targetExamDate || undefined,
        targetExamTitle: targetExamTitle.trim() || undefined,
        chapters: chapters.length > 0 ? chapters : undefined,
        enableKnowledgeHub: enableKnowledgeHub,
        subSteps: finalSubSteps,
        subtasks: finalSubtasks
      });

      onAddNotification(
        "Goal Created Successfully",
        `New goal "${name}" (${priority.toUpperCase()} priority, ${energyLevel.replace("_", " ").toUpperCase()}) added with ${formPhases.length} default phase(s)!`,
        "success"
      );
    }

    // Reset Form
    setName("");
    setCategory("");
    setWeeklyTarget(3);
    setIsCustomTarget(false);
    setCustomTargetVal("10");
    setDurationMinutes(60);
    setIsCustomDuration(false);
    setCustomDurationVal("25");
    setTimePreference(TimePreference.ANY);
    setCustomTimeStart("14:00");
    setCustomTimeEnd("16:00");
    setIcon("target");
    setPriority("normal");
    setEnergyLevel("moderate");
    setEnableKnowledgeHub(true);
    setFormPhases([
      { id: "phase_rev", title: "15m Concept Review & Carryover Notes", durationMinutes: 15, completed: false },
      { id: "phase_core", title: "Core Focus & Practice", durationMinutes: 45, completed: false }
    ]);
    setNewPhaseTitle("");
    setNewPhaseDuration(15);
    setNewPhaseType("study");
    setNewPhaseAssignedLinkId("");
    setNewPhaseAssignedLinkUrl("");
    setNewPhaseAssignedLinkTitle("");
    setNewPhaseCarryoverNote("");
    setShowNewPhaseNoteInput(false);
    setExpandedFormPhaseNoteIdx(null);
    setShowAddGoal(false);
    setEditingGoalId(null);
    setSchedulingMode("static");
  };

  const handleAddNewGoalClick = () => {
    setFormError(null);
    if (editingGoalId) {
      setEditingGoalId(null);
      setCreationMode(aiCoachExclusiveGoals ? "coach" : "manual");
      setSchedulingMode("static");
      setName("");
      setCategory("");
      setWeeklyTarget(3);
      setIsCustomTarget(false);
      setCustomTargetVal("10");
      setDurationMinutes(60);
      setIsCustomDuration(false);
      setCustomDurationVal("25");
      setTimePreference(TimePreference.ANY);
      setColor("#f43f5e");
      setIcon("target");
      setPriority("normal");
      setEnergyLevel("moderate");
      setFormPhases([
        { id: "phase_rev", title: "15m Concept Review & Carryover Notes", durationMinutes: 15, completed: false },
        { id: "phase_core", title: "Core Focus & Practice", durationMinutes: 45, completed: false }
      ]);
      setNewPhaseTitle("");
      setNewPhaseDuration(15);
      setNewPhaseType("study");
      setNewPhaseAssignedLinkId("");
      setNewPhaseAssignedLinkUrl("");
      setNewPhaseAssignedLinkTitle("");
      setNewPhaseCarryoverNote("");
      setShowNewPhaseNoteInput(false);
      setExpandedFormPhaseNoteIdx(null);
      setShowAddGoal(true);
    } else {
      if (aiCoachExclusiveGoals) {
        setCreationMode("coach");
      }
      setShowAddGoal((prev) => !prev);
    }
    setTimeout(() => {
      document.getElementById("add_goal_form_anchor")?.scrollIntoView({ behavior: "smooth" });
      document.getElementById("goal_name_input")?.focus();
    }, 100);
  };

  const handleCancelClick = () => {
    setName("");
    setCategory("");
    setWeeklyTarget(3);
    setIsCustomTarget(false);
    setCustomTargetVal("10");
    setDurationMinutes(60);
    setIsCustomDuration(false);
    setCustomDurationVal("25");
    setTimePreference(TimePreference.ANY);
    setIcon("target");
    setPriority("normal");
    setEnergyLevel("moderate");
    setSchedulingMode("static");
    setCreationMode(aiCoachExclusiveGoals ? "coach" : "manual");
    setResourceLink("");
    setResourceLabel("");
    setTargetTotalHours(40);
    setTargetCompletionDate("");
    setTargetExamDate("");
    setTargetExamTitle("");
    setChapters([]);
    setNewChapterInput("");
    setEnableKnowledgeHub(true);
    setFormPhases([
      { id: "phase_rev", title: "15m Concept Review & Carryover Notes", durationMinutes: 15, completed: false },
      { id: "phase_core", title: "Core Focus & Practice", durationMinutes: 45, completed: false }
    ]);
    setNewPhaseTitle("");
    setNewPhaseDuration(15);
    setNewPhaseType("study");
    setNewPhaseAssignedLinkId("");
    setNewPhaseAssignedLinkUrl("");
    setNewPhaseAssignedLinkTitle("");
    setNewPhaseCarryoverNote("");
    setShowNewPhaseNoteInput(false);
    setExpandedFormPhaseNoteIdx(null);
    setShowAddGoal(false);
    setEditingGoalId(null);
  };

  const handleStartEdit = (g: Goal) => {
    setEditingGoalId(g.id);
    setCreationMode("manual");
    setSchedulingMode(g.schedulingMode === "dynamic" ? "dynamic" : "static");
    setName(g.name);
    setType(g.type);
    setCategory(g.category);
    setWeeklyTarget(g.weeklyTarget);
    setResourceLink(g.resourceLink || "");
    setResourceLabel(g.resourceLabel || "");
    setTargetTotalHours(g.targetTotalHours || 40);
    setTargetCompletionDate(g.targetCompletionDate || "");
    setTargetExamDate(g.targetExamDate || "");
    setTargetExamTitle(g.targetExamTitle || "");
    setChapters(g.chapters ? [...g.chapters] : []);
    setNewChapterInput("");
    setEnableKnowledgeHub(g.enableKnowledgeHub !== undefined ? g.enableKnowledgeHub : (g.type === GoalType.STUDY || g.type === GoalType.JOB_SEARCH || g.type === GoalType.SIDE_PROJECT));

    if (g.subSteps && g.subSteps.length > 0) {
      setFormPhases(g.subSteps.map(s => {
        const matchingTask = g.subtasks?.find(t => t.id === s.id || t.title.toLowerCase() === s.title.toLowerCase());
        return {
          ...s,
          completed: false,
          enabled: s.enabled ?? matchingTask?.enabled,
          stepType: s.stepType ?? matchingTask?.stepType,
          assignedLinkNoteId: s.assignedLinkNoteId ?? matchingTask?.assignedLinkNoteId,
          assignedLinkUrl: s.assignedLinkUrl ?? matchingTask?.assignedLinkUrl,
          assignedLinkTitle: s.assignedLinkTitle ?? matchingTask?.assignedLinkTitle,
          lastTestScore: s.lastTestScore ?? matchingTask?.lastTestScore,
          carryoverNote: s.carryoverNote ?? matchingTask?.carryoverNote,
          carryoverNoteDate: s.carryoverNoteDate ?? matchingTask?.carryoverNoteDate
        };
      }));
    } else if (g.subtasks && g.subtasks.length > 0) {
      setFormPhases(g.subtasks.map(s => ({
        ...subTaskToSessionSubStep(s),
        completed: false
      })));
    } else {
      const dur = g.durationMinutes || 60;
      const revMins = Math.min(15, Math.max(5, Math.floor(dur * 0.25)));
      const coreMins = Math.max(10, dur - revMins);
      setFormPhases([
        { id: `phase_rev_${Date.now()}`, title: "15m Concept Review & Carryover Notes", durationMinutes: revMins, completed: false },
        { id: `phase_core_${Date.now()}`, title: `${g.name} Core Focus & Practice`, durationMinutes: coreMins, completed: false }
      ]);
    }
    setNewPhaseTitle("");
    setNewPhaseDuration(15);
    setNewPhaseType("study");
    setNewPhaseAssignedLinkId("");
    setNewPhaseAssignedLinkUrl("");
    setNewPhaseAssignedLinkTitle("");
    setNewPhaseCarryoverNote("");
    setShowNewPhaseNoteInput(false);
    setExpandedFormPhaseNoteIdx(null);

    if (g.weeklyTarget > 7) {
      setIsCustomTarget(true);
      setCustomTargetVal(String(g.weeklyTarget));
    } else {
      setIsCustomTarget(false);
      setCustomTargetVal("10");
    }
    setDurationMinutes(g.durationMinutes);
    const standardDurations = [15, 30, 45, 60, 90, 120, 180];
    if (!standardDurations.includes(g.durationMinutes)) {
      setIsCustomDuration(true);
      setCustomDurationVal(String(g.durationMinutes));
    } else {
      setIsCustomDuration(false);
      setCustomDurationVal("25");
    }
    setTimePreference(g.timePreference);
    setCustomTimeStart(g.customTimeStart || "14:00");
    setCustomTimeEnd(g.customTimeEnd || "16:00");
    setColor(g.color);
    setIcon(g.icon || "target");
    setPriority(g.priority || "normal");
    setEnergyLevel(g.energyLevel || inferGoalEnergyLevel(g));
    setShowAddGoal(true);
    
    // Smooth scroll to catalog header form
    const element = document.getElementById("goals_catalog_card");
    if (element) {
      element.scrollIntoView({ behavior: "smooth" });
    }
  };

  // Availability Change Handlers
  const handleToggleDay = (idx: number) => {
    const updated = editAvailability.map((item, i) => 
      i === idx ? { ...item, active: !item.active } : item
    );
    setEditAvailability(updated);
  };

  const handleTimeChange = (idx: number, field: "startTime" | "endTime", value: string) => {
    const updated = editAvailability.map((item, i) => 
      i === idx ? { ...item, [field]: value } : item
    );
    setEditAvailability(updated);
  };

  const handleSaveAvailability = () => {
    onUpdateAvailability(editAvailability);
    setIsEditingAvail(false);
    onAddNotification(
      "Availability Preset Dynamic Saved",
      "Your weekly scheduling timeline constraint has been synced.",
      "sync"
    );
  };

  // --- UNIFIED AUTOMATIC SCHEDULING TRIGGER ---
  const handleAutoSchedule = () => {
    if (onOptimizeSchedule) {
      onOptimizeSchedule();
      return;
    }

    const result = runUnifiedAutoScheduler({
      goals,
      events,
      availability,
      energyProfile,
      burnoutLimits,
      horizonDays: 28,
      rebuildAutoScheduled: false
    });

    if (result.addedEvents.length > 0) {
      onBulkAddEvents(result.addedEvents);
      onAddNotification(
        "Auto-Scheduler Success",
        `Scheduled ${result.addedEvents.length} buffered session(s) honoring inactive days, energy zones, and burnout caps!`,
        "success"
      );
    } else if (result.unplacedReasons.length > 0) {
      onAddNotification(
        "Schedule Guardrail Notice",
        result.unplacedReasons[0],
        "warning"
      );
    } else {
      onAddNotification(
        "Auto-Scheduler Notice",
        "Your calendar is already optimally scheduled within your active availability and recovery buffers.",
        "upcoming"
      );
    }
  };

  return (
    <div className="space-y-6">
      
      {/* 0. PROMINENT ACTIVE MODE INDICATOR & SWITCHER BANNER */}
      {onNavigateToAiSchedule && (
        <div className="bg-gradient-to-r from-slate-900/95 via-indigo-950/60 to-slate-900/95 backdrop-blur-md border-2 border-indigo-500/40 p-3.5 sm:p-4 rounded-2xl shadow-xl flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-indigo-600 text-white shadow-lg shadow-indigo-600/40 shrink-0">
              <Layers className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-black uppercase tracking-wider text-indigo-300">Current View</span>
                <span className="text-[10px] font-black uppercase tracking-widest bg-indigo-600 text-white px-2 py-0.5 rounded-md shadow-xs">
                  ● Goals & Constraints Active
                </span>
              </div>
              <p className="text-xs text-slate-300 mt-0.5">
                Managing <strong>{goals.length} target goals</strong>, duration limits, and scheduling rules.
              </p>
            </div>
          </div>

          <button
            type="button"
            id="switch_to_ai_schedule_controller_btn"
            onClick={onNavigateToAiSchedule}
            className="w-full sm:w-auto px-4 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white shadow-md shadow-purple-600/30 hover:scale-[1.02] border border-white/20 shrink-0"
          >
            <Bot className="w-4 h-4 text-yellow-300 animate-bounce" />
            <span>Switch to AI Schedule Autopilot</span>
            <ArrowRight className="w-3.5 h-3.5 text-white" />
          </button>
        </div>
      )}

      {/* SECTION 1: AUTO SCHEDULER TRIGGER */}
      <div id="planner_solver_widget" className="bg-gradient-to-r from-indigo-600/30 to-indigo-800/35 border border-white/10 p-6 rounded-2xl text-white shadow-xl flex flex-col md:flex-row items-center justify-between gap-4 backdrop-blur-md">
        <div className="space-y-1 text-center md:text-left flex-1">
          <div className="flex items-center justify-center md:justify-start gap-2 flex-wrap">
            <h3 className="font-sans font-bold text-lg tracking-tight flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-yellow-300 animate-pulse" />
              AI Smart Goal Scheduler
            </h3>
            {autoScheduleEnabled && (
              <span className="text-[10px] bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-2 py-0.5 rounded-full font-bold uppercase tracking-wider animate-pulse">
                ● Background Auto-Run Active
              </span>
            )}
          </div>
          <p className="text-indigo-100 text-xs">
            Scan your week's goals and map them dynamically against free slots within your availability. 100% collision-free.
            {autoScheduleEnabled && <span className="block mt-1 text-[11px] text-emerald-300 font-medium">⚡ Running silently in the background: New goals/presets will be scheduled instantly without interference!</span>}
          </p>
        </div>
        <div className="flex flex-col sm:flex-row items-center gap-3 w-full md:w-auto shrink-0 justify-end flex-wrap">
          {/* Daily Burnout Hours Guardrail */}
          {onUpdateBurnoutLimits && (
            <div className="flex items-center gap-2 bg-[#0d0f19]/80 border border-white/10 px-3 py-2 rounded-xl text-xs text-slate-300">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Daily Cap:</span>
              <label className="flex items-center gap-1 text-[11px]" title="Maximum study hours per weekday">
                <span className="text-slate-400">Wkday</span>
                <input
                  type="number"
                  min="1"
                  max="12"
                  step="0.5"
                  value={burnoutLimits?.weekdayMaxHours || 3.5}
                  onChange={(e) => onUpdateBurnoutLimits({ weekdayMaxHours: Number(e.target.value) || 3.5, weekendMaxHours: burnoutLimits?.weekendMaxHours || 5.0 })}
                  className="w-12 bg-slate-900 border border-white/20 rounded px-1.5 py-0.5 text-center text-white text-[11px] font-mono font-bold"
                />
                <span>h</span>
              </label>
              <label className="flex items-center gap-1 text-[11px]" title="Maximum study hours per weekend day">
                <span className="text-slate-400">Wkend</span>
                <input
                  type="number"
                  min="1"
                  max="14"
                  step="0.5"
                  value={burnoutLimits?.weekendMaxHours || 5.0}
                  onChange={(e) => onUpdateBurnoutLimits({ weekdayMaxHours: burnoutLimits?.weekdayMaxHours || 3.5, weekendMaxHours: Number(e.target.value) || 5.0 })}
                  className="w-12 bg-slate-900 border border-white/20 rounded px-1.5 py-0.5 text-center text-white text-[11px] font-mono font-bold"
                />
                <span>h</span>
              </label>
            </div>
          )}

          {onToggleAutoSchedule && (
            <label className="flex items-center gap-2 bg-[#0d0f19]/80 border border-white/10 hover:border-white/20 px-4 py-2.5 rounded-xl cursor-pointer select-none transition text-xs font-bold text-indigo-200">
              <input
                type="checkbox"
                checked={autoScheduleEnabled}
                onChange={(e) => onToggleAutoSchedule(e.target.checked)}
                className="rounded border-white/20 bg-slate-900 text-indigo-500 focus:ring-indigo-500 w-4 h-4 cursor-pointer"
              />
              <span>Autonomous Scheduling</span>
            </label>
          )}
          <button
            id="trigger_auto_schedule_solver"
            onClick={handleAutoSchedule}
            className="bg-indigo-600 hover:bg-indigo-700 text-white border border-white/20 px-5 py-2.5 rounded-xl font-bold text-xs shadow-lg shadow-indigo-600/25 transition-all shrink-0 uppercase tracking-wider cursor-pointer w-full sm:w-auto text-center"
          >
            Optimize Now
          </button>
        </div>
      </div>

      {/* SECTION 2: GOALS CATALOG */}
      <div id="goals_catalog_card" className="bg-white/5 backdrop-blur-md border border-white/10 p-5 rounded-2xl shadow-xl">
        <div className="flex items-center justify-between mb-4 border-b border-white/10 pb-3">
          <div>
            <h3 className="font-sans font-semibold text-white text-base">Active Routine & Focus Goals</h3>
            <p className="text-xs text-slate-300 font-medium">Define target frequencies, duration windows, and options.</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              id="toggle_ai_recommendations_btn"
              onClick={() => setShowRecommendations(prev => !prev)}
              className={`text-xs px-3.5 py-1.5 rounded-xl font-bold flex items-center gap-1.5 transition cursor-pointer shadow-sm ${
                showRecommendations 
                  ? "bg-indigo-600 text-white shadow-indigo-600/30" 
                  : "bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-500/30 text-indigo-200"
              }`}
              title="AI Goal Recommendation Engine: smart study blocks and routines grounded in your completion patterns and energy profiles"
            >
              <Sparkles className="w-3.5 h-3.5 text-indigo-300 animate-pulse" />
              <span>AI Recommendations</span>
              <span className="px-1.5 py-0.2 bg-white/20 rounded text-[9px] font-bold">New</span>
            </button>

            {onOpenEnergyModal && (
              <button
                type="button"
                id="open_energy_profile_btn"
                onClick={onOpenEnergyModal}
                className="text-xs bg-purple-500/20 hover:bg-purple-500/30 border border-purple-500/30 text-purple-200 px-3 py-1.5 rounded-xl font-bold flex items-center gap-1.5 transition cursor-pointer shadow-sm"
                title="Configure energy chronotype and cognitive load preferences"
              >
                <Brain className="w-3.5 h-3.5 text-purple-400" />
                <span>Bio-Energy Curves</span>
                {energyProfile?.slumpProtection && (
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" title="Slump Shield Active" />
                )}
              </button>
            )}

            {onOpenStreakShield && (
              <button
                type="button"
                id="open_streak_shield_goal_btn"
                onClick={onOpenStreakShield}
                className="text-xs bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-200 px-3 py-1.5 rounded-xl font-bold flex items-center gap-1.5 transition cursor-pointer shadow-sm active:scale-95"
                title="Streak Protection & Buffer Bank: Use Flex Tokens or bank missed sessions to weekend buffers"
              >
                <Shield className="w-3.5 h-3.5 text-amber-400 fill-amber-400/20" />
                <span>Streak Shield</span>
                <span className="px-1.5 py-0.2 bg-amber-400 text-slate-950 rounded text-[9px] font-black leading-none">
                  {streakBank.tokens}
                </span>
              </button>
            )}
            <button
              id="toggle_add_goal_form_btn"
              onClick={handleAddNewGoalClick}
              className={`text-xs border px-3.5 py-1.5 rounded-xl font-bold flex items-center gap-1.5 transition cursor-pointer ${
                aiCoachExclusiveGoals
                  ? "bg-emerald-500/20 hover:bg-emerald-500/30 border-emerald-500/30 text-emerald-200"
                  : "bg-indigo-500/20 hover:bg-indigo-500/30 border-indigo-500/20 text-indigo-300"
              }`}
            >
              {aiCoachExclusiveGoals ? (
                <>
                  <Bot className="w-4 h-4" /> Pitch New Goal to AI Coach
                </>
              ) : (
                <>
                  <Plus className="w-4 h-4" /> Add New Goal
                </>
              )}
            </button>
          </div>
        </div>

        {/* AI Goal & Routine Recommendation Engine */}
        {showRecommendations && (
          <div className="mb-6">
            <GoalRecommendationEngine
              goals={goals}
              events={events}
              availability={availability}
              energyProfile={energyProfile}
              onAddGoal={onAddGoal}
              onBulkAddEvents={onBulkAddEvents}
              onAddNotification={onAddNotification}
              onCustomizeGoal={aiCoachExclusiveGoals ? undefined : handleCustomizeRecommendation}
              aiCoachExclusiveGoals={aiCoachExclusiveGoals}
              onClose={() => setShowRecommendations(false)}
            />
          </div>
        )}

        {!showRecommendations && (
          <div className="mb-5 p-3.5 bg-gradient-to-r from-indigo-950/40 via-purple-950/30 to-slate-900/50 border border-indigo-500/20 rounded-xl flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="p-2 bg-indigo-500/20 text-indigo-300 rounded-lg border border-indigo-500/30">
                <Sparkles className="w-4 h-4" />
              </div>
              <div>
                <strong className="text-xs text-white block">AI Goal & Routine Recommendations Available</strong>
                <span className="text-[11px] text-slate-300">Discover new routines or study blocks matched to your completion trends and energy profile.</span>
              </div>
            </div>
            <button
              onClick={() => setShowRecommendations(true)}
              className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold rounded-lg transition shrink-0 cursor-pointer shadow-sm"
            >
              Explore Recommendations
            </button>
          </div>
        )}

        {/* Preset Goal Quick-Add Templates Slider (Locked in AI Coach Exclusive Mode) */}
        {aiCoachExclusiveGoals ? (
          <div
            id="goal_presets_slider_locked"
            className="mb-5 bg-emerald-950/20 border border-emerald-500/25 p-4 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-start gap-2.5">
              <Lock className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="text-xs font-bold text-white">
                  AI Coach Exclusive Mode Active — Manual Form & Presets Locked
                </p>
                <p className="text-[11px] text-slate-300">
                  Manual goal creation is disabled while AI Coach mode is ON in Settings. Discuss new goals with your AI Coach for approval, pacing, and study-flow timing.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setEditingGoalId(null);
                  setCreationMode("coach");
                  setShowAddGoal(true);
                  setTimeout(() => {
                    document.getElementById("add_goal_form_anchor")?.scrollIntoView({ behavior: "smooth" });
                  }, 100);
                }}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Bot className="w-3.5 h-3.5" />
                <span>Ask AI Coach</span>
              </button>
              {onOpenAiCoachSettings && (
                <button
                  type="button"
                  onClick={onOpenAiCoachSettings}
                  className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 text-xs font-semibold cursor-pointer"
                >
                  Settings
                </button>
              )}
            </div>
          </div>
        ) : (
        <div id="goal_presets_slider" className="mb-5 bg-white/5 border border-white/10 p-4 rounded-xl">
          <p className="text-[10px] font-bold text-indigo-300 uppercase tracking-widest mb-2.5 flex items-center gap-1">
            <Sparkles className="w-3.5 h-3.5 text-yellow-400 animate-pulse" /> Click to Quick-Add Goal Presets
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7 gap-3" id="goal_presets_slider_grid">
            {PRESET_TEMPLATES.map((tmpl, idx) => {
              const getBadgeStyles = (type: GoalType) => {
                switch (type) {
                  case GoalType.WORKOUT:
                    return { dot: "bg-rose-500", border: "border-rose-500/20 hover:border-rose-500/40" };
                  case GoalType.STUDY:
                    return { dot: "bg-cyan-500", border: "border-cyan-500/20 hover:border-cyan-500/40" };
                  case GoalType.JOB_SEARCH:
                    return { dot: "bg-blue-500", border: "border-blue-500/20 hover:border-blue-500/40" };
                  case GoalType.SIDE_PROJECT:
                    return { dot: "bg-pink-500", border: "border-pink-500/20 hover:border-pink-500/40" };
                  case GoalType.ROUTINE:
                    return { dot: "bg-emerald-500", border: "border-emerald-500/20 hover:border-emerald-500/40" };
                  case GoalType.PERSONAL:
                    return { dot: "bg-amber-500", border: "border-amber-500/20 hover:border-amber-500/40" };
                  default:
                    return { dot: "bg-purple-500", border: "border-purple-500/20 hover:border-purple-500/40" };
                }
              };
              const { dot: DotBg, border: BorderCol } = getBadgeStyles(tmpl.type);
              return (
                <button
                  type="button"
                  key={idx}
                  onClick={() => handleApplyPresetTemplate(tmpl)}
                  className={`text-left p-3 rounded-xl border bg-[#0d0f19] ${BorderCol} hover:bg-white/5 cursor-pointer transition flex flex-col justify-between h-full group`}
                >
                  <div>
                    <div className="flex items-center gap-1.5 mb-1.5">
                      <span className={`w-2 h-2 rounded-full ${DotBg}`} />
                      <span className="text-[9px] font-bold text-slate-400 capitalize">{tmpl.category}</span>
                    </div>
                    <h4 className="text-xs font-bold text-white leading-tight group-hover:text-indigo-300 transition">{tmpl.name}</h4>
                    <p className="text-[9px] text-slate-350 mt-1 lines-clamp-2 leading-relaxed">{tmpl.description}</p>
                  </div>
                  
                  <div className="mt-3.5 pt-2 border-t border-white/5 flex items-center justify-between text-[8px] font-mono font-bold text-slate-400">
                    <span>{tmpl.weeklyTarget}x/wk</span>
                    <span>{tmpl.durationMinutes} min</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
        )}

        {/* Add Goal Form / AI Coach Dynamic Goal Container */}
        {showAddGoal && (
          <div id="add_goal_form_anchor" className="bg-white/5 p-4 rounded-xl mb-4 border border-white/10 space-y-3.5">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <h4 className="text-xs font-bold text-indigo-300 uppercase tracking-wider">
                {editingGoalId
                  ? `Editing Goal: ${name}`
                  : aiCoachExclusiveGoals
                  ? "Create Goal via AI Coach (Manual Form Locked)"
                  : "Create New Goal"}
              </h4>

              {!editingGoalId && (
                aiCoachExclusiveGoals ? (
                  <div className="flex items-center gap-2 text-[11px] text-emerald-300 font-semibold">
                    <Lock className="w-3.5 h-3.5 shrink-0" />
                    <span>Manual Form Locked</span>
                    {onOpenAiCoachSettings && (
                      <button
                        type="button"
                        onClick={onOpenAiCoachSettings}
                        className="text-indigo-300 hover:underline cursor-pointer ml-1"
                      >
                        Change in Settings
                      </button>
                    )}
                  </div>
                ) : (
                <div className="inline-flex rounded-lg bg-[#0b0d17] border border-white/10 p-0.5">
                  <button
                    type="button"
                    id="goal_mode_manual_btn"
                    onClick={() => setCreationMode("manual")}
                    className={`px-3 py-1 rounded-md text-[11px] font-bold transition cursor-pointer ${
                      creationMode === "manual"
                        ? "bg-indigo-600 text-white"
                        : "text-slate-400 hover:text-white"
                    }`}
                  >
                    Manual Form
                  </button>
                  <button
                    type="button"
                    id="goal_mode_coach_btn"
                    onClick={() => setCreationMode("coach")}
                    className={`px-3 py-1 rounded-md text-[11px] font-bold flex items-center gap-1.5 transition cursor-pointer ${
                      creationMode === "coach"
                        ? "bg-emerald-600 text-white"
                        : "text-slate-400 hover:text-white"
                    }`}
                  >
                    <Bot className="w-3.5 h-3.5" />
                    <span>Discuss with AI Coach (Dynamic Goal)</span>
                  </button>
                </div>
                )
              )}
            </div>

            {(creationMode === "coach" || aiCoachExclusiveGoals) && !editingGoalId ? (
              <DynamicGoalCoachPanel
                goals={goals}
                events={events}
                availability={availability}
                energyProfile={energyProfile}
                burnoutLimits={burnoutLimits}
                onAcceptGoal={(dynamicGoal) => {
                  onAddGoal(dynamicGoal);
                  handleCancelClick();
                }}
                onCancel={handleCancelClick}
              />
            ) : (
              <form onSubmit={handleSubmitGoalForm} className="space-y-3.5">
                {editingGoalId && (
                  <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[#0b0d17] border border-white/10 flex-wrap">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-300">
                      Scheduling Mode
                    </span>
                    <div className="inline-flex rounded-lg bg-black/40 border border-white/10 p-0.5">
                      <button
                        type="button"
                        onClick={() => setSchedulingMode("static")}
                        className={`px-2.5 py-1 rounded text-[10px] font-bold cursor-pointer ${
                          schedulingMode === "static" ? "bg-indigo-600 text-white" : "text-slate-400 hover:text-white"
                        }`}
                      >
                        Static Fixed Target
                      </button>
                      <button
                        type="button"
                        onClick={() => setSchedulingMode("dynamic")}
                        className={`px-2.5 py-1 rounded text-[10px] font-bold flex items-center gap-1 cursor-pointer ${
                          schedulingMode === "dynamic" ? "bg-emerald-600 text-white" : "text-slate-400 hover:text-white"
                        }`}
                      >
                        <Bot className="w-3 h-3" />
                        <span>Dynamic AI Paced</span>
                      </button>
                    </div>
                  </div>
                )}

            {formError && (
              <div className="text-xs text-rose-300 bg-rose-500/15 border border-rose-500/30 px-3.5 py-2 rounded-xl font-medium">
                ⚠️ {formError}
              </div>
            )}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-[10px] font-bold text-slate-300 mb-1">Goal Name</label>
                <input
                  type="text"
                  required
                  id="goal_name_input"
                  placeholder="e.g. Strength Training, JS Algorithms"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full text-xs p-2.5 bg-white/5 border border-white/10 rounded-lg focus:outline-none focus:border-indigo-400 text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-bold text-slate-300 mb-1">Goal Type</label>
                  <select
                    id="goal_type_select"
                    value={type}
                    onChange={(e) => setType(e.target.value as GoalType)}
                    className="w-full text-xs p-2.5 bg-[#0f111a] border border-white/10 rounded-lg text-white font-semibold"
                  >
                    <option value={GoalType.WORKOUT} className="bg-[#0f111a]">Workout Focus</option>
                    <option value={GoalType.STUDY} className="bg-[#0f111a]">Study Focus</option>
                    <option value={GoalType.JOB_SEARCH} className="bg-[#0f111a]">Job Search Focus</option>
                    <option value={GoalType.SIDE_PROJECT} className="bg-[#0f111a]">Side Project Focus</option>
                    <option value={GoalType.ROUTINE} className="bg-[#0f111a]">Routine / Chores Focus</option>
                    <option value={GoalType.PERSONAL} className="bg-[#0f111a]">Personal Focus</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-300 mb-1">Subcategory</label>
                  <input
                    type="text"
                    id="goal_category_input"
                    placeholder="e.g. Legs, Programming"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full text-xs p-2.5 bg-white/5 border border-white/10 rounded-lg focus:outline-none focus:border-indigo-400 text-white"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-[10px] font-bold text-slate-300 mb-1">Weekly Target Frequency</label>
                <div className="flex gap-2">
                  <select
                    id="goal_freq_select"
                    value={isCustomTarget ? "custom" : weeklyTarget}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === "custom") {
                        setIsCustomTarget(true);
                        setWeeklyTarget(Number(customTargetVal) || 10);
                      } else {
                        setIsCustomTarget(false);
                        setWeeklyTarget(Number(val));
                      }
                    }}
                    className="flex-1 text-xs p-2.5 bg-[#0f111a] border border-white/10 rounded-lg text-white"
                  >
                    <option value={1} className="bg-[#0f111a]">1 time per week</option>
                    <option value={2} className="bg-[#0f111a]">2 times per week</option>
                    <option value={3} className="bg-[#0f111a]">3 times per week</option>
                    <option value={4} className="bg-[#0f111a]">4 times per week</option>
                    <option value={5} className="bg-[#0f111a]">5 times per week</option>
                    <option value={6} className="bg-[#0f111a]">6 times per week</option>
                    <option value={7} className="bg-[#0f111a]">7 times per week (Every Day)</option>
                    <option value="custom" className="bg-[#0f111a]">Custom count per week...</option>
                  </select>
                  
                  {isCustomTarget && (
                    <div className="flex items-center gap-1 shrink-0 w-24">
                      <input
                        type="number"
                        min="1"
                        max="50"
                        id="goal_custom_freq_input"
                        placeholder="e.g. 10"
                        value={customTargetVal}
                        onChange={(e) => {
                          const valStr = e.target.value;
                          setCustomTargetVal(valStr);
                          const valNum = Number(valStr);
                          if (valNum > 0) {
                            setWeeklyTarget(valNum);
                          }
                        }}
                        className="w-full text-xs p-2.5 bg-[#0f111a] border border-white/10 rounded-lg text-white focus:outline-none focus:border-indigo-400 font-bold"
                      />
                    </div>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-300 mb-1">Session Duration</label>
                <div className="flex items-center gap-2">
                  <select
                    id="goal_duration_select"
                    value={isCustomDuration ? "custom" : durationMinutes}
                    onChange={(e) => {
                      if (e.target.value === "custom") {
                        setIsCustomDuration(true);
                        const num = Number(customDurationVal);
                        if (num > 0) setDurationMinutes(num);
                      } else {
                        setIsCustomDuration(false);
                        setDurationMinutes(Number(e.target.value));
                      }
                    }}
                    className="w-full text-xs p-2.5 bg-[#0f111a] border border-white/10 rounded-lg text-white"
                  >
                    <option value={15} className="bg-[#0f111a]">15 Minutes (Quick check-in)</option>
                    <option value={30} className="bg-[#0f111a]">30 Minutes</option>
                    <option value={45} className="bg-[#0f111a]">45 Minutes</option>
                    <option value={60} className="bg-[#0f111a]">1 Hour / 60 mins</option>
                    <option value={90} className="bg-[#0f111a]">1.5 Hours / 90 mins</option>
                    <option value={120} className="bg-[#0f111a]">2 Hours / 120 mins</option>
                    <option value={180} className="bg-[#0f111a]">3 Hours / 180 mins</option>
                    <option value="custom" className="bg-[#0f111a]">Custom duration in minutes...</option>
                  </select>

                  {isCustomDuration && (
                    <div className="flex items-center gap-1 shrink-0 w-28">
                      <input
                        type="number"
                        min="5"
                        max="720"
                        id="goal_custom_duration_input"
                        placeholder="mins"
                        value={customDurationVal}
                        onChange={(e) => {
                          const valStr = e.target.value;
                          setCustomDurationVal(valStr);
                          const valNum = Number(valStr);
                          if (valNum > 0) {
                            setDurationMinutes(valNum);
                          }
                        }}
                        className="w-full text-xs p-2.5 bg-[#0f111a] border border-white/10 rounded-lg text-white focus:outline-none focus:border-indigo-400 font-bold"
                      />
                      <span className="text-[10px] text-slate-400 font-medium">mins</span>
                    </div>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-300 mb-1">Time Preference</label>
                <select
                  id="goal_preference_select"
                  value={timePreference}
                  onChange={(e) => setTimePreference(e.target.value as TimePreference)}
                  className="w-full text-xs p-2.5 bg-[#0f111a] border border-white/10 rounded-lg text-white"
                >
                  <option value={TimePreference.ANY} className="bg-[#0f111a]">Any hour of the day</option>
                  <option value={TimePreference.EARLY_MORNING} className="bg-[#0f111a]">Early Morning (05:00 - 08:00)</option>
                  <option value={TimePreference.MORNING} className="bg-[#0f111a]">Morning (08:00 - 12:00)</option>
                  <option value={TimePreference.AFTERNOON} className="bg-[#0f111a]">Afternoon (12:00 - 17:00)</option>
                  <option value={TimePreference.EVENING} className="bg-[#0f111a]">Evening (17:00 - 21:00)</option>
                  <option value={TimePreference.NIGHT} className="bg-[#0f111a]">Night / Late Night (21:00 - 02:00)</option>
                  <option value={TimePreference.CUSTOM} className="bg-[#0f111a]">Custom Time Window...</option>
                </select>

                {timePreference === TimePreference.CUSTOM && (
                  <div className="mt-2 p-2 bg-indigo-500/10 border border-indigo-500/20 rounded-lg space-y-1.5">
                    <div className="text-[10px] font-semibold text-indigo-300 flex items-center gap-1">
                      <Clock className="w-3 h-3" /> Custom Time Range
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[9px] font-bold text-slate-400 mb-0.5">Start Time</label>
                        <input
                          type="time"
                          value={customTimeStart}
                          onChange={(e) => setCustomTimeStart(e.target.value)}
                          className="w-full text-xs p-2 bg-[#0f111a] border border-white/10 rounded-md text-white focus:outline-none focus:border-indigo-400 font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[9px] font-bold text-slate-400 mb-0.5">End Time</label>
                        <input
                          type="time"
                          value={customTimeEnd}
                          onChange={(e) => setCustomTimeEnd(e.target.value)}
                          className="w-full text-xs p-2 bg-[#0f111a] border border-white/10 rounded-md text-white focus:outline-none focus:border-indigo-400 font-mono"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Goal Priority Selector */}
              <div className="space-y-1 mt-2">
                <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest flex items-center justify-between">
                  <span className="flex items-center gap-1"><AlertTriangle className="w-3 h-3 text-amber-400" /> Goal Priority Rank</span>
                  <span className="text-[9px] font-normal text-slate-400">Puts Critical & Important goals first</span>
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setPriority("critical")}
                    className={`px-3 py-2 rounded-lg border text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                      priority === "critical"
                        ? "bg-rose-500/20 border-rose-500 text-rose-300 ring-2 ring-rose-500/30"
                        : "bg-black/20 border-white/10 text-slate-400 hover:border-white/20 hover:text-slate-200"
                    }`}
                  >
                    <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
                    <span>🔴 Critical</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPriority("important")}
                    className={`px-3 py-2 rounded-lg border text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                      priority === "important"
                        ? "bg-amber-500/20 border-amber-500 text-amber-300 ring-2 ring-amber-500/30"
                        : "bg-black/20 border-white/10 text-slate-400 hover:border-white/20 hover:text-slate-200"
                    }`}
                  >
                    <span className="w-2 h-2 rounded-full bg-amber-400" />
                    <span>🟠 Important</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPriority("normal")}
                    className={`px-3 py-2 rounded-lg border text-xs font-medium flex items-center justify-center gap-1.5 transition cursor-pointer ${
                      priority === "normal"
                        ? "bg-indigo-500/20 border-indigo-500 text-indigo-300 ring-2 ring-indigo-500/30"
                        : "bg-black/20 border-white/10 text-slate-400 hover:border-white/20 hover:text-slate-200"
                    }`}
                  >
                    <span className="w-2 h-2 rounded-full bg-slate-400" />
                    <span>🔵 Normal</span>
                  </button>
                </div>
              </div>

              {/* Cognitive & Energy Intensity Selector */}
              <div className="space-y-1 mt-2">
                <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest flex items-center justify-between">
                  <span className="flex items-center gap-1"><Brain className="w-3 h-3 text-purple-400" /> Cognitive & Energy Load</span>
                  <span className="text-[9px] font-normal text-purple-300/80">Bio-aligns with peak or slump zones</span>
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setEnergyLevel("deep_focus")}
                    className={`px-2.5 py-2 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                      energyLevel === "deep_focus"
                        ? "bg-purple-600/25 border-purple-500 text-purple-200 ring-2 ring-purple-500/30"
                        : "bg-black/20 border-white/10 text-slate-400 hover:border-white/20 hover:text-slate-200"
                    }`}
                  >
                    <Brain className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                    <span className="truncate">Deep Focus</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEnergyLevel("moderate")}
                    className={`px-2.5 py-2 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                      energyLevel === "moderate"
                        ? "bg-sky-600/25 border-sky-500 text-sky-200 ring-2 ring-sky-500/30"
                        : "bg-black/20 border-white/10 text-slate-400 hover:border-white/20 hover:text-slate-200"
                    }`}
                  >
                    <Zap className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                    <span className="truncate">Steady Flow</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEnergyLevel("light_recharge")}
                    className={`px-2.5 py-2 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                      energyLevel === "light_recharge"
                        ? "bg-emerald-600/25 border-emerald-500 text-emerald-200 ring-2 ring-emerald-500/30"
                        : "bg-black/20 border-white/10 text-slate-400 hover:border-white/20 hover:text-slate-200"
                    }`}
                  >
                    <BatteryCharging className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span className="truncate">Recharge</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Goal Icon Selector */}
            <GoalIconPicker selectedIcon={icon} onSelectIcon={setIcon} accentColor={color} />

            {/* 1-Click Course Portal & Curriculum Forecaster Settings */}
            <div className="pt-3 border-t border-white/5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                  <ExternalLink className="w-3.5 h-3.5 text-indigo-400" />
                  <span>Course Portal & Completion Forecast</span>
                </span>
                <span className="text-[10px] text-slate-400">1-Click Launch</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-bold text-slate-400 mb-1">
                    Course / Portal URL (1-Click Launch)
                  </label>
                  <input
                    type="url"
                    value={resourceLink}
                    onChange={(e) => setResourceLink(e.target.value)}
                    placeholder="https://coursera.org/... or GitHub repo"
                    className="w-full text-xs p-2.5 bg-[#0f111a] border border-white/10 rounded-lg text-white focus:outline-none focus:border-indigo-400"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-400 mb-1">
                    Launch Button Label
                  </label>
                  <input
                    type="text"
                    value={resourceLabel}
                    onChange={(e) => setResourceLabel(e.target.value)}
                    placeholder="e.g. Course Portal, Lab Terminal"
                    className="w-full text-xs p-2.5 bg-[#0f111a] border border-white/10 rounded-lg text-white focus:outline-none focus:border-indigo-400"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-bold text-slate-400 mb-1">
                    Total Curriculum Hours (For Pace Forecaster)
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="1000"
                    value={targetTotalHours}
                    onChange={(e) => setTargetTotalHours(Number(e.target.value))}
                    placeholder="e.g. 40 hours"
                    className="w-full text-xs p-2.5 bg-[#0f111a] border border-white/10 rounded-lg text-white focus:outline-none focus:border-indigo-400"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-400 mb-1">
                    Target Completion Date (Optional)
                  </label>
                  <input
                    type="date"
                    value={targetCompletionDate}
                    onChange={(e) => setTargetCompletionDate(e.target.value)}
                    className="w-full text-xs p-2.5 bg-[#0f111a] border border-white/10 rounded-lg text-white focus:outline-none focus:border-indigo-400"
                  />
                </div>
              </div>

              {/* Exam / Milestone Target & Chapter Checklist */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-white/5">
                <div>
                  <label className="block text-[10px] font-bold text-slate-400 mb-1">
                    Exam / Target Milestone Name
                  </label>
                  <input
                    type="text"
                    value={targetExamTitle}
                    onChange={(e) => setTargetExamTitle(e.target.value)}
                    placeholder="e.g. CompTIA Security+, Python Exam"
                    className="w-full text-xs p-2.5 bg-[#0f111a] border border-white/10 rounded-lg text-white focus:outline-none focus:border-indigo-400"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-400 mb-1">
                    Exam / Milestone Date (Countdown)
                  </label>
                  <input
                    type="date"
                    value={targetExamDate}
                    onChange={(e) => setTargetExamDate(e.target.value)}
                    className="w-full text-xs p-2.5 bg-[#0f111a] border border-white/10 rounded-lg text-white focus:outline-none focus:border-indigo-400"
                  />
                </div>
              </div>

              {/* Syllabus / Chapter Checklist Builder */}
              <div className="space-y-2 pt-2 border-t border-white/5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                    <BookOpen className="w-3.5 h-3.5 text-indigo-400" />
                    <span>Syllabus / Chapter Checkpoints ({chapters.length})</span>
                  </span>
                  <button
                    type="button"
                    onClick={handleGenerateSyllabusChapters}
                    className="text-[10px] font-bold text-indigo-300 hover:text-indigo-200 bg-indigo-500/10 hover:bg-indigo-500/20 border border-indigo-500/30 px-2 py-0.5 rounded-lg flex items-center gap-1 transition cursor-pointer"
                    title="Automatically generate curriculum modules based on goal title and subject"
                  >
                    <Sparkles className="w-3 h-3 text-yellow-300" />
                    <span>Auto-Generate Modules</span>
                  </button>
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newChapterInput}
                    onChange={(e) => setNewChapterInput(e.target.value)}
                    placeholder="e.g. Chapter 1: Network Protocols & Ports"
                    className="flex-1 text-xs p-2 bg-[#0f111a] border border-white/10 rounded-lg text-white focus:outline-none focus:border-indigo-400"
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        if (newChapterInput.trim()) {
                          setChapters(prev => [...prev, { id: `ch_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`, title: newChapterInput.trim(), completed: false }]);
                          setNewChapterInput("");
                        }
                      }
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (newChapterInput.trim()) {
                        setChapters(prev => [...prev, { id: `ch_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`, title: newChapterInput.trim(), completed: false }]);
                        setNewChapterInput("");
                      }
                    }}
                    className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold transition cursor-pointer"
                  >
                    Add Chapter
                  </button>
                </div>

                {chapters.length > 0 && (
                  <div className="space-y-1 max-h-32 overflow-y-auto pr-1">
                    {chapters.map((ch, idx) => (
                      <div key={ch.id} className="flex items-center justify-between px-2.5 py-1.5 bg-white/5 border border-white/5 rounded-lg text-xs">
                        <span className="text-slate-300 truncate">
                          {idx + 1}. {ch.title}
                        </span>
                        <button
                          type="button"
                          onClick={() => setChapters(prev => prev.filter(c => c.id !== ch.id))}
                          className="text-slate-500 hover:text-rose-400 transition ml-2 p-0.5 cursor-pointer"
                          title="Remove chapter"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Default Session Phases & Study Routine (Reorderable) */}
            <div className="pt-3 border-t border-white/5 space-y-3" id="goal_phases_editor_section">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div>
                  <span className="text-[10px] font-bold text-indigo-300 uppercase tracking-wider flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-indigo-400" />
                    <span>Default Session Phases & Routine ({formPhases.length})</span>
                  </span>
                  <p className="text-[10px] text-slate-400 mt-0.5">
                    Order and customize the phases that automatically execute whenever a session starts for this goal.
                  </p>
                </div>

                {/* Quick Routine Presets */}
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[9px] font-bold text-slate-400 mr-0.5">Presets:</span>
                  <button
                    type="button"
                    onClick={() => handleApplyPhasePreset("review_focus")}
                    className="px-2 py-1 rounded bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-300 border border-indigo-500/20 text-[10px] font-medium transition cursor-pointer flex items-center gap-1"
                    title="15m Review + Core Focus + 10m Recap"
                  >
                    <span>📖 Review 15m + Focus</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApplyPhasePreset("pomodoro")}
                    className="px-2 py-1 rounded bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/20 text-[10px] font-medium transition cursor-pointer flex items-center gap-1"
                    title="25m Focus + 5m Break + 25m Focus"
                  >
                    <span>🍅 Pomodoro 25/5</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApplyPhasePreset("spaced_recall")}
                    className="px-2 py-1 rounded bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/20 text-[10px] font-medium transition cursor-pointer flex items-center gap-1"
                    title="Active Recall Quiz + Deep Practice + Synthesis"
                  >
                    <span>⚡ Active Recall</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApplyPhasePreset("lab_practice")}
                    className="px-2 py-1 rounded bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 border border-emerald-500/20 text-[10px] font-medium transition cursor-pointer flex items-center gap-1"
                    title="Lab Setup + Hands-on Lab + Documentation"
                  >
                    <span>🔬 Lab & Practice</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleQuickAddSelfTestPhase}
                    className="px-2 py-1 rounded bg-violet-500/20 hover:bg-violet-500/35 text-violet-200 border border-violet-400/40 text-[10px] font-bold transition cursor-pointer flex items-center gap-1"
                    title="Append a timed Knowledge Tester step (MCQs + login link review)"
                  >
                    <ClipboardCheck className="w-3 h-3 text-violet-300" />
                    <span>+ Knowledge Tester</span>
                  </button>
                </div>
              </div>

              {/* Time Budget Gauge */}
              <div className="bg-[#0b0d14] p-2.5 rounded-xl border border-white/5 flex items-center justify-between flex-wrap gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <span className="text-slate-400 font-medium text-[11px]">Time Budget:</span>
                  <span className={`font-mono font-bold text-xs ${
                    totalPhasesDuration === durationMinutes ? "text-emerald-400" :
                    totalPhasesDuration < durationMinutes ? "text-amber-400" : "text-rose-400"
                  }`}>
                    {totalPhasesDuration}m / {durationMinutes}m
                  </span>
                  {totalPhasesDuration < durationMinutes && (
                    <span className="text-[10px] text-amber-300/80 hidden sm:inline">
                      ({durationMinutes - totalPhasesDuration}m unallocated)
                    </span>
                  )}
                  {totalPhasesDuration > durationMinutes && (
                    <span className="text-[10px] text-rose-300/80 hidden sm:inline">
                      ({totalPhasesDuration - durationMinutes}m over planned duration)
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {totalPhasesDuration < durationMinutes && (
                    <button
                      type="button"
                      onClick={handleAddRemainderPhase}
                      className="text-[10px] font-semibold text-amber-300 hover:text-amber-200 bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 rounded-md transition cursor-pointer"
                    >
                      + Fill Remainder ({durationMinutes - totalPhasesDuration}m)
                    </button>
                  )}
                  {formPhases.length > 0 && totalPhasesDuration !== durationMinutes && (
                    <button
                      type="button"
                      onClick={handleScalePhasesToDuration}
                      className="text-[10px] font-semibold text-indigo-300 hover:text-indigo-200 bg-indigo-500/15 border border-indigo-500/30 px-2 py-0.5 rounded-md transition cursor-pointer"
                      title="Proportionally scale all active phases to match target duration"
                    >
                      ⚖️ Auto-Fit to {durationMinutes}m
                    </button>
                  )}
                </div>
              </div>

              {/* Ordered Phases List (Drag-and-Drop Reorderable) */}
              <div className="space-y-1.5">
                {formPhases.map((phase, idx) => {
                  const isFirst = idx === 0;
                  const isLast = idx === formPhases.length - 1;
                  const isNoteOpen = expandedFormPhaseNoteIdx === idx;
                  const hasNote = Boolean(phase.carryoverNote && phase.carryoverNote.trim().length > 0);
                  const isSelfTest = isKnowledgeTesterStep(phase);
                  const isReview = !isSelfTest && isReviewStep(phase);
                  const isActivePhase = isStepActive(phase);
                  const isDragging = draggedFormPhaseIdx === idx;
                  const isDropTarget = dragOverFormPhaseIdx === idx && draggedFormPhaseIdx !== null && draggedFormPhaseIdx !== idx;
                  return (
                    <div
                      key={phase.id || idx}
                      draggable
                      onDragStart={(e) => {
                        setDraggedFormPhaseIdx(idx);
                        e.dataTransfer.effectAllowed = "move";
                        e.dataTransfer.setData("text/plain", String(idx));
                      }}
                      onDragOver={(e) => {
                        e.preventDefault();
                        e.dataTransfer.dropEffect = "move";
                        if (dragOverFormPhaseIdx !== idx) {
                          setDragOverFormPhaseIdx(idx);
                        }
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        if (draggedFormPhaseIdx !== null && draggedFormPhaseIdx !== idx) {
                          handleReorderFormPhases(draggedFormPhaseIdx, idx);
                        }
                        setDraggedFormPhaseIdx(null);
                        setDragOverFormPhaseIdx(null);
                      }}
                      onDragEnd={() => {
                        setDraggedFormPhaseIdx(null);
                        setDragOverFormPhaseIdx(null);
                      }}
                      className={`p-2 rounded-lg group transition space-y-1.5 border ${
                        !isActivePhase
                          ? "bg-slate-900/40 border-dashed border-white/10 opacity-60"
                          : isSelfTest
                          ? "bg-violet-950/25 border-violet-500/35 hover:border-violet-400/60"
                          : isReview
                          ? "bg-cyan-950/25 border-cyan-500/35 hover:border-cyan-400/60"
                          : "bg-[#0c0e16] border-white/10 hover:border-indigo-500/40"
                      } ${isDragging ? "opacity-40 scale-[0.99]" : ""} ${
                        isDropTarget ? "ring-2 ring-indigo-400/80 border-indigo-400 bg-indigo-950/35" : ""
                      }`}
                    >
                      <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
                        {/* Drag Handle, Step Number & Up/Down Reorder Controls */}
                        <div className="flex items-center gap-1 shrink-0">
                          <span
                            className="p-0.5 text-slate-500 hover:text-indigo-300 cursor-grab active:cursor-grabbing transition"
                            title="Drag to reorder step"
                          >
                            <GripVertical className="w-3.5 h-3.5" />
                          </span>
                          <span className={`w-5 h-5 rounded font-mono text-[10px] font-bold flex items-center justify-center border ${
                            !isActivePhase
                              ? "bg-slate-800/80 text-slate-400 border-white/10"
                              : isSelfTest
                              ? "bg-violet-600/35 text-violet-200 border-violet-400/40"
                              : "bg-indigo-600/30 text-indigo-300 border-indigo-500/30"
                          }`}>
                            {idx + 1}
                          </span>
                          <div className="flex flex-col">
                            <button
                              type="button"
                              disabled={isFirst}
                              onClick={() => handleMovePhase(idx, "up")}
                              className={`p-0.5 rounded text-slate-400 hover:text-white transition cursor-pointer ${
                                isFirst ? "opacity-20 cursor-not-allowed" : "hover:bg-white/10"
                              }`}
                              title="Move phase up (runs earlier)"
                            >
                              <ChevronUp className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              disabled={isLast}
                              onClick={() => handleMovePhase(idx, "down")}
                              className={`p-0.5 rounded text-slate-400 hover:text-white transition cursor-pointer ${
                                isLast ? "opacity-20 cursor-not-allowed" : "hover:bg-white/10"
                              }`}
                              title="Move phase down (runs later)"
                            >
                              <ChevronDown className="w-3 h-3" />
                            </button>
                          </div>
                        </div>

                        {/* Step Type Toggle (Study -> Review -> Knowledge Tester) */}
                        <button
                          type="button"
                          onClick={() => {
                            const nextType: GoalStepType = isSelfTest
                              ? "study"
                              : isReview
                              ? "self_test"
                              : "review";
                            handleUpdatePhase(idx, {
                              stepType: nextType,
                              enabled: true,
                              title: nextType === "self_test" && !phase.title.trim() ? "Knowledge Tester" : phase.title
                            });
                          }}
                          className={`px-2 py-1 rounded-md text-[10px] font-bold border transition cursor-pointer flex items-center gap-1 shrink-0 ${
                            isSelfTest
                              ? "bg-violet-600/30 text-violet-200 border-violet-400/50"
                              : isReview
                              ? "bg-cyan-600/25 text-cyan-200 border-cyan-400/50"
                              : "bg-white/5 text-slate-400 hover:text-cyan-300 border-white/10"
                          }`}
                          title="Cycle step type: Study -> Review (Anki Queue) -> Knowledge Tester"
                        >
                          {isSelfTest ? (
                            <ClipboardCheck className="w-3 h-3" />
                          ) : isReview ? (
                            <Link2 className="w-3 h-3" />
                          ) : (
                            <BookOpen className="w-3 h-3" />
                          )}
                          <span>{isSelfTest ? "Knowledge Tester" : isReview ? "Anki Review" : "Study"}</span>
                        </button>

                        {/* Activate / Inactivate Toggle for Knowledge Tester Step */}
                        {isSelfTest && (
                          <button
                            type="button"
                            role="switch"
                            aria-checked={isActivePhase}
                            onClick={() => handleUpdatePhase(idx, { enabled: !isActivePhase })}
                            className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-[10px] font-bold border transition cursor-pointer shrink-0 ${
                              isActivePhase
                                ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/40"
                                : "bg-slate-800/80 text-slate-400 border-white/10 hover:text-slate-200"
                            }`}
                            title={isActivePhase ? "Active step in session — click to inactivate" : "Inactive step — click to activate"}
                          >
                            <span className={`relative inline-flex h-3.5 w-6 shrink-0 rounded-full transition-colors ${
                              isActivePhase ? "bg-emerald-500" : "bg-slate-600"
                            }`}>
                              <span className={`inline-block h-2.5 w-2.5 mt-0.5 rounded-full bg-white shadow transition-transform ${
                                isActivePhase ? "translate-x-3" : "translate-x-0.5"
                              }`} />
                            </span>
                            <span>{isActivePhase ? "Active" : "Inactive"}</span>
                          </button>
                        )}

                        {/* Phase Title Input */}
                        <div className="flex-1 min-w-0">
                          <input
                            type="text"
                            value={phase.title}
                            onChange={(e) => handleUpdatePhase(idx, { title: e.target.value })}
                            placeholder={isSelfTest ? "e.g. Knowledge Tester: Module 2 MCQs & Review" : "e.g. 15m Concept Review & Carryover Notes"}
                            className="w-full text-xs px-2.5 py-1.5 bg-white/5 border border-white/5 rounded-md text-white focus:outline-none focus:border-indigo-400 font-medium"
                          />
                        </div>

                        {/* Step Carryover Note Toggle Button */}
                        <button
                          type="button"
                          onClick={() => setExpandedFormPhaseNoteIdx(isNoteOpen ? null : idx)}
                          className={`px-2 py-1 rounded-md text-[10px] font-bold border transition cursor-pointer flex items-center gap-1 shrink-0 ${
                            hasNote || isNoteOpen
                              ? "bg-amber-500/20 text-amber-300 border-amber-500/40"
                              : "bg-white/5 text-slate-400 hover:text-amber-300 border-white/10"
                          }`}
                          title={hasNote ? "View/edit step carryover note" : "Add session carryover note for this step"}
                        >
                          <StickyNote className="w-3 h-3" />
                          <span>{hasNote ? "Note" : "+ Note"}</span>
                        </button>

                        {/* Phase Duration Input */}
                        <div className="flex items-center gap-1 shrink-0">
                          <input
                            type="number"
                            min="1"
                            max="300"
                            value={phase.durationMinutes}
                            onChange={(e) => handleUpdatePhase(idx, { durationMinutes: Math.max(1, Number(e.target.value) || 5) })}
                            className="w-14 text-xs px-1.5 py-1.5 bg-white/5 border border-white/5 rounded-md text-white text-center font-mono font-bold focus:outline-none focus:border-indigo-400"
                            title={isSelfTest ? "Knowledge Tester duration (minutes)" : "Phase duration (minutes)"}
                          />
                          <span className="text-[10px] text-slate-400 font-medium">min</span>
                        </div>

                        {/* Delete Phase Button */}
                        <button
                          type="button"
                          onClick={() => handleDeletePhase(idx)}
                          className="p-1 text-slate-500 hover:text-rose-400 transition cursor-pointer shrink-0 rounded hover:bg-rose-500/10"
                          title="Remove this phase"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {/* Self Test Step Configuration: Assigned Link to Review/Read */}
                      {isSelfTest && (
                        <div className="ml-7 p-2 rounded-md bg-violet-950/35 border border-violet-500/25 flex flex-col sm:flex-row items-stretch sm:items-center gap-2 text-[10px]">
                          <div className="flex items-center gap-1.5 text-violet-200 font-semibold shrink-0">
                            <Link2 className="w-3 h-3 text-cyan-400" />
                            <span>Link to Review/Read:</span>
                          </div>
                          {availableFormLinks.length > 0 && (
                            <select
                              value={phase.assignedLinkNoteId || (phase.assignedLinkUrl ? "__custom__" : "")}
                              onChange={(e) => {
                                const val = e.target.value;
                                if (!val) {
                                  handleUpdatePhase(idx, { assignedLinkNoteId: undefined, assignedLinkUrl: undefined, assignedLinkTitle: undefined });
                                } else if (val === "__custom__") {
                                  handleUpdatePhase(idx, { assignedLinkNoteId: undefined });
                                } else {
                                  const picked = availableFormLinks.find(l => l.id === val);
                                  if (picked) {
                                    handleUpdatePhase(idx, {
                                      assignedLinkNoteId: picked.id,
                                      assignedLinkUrl: picked.url,
                                      assignedLinkTitle: picked.title
                                    });
                                  }
                                }
                              }}
                              className="flex-1 min-w-0 px-2 py-1 rounded bg-[#0c0e16] border border-violet-500/30 text-slate-200 focus:outline-none focus:border-cyan-400"
                            >
                              <option value="">Auto (any pending login-required links + MCQs)</option>
                              {availableFormLinks.map(l => (
                                <option key={l.id} value={l.id}>
                                  {l.requiresLogin ? "🔒 " : "🔗 "}{l.title}
                                </option>
                              ))}
                              <option value="__custom__">+ Custom link URL...</option>
                            </select>
                          )}
                          {(availableFormLinks.length === 0 || (!phase.assignedLinkNoteId && (phase.assignedLinkUrl !== undefined || availableFormLinks.length === 0))) && (
                            <div className="flex-1 flex items-center gap-1.5 min-w-0">
                              <input
                                type="url"
                                value={phase.assignedLinkUrl || ""}
                                onChange={(e) => handleUpdatePhase(idx, { assignedLinkUrl: e.target.value, assignedLinkNoteId: undefined })}
                                placeholder="Optional login link URL (e.g. https://coursera.org/...)"
                                className="flex-1 min-w-0 px-2 py-1 rounded bg-[#0c0e16] border border-white/10 text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                              />
                              <input
                                type="text"
                                value={phase.assignedLinkTitle || ""}
                                onChange={(e) => handleUpdatePhase(idx, { assignedLinkTitle: e.target.value })}
                                placeholder="Label (optional)"
                                className="w-28 px-2 py-1 rounded bg-[#0c0e16] border border-white/10 text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                              />
                            </div>
                          )}
                        </div>
                      )}

                      {/* Preview or Editor for Step Carryover Note */}
                      {isNoteOpen ? (
                        <div className="pl-7 pr-1 pt-1 space-y-1">
                          <textarea
                            rows={2}
                            value={phase.carryoverNote || ""}
                            onChange={(e) => handleUpdatePhase(idx, {
                              carryoverNote: e.target.value,
                              carryoverNoteDate: e.target.value.trim() ? new Date().toISOString() : undefined
                            })}
                            placeholder={`Carryover note for step "${phase.title || `Step ${idx + 1}`}" (where to start next time)...`}
                            className="w-full text-[11px] p-2 bg-[#141726] border border-amber-500/35 rounded-md text-amber-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                          />
                          <div className="flex justify-end">
                            <button
                              type="button"
                              onClick={() => setExpandedFormPhaseNoteIdx(null)}
                              className="text-[10px] font-bold text-amber-300 hover:text-white px-2 py-0.5 cursor-pointer"
                            >
                              Done
                            </button>
                          </div>
                        </div>
                      ) : hasNote ? (
                        <div
                          onClick={() => setExpandedFormPhaseNoteIdx(idx)}
                          className="ml-7 px-2 py-1 rounded bg-amber-500/10 border border-amber-500/20 text-[10px] text-amber-200/90 italic truncate cursor-pointer hover:bg-amber-500/15 flex items-center gap-1.5"
                          title="Click to edit step carryover note"
                        >
                          <StickyNote className="w-2.5 h-2.5 text-amber-400 shrink-0" />
                          <span className="truncate">"{phase.carryoverNote}"</span>
                        </div>
                      ) : null}
                    </div>
                  );
                })}

                {formPhases.length === 0 && (
                  <div className="text-center py-4 bg-white/[0.02] border border-dashed border-white/10 rounded-lg text-slate-400 text-xs">
                    No routine phases configured. Click a routine template above or add a custom phase below.
                  </div>
                )}
              </div>

              {/* Add Phase Input Bar */}
              <div className="space-y-1.5 pt-1">
                <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
                  <button
                    type="button"
                    onClick={() => {
                      const nextType: GoalStepType =
                        newPhaseType === "self_test"
                          ? "study"
                          : newPhaseType === "review"
                          ? "self_test"
                          : "review";
                      setNewPhaseType(nextType);
                      if (nextType === "review" && !newPhaseTitle.trim()) {
                        setNewPhaseTitle("Anki Study & Reading Review");
                        setNewPhaseDuration(15);
                      } else if (nextType === "self_test" && (!newPhaseTitle.trim() || newPhaseTitle === "Anki Study & Reading Review")) {
                        setNewPhaseTitle("Knowledge Tester");
                        setNewPhaseDuration(10);
                      } else if (
                        nextType === "study" &&
                        (newPhaseTitle === "Self Test: Material Quiz & Link Review" ||
                          newPhaseTitle === "Knowledge Tester" ||
                          newPhaseTitle === "Anki Study & Reading Review")
                      ) {
                        setNewPhaseTitle("");
                      }
                    }}
                    className={`px-2.5 py-2 rounded-lg border text-[11px] font-bold transition cursor-pointer flex items-center gap-1 shrink-0 ${
                      newPhaseType === "self_test"
                        ? "bg-violet-600/30 text-violet-200 border-violet-400/50"
                        : newPhaseType === "review"
                        ? "bg-cyan-600/25 text-cyan-200 border-cyan-400/50"
                        : "bg-[#0f111a] text-slate-300 hover:text-cyan-300 border-white/10"
                    }`}
                    title="Cycle step type: Study -> Review (Anki Queue) -> Knowledge Tester"
                  >
                    {newPhaseType === "self_test" ? (
                      <ClipboardCheck className="w-3.5 h-3.5" />
                    ) : newPhaseType === "review" ? (
                      <Link2 className="w-3.5 h-3.5" />
                    ) : (
                      <BookOpen className="w-3.5 h-3.5" />
                    )}
                    <span>{newPhaseType === "self_test" ? "Knowledge Tester" : newPhaseType === "review" ? "Anki Review" : "Study"}</span>
                  </button>

                  <input
                    type="text"
                    value={newPhaseTitle}
                    onChange={(e) => setNewPhaseTitle(e.target.value)}
                    placeholder={
                      newPhaseType === "self_test"
                        ? "Knowledge Tester step title..."
                        : newPhaseType === "review"
                        ? "Review step title (connects to Anki Queue)..."
                        : "Add custom phase (e.g. 15m Review, 35m Hands-on Lab, 10m Recap)..."
                    }
                    className="flex-1 min-w-[160px] text-xs p-2 bg-[#0f111a] border border-white/10 rounded-lg text-white focus:outline-none focus:border-indigo-400"
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleAddPhase();
                      }
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPhaseNoteInput(prev => !prev)}
                    className={`px-2 py-2 rounded-lg border text-[11px] font-bold transition cursor-pointer flex items-center gap-1 shrink-0 ${
                      showNewPhaseNoteInput || newPhaseCarryoverNote.trim()
                        ? "bg-amber-500/20 text-amber-300 border-amber-500/40"
                        : "bg-[#0f111a] text-slate-400 hover:text-amber-300 border-white/10"
                    }`}
                    title="Attach a carryover note when adding this step"
                  >
                    <StickyNote className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Note</span>
                  </button>
                  <div className="flex items-center gap-1 shrink-0">
                    <input
                      type="number"
                      min="1"
                      max="180"
                      value={newPhaseDuration}
                      onChange={(e) => setNewPhaseDuration(Math.max(1, Number(e.target.value) || 5))}
                      className="w-14 text-xs p-2 bg-[#0f111a] border border-white/10 rounded-lg text-white font-mono font-bold text-center focus:outline-none focus:border-indigo-400"
                    />
                    <span className="text-[10px] text-slate-400 font-medium">min</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleAddPhase()}
                    className={`px-3 py-2 text-white rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1 shrink-0 shadow-sm ${
                      newPhaseType === "self_test"
                        ? "bg-violet-600 hover:bg-violet-500"
                        : "bg-indigo-600 hover:bg-indigo-500"
                    }`}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{newPhaseType === "self_test" ? "Add Tester" : "Add Phase"}</span>
                  </button>
                </div>

                {newPhaseType === "self_test" && (
                  <div className="p-2 rounded-lg bg-violet-950/25 border border-violet-500/25 flex flex-col sm:flex-row items-stretch sm:items-center gap-2 text-[11px]">
                    <span className="text-violet-200 font-semibold flex items-center gap-1 shrink-0">
                      <Link2 className="w-3.5 h-3.5 text-cyan-400" />
                      <span>Login Link for Test Review:</span>
                    </span>
                    {availableFormLinks.length > 0 && (
                      <select
                        value={newPhaseAssignedLinkId}
                        onChange={(e) => setNewPhaseAssignedLinkId(e.target.value)}
                        className="flex-1 px-2 py-1 rounded bg-[#0f111a] border border-violet-500/30 text-slate-200 focus:outline-none focus:border-cyan-400"
                      >
                        <option value="">Auto (prompt pending login-required links + MCQs)</option>
                        {availableFormLinks.map(l => (
                          <option key={l.id} value={l.id}>
                            {l.requiresLogin ? "🔒 " : "🔗 "}{l.title}
                          </option>
                        ))}
                      </select>
                    )}
                    {!newPhaseAssignedLinkId && (
                      <div className="flex-1 flex items-center gap-1.5">
                        <input
                          type="url"
                          value={newPhaseAssignedLinkUrl}
                          onChange={(e) => setNewPhaseAssignedLinkUrl(e.target.value)}
                          placeholder="Optional link URL to study/review (e.g. Coursera lesson)"
                          className="flex-1 px-2 py-1 rounded bg-[#0f111a] border border-white/10 text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                        />
                        <input
                          type="text"
                          value={newPhaseAssignedLinkTitle}
                          onChange={(e) => setNewPhaseAssignedLinkTitle(e.target.value)}
                          placeholder="Link title"
                          className="w-28 px-2 py-1 rounded bg-[#0f111a] border border-white/10 text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                        />
                      </div>
                    )}
                  </div>
                )}

                {showNewPhaseNoteInput && (
                  <input
                    type="text"
                    value={newPhaseCarryoverNote}
                    onChange={(e) => setNewPhaseCarryoverNote(e.target.value)}
                    placeholder="Optional carryover note for this step (e.g. Start with Lab #2 ACL rules)..."
                    className="w-full text-[11px] px-2.5 py-1.5 bg-[#0f111a] border border-amber-500/35 rounded-lg text-amber-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                  />
                )}
              </div>
            </div>

            {/* Artifacts Goal Knowledge Tester & Study Material Notes Hub Option Toggle */}
            <div className="pt-3 border-t border-white/5" id="knowledge_hub_toggle_section">
              <div className="p-3 rounded-xl bg-gradient-to-r from-violet-950/40 to-indigo-950/30 border border-violet-800/30 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className={`p-2 rounded-lg transition-colors ${enableKnowledgeHub ? 'bg-violet-600 text-white' : 'bg-slate-800 text-slate-400'}`}>
                    <BookOpen className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-white">
                        Artifacts Knowledge Tester & Study Notes Hub
                      </span>
                      <span className={`text-[9px] px-2 py-0.5 rounded-full font-bold uppercase tracking-wider ${
                        enableKnowledgeHub 
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' 
                          : 'bg-slate-800 text-slate-400 border border-slate-700'
                      }`}>
                        {enableKnowledgeHub ? 'Enabled for this Goal' : 'Disabled / Off'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Enable technical cheat sheets, diagnostic assessment tests, and active recall flashcards. Turn off for clean simple workout/routine habits.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setEnableKnowledgeHub(!enableKnowledgeHub)}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                    enableKnowledgeHub ? 'bg-violet-600' : 'bg-slate-800'
                  }`}
                  role="switch"
                  aria-checked={enableKnowledgeHub}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                      enableKnowledgeHub ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            </div>

            {/* Custom Palette options */}
            <div className="flex items-center justify-between flex-wrap gap-3 pt-2 border-t border-white/5">
              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Marker Color:</span>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {presetColors.map((col) => (
                    <button
                      key={col}
                      type="button"
                      onClick={() => setColor(col)}
                      className={`w-5 h-5 rounded-full border transition-transform cursor-pointer ${
                        color === col ? "scale-125 border-white ring-2 ring-indigo-500/40" : "border-transparent opacity-85 hover:opacity-100"
                      }`}
                      style={{ backgroundColor: col }}
                      title={col}
                    />
                  ))}
                  {/* Custom Hex Color Picker */}
                  <label className="relative flex items-center justify-center w-5 h-5 rounded-full border border-dashed border-white/30 hover:border-white cursor-pointer bg-white/5 overflow-hidden ml-1" title="Pick custom color">
                    <input
                      type="color"
                      value={color}
                      onChange={(e) => setColor(e.target.value)}
                      className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
                    />
                    <span className="text-[9px] font-bold text-slate-400">+</span>
                  </label>
                  <span className="text-[10px] font-mono text-slate-400 uppercase ml-1">{color}</span>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCancelClick}
                  className="text-xs px-3 py-1.5 text-slate-400 hover:text-white font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  id="submit_new_goal_btn"
                  className="bg-indigo-600 hover:bg-indigo-500 text-white text-xs px-4 py-2 border border-white/5 rounded-lg font-bold shadow-lg shadow-indigo-600/20 transition cursor-pointer"
                >
                  {editingGoalId ? "Save Goal Changes" : "Create Goal Object"}
                </button>
              </div>
            </div>
          </form>
            )}
          </div>
        )}

        {/* Goals Grid Catalog Filtering & Controls */}
        <GoalCatalogBar
          goals={goals}
          statusFilter={statusFilter}
          onChangeStatusFilter={setStatusFilter}
          priorityFilter={priorityFilter}
          onChangePriorityFilter={setPriorityFilter}
          showConsistencyHeatmap={showConsistencyHeatmap}
          onToggleConsistencyHeatmap={() => setShowConsistencyHeatmap(prev => !prev)}
          sortByPriority={sortByPriority}
          onToggleSortByPriority={() => setSortByPriority(prev => !prev)}
        />

        {/* Collapsible GitHub-Style Habit Consistency Heatmap */}
        {showConsistencyHeatmap && goals.length > 0 && (
          <div className="mb-4 animate-fade-in">
            <HabitConsistencyHeatmap 
              goals={goals}
              events={events}
              onNavigateToDate={onNavigateToCalendar}
              title="Habit Consistency Heatmap"
              subtitle="GitHub-style visual activity matrix tracking habit streaks and routine consistency"
              showGoalFilter={true}
            />
          </div>
        )}

        {/* Goals Grid Catalog */}
        {goals.length === 0 ? (
          <div className="text-center py-6 text-slate-400 text-xs">
            No goals created yet. Use add form to get started.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {goals
              .filter(g => {
                if (statusFilter === "active") return !g.isPaused;
                if (statusFilter === "on_hold") return g.isPaused;
                return true;
              })
              .filter(g => priorityFilter === "all" || (g.priority || "normal") === priorityFilter)
              .sort((a, b) => {
                const isCompleted = (g: Goal) => {
                  const targetReached = (g.weeklyTarget || 0) > 0 && g.completedCount >= g.weeklyTarget;
                  const allChaptersDone = Array.isArray(g.chapters) && g.chapters.length > 0 && g.chapters.every((c) => c.completed);
                  return targetReached || allChaptersDone;
                };
                const compDiff = Number(isCompleted(a)) - Number(isCompleted(b));
                if (compDiff !== 0) return compDiff;
                const pausedDiff = Number(Boolean(a.isPaused)) - Number(Boolean(b.isPaused));
                if (pausedDiff !== 0) return pausedDiff;
                if (sortByPriority) {
                  const pScore = (p?: string) => p === "critical" ? 3 : p === "important" ? 2 : 1;
                  const diff = pScore(b.priority) - pScore(a.priority);
                  if (diff !== 0) return diff;
                }
                return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
              })
              .map((g) => {
              const countPercent = Math.min(Math.round((g.completedCount / g.weeklyTarget) * 100), 100);
              const gPriority = g.priority || "normal";

              // Check if goal is currently being actively studied
              const isCurrentlyStudying = activeTimerData?.isRunning && (
                (activeTimerData.goalId && activeTimerData.goalId === g.id) ||
                (activeTimerData.title && g.name && activeTimerData.title.toLowerCase().trim() === g.name.toLowerCase().trim())
              );

              // Check if goal has saved in-progress study time from earlier
              const goalSavedProgress = getSavedProgress(g.id, undefined, g.name);
              const hasSavedProgress = !isCurrentlyStudying && goalSavedProgress && goalSavedProgress.timeRemaining > 0 && goalSavedProgress.timeRemaining < goalSavedProgress.totalSec;
              const savedRemainingMins = hasSavedProgress ? Math.ceil(goalSavedProgress.timeRemaining / 60) : 0;
              const savedSpentMins = hasSavedProgress ? Math.floor((goalSavedProgress.totalSec - goalSavedProgress.timeRemaining) / 60) : 0;

              return (
                <div 
                  key={g.id} 
                  id={`goal_panel_card_${g.id}`}
                  className={`border rounded-xl p-4 flex flex-col justify-between transition relative overflow-hidden ${
                    isCurrentlyStudying
                      ? "border-emerald-500 bg-emerald-950/25 shadow-xl shadow-emerald-950/40 ring-2 ring-emerald-500/50 animate-pulse"
                      : hasSavedProgress
                      ? "border-amber-500/50 bg-amber-950/15 shadow-md shadow-amber-950/20"
                      : g.isPaused
                      ? "border-amber-500/40 bg-amber-950/20 hover:border-amber-500/60"
                      : gPriority === "critical"
                      ? "border-rose-500/30 bg-rose-950/10 hover:border-rose-500/50 hover:bg-rose-950/20 shadow-md shadow-rose-950/20"
                      : gPriority === "important"
                      ? "border-amber-500/30 bg-amber-950/10 hover:border-amber-500/50 hover:bg-amber-950/20"
                      : "border-white/10 bg-white/5 hover:bg-white/10 hover:border-white/20"
                  }`}
                >
                  <div className="space-y-1.5">
                    {/* Live Studying Now Banner Indicator */}
                    {isCurrentlyStudying && (
                      <div className="bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center justify-between gap-2 mb-1 shadow-xs">
                        <div className="flex items-center gap-1.5">
                          <span className="relative flex h-2.5 w-2.5">
                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500"></span>
                          </span>
                          <span className="tracking-wide uppercase font-extrabold text-emerald-200">Studying Now</span>
                        </div>
                        <span className="font-mono text-emerald-300 font-extrabold bg-emerald-500/20 px-1.5 py-0.5 rounded text-[10px]">
                          {Math.ceil((activeTimerData?.timeRemaining || 0) / 60)}m left
                        </span>
                      </div>
                    )}

                    {/* Saved In-Progress Study Time Banner */}
                    {hasSavedProgress && !isCurrentlyStudying && (
                      <div className="bg-amber-500/15 border border-amber-500/30 text-amber-200 px-2.5 py-1 rounded-lg text-[10px] font-bold flex items-center justify-between gap-2 mb-1">
                        <div className="flex items-center gap-1.5">
                          <Clock className="w-3 h-3 text-amber-400 shrink-0" />
                          <span>Session Paused ({savedSpentMins}m done)</span>
                        </div>
                        <span className="font-mono text-amber-300 font-bold bg-amber-500/20 px-1.5 py-0.2 rounded">
                          {savedRemainingMins}m left
                        </span>
                      </div>
                    )}

                    {/* On-Hold Status Banner */}
                    {g.isPaused && (
                      <div className="bg-amber-500/15 border border-amber-500/30 text-amber-200 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex items-center justify-between gap-2 mb-1">
                        <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                          <Pause className="w-3.5 h-3.5 text-amber-400 shrink-0 animate-pulse" />
                          <span className="font-bold text-amber-300">ON HOLD</span>
                          <span className="text-[10px] bg-amber-500/20 px-1.5 py-0.5 rounded border border-amber-500/30 text-amber-200 truncate">
                            {getPauseReasonLabel(g.pauseReason)}
                          </span>
                        </div>
                        <span className="text-[10px] text-amber-300 font-mono shrink-0">
                          {g.pauseUntil ? `Resumes ${new Date(g.pauseUntil).toLocaleDateString([], { month: "short", day: "numeric" })}` : "Indefinite"}
                        </span>
                      </div>
                    )}

                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full flex items-center gap-1.5" style={{ backgroundColor: `${g.color}25`, color: g.color }}>
                          {renderGoalIcon(g.icon, g.type, "w-3 h-3 shrink-0", { color: g.color })}
                          {g.category}
                        </span>

                        {/* Priority Badge */}
                        <span className={`text-[9px] font-extrabold uppercase px-2 py-0.5 rounded-full flex items-center gap-1 shadow-sm border ${
                          gPriority === "critical"
                            ? "bg-rose-500/20 text-rose-300 border-rose-500/40"
                            : gPriority === "important"
                            ? "bg-amber-500/20 text-amber-300 border-amber-500/40"
                            : "bg-slate-500/15 text-slate-400 border-white/10"
                        }`}>
                          {gPriority === "critical" && <span className="w-1.5 h-1.5 rounded-full bg-rose-400 animate-pulse" />}
                          {gPriority === "important" && <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />}
                          {gPriority === "normal" && <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />}
                          {gPriority.toUpperCase()}
                        </span>

                        {/* Cognitive Energy Load Badge */}
                        {(() => {
                          const eLvl = g.energyLevel || inferGoalEnergyLevel(g);
                          const eBadge = getEnergyBadgeData(eLvl);
                          return (
                            <span className={`text-[9px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1 border ${eBadge.bg}`}>
                              <span>{eBadge.icon}</span>
                              <span className="truncate">{eBadge.shortLabel}</span>
                            </span>
                          );
                        })()}
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          id={`edit_goal_btn_${g.id}`}
                          onClick={() => handleStartEdit(g)}
                          className="text-slate-400 hover:text-indigo-400 opacity-60 hover:opacity-100 p-1 rounded transition cursor-pointer"
                          title="Edit Goal"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          id={`delete_goal_btn_${g.id}`}
                          onClick={() => onDeleteGoal(g.id)}
                          className="text-slate-400 hover:text-red-400 opacity-60 hover:opacity-100 p-1 rounded transition cursor-pointer"
                          title="Delete Goal"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <h4 className="font-sans font-bold text-xs text-white tracking-tight leading-tight pt-1 flex items-center gap-2">
                      <div className="p-1 rounded bg-white/5 shrink-0 border border-white/10">
                        {renderGoalIcon(g.icon, g.type, "w-4 h-4", { color: g.color })}
                      </div>
                      <span className="flex-1 min-w-0 truncate">{g.name}</span>
                      {g.schedulingMode === "dynamic" && (
                        <span className="text-[9px] font-bold uppercase tracking-wider text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 px-1.5 py-0.5 rounded shrink-0">
                          Dynamic · AI Paced
                        </span>
                      )}
                    </h4>

                    {/* Goal Description Parameters list details */}
                    <div className="text-[10px] text-slate-300 space-y-0.5 font-medium select-none pt-1">
                      <p className="flex items-center gap-1 tabular-nums">
                        {renderGoalIcon(g.icon, g.type, "w-3.5 h-3.5 shrink-0", { color: g.color })}
                        {g.weeklyTarget} sessions per week
                        {g.schedulingMode === "dynamic" && (
                          <span className="text-emerald-300/90 font-semibold">(Coach-adjusted)</span>
                        )}
                      </p>
                      <p className="flex items-center gap-1 tabular-nums">
                        <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        {g.schedulingMode === "dynamic" && g.dynamicTimingStrategy ? (
                          <span>
                            {g.durationMinutes}m · Wkdays ~{formatDecimalHour(g.dynamicTimingStrategy.weekdayPreferredHour)} · Wkends ~{formatDecimalHour(g.dynamicTimingStrategy.weekendPreferredHour)}
                          </span>
                        ) : (
                          <span>
                            {g.durationMinutes} mins each (
                            {g.timePreference === TimePreference.EARLY_MORNING
                              ? "Early Morning"
                              : g.timePreference === TimePreference.MORNING
                              ? "Morning"
                              : g.timePreference === TimePreference.AFTERNOON
                              ? "Afternoon"
                              : g.timePreference === TimePreference.EVENING
                              ? "Evening"
                              : g.timePreference === TimePreference.NIGHT
                              ? "Night"
                              : g.timePreference === TimePreference.CUSTOM && g.customTimeStart && g.customTimeEnd
                              ? `${g.customTimeStart} - ${g.customTimeEnd}`
                              : "Any time"}
                            )
                          </span>
                        )}
                      </p>
                    </div>

                    {g.schedulingMode === "dynamic" && (
                      <div className="mt-1.5 p-2 rounded-lg bg-emerald-950/20 border border-emerald-500/25 space-y-1.5">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="text-[10px] text-emerald-200/90 leading-snug flex-1 min-w-0">
                            {g.dynamicReason || "AI Coach adapts weekly frequency and weekday/weekend timing using Priority > Consistency & Quiz Mastery."}
                          </span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {onReevaluateDynamicGoals && (
                              <button
                                type="button"
                                disabled={reevaluatingGoalId === g.id}
                                onClick={async () => {
                                  setReevaluatingGoalId(g.id);
                                  try {
                                    await onReevaluateDynamicGoals(g.id);
                                  } finally {
                                    setReevaluatingGoalId(null);
                                  }
                                }}
                                className="px-2 py-0.5 rounded bg-emerald-600/25 hover:bg-emerald-600/40 border border-emerald-500/35 text-[9px] font-bold text-emerald-200 flex items-center gap-1 transition cursor-pointer disabled:opacity-50"
                                title="Re-evaluate weekly sessions & study-flow timing with AI Coach"
                              >
                                <RefreshCw className={`w-2.5 h-2.5 ${reevaluatingGoalId === g.id ? "animate-spin" : ""}`} />
                                <span>{reevaluatingGoalId === g.id ? "Evaluating..." : "Re-evaluate Pace"}</span>
                              </button>
                            )}
                            {g.dynamicAdjustments && g.dynamicAdjustments.length > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedDynamicHistoryGoalId((prev) => (prev === g.id ? null : g.id))
                                }
                                className="px-1.5 py-0.5 rounded bg-white/5 hover:bg-white/10 border border-white/10 text-[9px] font-semibold text-slate-300 cursor-pointer"
                              >
                                {expandedDynamicHistoryGoalId === g.id
                                  ? "Hide Log"
                                  : `Coach Log (${g.dynamicAdjustments.length})`}
                              </button>
                            )}
                          </div>
                        </div>

                        {expandedDynamicHistoryGoalId === g.id && g.dynamicAdjustments && g.dynamicAdjustments.length > 0 && (
                          <div className="pt-1.5 border-t border-white/10 space-y-1 max-h-28 overflow-y-auto">
                            {g.dynamicAdjustments.map((entry, idx) => (
                              <div key={idx} className="text-[9.5px] text-slate-300 flex items-start justify-between gap-2 bg-black/25 px-2 py-1 rounded">
                                <div className="min-w-0">
                                  <span className="font-bold text-emerald-300 tabular-nums">
                                    {entry.previousTarget === 0
                                      ? `Started ${entry.newTarget}x/wk`
                                      : `${entry.previousTarget}x → ${entry.newTarget}x/wk`}
                                  </span>
                                  <span className="text-slate-400 mx-1">·</span>
                                  <span className="uppercase text-[8.5px] font-bold text-slate-300">
                                    {entry.priorityAtChange}
                                  </span>
                                  <p className="text-[9px] text-slate-400 leading-snug">{entry.reason}</p>
                                </div>
                                <span className="text-[8.5px] font-mono text-slate-500 shrink-0">
                                  {new Date(entry.date).toLocaleDateString([], { month: "short", day: "numeric" })}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Target Exam / Milestone Countdown Widget */}
                    {g.targetExamDate && (() => {
                      const examDate = new Date(g.targetExamDate);
                      const diffDays = Math.ceil((examDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
                      const totalPlannedHours = (g.weeklyTarget * (g.durationMinutes || 60) * Math.max(1, Math.round(diffDays / 7))) / 60;
                      const targetHours = g.targetTotalHours || 40;
                      const isBehind = totalPlannedHours < targetHours;

                      return (
                        <div className="p-2.5 bg-gradient-to-r from-purple-950/40 to-indigo-950/40 border border-purple-500/30 rounded-xl text-xs space-y-1 mt-2">
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-purple-200 flex items-center gap-1.5 text-[11px]">
                              <span>🎯</span>
                              <span className="truncate">{g.targetExamTitle || "Exam / Target Deadline"}</span>
                            </span>
                            <span className={`text-[10px] font-mono font-bold px-1.5 py-0.2 rounded ${
                              diffDays <= 7 ? "bg-rose-500/20 text-rose-300" : diffDays <= 30 ? "bg-amber-500/20 text-amber-300" : "bg-purple-500/20 text-purple-300"
                            }`}>
                              {diffDays > 0 ? `${diffDays}d left` : "Today / Due"}
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-300 flex items-center justify-between">
                            <span>Pace: {g.weeklyTarget}x/wk ({(g.weeklyTarget * (g.durationMinutes || 60) / 60).toFixed(1)}h/wk)</span>
                            <span>Target: {targetHours}h</span>
                          </div>
                          {isBehind && diffDays > 0 && (
                            <div className="text-[9.5px] text-amber-300 font-medium">
                              ⚠️ Projected {totalPlannedHours.toFixed(0)}h of {targetHours}h. Recommended pace: {Math.ceil(targetHours / Math.max(1, diffDays / 7))}h/wk.
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {/* Syllabus / Chapter Progress Widget */}
                    {g.chapters && g.chapters.length > 0 && (() => {
                      const completedChs = g.chapters.filter(c => c.completed).length;
                      const chPercent = Math.round((completedChs / g.chapters.length) * 100);

                      return (
                        <div className="p-2.5 bg-[#0a0c16] border border-white/10 rounded-xl text-xs space-y-1.5 mt-2">
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-bold text-slate-300 uppercase tracking-wider flex items-center gap-1">
                              <BookOpen className="w-3 h-3 text-indigo-400" />
                              <span>Syllabus Progress</span>
                            </span>
                            <span className="text-[10px] font-mono text-indigo-300">
                              {completedChs}/{g.chapters.length} ({chPercent}%)
                            </span>
                          </div>
                          <div className="w-full bg-white/10 h-1 rounded-full overflow-hidden">
                            <div className="h-full bg-indigo-500 transition-all duration-300" style={{ width: `${chPercent}%` }} />
                          </div>
                          <div className="space-y-1 max-h-24 overflow-y-auto pr-1">
                            {g.chapters.map((ch, idx) => (
                              <label key={ch.id} className="flex items-center gap-1.5 text-[10px] text-slate-300 cursor-pointer select-none">
                                <input
                                  type="checkbox"
                                  checked={ch.completed}
                                  onChange={() => {
                                    const updatedChapters = g.chapters?.map(c => c.id === ch.id ? { ...c, completed: !c.completed } : c) || [];
                                    onEditGoal(g.id, { chapters: updatedChapters });
                                  }}
                                  className="rounded border-white/20 text-indigo-600 bg-slate-900 w-3 h-3 cursor-pointer"
                                />
                                <span className={`truncate ${ch.completed ? "line-through text-slate-500" : "font-medium"}`}>
                                  {idx + 1}. {ch.title}
                                </span>
                              </label>
                            ))}
                          </div>
                        </div>
                      );
                    })()}

                    {/* Goal Knowledge Tester & Study Material Notes Hub Card Trigger */}
                    {(() => {
                      const isHubActive = g.enableKnowledgeHub !== undefined 
                        ? g.enableKnowledgeHub 
                        : (g.type === GoalType.STUDY || (g.chapters && g.chapters.length > 0));
                      if (!isHubActive) return null;

                      const hub = g.knowledgeHub;
                      const notesCount = hub?.notes?.length || 0;
                      const testsCount = hub?.tests?.length || 0;
                      const flashcardsCount = hub?.flashcards?.length || 0;
                      const dueCardsCount = (hub?.flashcards || []).filter(c => isFlashcardDue(c)).length;
                      const dueReadingsCount = (hub?.notes || []).filter(
                        n => isTrackedReadingNote(n) && isReadingLinkDue(n)
                      ).length;
                      const totalSrsDue = dueCardsCount + dueReadingsCount;
                      const masteryScore = hub?.overallMasteryScore || 0;
                      const existingTesterStep = (g.subtasks || []).find(s => isKnowledgeTesterStep(s));
                      const isTesterStepActive = existingTesterStep ? isStepActive(existingTesterStep) : false;

                      return (
                        <div className="p-2.5 bg-gradient-to-r from-violet-950/40 via-[#15172b] to-indigo-950/40 border border-violet-800/30 rounded-xl space-y-2 mt-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] font-bold text-violet-300 uppercase tracking-wider flex items-center gap-1.5">
                              <BookOpen className="w-3.5 h-3.5 text-violet-400" />
                              <span>Knowledge Hub & Tester</span>
                            </span>
                            <div className="flex items-center gap-1.5">
                              {totalSrsDue > 0 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setKnowledgeHubInitialTab(dueCardsCount > 0 ? "flashcards" : "notes");
                                    setKnowledgeHubGoal(g);
                                  }}
                                  className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/30 transition cursor-pointer"
                                  title={`${dueCardsCount} flashcards & ${dueReadingsCount} readings due`}
                                >
                                  {totalSrsDue} Due
                                </button>
                              )}
                              <button
                                type="button"
                                role="switch"
                                aria-checked={isTesterStepActive}
                                onClick={() => handleToggleKnowledgeTesterStep(g)}
                                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[9px] font-bold border transition cursor-pointer ${
                                  isTesterStepActive
                                    ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/35"
                                    : "bg-slate-800/80 text-slate-400 border-white/10 hover:text-slate-200"
                                }`}
                                title={
                                  existingTesterStep
                                    ? (isTesterStepActive ? "Knowledge Tester step is Active — click to inactivate" : "Knowledge Tester step is Inactive — click to activate")
                                    : "Add Knowledge Tester as an active step in Subtasks"
                                }
                              >
                                <span className={`relative inline-flex h-3 w-5 shrink-0 rounded-full transition-colors ${
                                  isTesterStepActive ? "bg-emerald-500" : "bg-slate-600"
                                }`}>
                                  <span className={`inline-block h-2 w-2 mt-0.5 rounded-full bg-white shadow transition-transform ${
                                    isTesterStepActive ? "translate-x-2.5" : "translate-x-0.5"
                                  }`} />
                                </span>
                                <span>{isTesterStepActive ? "Tester Active" : "Tester Off"}</span>
                              </button>
                              <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-amber-500/15 text-amber-300 border border-amber-500/20">
                                {masteryScore}% Mastery
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center justify-between text-[11px] text-slate-300">
                            <div className="flex items-center gap-2 text-slate-400 text-[10px]">
                              <span>📝 {notesCount} Notes</span>
                              <span>•</span>
                              <span>🧪 {testsCount} Tests</span>
                              <span>•</span>
                              <span>⚡ {flashcardsCount} Cards</span>
                            </div>

                            <button
                              type="button"
                              onClick={() => {
                                setKnowledgeHubInitialTab("notes");
                                setKnowledgeHubGoal(g);
                              }}
                              className="px-2.5 py-1 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-[10px] font-bold shadow-md shadow-violet-900/30 flex items-center gap-1 transition-all cursor-pointer"
                            >
                              <span>Open Hub</span>
                              <ArrowRight className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })()}

                    {/* Subtasks Section */}
                    <div className="pt-3 border-t border-white/5 mt-3 space-y-2" id={`goal_subtasks_sec_${g.id}`}>
                      {(() => {
                        const subtasksList = g.subtasks || [];
                        const activeSubtasksList = subtasksList.filter(s => isStepActive(s));
                        const inactiveCount = subtasksList.length - activeSubtasksList.length;
                        const totalAllocated = activeSubtasksList.reduce((acc, s) => acc + (s.durationMinutes || 0), 0);
                        const targetMins = g.durationMinutes || 45;
                        const completedCount = activeSubtasksList.filter(s => s.completed).length;
                        const pct = activeSubtasksList.length > 0 ? Math.round((completedCount / activeSubtasksList.length) * 100) : 0;
                        const isGenerating = generatingMilestonesGoalId === g.id;

                        return (
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between gap-1 flex-wrap">
                              <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest block">
                                Subtasks / Milestones {subtasksList.length > 1 ? "· Drag to reorder" : ""}
                              </span>

                              <div className="flex items-center gap-1.5">
                                {totalAllocated > 0 && (
                                  <span className={`text-[9px] font-mono font-bold ${
                                    totalAllocated > targetMins ? "text-amber-400" : "text-emerald-400"
                                  }`}>
                                    {totalAllocated}m / {targetMins}m
                                  </span>
                                )}

                                {/* AI Milestone Breakdown Button */}
                                <button
                                  type="button"
                                  onClick={() => handleGenerateGoalMilestones(g)}
                                  disabled={isGenerating}
                                  className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-indigo-600/30 hover:bg-indigo-600 text-indigo-200 hover:text-white border border-indigo-400/40 transition flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                  title="Auto-break this goal into 3-4 structured study milestones"
                                >
                                  {isGenerating ? (
                                    <>
                                      <Loader2 className="w-2.5 h-2.5 animate-spin text-indigo-300" />
                                      <span>AI Steps...</span>
                                    </>
                                  ) : (
                                    <>
                                      <Wand2 className="w-2.5 h-2.5 text-amber-300" />
                                      <span>AI Steps</span>
                                    </>
                                  )}
                                </button>
                              </div>
                            </div>

                            {/* Mini Segmented Progress Bar */}
                            {subtasksList.length > 0 && (
                              <div className="space-y-1">
                                <div className="flex gap-1 w-full h-1.5 rounded-full overflow-hidden bg-black/40 p-0.2">
                                  {activeSubtasksList.map((st, sIdx) => (
                                    <div
                                      key={st.id || sIdx}
                                      className={`h-full rounded-full transition-all duration-300 flex-1 ${
                                        st.completed ? "bg-emerald-400" : isKnowledgeTesterStep(st) ? "bg-violet-400/30" : "bg-white/10"
                                      }`}
                                      title={`${st.title} (${st.durationMinutes || 10}m) - ${st.completed ? "Done" : "Pending"}`}
                                    />
                                  ))}
                                </div>
                                <div className="flex items-center justify-between text-[9px] font-mono text-slate-400 px-0.5">
                                  <span>
                                    {completedCount} of {activeSubtasksList.length} completed
                                    {inactiveCount > 0 ? ` (${inactiveCount} inactive)` : ""}
                                  </span>
                                  <span className={pct === 100 && activeSubtasksList.length > 0 ? "text-emerald-400 font-bold" : "text-slate-400"}>{pct}%</span>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })()}
                      
                      {g.subtasks && g.subtasks.length > 0 ? (() => {
                        const firstPendingStepId = g.subtasks.find(s => isStepActive(s) && !s.completed)?.id || null;
                        return (
                        <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
                          {g.subtasks.map((sub, sIdx) => {
                            const isEditing = editingMilestoneId === sub.id;
                            const isEditingNote = editingSubtaskNote?.goalId === g.id && editingSubtaskNote.stepId === sub.id;
                            const hasStepNote = Boolean(sub.carryoverNote && sub.carryoverNote.trim().length > 0);
                            const isTesterStep = isKnowledgeTesterStep(sub);
                            const isStepEnabled = isStepActive(sub);
                            const isCurrentActiveStep = sub.id === firstPendingStepId;
                            const isDraggingThis = draggedGoalMilestone?.goalId === g.id && draggedGoalMilestone.index === sIdx;
                            const isDropTarget = dragOverGoalMilestone?.goalId === g.id && dragOverGoalMilestone.index === sIdx && draggedGoalMilestone?.goalId === g.id && draggedGoalMilestone.index !== sIdx;

                            return (
                              <div
                                key={sub.id}
                                onDragOver={(e) => {
                                  if (draggedGoalMilestone?.goalId !== g.id) return;
                                  e.preventDefault();
                                  e.dataTransfer.dropEffect = "move";
                                  if (dragOverGoalMilestone?.goalId !== g.id || dragOverGoalMilestone.index !== sIdx) {
                                    setDragOverGoalMilestone({ goalId: g.id, index: sIdx });
                                  }
                                }}
                                onDrop={(e) => {
                                  e.preventDefault();
                                  if (draggedGoalMilestone?.goalId === g.id && draggedGoalMilestone.index !== sIdx) {
                                    handleReorderGoalMilestones(g, draggedGoalMilestone.index, sIdx);
                                  }
                                  setDraggedGoalMilestone(null);
                                  setDragOverGoalMilestone(null);
                                }}
                                onDragEnd={() => {
                                  setDraggedGoalMilestone(null);
                                  setDragOverGoalMilestone(null);
                                }}
                                className={`group px-2 py-1.5 rounded-lg border transition space-y-1 ${
                                  !isStepEnabled
                                    ? "bg-slate-900/35 border-dashed border-white/10 opacity-60"
                                    : isCurrentActiveStep
                                    ? "bg-indigo-950/35 hover:bg-indigo-950/50 border-indigo-400/45"
                                    : isTesterStep
                                    ? "bg-violet-950/30 hover:bg-violet-950/45 border-violet-500/35"
                                    : "bg-black/20 hover:bg-black/35 border-white/5"
                                } ${isDraggingThis ? "opacity-40" : ""} ${
                                  isDropTarget ? "ring-2 ring-indigo-400/80 border-indigo-400 bg-indigo-950/35" : ""
                                }`}
                              >
                                <div className="flex items-center justify-between gap-1">
                                  <div className="flex items-center gap-1.5 flex-1 min-w-0">
                                    <span
                                      draggable={!isEditing && !isEditingNote}
                                      onDragStart={(e) => {
                                        setDraggedGoalMilestone({ goalId: g.id, index: sIdx });
                                        e.dataTransfer.effectAllowed = "move";
                                        e.dataTransfer.setData("text/plain", String(sIdx));
                                      }}
                                      className="p-0.5 text-slate-500 hover:text-indigo-300 cursor-grab active:cursor-grabbing shrink-0 opacity-60 group-hover:opacity-100"
                                      title="Drag step to reorder"
                                    >
                                      <GripVertical className="w-3 h-3" />
                                    </span>
                                    <span className="text-[9px] font-mono text-slate-500 w-3 text-center shrink-0">
                                      {sIdx + 1}
                                    </span>
                                    <input
                                      type="checkbox"
                                      checked={sub.completed}
                                      disabled={!isStepEnabled}
                                      onChange={() => {
                                        const updatedSubtasks = g.subtasks?.map(s => 
                                          s.id === sub.id ? { ...s, completed: !s.completed } : s
                                        ) || [];
                                        handleUpdateGoalSubtasksSynced(g.id, updatedSubtasks);
                                      }}
                                      className="rounded border-white/10 text-indigo-600 focus:ring-indigo-500/20 bg-[#0f111a] w-3 h-3 cursor-pointer shrink-0 disabled:opacity-40"
                                    />

                                    {isTesterStep && (
                                      <span className={`px-1.5 py-0.2 rounded text-[8px] font-bold uppercase tracking-wider border shrink-0 ${
                                        isStepEnabled
                                          ? "bg-violet-500/25 text-violet-200 border-violet-400/40"
                                          : "bg-slate-800 text-slate-400 border-white/10"
                                      }`}>
                                        Knowledge Tester
                                      </span>
                                    )}

                                    {isEditing ? (
                                      <form
                                        onSubmit={(e) => {
                                          e.preventDefault();
                                          if (editingMilestoneText.trim()) {
                                            const updatedSubtasks = g.subtasks?.map(s => 
                                              s.id === sub.id ? { ...s, title: editingMilestoneText.trim() } : s
                                            ) || [];
                                            handleUpdateGoalSubtasksSynced(g.id, updatedSubtasks);
                                          }
                                          setEditingMilestoneId(null);
                                        }}
                                        className="flex items-center gap-1 flex-1 min-w-0"
                                      >
                                        <input
                                          type="text"
                                          autoFocus
                                          value={editingMilestoneText}
                                          onChange={(e) => setEditingMilestoneText(e.target.value)}
                                          onKeyDown={(e) => {
                                            if (e.key === "Escape") setEditingMilestoneId(null);
                                          }}
                                          className="flex-1 bg-black text-[10px] text-white px-1 py-0.5 rounded border border-indigo-500 focus:outline-none"
                                        />
                                        <button type="submit" className="text-emerald-400 hover:text-emerald-300 p-0.5">
                                          <Check className="w-2.5 h-2.5" />
                                        </button>
                                        <button type="button" onClick={() => setEditingMilestoneId(null)} className="text-slate-400 hover:text-white p-0.5">
                                          <X className="w-2.5 h-2.5" />
                                        </button>
                                      </form>
                                    ) : (
                                        <span 
                                          onDoubleClick={() => {
                                            setEditingMilestoneId(sub.id);
                                            setEditingMilestoneText(sub.title);
                                          }}
                                          className={`text-[10px] truncate flex-1 min-w-0 cursor-pointer ${
                                            !isStepEnabled
                                              ? "text-slate-400 font-medium"
                                              : sub.completed
                                              ? "line-through text-slate-500 font-medium"
                                              : "text-slate-200 font-semibold"
                                          }`}
                                          title="Double-click to edit milestone"
                                        >
                                          {sub.title}
                                        </span>
                                      )}
                                      {isCurrentActiveStep && !isEditing && (
                                        <span className="px-1.5 py-0.2 rounded text-[8px] font-bold uppercase tracking-wider bg-emerald-500/20 text-emerald-300 border border-emerald-500/35 shrink-0">
                                          Current
                                        </span>
                                      )}
                                    </div>

                                  <div className="flex items-center gap-1 shrink-0">
                                    {/* Knowledge Tester Activate / Inactivate Switch & Open Launcher */}
                                    {isTesterStep && (
                                      <>
                                        {isStepEnabled && (
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setKnowledgeHubInitialTab("tester");
                                              setKnowledgeHubGoal(g);
                                            }}
                                            className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-violet-600/80 hover:bg-violet-500 text-white transition cursor-pointer shrink-0"
                                            title="Open Knowledge Tester"
                                          >
                                            Test
                                          </button>
                                        )}
                                        <button
                                          type="button"
                                          role="switch"
                                          aria-checked={isStepEnabled}
                                          onClick={() => handleToggleStepEnabled(g, sub.id)}
                                          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[8px] font-bold border transition cursor-pointer shrink-0 ${
                                            isStepEnabled
                                              ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/35"
                                              : "bg-slate-800 text-slate-400 border-white/15 hover:text-white"
                                          }`}
                                          title={isStepEnabled ? "Active — click to inactivate Knowledge Tester step" : "Inactive — click to activate Knowledge Tester step"}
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
                                      </>
                                    )}

                                    {/* Reorder Buttons */}
                                    {sIdx > 0 && (
                                      <button
                                        type="button"
                                        onClick={() => handleMoveMilestone(g, sub.id, "up")}
                                        className="p-0.5 text-slate-500 hover:text-white opacity-40 group-hover:opacity-100 transition cursor-pointer"
                                        title="Move up"
                                      >
                                        <ArrowUp className="w-2.5 h-2.5" />
                                      </button>
                                    )}
                                    {sIdx < (g.subtasks?.length || 0) - 1 && (
                                      <button
                                        type="button"
                                        onClick={() => handleMoveMilestone(g, sub.id, "down")}
                                        className="p-0.5 text-slate-500 hover:text-white opacity-40 group-hover:opacity-100 transition cursor-pointer"
                                        title="Move down"
                                      >
                                        <ArrowDown className="w-2.5 h-2.5" />
                                      </button>
                                    )}

                                    {/* Per-Step Carryover Note Button */}
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        if (isEditingNote) {
                                          setEditingSubtaskNote(null);
                                        } else {
                                          setEditingSubtaskNote({
                                            goalId: g.id,
                                            stepId: sub.id,
                                            text: sub.carryoverNote || ""
                                          });
                                        }
                                      }}
                                      className={`min-h-[26px] px-1.5 py-0.5 rounded-md text-[9px] font-bold border transition cursor-pointer flex items-center gap-1 shrink-0 ${
                                        hasStepNote || isEditingNote
                                          ? "text-amber-200 bg-amber-500/25 border-amber-400/50"
                                          : "text-slate-300 bg-white/5 hover:bg-amber-500/15 hover:text-amber-200 border-white/10 hover:border-amber-400/40"
                                      }`}
                                      title={hasStepNote ? "Edit step carryover note" : "Add carryover note for this step"}
                                    >
                                      <StickyNote className="w-3 h-3 shrink-0" />
                                      <span>{hasStepNote ? "Note" : "+ Note"}</span>
                                    </button>

                                    {/* Edit Title Button */}
                                    {!isEditing && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setEditingMilestoneId(sub.id);
                                          setEditingMilestoneText(sub.title);
                                        }}
                                        className="p-0.5 text-slate-500 hover:text-indigo-300 opacity-0 group-hover:opacity-100 transition cursor-pointer"
                                        title="Edit title"
                                      >
                                        <Pencil className="w-2.5 h-2.5" />
                                      </button>
                                    )}

                                    {/* Time allocation pill */}
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const currentMins = sub.durationMinutes || 10;
                                        const nextMins = currentMins >= 60 ? 5 : currentMins + 5;
                                        const updatedSubtasks = g.subtasks?.map(s => 
                                          s.id === sub.id ? { ...s, durationMinutes: nextMins } : s
                                        ) || [];
                                        handleUpdateGoalSubtasksSynced(g.id, updatedSubtasks);
                                      }}
                                      className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold border transition shrink-0 cursor-pointer ${
                                        isStepEnabled
                                          ? "bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-300 border-indigo-500/30"
                                          : "bg-slate-800/70 text-slate-500 border-white/10 line-through"
                                      }`}
                                      title={isStepEnabled ? "Click to adjust duration (+5m)" : "Inactive step (excluded from timer budget)"}
                                    >
                                      {sub.durationMinutes ? `${sub.durationMinutes}m` : "+time"}
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => {
                                        const updatedSubtasks = g.subtasks?.filter(s => s.id !== sub.id) || [];
                                        handleUpdateGoalSubtasksSynced(g.id, updatedSubtasks);
                                      }}
                                      className="text-slate-500 hover:text-red-400 opacity-0 group-hover:opacity-100 transition p-0.5 cursor-pointer shrink-0"
                                      title="Delete Subtask"
                                    >
                                      <X className="w-2.5 h-2.5" />
                                    </button>
                                  </div>
                                </div>

                                {/* Per-Step Carryover Note Editor or Saved Preview */}
                                {isEditingNote ? (
                                  <div className="pl-4 pt-1 space-y-1.5">
                                    <textarea
                                      rows={2}
                                      autoFocus
                                      value={editingSubtaskNote.text}
                                      onChange={(e) => setEditingSubtaskNote({ goalId: g.id, stepId: sub.id, text: e.target.value })}
                                      onKeyDown={(e) => {
                                        if (e.key === "Escape") setEditingSubtaskNote(null);
                                      }}
                                      placeholder={`Session carryover note for "${sub.title}"...`}
                                      className="w-full text-[10px] p-1.5 rounded bg-[#0f111a] border border-amber-500/40 text-amber-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                                    />
                                    <div className="flex items-center justify-between gap-2">
                                      {hasStepNote ? (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            handleSaveGoalStepCarryoverNote(g, sub.id, sub.title, "");
                                            setEditingSubtaskNote(null);
                                          }}
                                          className="text-[9px] font-semibold text-rose-400 hover:text-rose-300 cursor-pointer"
                                        >
                                          Clear Note
                                        </button>
                                      ) : <span />}
                                      <div className="flex items-center gap-1.5">
                                        <button
                                          type="button"
                                          onClick={() => setEditingSubtaskNote(null)}
                                          className="px-2 py-0.5 text-[9px] text-slate-400 hover:text-white cursor-pointer"
                                        >
                                          Cancel
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            handleSaveGoalStepCarryoverNote(g, sub.id, sub.title, editingSubtaskNote.text);
                                            setEditingSubtaskNote(null);
                                          }}
                                          className="px-2 py-0.5 rounded bg-amber-600 hover:bg-amber-500 text-white text-[9px] font-bold flex items-center gap-0.5 cursor-pointer"
                                        >
                                          <Check className="w-2.5 h-2.5" />
                                          <span>Save Note</span>
                                        </button>
                                      </div>
                                    </div>
                                  </div>
                                ) : hasStepNote ? (
                                  <div
                                    onClick={() => setEditingSubtaskNote({ goalId: g.id, stepId: sub.id, text: sub.carryoverNote || "" })}
                                    className="ml-4 px-2 py-1 rounded bg-amber-500/10 border border-amber-500/20 text-[10px] text-amber-200/90 flex items-start justify-between gap-1.5 cursor-pointer hover:bg-amber-500/15 transition"
                                    title="Click to edit this step's carryover note"
                                  >
                                    <span className="italic break-words leading-snug">
                                      📝 "{sub.carryoverNote}"
                                    </span>
                                    {sub.carryoverNoteDate && (
                                      <span className="text-[8px] font-mono text-amber-400/75 shrink-0 mt-0.5">
                                        {new Date(sub.carryoverNoteDate).toLocaleDateString([], { month: "short", day: "numeric" })}
                                      </span>
                                    )}
                                  </div>
                                ) : null}

                                {isTesterStep && (sub.assignedLinkTitle || sub.assignedLinkUrl || typeof sub.lastTestScore === "number") && (
                                  <div className="ml-4 flex items-center gap-2 flex-wrap text-[9px] text-violet-200/90">
                                    {(sub.assignedLinkTitle || sub.assignedLinkUrl) && (
                                      <span className="inline-flex items-center gap-1 text-cyan-300 truncate max-w-[180px]">
                                        <Link2 className="w-2.5 h-2.5 shrink-0" />
                                        <span className="truncate">{sub.assignedLinkTitle || sub.assignedLinkUrl}</span>
                                      </span>
                                    )}
                                    {typeof sub.lastTestScore === "number" && (
                                      <span className="px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300 font-mono font-bold">
                                        Last: {sub.lastTestScore}%
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                        );
                      })() : (
                        <p className="text-[9px] text-slate-500 italic">No milestones defined yet. Click "AI Steps" or add one below.</p>
                      )}

                      {(() => {
                        const isSelfTestNew = Boolean(newSubtaskIsSelfTestForGoal[g.id]);
                        const goalUrlOptions = [
                          ...(g.knowledgeHub?.notes?.filter(n => n.category === "url" && n.url) || []).map(n => ({
                            id: n.id,
                            title: n.title,
                            url: n.url!,
                            requiresLogin: Boolean(n.requiresLogin)
                          })),
                          ...(g.resourceLink ? [{ id: "goal_portal", title: g.resourceLabel || "Course Portal", url: g.resourceLink, requiresLogin: true }] : [])
                        ];
                        return (
                          <form 
                            onSubmit={(e) => {
                              e.preventDefault();
                              const form = e.currentTarget;
                              const input = form.elements.namedItem("subtaskTitle") as HTMLInputElement;
                              const durInput = form.elements.namedItem("subtaskMins") as HTMLInputElement;
                              const rawTitle = input.value.trim();
                              const title = rawTitle || (isSelfTestNew ? "Knowledge Tester" : "");
                              if (!title) return;
                              const mins = Math.max(1, parseInt(durInput?.value) || (isSelfTestNew ? 10 : 15));
                              const stepNoteText = (newSubtaskNoteForGoal[g.id] || "").trim();
                              const selectedLinkId = newSubtaskLinkForGoal[g.id] || "";
                              const pickedLink = selectedLinkId ? goalUrlOptions.find(l => l.id === selectedLinkId) : undefined;
                              
                              const newSub: SubTask = {
                                id: `sub_${Date.now()}`,
                                title,
                                durationMinutes: mins,
                                completed: false,
                                enabled: true,
                                ...(isSelfTestNew ? { stepType: "self_test" as GoalStepType } : {}),
                                ...(isSelfTestNew && pickedLink ? {
                                  assignedLinkNoteId: pickedLink.id,
                                  assignedLinkUrl: pickedLink.url,
                                  assignedLinkTitle: pickedLink.title
                                } : {}),
                                ...(stepNoteText ? {
                                  carryoverNote: stepNoteText,
                                  carryoverNoteDate: new Date().toISOString()
                                } : {})
                              };
                              const updatedSubtasks = [...(g.subtasks || []), newSub];
                              handleUpdateGoalSubtasksSynced(g.id, updatedSubtasks);
                              input.value = "";
                              if (durInput) durInput.value = "15";
                              setNewSubtaskNoteForGoal(prev => ({ ...prev, [g.id]: "" }));
                              setShowNewSubtaskNoteForGoal(prev => ({ ...prev, [g.id]: false }));
                              setNewSubtaskIsSelfTestForGoal(prev => ({ ...prev, [g.id]: false }));
                              setNewSubtaskLinkForGoal(prev => ({ ...prev, [g.id]: "" }));
                            }}
                            className="space-y-1"
                          >
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => setNewSubtaskIsSelfTestForGoal(prev => ({ ...prev, [g.id]: !prev[g.id] }))}
                                className={`px-1.5 py-1 rounded border text-[9px] font-bold transition cursor-pointer shrink-0 flex items-center gap-0.5 ${
                                  isSelfTestNew
                                    ? "bg-violet-600/35 text-violet-200 border-violet-400/50"
                                    : "bg-[#0f111a] text-slate-400 hover:text-violet-300 border-white/5"
                                }`}
                                title="Toggle to add a Knowledge Tester step (MCQs + study review)"
                              >
                                <ClipboardCheck className="w-2.5 h-2.5" />
                                <span>{isSelfTestNew ? "Tester" : "Step"}</span>
                              </button>
                              <input
                                type="text"
                                name="subtaskTitle"
                                placeholder={isSelfTestNew ? "Knowledge Tester (MCQs + review)..." : "Add milestone..."}
                                className="flex-1 min-w-0 bg-[#0f111a] text-[10px] p-1.5 border border-white/5 rounded text-white focus:outline-none focus:border-indigo-400 font-semibold"
                              />
                              <button
                                type="button"
                                onClick={() => setShowNewSubtaskNoteForGoal(prev => ({ ...prev, [g.id]: !prev[g.id] }))}
                                className={`p-1 rounded border transition cursor-pointer shrink-0 ${
                                  showNewSubtaskNoteForGoal[g.id] || (newSubtaskNoteForGoal[g.id] || "").trim()
                                    ? "bg-amber-500/20 text-amber-300 border-amber-500/40"
                                    : "bg-[#0f111a] text-slate-400 hover:text-amber-300 border-white/5"
                                }`}
                                title="Attach a carryover note for this new step"
                              >
                                <StickyNote className="w-3 h-3" />
                              </button>
                              <div className="flex items-center bg-[#0f111a] border border-white/5 rounded px-1.5 py-1">
                                <input
                                  type="number"
                                  name="subtaskMins"
                                  defaultValue={15}
                                  min={1}
                                  max={180}
                                  className="w-8 text-[10px] text-center text-white bg-transparent focus:outline-none font-mono font-bold"
                                  title="Minutes for this step"
                                />
                                <span className="text-[9px] text-slate-400 font-mono">m</span>
                              </div>
                              <button
                                type="submit"
                                className={`p-1 rounded transition text-[10px] font-bold shrink-0 cursor-pointer ${
                                  isSelfTestNew
                                    ? "bg-violet-600/35 hover:bg-violet-600 text-violet-200 hover:text-white"
                                    : "bg-indigo-600/20 hover:bg-indigo-600 text-indigo-300 hover:text-white"
                                }`}
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            {isSelfTestNew && goalUrlOptions.length > 0 && (
                              <select
                                value={newSubtaskLinkForGoal[g.id] || ""}
                                onChange={(e) => setNewSubtaskLinkForGoal(prev => ({ ...prev, [g.id]: e.target.value }))}
                                className="w-full bg-[#0f111a] text-[10px] px-2 py-1 border border-violet-500/35 rounded text-cyan-200 focus:outline-none focus:border-cyan-400"
                              >
                                <option value="">Review any pending login-required links + MCQs</option>
                                {goalUrlOptions.map(l => (
                                  <option key={l.id} value={l.id}>
                                    {l.requiresLogin ? "🔒 " : "🔗 "}Review: {l.title}
                                  </option>
                                ))}
                              </select>
                            )}

                            {showNewSubtaskNoteForGoal[g.id] && (
                              <input
                                type="text"
                                value={newSubtaskNoteForGoal[g.id] || ""}
                                onChange={(e) => setNewSubtaskNoteForGoal(prev => ({ ...prev, [g.id]: e.target.value }))}
                                placeholder="Optional carryover note for this step (where to start next)..."
                                className="w-full bg-[#0f111a] text-[10px] px-2 py-1 border border-amber-500/35 rounded text-amber-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                              />
                            )}
                          </form>
                        );
                      })()}
                    </div>

                    {/* Where You Left Off (Per-Step Carryover Notes Summary) */}
                    {(() => {
                      const notedSteps = (g.subtasks && g.subtasks.length > 0 ? g.subtasks : g.subSteps || [])
                        .map((s, idx) => ({ ...s, stepIndex: idx + 1 }))
                        .filter(s => s.carryoverNote && s.carryoverNote.trim().length > 0);
                      if (notedSteps.length === 0) return null;
                      return (
                        <div className="pt-2 border-t border-white/5 mt-2 space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[9px] font-bold text-amber-300 uppercase tracking-wider flex items-center gap-1">
                              <StickyNote className="w-3 h-3 text-amber-400" />
                              Where You Left Off ({notedSteps.length} Step Note{notedSteps.length === 1 ? "" : "s"})
                            </span>
                            <button
                              type="button"
                              onClick={() => setBriefingTarget({ goal: g, isStudyAhead: false })}
                              className="text-[9px] font-bold text-indigo-300 hover:text-white underline cursor-pointer"
                            >
                              Pick Step
                            </button>
                          </div>
                          <div className="space-y-1">
                            {notedSteps.map((ns) => (
                              <div
                                key={ns.id}
                                className="p-2 rounded-lg bg-amber-500/10 border border-amber-500/25 flex items-start justify-between gap-2"
                              >
                                <div className="min-w-0 flex-1 space-y-0.5">
                                  <div className="flex items-center gap-1.5 text-[10px]">
                                    <span className="px-1 py-0.2 rounded bg-indigo-500/25 text-indigo-200 font-mono font-bold shrink-0">
                                      Step {ns.stepIndex}
                                    </span>
                                    <span className="font-semibold text-white truncate">{ns.title}</span>
                                  </div>
                                  <p className="text-[10px] italic text-amber-200/95 break-words">
                                    "{ns.carryoverNote}"
                                  </p>
                                </div>
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => setEditingSubtaskNote({
                                      goalId: g.id,
                                      stepId: ns.id,
                                      text: ns.carryoverNote || ""
                                    })}
                                    className="px-1.5 py-0.5 rounded bg-white/5 hover:bg-white/15 text-[9px] font-semibold text-slate-300 cursor-pointer"
                                  >
                                    Edit
                                  </button>
                                  {isStepActive(ns) && (
                                    <button
                                      type="button"
                                      onClick={() => executeStartTimer(g, undefined, false, ns.id)}
                                      className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[9px] font-bold flex items-center gap-0.5 cursor-pointer"
                                      title={`Start timer jumped directly to Step ${ns.stepIndex}`}
                                    >
                                      <span>Start Here</span>
                                      <ArrowRight className="w-2.5 h-2.5" />
                                    </button>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })()}

                    {/* Next Session Carryover Prep Note Section */}
                    <div className="pt-2 border-t border-white/5 mt-2 space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="text-[9px] font-bold text-amber-300 uppercase tracking-wider flex items-center gap-1">
                          <Sparkles className="w-3 h-3 text-amber-400" />
                          Next Session Carryover Note
                        </span>
                        {g.lastSessionNoteDate && (
                          <span className="text-[9px] text-slate-400 font-mono">
                            {new Date(g.lastSessionNoteDate).toLocaleDateString([], { month: "short", day: "numeric" })}
                          </span>
                        )}
                      </div>
                      {editingGoalNoteState?.goalId === g.id ? (
                        <div className="space-y-1.5 pt-0.5">
                          <textarea
                            rows={2}
                            autoFocus
                            value={editingGoalNoteState.text}
                            onChange={(e) => setEditingGoalNoteState({ goalId: g.id, text: e.target.value })}
                            onKeyDown={(e) => {
                              if (e.key === "Escape") setEditingGoalNoteState(null);
                            }}
                            placeholder="Where to pick up in your next session..."
                            className="w-full text-[11px] p-2 rounded-lg bg-[#0f111a] border border-amber-500/40 text-amber-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                          />
                          <div className="flex items-center justify-between gap-2">
                            {g.lastSessionNote ? (
                              <button
                                type="button"
                                onClick={() => {
                                  onEditGoal(g.id, { lastSessionNote: undefined, lastSessionNoteDate: undefined });
                                  setEditingGoalNoteState(null);
                                }}
                                className="text-[9px] font-semibold text-rose-400 hover:underline cursor-pointer"
                              >
                                Clear Note
                              </button>
                            ) : <span />}
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setEditingGoalNoteState(null)}
                                className="px-2 py-0.5 text-[9px] text-slate-400 hover:text-white cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const trimmed = editingGoalNoteState.text.trim();
                                  onEditGoal(g.id, {
                                    lastSessionNote: trimmed || undefined,
                                    lastSessionNoteDate: trimmed ? new Date().toISOString() : undefined
                                  });
                                  setEditingGoalNoteState(null);
                                }}
                                className="px-2.5 py-0.5 rounded bg-amber-600 hover:bg-amber-500 text-white text-[9px] font-bold flex items-center gap-1 cursor-pointer"
                              >
                                <Check className="w-2.5 h-2.5" />
                                <span>Save</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      ) : g.lastSessionNote ? (
                        <div className="p-2 bg-amber-500/10 border border-amber-500/20 rounded-lg text-[11px] text-amber-200/90 font-medium italic relative group flex items-start justify-between gap-1">
                          <span className="break-words font-sans">"{g.lastSessionNote}"</span>
                          <button
                            type="button"
                            onClick={() => setEditingGoalNoteState({ goalId: g.id, text: g.lastSessionNote || "" })}
                            className="text-[9px] text-amber-300 underline font-bold not-italic hover:text-white cursor-pointer shrink-0"
                          >
                            Edit
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setEditingGoalNoteState({ goalId: g.id, text: "" })}
                          className="w-full text-left p-1.5 bg-black/20 hover:bg-black/30 border border-white/5 rounded-lg text-[10px] text-slate-400 hover:text-amber-300 transition flex items-center justify-between cursor-pointer"
                        >
                          <span>+ Add Carryover / Prep Note</span>
                          <Plus className="w-3 h-3 text-slate-500" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Micro Progress Track */}
                  <div className="space-y-2 pt-4 border-t border-white/10 mt-4">
                    <div className="flex justify-between items-center text-[10px] font-bold select-none text-slate-350">
                      <span>Completed: {g.completedCount} / {g.weeklyTarget}</span>
                      <span>{countPercent}%</span>
                    </div>
                    <div className="w-full bg-white/10 h-1.5 rounded-full overflow-hidden">
                      <div 
                        className="h-full rounded-full transition-all duration-500"
                        style={{ width: `${countPercent}%`, backgroundColor: g.color }}
                      />
                    </div>

                    <div className="flex flex-col gap-2 mt-2">
                      {g.isPaused ? (
                        <div className="space-y-2">
                          <button
                            type="button"
                            id={`resume_goal_btn_${g.id}`}
                            onClick={() => onResumeGoal && onResumeGoal(g.id)}
                            className="w-full py-2 px-3 bg-emerald-600/20 hover:bg-emerald-600 text-emerald-300 hover:text-white border border-emerald-500/40 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer shadow-md active:scale-95"
                          >
                            <Play className="w-3.5 h-3.5 fill-current text-emerald-400" />
                            <span>Resume Goal Early</span>
                          </button>
                          <div className="flex items-center justify-between gap-1 bg-indigo-500/10 p-1.5 rounded-lg border border-indigo-500/20 text-[10px] text-indigo-300">
                            <span className="font-semibold flex items-center gap-1">
                              <ShieldCheck className="w-3.5 h-3.5 text-indigo-400" />
                              Streak Shield Active
                            </span>
                            <span className="text-[9px] text-slate-400">Streak frozen during hold</span>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {isCurrentlyStudying ? (
                              <button
                                type="button"
                                id={`start_goal_timer_btn_${g.id}`}
                                onClick={() => handleStartTimer(g)}
                                className="w-full py-2 px-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer shadow-md shadow-emerald-600/30 active:scale-95"
                                title="Open active study timer session"
                              >
                                <Play className="w-3.5 h-3.5 fill-current" />
                                <span>Studying Now ({Math.ceil((activeTimerData?.timeRemaining || 0) / 60)}m left)</span>
                              </button>
                            ) : hasSavedProgress ? (
                              <button
                                type="button"
                                id={`start_goal_timer_btn_${g.id}`}
                                onClick={() => handleStartTimer(g)}
                                className="w-full py-2 px-2.5 bg-amber-600/25 hover:bg-amber-600 text-amber-300 hover:text-white border border-amber-500/40 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer shadow-sm active:scale-95"
                                title={`Resume saved session (${savedRemainingMins}m remaining)`}
                              >
                                <Play className="w-3.5 h-3.5 fill-current text-amber-400" />
                                <span>Resume ({savedRemainingMins}m left)</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                id={`start_goal_timer_btn_${g.id}`}
                                onClick={() => handleStartTimer(g)}
                                className="w-full py-2 px-2.5 bg-indigo-600/20 hover:bg-indigo-600 text-indigo-300 hover:text-white border border-indigo-500/30 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer shadow-sm active:scale-95"
                                title={`Open focus timer for ${g.name} (${g.durationMinutes || 60}m)`}
                              >
                                <Clock className="w-3.5 h-3.5 text-indigo-400" />
                                <span>Focus Timer</span>
                              </button>
                            )}

                            <button
                              type="button"
                              id={`log_finish_goal_btn_${g.id}`}
                              onClick={() => {
                                if (onCompleteSession) {
                                  onCompleteSession(undefined, g.id, undefined);
                                } else {
                                  onEditGoal(g.id, {
                                    completedCount: g.completedCount + 1,
                                    lastSessionNote: undefined,
                                    lastSessionNoteDate: undefined
                                  });
                                }
                              }}
                              className="w-full py-2 px-2.5 bg-emerald-600/20 hover:bg-emerald-600 text-emerald-300 hover:text-white border border-emerald-500/30 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer shadow-sm active:scale-95"
                              title="Instantly mark 1 session as completed for this goal (preserves per-step carryover notes)"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                              <span>Log & Finish</span>
                            </button>
                          </div>


                          {/* Dynamic Next Scheduled Session Indicator & Shift Confirmation */}
                          {(() => {
                            const nextSession = getNextSessionForGoal(g);
                            const lastSession = getLastCompletedSessionForGoal(g);
                            const feedback = shiftFeedback[g.id];
                            const isFeedbackFresh = feedback && (Date.now() - feedback.timestamp < 3500);

                            return (
                              <div className="space-y-1 mt-1">
                                {lastSession && (
                                  <div 
                                    onClick={() => onNavigateToCalendar?.(lastSession.date, lastSession.event?.id)}
                                    className="flex items-center justify-between text-xs bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 border border-emerald-300 dark:border-emerald-600/30 px-2.5 py-1.5 rounded-lg text-emerald-950 dark:text-emerald-200 transition cursor-pointer shadow-2xs"
                                    title="Click to view this completed session in the Calendar"
                                  >
                                    <span className="flex items-center gap-1.5 font-medium truncate">
                                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                      <span>Done: <strong className="text-slate-900 dark:text-white font-black">{lastSession.formatted}</strong></span>
                                    </span>
                                    <span className="text-[10px] text-emerald-700 dark:text-emerald-300 font-mono font-bold shrink-0 ml-1 flex items-center gap-0.5">
                                      <span>{lastSession.totalCompleted} finished</span>
                                      <ArrowRight className="w-3 h-3" />
                                    </span>
                                  </div>
                                )}
                                {isFeedbackFresh ? (
                                  <div className="flex items-center justify-between text-[10px] bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 px-2 py-1 rounded-lg font-bold animate-pulse">
                                    <span className="flex items-center gap-1 truncate">
                                      <Check className="w-3 h-3 text-emerald-400 shrink-0" />
                                      <span>{feedback.message}</span>
                                    </span>
                                    <span className="text-[9px] text-emerald-200 uppercase font-mono shrink-0 ml-1">Updated</span>
                                  </div>
                                ) : nextSession ? (
                                  <div 
                                    onClick={() => onNavigateToCalendar?.(nextSession.date, nextSession.event?.id)}
                                    className="flex items-center justify-between text-xs bg-indigo-50 dark:bg-indigo-950/40 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 border border-indigo-200 dark:border-indigo-500/30 px-2.5 py-1.5 rounded-lg text-indigo-950 dark:text-indigo-200 transition cursor-pointer shadow-2xs"
                                    title="Click to view this session in the Calendar"
                                  >
                                    <span className="flex items-center gap-1.5 font-medium truncate">
                                      <Calendar className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                                      <span>Next: <strong className="text-slate-900 dark:text-white font-black">{nextSession.formatted}</strong></span>
                                    </span>
                                    <span className="text-[10px] text-indigo-700 dark:text-indigo-300 font-mono font-bold shrink-0 ml-1 flex items-center gap-0.5">
                                      <span>{nextSession.totalPending} scheduled</span>
                                      <ArrowRight className="w-3 h-3" />
                                    </span>
                                  </div>
                                ) : (
                                  <div className="flex items-center justify-between text-xs bg-slate-100 dark:bg-slate-800/50 border border-slate-200 dark:border-white/5 px-2.5 py-1.5 rounded-lg text-slate-600 dark:text-slate-400">
                                    <span className="flex items-center gap-1.5 truncate">
                                      <CalendarOff className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                                      <span>No sessions scheduled</span>
                                    </span>
                                    <span className="text-[10px] text-amber-700 dark:text-amber-400 font-bold shrink-0 ml-1">
                                      Click +1d to schedule
                                    </span>
                                  </div>
                                )}

                                {/* Cascading Goal Agenda Delay + Hold Buttons */}
                                <div className="flex items-center justify-between gap-1 bg-slate-100 dark:bg-black/20 p-1.5 rounded-lg border border-slate-200 dark:border-white/5 text-xs">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="text-slate-700 dark:text-slate-400 font-bold flex items-center gap-1 text-[11px]">
                                      <RotateCw className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                                      Shift:
                                    </span>
                                    <button
                                      type="button"
                                      id={`shift_goal_1d_btn_${g.id}`}
                                      onClick={() => handleDelayGoalAgenda(g, 1)}
                                      className="bg-amber-100 dark:bg-amber-500/20 hover:bg-amber-200 dark:hover:bg-amber-500/35 text-amber-900 dark:text-amber-300 border border-amber-300 dark:border-amber-500/40 px-2 py-0.5 rounded font-bold text-[11px] transition cursor-pointer active:scale-95 shadow-2xs"
                                      title="Push upcoming sessions forward by 1 day (or schedule starting tomorrow if none exist)"
                                    >
                                      +1d
                                    </button>
                                    <button
                                      type="button"
                                      id={`shift_goal_1w_btn_${g.id}`}
                                      onClick={() => handleDelayGoalAgenda(g, 7)}
                                      className="bg-amber-100 dark:bg-amber-500/20 hover:bg-amber-200 dark:hover:bg-amber-500/35 text-amber-900 dark:text-amber-300 border border-amber-300 dark:border-amber-500/40 px-2 py-0.5 rounded font-bold text-[11px] transition cursor-pointer active:scale-95 shadow-2xs"
                                      title="Push upcoming sessions forward by 1 week (or schedule starting next week if none exist)"
                                    >
                                      +1w
                                    </button>

                                    {nextSession && nextSession.date.getTime() > Date.now() && (
                                      <button
                                        type="button"
                                        id={`study_ahead_goal_btn_${g.id}`}
                                        onClick={() => handleStartStudyAhead(g)}
                                        className="bg-emerald-100 dark:bg-emerald-500/20 hover:bg-emerald-200 dark:hover:bg-emerald-500/35 text-emerald-900 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-500/40 px-2 py-0.5 rounded font-bold text-[11px] transition cursor-pointer active:scale-95 shadow-2xs flex items-center gap-1"
                                        title="Start studying this upcoming goal right now ahead of schedule"
                                      >
                                        <Zap className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                                        <span>Study Ahead</span>
                                      </button>
                                    )}

                                    {onNavigateToCalendar && nextSession && (
                                      <button
                                        type="button"
                                        id={`view_calendar_goal_btn_${g.id}`}
                                        onClick={() => onNavigateToCalendar(nextSession.date, nextSession.event?.id)}
                                        className="bg-indigo-100 dark:bg-indigo-500/20 hover:bg-indigo-200 dark:hover:bg-indigo-500/35 text-indigo-900 dark:text-indigo-300 border border-indigo-300 dark:border-indigo-500/40 px-2 py-0.5 rounded font-bold text-[11px] transition cursor-pointer active:scale-95 shadow-2xs flex items-center gap-1"
                                        title="Open Calendar tab and view this goal's scheduled session"
                                      >
                                        <Calendar className="w-3 h-3 text-indigo-600 dark:text-indigo-400" />
                                        <span>View Calendar</span>
                                      </button>
                                    )}
                                  </div>

                                  <button
                                    type="button"
                                    id={`pause_goal_btn_${g.id}`}
                                    onClick={() => {
                                      setPauseModalGoal(g);
                                      setPausePreset("1_week");
                                      setPauseReason("exam_week");
                                      setClearFutureEvents(true);
                                    }}
                                    className="bg-amber-500/20 hover:bg-amber-500 text-amber-300 hover:text-black border border-amber-500/40 px-2 py-0.5 rounded font-extrabold transition flex items-center gap-1 cursor-pointer shadow-sm active:scale-95 shrink-0"
                                    title="Hold / Freeze goal during exam week, school terms, or vacation"
                                  >
                                    <Pause className="w-3 h-3" />
                                    <span>Hold / Freeze</span>
                                  </button>
                                </div>

                                {/* Scheduled Upcoming Sessions Chips */}
                                {nextSession && nextSession.upcomingList && nextSession.upcomingList.length > 0 && (
                                  <div className="mt-1 pt-2 border-t border-slate-200 dark:border-white/10 flex flex-col gap-1.5">
                                    <div className="flex items-center justify-between text-slate-700 dark:text-slate-400 text-[10px] font-bold uppercase tracking-wider">
                                      <span>Scheduled On Calendar:</span>
                                      {onNavigateToCalendar && (
                                        <button 
                                          type="button" 
                                          onClick={() => onNavigateToCalendar(nextSession.date)} 
                                          className="text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 dark:hover:text-indigo-200 flex items-center gap-1 cursor-pointer font-bold text-[10.5px] hover:underline"
                                        >
                                          <span>Jump to Calendar</span>
                                          <ArrowRight className="w-3 h-3" />
                                        </button>
                                      )}
                                    </div>
                                    <div className="flex flex-wrap gap-1.5">
                                      {nextSession.upcomingList.map((evt, eIdx) => {
                                        const d = new Date(evt.start);
                                        const isToday = d.toDateString() === new Date().toDateString();
                                        const isTomorrow = d.toDateString() === new Date(Date.now() + 86400000).toDateString();
                                        const dayLabel = isToday ? "Today" : isTomorrow ? "Tomorrow" : d.toLocaleDateString([], { weekday: "short", month: "numeric", day: "numeric" });
                                        return (
                                          <button
                                            key={evt.id || eIdx}
                                            type="button"
                                            onClick={() => onNavigateToCalendar?.(d)}
                                            className="scheduled-session-chip group"
                                            title={`Click to jump to ${dayLabel} ${d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })} in the Calendar`}
                                          >
                                            <span className="w-1.5 h-1.5 rounded-full bg-indigo-500 group-hover:scale-125 transition-transform shrink-0" />
                                            <span className="chip-day">{dayLabel}</span>
                                            <span className="chip-time">{d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</span>
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </div>
                                )}
                              </div>
                            );
                          })()}
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}


      </div>

      {/* SECTION 3: TIMELINE TIMESTAMPS AVAILABILITY MANAGER */}
      <div id="availability_timeline_card" className="bg-white/5 backdrop-blur-md border border-white/10 p-5 rounded-2xl shadow-xl">
        <div className="flex items-center justify-between mb-4 border-b border-white/10 pb-3">
          <div className="space-y-0.5">
            <h3 className="font-sans font-semibold text-white text-base flex items-center gap-1.5">
              <Settings className="w-4 h-4 text-slate-300" />
              Hours of Daily Availability
            </h3>
            <p className="text-xs text-slate-400 font-medium">Configure days and active time blocks for automatic plotting.</p>
          </div>

          {!isEditingAvail ? (
            <button
              id="edit_avail_btn"
              onClick={() => {
                setEditAvailability([...availability]);
                setIsEditingAvail(true);
              }}
              className="text-xs text-slate-300 hover:text-indigo-400 font-semibold flex items-center gap-1 px-3 py-1.5 border border-white/10 rounded-xl bg-white/5 hover:bg-white/10 transition cursor-pointer"
            >
              Modify Timeline Constraints
            </button>
          ) : (
            <div className="flex items-center gap-1.5">
              <button
                id="cancel_avail_btn"
                onClick={() => setIsEditingAvail(false)}
                className="text-xs text-slate-400 hover:text-white font-semibold px-3 py-1.5 cursor-pointer"
              >
                Cancel
              </button>
              <button
                id="save_avail_btn"
                onClick={handleSaveAvailability}
                className="text-xs bg-indigo-600 hover:bg-indigo-550 text-white font-bold px-3.5 py-1.5 rounded-xl transition cursor-pointer"
              >
                Save Constraints
              </button>
            </div>
          )}
        </div>

        {/* Display and forms of weekly active availability */}
        <div className="space-y-2.5">
          {availability.map((avail, idx) => {
            const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
            
            // Editable/Not editable states
            if (isEditingAvail) {
              const currentEdit = editAvailability[idx] || avail;
              return (
                <div key={idx} className="flex flex-col sm:flex-row sm:items-center justify-between p-3 border border-white/10 bg-white/5 rounded-xl gap-3 text-slate-200">
                  <div className="flex items-center gap-2.5">
                    <input
                      type="checkbox"
                      id={`avail_checkbox_${idx}`}
                      checked={currentEdit.active}
                      onChange={() => handleToggleDay(idx)}
                      className="rounded border-white/10 text-indigo-600 focus:ring-indigo-500 w-4 h-4 cursor-pointer"
                    />
                    <span className="text-xs font-bold text-white w-24">{dayNames[avail.dayOfWeek]}</span>
                  </div>

                  {currentEdit.active ? (
                    <div className="flex items-center gap-2">
                      <input
                        type="time"
                        id={`avail_start_${idx}`}
                        value={currentEdit.startTime}
                        onChange={(e) => handleTimeChange(idx, "startTime", e.target.value)}
                        className="text-xs border border-white/10 p-1.5 rounded bg-white/5 text-white focus:outline-none focus:border-indigo-400"
                      />
                      <span className="text-xs text-slate-400">to</span>
                      <input
                        type="time"
                        id={`avail_end_${idx}`}
                        value={currentEdit.endTime}
                        onChange={(e) => handleTimeChange(idx, "endTime", e.target.value)}
                        className="text-xs border border-white/10 p-1.5 rounded bg-white/5 text-white focus:outline-none focus:border-indigo-400"
                      />
                    </div>
                  ) : (
                    <span className="text-xs text-slate-400 font-medium italic">Unavailable for automatic schedules</span>
                  )}
                </div>
              );
            }

            // Normal Display mode
            return (
              <div key={idx} className="flex items-center justify-between p-3 border border-white/5 rounded-xl bg-white/5">
                <div className="flex items-center gap-2">
                  <span className={`w-2 h-2 rounded-full ${avail.active ? "bg-emerald-500" : "bg-slate-600"}`} />
                  <span className="text-xs font-semibold text-white w-24">{dayNames[avail.dayOfWeek]}</span>
                </div>

                {avail.active ? (
                  <span className="text-xs text-slate-200 font-mono flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-slate-400" />
                    {avail.startTime} - {avail.endTime}
                  </span>
                ) : (
                  <span className="text-xs text-slate-450 font-medium italic">Closed schedule</span>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Goal Hold / Freeze Configuration Modal */}
      {pauseModalGoal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div 
            className="bg-[#121524] border border-amber-500/30 rounded-2xl p-6 max-w-lg w-full shadow-2xl space-y-5 relative text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <button 
              type="button" 
              onClick={() => setPauseModalGoal(null)}
              className="absolute top-4 right-4 text-slate-400 hover:text-white p-1 rounded-lg hover:bg-white/10 transition"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 border-b border-white/10 pb-4">
              <div className="p-3 bg-amber-500/20 border border-amber-500/30 rounded-xl text-amber-400">
                <PauseCircle className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  Hold / Freeze Goal
                  <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30">
                    {pauseModalGoal.name}
                  </span>
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Temporarily pause scheduling & protect your consistency streak during exams, school terms, or travel.
                </p>
              </div>
            </div>

            <div className="space-y-4 text-xs">
              {/* Hold Duration Presets */}
              <div>
                <label className="block text-slate-300 font-bold mb-2 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-indigo-400" />
                  Hold Duration:
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {[
                    { id: "1_week", label: "1 Week", desc: "Exam Week 📝" },
                    { id: "2_weeks", label: "2 Weeks", desc: "Short Break" },
                    { id: "1_month", label: "1 Month", desc: "Midterm Term" },
                    { id: "2_months", label: "2 Months", desc: "School Term 🎒" },
                    { id: "indefinite", label: "Indefinite", desc: "Until Resumed" },
                    { id: "custom", label: "Custom Date", desc: "Pick Date" },
                  ].map(preset => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setPausePreset(preset.id as any)}
                      className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                        pausePreset === preset.id
                          ? "bg-amber-500/20 border-amber-500/60 text-white ring-1 ring-amber-500/40"
                          : "bg-white/5 border-white/10 text-slate-300 hover:bg-white/10"
                      }`}
                    >
                      <div className="font-bold text-xs">{preset.label}</div>
                      <div className="text-[10px] text-amber-300/80">{preset.desc}</div>
                    </button>
                  ))}
                </div>

                {pausePreset === "custom" && (
                  <div className="mt-3 bg-black/20 p-3 rounded-xl border border-white/10">
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                      Resume Date:
                    </label>
                    <input
                      type="date"
                      value={customPauseUntil}
                      min={new Date().toISOString().split("T")[0]}
                      onChange={(e) => setCustomPauseUntil(e.target.value)}
                      className="w-full bg-[#0d0f1b] border border-white/20 rounded-lg p-2 text-white font-mono text-xs focus:outline-none focus:border-indigo-400"
                    />
                  </div>
                )}
              </div>

              {/* Pause Reason Selector */}
              <div>
                <label className="block text-slate-300 font-bold mb-2 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                  Hold Reason / Tag:
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { id: "exam_week", label: "📝 Exam Week" },
                    { id: "school_term", label: "🎒 School Term" },
                    { id: "vacation", label: "✈️ Vacation / Travel" },
                    { id: "project_crunch", label: "💼 Project Crunch" },
                    { id: "personal", label: "🌿 Personal Break" },
                  ].map(reason => (
                    <button
                      key={reason.id}
                      type="button"
                      onClick={() => setPauseReason(reason.id)}
                      className={`p-2 rounded-lg border text-left text-xs font-semibold transition cursor-pointer ${
                        pauseReason === reason.id
                          ? "bg-indigo-600/30 border-indigo-400 text-white"
                          : "bg-white/5 border-white/10 text-slate-300 hover:bg-white/10"
                      }`}
                    >
                      {reason.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Clear Uncompleted Events Checkbox */}
              <div className="p-3 bg-black/20 rounded-xl border border-white/10">
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={clearFutureEvents}
                    onChange={(e) => setClearFutureEvents(e.target.checked)}
                    className="mt-0.5 rounded border-white/20 text-amber-500 focus:ring-amber-500/20 bg-[#0d0f1b] w-4 h-4 cursor-pointer"
                  />
                  <div>
                    <span className="font-bold text-slate-200 text-xs block">
                      Clear Uncompleted Scheduled Events
                    </span>
                    <span className="text-[10px] text-slate-400 leading-snug block mt-0.5">
                      Automatically remove pending future calendar blocks for this goal during the hold period so your schedule stays clean.
                    </span>
                  </div>
                </label>
              </div>

              {/* Streak Shield Highlight */}
              <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 rounded-xl flex items-center gap-2 text-[11px] text-emerald-300">
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>
                  <strong>Streak Shield Active:</strong> Your consistency metrics and streak counters will freeze without penalty during this hold window.
                </span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => setPauseModalGoal(null)}
                className="px-4 py-2 bg-white/5 hover:bg-white/10 text-slate-300 text-xs font-semibold rounded-xl border border-white/10 transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!pauseModalGoal) return;
                  let pauseUntilDateStr: string | undefined = undefined;
                  if (pausePreset === "1_week") {
                    const d = new Date();
                    d.setDate(d.getDate() + 7);
                    pauseUntilDateStr = d.toISOString().split("T")[0];
                  } else if (pausePreset === "2_weeks") {
                    const d = new Date();
                    d.setDate(d.getDate() + 14);
                    pauseUntilDateStr = d.toISOString().split("T")[0];
                  } else if (pausePreset === "1_month") {
                    const d = new Date();
                    d.setMonth(d.getMonth() + 1);
                    pauseUntilDateStr = d.toISOString().split("T")[0];
                  } else if (pausePreset === "2_months") {
                    const d = new Date();
                    d.setMonth(d.getMonth() + 2);
                    pauseUntilDateStr = d.toISOString().split("T")[0];
                  } else if (pausePreset === "custom") {
                    pauseUntilDateStr = customPauseUntil;
                  } else if (pausePreset === "indefinite") {
                    pauseUntilDateStr = undefined;
                  }

                  if (onPauseGoal) {
                    onPauseGoal(pauseModalGoal.id, pauseReason, pauseUntilDateStr, clearFutureEvents);
                  } else {
                    onEditGoal(pauseModalGoal.id, {
                      isPaused: true,
                      pauseReason,
                      pauseUntil: pauseUntilDateStr,
                      pausedAt: new Date().toISOString()
                    });
                  }
                  setPauseModalGoal(null);
                }}
                className="px-5 py-2 bg-amber-500 hover:bg-amber-400 text-black text-xs font-extrabold rounded-xl shadow-lg shadow-amber-500/20 transition cursor-pointer flex items-center gap-1.5"
              >
                <Pause className="w-3.5 h-3.5 fill-current" />
                <span>Apply Hold & Freeze Goal</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Goal Carryover Note "Where to Start" Briefing Modal */}
      {briefingTarget && (
        <GoalStartBriefingModal
          isOpen={Boolean(briefingTarget)}
          onClose={() => setBriefingTarget(null)}
          goal={briefingTarget.goal}
          isStudyAhead={briefingTarget.isStudyAhead}
          onConfirmStart={(startStepId) => {
            executeStartTimer(briefingTarget.goal, undefined, briefingTarget.isStudyAhead, startStepId);
            setBriefingTarget(null);
          }}
          onUpdateStepNote={(goalId, stepId, stepTitle, updatedNote) => {
            const targetGoal = goals.find(item => item.id === goalId);
            if (targetGoal) {
              handleSaveGoalStepCarryoverNote(targetGoal, stepId, stepTitle, updatedNote);
            }
          }}
        />
      )}

      {/* Goal Knowledge Tester & Study Material Notes Hub Modal */}
      {knowledgeHubGoal && (
        <GoalKnowledgeHubModal
          goal={knowledgeHubGoal}
          allGoals={goals}
          isOpen={Boolean(knowledgeHubGoal)}
          initialTab={knowledgeHubInitialTab}
          onClose={() => {
            setKnowledgeHubGoal(null);
            setKnowledgeHubInitialTab("notes");
          }}
          onUpdateKnowledgeHub={(goalId, updatedHub) => {
            if (onUpdateGoalKnowledgeHub) {
              onUpdateGoalKnowledgeHub(goalId, updatedHub);
            } else {
              onEditGoal(goalId, { knowledgeHub: updatedHub });
            }
            setKnowledgeHubGoal(prev => prev && prev.id === goalId ? { ...prev, knowledgeHub: updatedHub } : prev);
          }}
        />
      )}
    </div>
  );
}
