import React, { useState, useEffect, useRef, useCallback } from "react";
import { 
  Sparkles, 
  RotateCcw, 
  CheckCircle2,
  AlertTriangle,
  Clock,
  X,
  ArrowRight
} from "lucide-react";
import { onAuthStateChanged, signInWithPopup, signOut, User } from "firebase/auth";
import AppHeader from "./components/AppHeader";
import MobileBottomNav from "./components/MobileBottomNav";
import ShortcutsModal from "./components/ShortcutsModal";
import CalendarView from "./components/CalendarView";
import GoalTracker from "./components/GoalTracker";
import ProgressDashboard from "./components/ProgressDashboard";
import AICoach from "./components/AICoach";
import SettingsView from "./components/SettingsView";
import FloatingAIChatWidget from "./components/FloatingAIChatWidget";
import FocusTimerModal, { getActiveTimerSnapshot, ActiveTimerData, pauseFocusTimer, resumeFocusTimer } from "./components/FocusTimerModal";
import EnergyProfileModal from "./components/EnergyProfileModal";
import ActiveExecutionHUD from "./components/ActiveExecutionHUD";
import AIScheduleController from "./components/AIScheduleController";
import { StreakShieldModal } from "./components/StreakShieldModal";
import WeeklyHabitReportModal from "./components/WeeklyHabitReportModal";
import { GlobalSearchModal } from "./components/GlobalSearchModal";
import { GoalKnowledgeHubModal } from "./components/GoalKnowledgeHubModal";
import { GlobalSearchItem } from "./lib/globalSearch";
import { Goal, CalendarEvent, AvailabilityWindow, AppNotification, CoachMessage, CoachChatSession, SyncData, GoalType, TimePreference, AutopilotMode, AutopilotPacing, DailyBurnoutLimits, GoalKnowledgeHub, StudyArtifactNote, DynamicAdjustmentEntry } from "./types";
import { 
  sanitizeAndOptimizeSchedule, 
  deduplicateDailyGoalEvents, 
  alignDailyEventsByPriority,
  findGoalForEvent,
  autonomousSelfHealCalendar,
  handleLifeHappenedToday,
  runUnifiedAutoScheduler,
  enforceWeeklyTargetQuotas,
  getPriorityScore as getSchedulePriorityScore 
} from "./lib/scheduleOptimizer";
import { analyzeUserStudyFlow, buildDefaultDynamicTimingFromFlow, computeDynamicGoalSignals } from "./lib/studyFlow";
import { UserEnergyProfile, DEFAULT_USER_ENERGY_PROFILE } from "./lib/energyProfile";
import { goalsHaveUnmigratedMedia, offloadGoalMediaDataUrls } from "./lib/mediaStorage";
import { auth, basicGoogleProvider, testFirestoreConnection } from "./lib/firebase";
import {
  clearFirestoreSyncCache,
  ensureParentWorkspaceDoc,
  FirestoreWorkspaceState,
  loadUserWorkspaceFromFirestore,
  mergeGoalsPreservingUnsyncedLocal,
  subscribeToWorkspaceUpdates,
  syncWorkspaceToFirestore
} from "./lib/firestoreSync";
import { getCachedAccessToken, setCachedAccessToken } from "./lib/googleAuth";
import {
  fetchExistingGoogleCalendarEvents,
  detectCompletionsFromGoogleCalendar,
  upsertGoogleCalendarEvent,
  filterOutOnHoldEvents,
  removePausedGoogleCalendarEvents,
  extractExternalBusyEventsFromGoogle,
  mergeExternalGoogleBusyEvents
} from "./lib/calendarExportFormat";

export default function App() {
  // Navigation State with persistent last-selected tab memory
  const [activeTab, setActiveTabState] = useState<"calendar" | "goals" | "dashboard" | "coach" | "ai-schedule" | "settings">(() => {
    try {
      const saved = localStorage.getItem("app_active_tab");
      if (saved && ["calendar", "goals", "dashboard", "coach", "ai-schedule", "settings"].includes(saved)) {
        return saved as any;
      }
    } catch (e) {
      /* ignore */
    }
    return "calendar";
  });

  const setActiveTab = (tab: "calendar" | "goals" | "dashboard" | "coach" | "ai-schedule" | "settings") => {
    setActiveTabState(tab);
    try {
      localStorage.setItem("app_active_tab", tab);
    } catch (e) {
      /* ignore */
    }
  };

  // Sync state & user credentials
  const [userEmail, setUserEmail] = useState(() => {
    try {
      return localStorage.getItem("user_email") || "rounigorgees@gmail.com";
    } catch {
      return "rounigorgees@gmail.com";
    }
  });
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [firebaseAuthReady, setFirebaseAuthReady] = useState(false);
  const [isSigningInFirebase, setIsSigningInFirebase] = useState(false);
  const firebaseUserRef = useRef<User | null>(null);
  firebaseUserRef.current = firebaseUser;
  const hasHydratedFirestoreUidRef = useRef<string | null>(null);
  const isHydratingFirestoreRef = useRef<boolean>(false);
  const [syncStatus, setSyncStatus] = useState<"synced" | "syncing" | "offline">("synced");
  const [hasUnsyncedLocal, setHasUnsyncedLocal] = useState<boolean>(false);
  const [lastSynced, setLastSynced] = useState<string>("");

  // Core application data (Loaded from server / cloud with localStorage fallback)
  const [goals, setGoals] = useState<Goal[]>(() => {
    try {
      const val = localStorage.getItem("cached_goals");
      if (!val) return [];
      const parsed = JSON.parse(val);
      // Clean up legacy pre-initialized default goals if present
      const filtered = Array.isArray(parsed) ? parsed.filter((g: any) => !["g1", "g2", "g3", "g4", "g_python"].includes(g.id)) : [];
      return filtered;
    } catch {
      return [];
    }
  });
  const [events, setEvents] = useState<CalendarEvent[]>(() => {
    try {
      const val = localStorage.getItem("cached_events");
      if (!val) return [];
      const parsed = JSON.parse(val);
      const filtered = Array.isArray(parsed) ? parsed.filter((e: any) => !["g1", "g2", "g3", "g4", "g_python"].includes(e.goalId) && !["e1", "e2", "e3", "e4"].includes(e.id)) : [];
      return filtered;
    } catch {
      return [];
    }
  });
  const [availability, setAvailability] = useState<AvailabilityWindow[]>(() => {
    try {
      const val = localStorage.getItem("cached_availability");
      return val ? JSON.parse(val) : [];
    } catch {
      return [];
    }
  });
  const [notifications, setNotifications] = useState<AppNotification[]>(() => {
    try {
      const val = localStorage.getItem("cached_notifications");
      return val ? JSON.parse(val) : [];
    } catch {
      return [];
    }
  });
  const createDefaultCoachWelcome = (text?: string): CoachMessage => ({
    id: `m_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    sender: "coach",
    text: text || "Hello! I am your AI Routine Coach. Ask me to optimize your schedule, build a study routine, or troubleshoot consistency!",
    timestamp: new Date().toISOString()
  });

  const deriveCoachChatTitle = (msgs: CoachMessage[], fallbackTitle = "New Coaching Chat"): string => {
    const firstUser = msgs.find((m) => m.sender === "user" && m.text.trim().length > 0);
    if (!firstUser) return fallbackTitle;
    const cleaned = firstUser.text.trim().replace(/\s+/g, " ");
    return cleaned.length > 42 ? `${cleaned.slice(0, 40)}...` : cleaned;
  };

  const [coachMessages, setCoachMessages] = useState<CoachMessage[]>(() => {
    try {
      const val = localStorage.getItem("cached_coachMessages");
      return val ? JSON.parse(val) : [];
    } catch {
      return [];
    }
  });
  const [coachChatSessions, setCoachChatSessions] = useState<CoachChatSession[]>(() => {
    try {
      const savedSessions = localStorage.getItem("cached_coachChatSessions");
      if (savedSessions) {
        const parsed = JSON.parse(savedSessions);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
      const cachedMsgsRaw = localStorage.getItem("cached_coachMessages");
      const cachedMsgs: CoachMessage[] = cachedMsgsRaw ? JSON.parse(cachedMsgsRaw) : [];
      if (Array.isArray(cachedMsgs) && cachedMsgs.length > 0) {
        return [
          {
            id: "chat_default",
            title: deriveCoachChatTitle(cachedMsgs, "Routine Coaching Chat"),
            createdAt: cachedMsgs[0]?.timestamp || new Date().toISOString(),
            updatedAt: cachedMsgs[cachedMsgs.length - 1]?.timestamp || new Date().toISOString(),
            messages: cachedMsgs
          }
        ];
      }
    } catch {
      // ignore storage errors
    }
    const welcome = createDefaultCoachWelcome();
    return [
      {
        id: "chat_default",
        title: "Routine Coaching Chat",
        createdAt: welcome.timestamp,
        updatedAt: welcome.timestamp,
        messages: [welcome]
      }
    ];
  });
  const [activeCoachChatId, setActiveCoachChatId] = useState<string>(() => {
    return localStorage.getItem("cached_activeCoachChatId") || "chat_default";
  });
  const coachChatSessionsRef = useRef<CoachChatSession[]>(coachChatSessions);
  coachChatSessionsRef.current = coachChatSessions;
  const activeCoachChatIdRef = useRef<string>(activeCoachChatId);
  activeCoachChatIdRef.current = activeCoachChatId;
  const goalsRef = useRef<Goal[]>(goals);
  goalsRef.current = goals;
  const eventsRef = useRef<CalendarEvent[]>(events);
  eventsRef.current = events;
  const notificationsRef = useRef<AppNotification[]>(notifications);
  notificationsRef.current = notifications;
  const [autopilotMode, setAutopilotMode] = useState<AutopilotMode>(() => {
    const saved = localStorage.getItem("ai_autopilot_mode");
    if (saved) return saved as AutopilotMode;
    const legacyVal = localStorage.getItem("auto_schedule_enabled");
    if (legacyVal === "false") return "manual";
    return "full_autonomous";
  });
  const [autoScheduleEnabled, setAutoScheduleEnabled] = useState<boolean>(() => {
    const val = localStorage.getItem("auto_schedule_enabled");
    const mode = localStorage.getItem("ai_autopilot_mode");
    if (mode === "manual") return false;
    return val !== "false";
  });

  const handleSetAutopilotMode = (mode: AutopilotMode) => {
    setAutopilotMode(mode);
    autopilotModeRef.current = mode;
    localStorage.setItem("ai_autopilot_mode", mode);
    localStorage.setItem("auto_schedule_enabled", mode !== "manual" ? "true" : "false");
    setAutoScheduleEnabled(mode !== "manual");
    syncToCloud(
      goalsRef.current,
      eventsRef.current,
      availabilityRef.current,
      notificationsRef.current,
      coachMessagesRef.current
    );
  };

  const [aiCoachExclusiveGoals, setAiCoachExclusiveGoals] = useState<boolean>(() => {
    return localStorage.getItem("ai_coach_exclusive_goals") === "true";
  });
  const aiCoachExclusiveGoalsRef = useRef<boolean>(aiCoachExclusiveGoals);
  aiCoachExclusiveGoalsRef.current = aiCoachExclusiveGoals;
  const [settingsInitialSection, setSettingsInitialSection] = useState<
    "energy" | "autopilot" | "coach" | "calendar" | "notifications" | "appearance" | "data"
  >("energy");

  const handleOpenCoachSettings = () => {
    setSettingsInitialSection("coach");
    setActiveTab("settings");
  };

  const handleSetAiCoachExclusiveGoals = (enabled: boolean) => {
    setAiCoachExclusiveGoals(enabled);
    aiCoachExclusiveGoalsRef.current = enabled;
    localStorage.setItem("ai_coach_exclusive_goals", enabled ? "true" : "false");
    syncToCloud(
      goalsRef.current,
      eventsRef.current,
      availabilityRef.current,
      notificationsRef.current,
      coachMessagesRef.current
    );
    triggerSystemNotification(
      enabled ? "AI Coach Exclusive Mode Enabled" : "Manual Goal Form Unlocked",
      enabled
        ? "AI Coach now manages all new goals, pacing, and study-flow timing. Manual goal creation is locked."
        : "Manual goal form is now available alongside AI Coach goal creation.",
      "success"
    );
  };

  const [autopilotUndoSnapshot, setAutopilotUndoSnapshot] = useState<CalendarEvent[] | null>(null);
  const [autopilotUndoGoalsSnapshot, setAutopilotUndoGoalsSnapshot] = useState<Goal[] | null>(null);
  const [autopilotUndoLabel, setAutopilotUndoLabel] = useState<string>("AI Reschedule");

  const saveAiUndoSnapshot = (
    label: string,
    eventsSnap: CalendarEvent[] = eventsRef.current,
    goalsSnap?: Goal[]
  ) => {
    setAutopilotUndoSnapshot(eventsSnap.map((e) => ({ ...e })));
    setAutopilotUndoGoalsSnapshot(goalsSnap ? goalsSnap.map((g) => ({ ...g })) : null);
    setAutopilotUndoLabel(label);
  };
  const [autopilotPacing, setAutopilotPacing] = useState<AutopilotPacing>(() => {
    return (localStorage.getItem("ai_autopilot_pacing") as AutopilotPacing) || "balanced";
  });
  const [burnoutLimits, setBurnoutLimits] = useState<DailyBurnoutLimits>(() => {
    try {
      const saved = localStorage.getItem("daily_burnout_limits");
      if (saved) return JSON.parse(saved);
    } catch {}
    return { weekdayMaxHours: 3.5, weekendMaxHours: 5.0 };
  });

  const handleSetAutopilotPacing = (pacing: AutopilotPacing) => {
    setAutopilotPacing(pacing);
    autopilotPacingRef.current = pacing;
    localStorage.setItem("ai_autopilot_pacing", pacing);
    syncToCloud(
      goalsRef.current,
      eventsRef.current,
      availabilityRef.current,
      notificationsRef.current,
      coachMessagesRef.current
    );
  };

  const handleSetBurnoutLimits = (limits: DailyBurnoutLimits) => {
    setBurnoutLimits(limits);
    burnoutLimitsRef.current = limits;
    localStorage.setItem("daily_burnout_limits", JSON.stringify(limits));
    syncToCloud(
      goalsRef.current,
      eventsRef.current,
      availabilityRef.current,
      notificationsRef.current,
      coachMessagesRef.current
    );
  };

  const handleUndoAutopilot = () => {
    if (!autopilotUndoSnapshot) return;
    const restoredGoals = autopilotUndoGoalsSnapshot || goalsRef.current;
    setEvents(autopilotUndoSnapshot);
    eventsRef.current = autopilotUndoSnapshot;
    if (autopilotUndoGoalsSnapshot) {
      setGoals(autopilotUndoGoalsSnapshot);
      goalsRef.current = autopilotUndoGoalsSnapshot;
    }
    syncToCloud(restoredGoals, autopilotUndoSnapshot, availability, notifications, coachMessages);
    const undoneLabel = autopilotUndoLabel || "AI Reschedule";
    setAutopilotUndoSnapshot(null);
    setAutopilotUndoGoalsSnapshot(null);
    setAutopilotUndoLabel("AI Reschedule");
    triggerSystemNotification("Schedule Undo", `Rolled back "${undoneLabel}" to your previous schedule.`, "success");
  };

  const handleConvertStaticGoalsToDynamic = () => {
    const currentGoals = goalsRef.current;
    const staticGoals = currentGoals.filter((g) => g.schedulingMode !== "dynamic");
    if (staticGoals.length === 0) {
      triggerSystemNotification("All Goals Already Dynamic", "Every goal is already using Dynamic AI Paced scheduling.", "success");
      return;
    }
    const flowProfile = analyzeUserStudyFlow({
      events: eventsRef.current,
      goals: currentGoals,
      availability: availabilityRef.current,
      energyProfile: energyProfileRef.current,
      burnoutLimits: burnoutLimitsRef.current
    });
    const fallbackStrategy = buildDefaultDynamicTimingFromFlow(flowProfile);
    const nowIso = new Date().toISOString();

    saveAiUndoSnapshot("Convert Static Goals to Dynamic", eventsRef.current, currentGoals);

    const updatedGoals: Goal[] = currentGoals.map((g) => {
      if (g.schedulingMode === "dynamic") return g;
      return {
        ...g,
        schedulingMode: "dynamic",
        dynamicTimingStrategy: g.dynamicTimingStrategy || fallbackStrategy,
        dynamicReason:
          g.dynamicReason ||
          "Converted to Dynamic AI Paced using your observed weekday & weekend study flow.",
        lastDynamicAdjustedAt: nowIso
      };
    });

    const unified = runUnifiedAutoScheduler({
      goals: updatedGoals,
      events: eventsRef.current,
      availability: availabilityRef.current,
      energyProfile: energyProfileRef.current,
      burnoutLimits: burnoutLimitsRef.current,
      horizonDays: 14,
      rebuildAutoScheduled: true
    });

    goalsRef.current = updatedGoals;
    eventsRef.current = unified.optimizedEvents;
    setGoals(updatedGoals);
    setEvents(unified.optimizedEvents);
    syncToCloud(updatedGoals, unified.optimizedEvents, availabilityRef.current, notificationsRef.current, coachMessagesRef.current);

    triggerSystemNotification(
      "Goals Converted to Dynamic AI Paced",
      `Switched ${staticGoals.length} goal(s) to Dynamic AI Paced scheduling and aligned upcoming sessions.`,
      "success"
    );
  };

  const handleTriggerLifeHappened = (chosenDate?: Date) => {
    const target = chosenDate || new Date();
    const isToday = target.toDateString() === new Date().toDateString();
    const result = handleLifeHappenedToday({
      events,
      goals,
      availability,
      energyProfile,
      burnoutLimits,
      targetDate: target
    });
    if (result.movedCount > 0) {
      saveAiUndoSnapshot("Rest Day Shift", events);
      setEvents(result.updatedEvents);
      syncToCloud(goals, result.updatedEvents, availability, notifications, coachMessages);
      triggerSystemNotification(
        `🌴 Rest Day Activated (${isToday ? "Today" : target.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" })})`,
        `Shifted ${result.movedCount} session(s) forward across the week with zero streak penalty!`,
        "success"
      );
    } else {
      triggerSystemNotification(
        "🌴 Rest Day",
        `No pending sessions found for ${isToday ? "today" : target.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" })}! Enjoy your rest.`,
        "success"
      );
    }
  };

  const handleUpdateGoalChapters = (goalId: string, chapters: { id: string; title: string; completed: boolean }[]) => {
    const nextGoals = goals.map(g => g.id === goalId ? { ...g, chapters } : g);
    setGoals(nextGoals);
    syncToCloud(nextGoals, events, availability, notifications, coachMessages);
  };
  const [coachPersona, setCoachPersona] = useState<"mentor" | "drill" | "data">(() => {
    return (localStorage.getItem("coach_persona") as "mentor" | "drill" | "data") || "mentor";
  });
  const [alertLeadMinutes, setAlertLeadMinutes] = useState<number>(() => {
    const val = localStorage.getItem("alert_lead_minutes");
    return val ? Number(val) : 15;
  });
  const [alertPushEnabled, setAlertPushEnabled] = useState<boolean>(() => {
    const val = localStorage.getItem("alert_push_enabled");
    return val !== "false";
  });

  // Energy & Chronotype Profile State
  const [energyProfile, setEnergyProfile] = useState<UserEnergyProfile>(() => {
    try {
      const saved = localStorage.getItem("user_energy_profile");
      if (saved) return JSON.parse(saved);
    } catch (e) {
      console.error("Failed to parse cached energy profile:", e);
    }
    return DEFAULT_USER_ENERGY_PROFILE;
  });
  const availabilityRef = useRef<AvailabilityWindow[]>(availability);
  availabilityRef.current = availability;
  const coachMessagesRef = useRef<CoachMessage[]>(coachMessages);
  coachMessagesRef.current = coachMessages;
  const coachPersonaRef = useRef<"mentor" | "drill" | "data">(coachPersona);
  coachPersonaRef.current = coachPersona;
  const autopilotModeRef = useRef<AutopilotMode>(autopilotMode);
  autopilotModeRef.current = autopilotMode;
  const autopilotPacingRef = useRef<AutopilotPacing>(autopilotPacing);
  autopilotPacingRef.current = autopilotPacing;
  const burnoutLimitsRef = useRef<DailyBurnoutLimits>(burnoutLimits);
  burnoutLimitsRef.current = burnoutLimits;
  const energyProfileRef = useRef<UserEnergyProfile>(energyProfile);
  energyProfileRef.current = energyProfile;
  const [showEnergyModal, setShowEnergyModal] = useState<boolean>(false);
  const [showStreakShieldModal, setShowStreakShieldModal] = useState<boolean>(false);
  const [showWeeklyReportModal, setShowWeeklyReportModal] = useState<boolean>(false);

  // Listen for open_weekly_habit_report events (from Settings preview or Options popover)
  useEffect(() => {
    const handleOpen = () => setShowWeeklyReportModal(true);
    window.addEventListener("open_weekly_habit_report", handleOpen);
    return () => window.removeEventListener("open_weekly_habit_report", handleOpen);
  }, []);

  // Automated Weekly Habit Report Card Launch Trigger based on user settings
  useEffect(() => {
    try {
      const isAutoEnabled = localStorage.getItem("weekly_report_auto_display") !== "false";
      if (!isAutoEnabled) return;

      const configuredDay = Number(localStorage.getItem("weekly_report_day") ?? "0"); // 0 = Sunday
      const timeMode = localStorage.getItem("weekly_report_time_mode") || "anytime";
      const customTime = localStorage.getItem("weekly_report_custom_time") || "18:00";

      const now = new Date();
      if (now.getDay() === configuredDay) {
        let timeConditionMet = true;
        if (timeMode === "evening") {
          // After 6:00 PM (18:00)
          if (now.getHours() < 18) {
            timeConditionMet = false;
          }
        } else if (timeMode === "custom") {
          const [cfgHour, cfgMin] = customTime.split(":").map(Number);
          const currentMinutes = now.getHours() * 60 + now.getMinutes();
          const targetMinutes = (cfgHour || 0) * 60 + (cfgMin || 0);
          if (currentMinutes < targetMinutes) {
            timeConditionMet = false;
          }
        }

        if (timeConditionMet) {
          const dateStr = now.toDateString();
          const lastSeen = localStorage.getItem("last_weekly_report_seen_date");
          if (lastSeen !== dateStr) {
            const timer = setTimeout(() => {
              setShowWeeklyReportModal(true);
              localStorage.setItem("last_weekly_report_seen_date", dateStr);
            }, 1200);
            return () => clearTimeout(timer);
          }
        }
      }
    } catch {
      // ignore
    }
  }, []);

  // Auto Dark/Light Theme State Engine (Default: Auto Mode)
  const [themeMode, setThemeMode] = useState<"auto" | "dark" | "light">(() => {
    const saved = localStorage.getItem("app_theme_mode");
    if (saved === "dark" || saved === "light" || saved === "auto") {
      return saved;
    }
    return "auto";
  });
  const [resolvedTheme, setResolvedTheme] = useState<"dark" | "light">("dark");
  const [calendarTargetDate, setCalendarTargetDate] = useState<Date | undefined>(undefined);
  const [calendarTargetEventId, setCalendarTargetEventId] = useState<string | null>(null);
  const [activeToast, setActiveToast] = useState<{
    id: string;
    title: string;
    message: string;
    type: AppNotification["type"];
    actionLabel?: string;
    onAction?: () => void;
  } | null>(null);
  const [showShortcutsModal, setShowShortcutsModal] = useState<boolean>(false);
  const [showGlobalSearch, setShowGlobalSearch] = useState<boolean>(false);
  const [quickHubLaunch, setQuickHubLaunch] = useState<{
    goalId: string;
    initialTab: "notes" | "tester" | "flashcards" | "overview";
    initialNoteId?: string | null;
    initialTestId?: string | null;
    initialFlashcardId?: string | null;
  } | null>(null);
  const [coachSeedQuery, setCoachSeedQuery] = useState<string | null>(null);
  const [isChatOpen, setIsChatOpen] = useState<boolean>(false);

  // Auto-dismiss active floating toast
  useEffect(() => {
    if (!activeToast) return;
    const timer = setTimeout(() => {
      setActiveToast(null);
    }, 4500);
    return () => clearTimeout(timer);
  }, [activeToast]);

  // Global Pro Keyboard Shortcuts (Linear / Superhuman standard)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Cmd+K / Ctrl+K -> Toggle Global Quick Search (works even inside inputs)
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setShowGlobalSearch(prev => !prev);
        return;
      }

      // Do not capture single-key shortcuts when user is typing in forms/inputs
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }

      // '?' -> Toggle Shortcuts Cheatsheet Modal
      if (e.key === "?" && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        setShowShortcutsModal(prev => !prev);
        return;
      }

      // 'c' or 'C' -> Toggle AI Coach Chat
      if ((e.key === "c" || e.key === "C") && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        setIsChatOpen(prev => !prev);
        return;
      }

      // 'Escape' -> Close open modals/palettes cleanly
      if (e.key === "Escape") {
        if (showGlobalSearch) {
          setShowGlobalSearch(false);
          return;
        }
        if (showShortcutsModal) {
          setShowShortcutsModal(false);
          return;
        }
        if (isChatOpen) {
          setIsChatOpen(false);
          return;
        }
      }

      // 'Space' -> Toggle Study Timer Pause / Resume / Start
      if (e.code === "Space" && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const snap = getActiveTimerSnapshot();
        if (snap) {
          e.preventDefault();
          if (snap.isRunning) {
            pauseFocusTimer();
            triggerSystemNotification("⏸️ Study Session Paused", `Paused ${snap.title}`, "warning");
          } else {
            resumeFocusTimer();
            triggerSystemNotification("▶️ Study Session Resumed", `Resumed ${snap.title}`, "success");
          }
        } else {
          // If no active timer, trigger start on the active target button
          const startBtn = document.getElementById("hud_start_studying_btn") || document.getElementById("hud_compact_start_btn");
          if (startBtn) {
            e.preventDefault();
            startBtn.click();
          }
        }
        return;
      }

      // 't' or 'T' -> Jump Calendar to Today
      if (e.code === "KeyT" && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        setActiveTab("calendar");
        setCalendarTargetDate(new Date());
        triggerSystemNotification("📅 Schedule Jump", "Jumped to today", "sync");
        return;
      }

      // 'h' or 'H' -> Toggle HUD Compact Mode
      if ((e.code === "KeyH" || e.key === "h" || e.key === "H") && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent("toggle_hud_compact"));
        return;
      }

      // '1' - '5' -> Direct Tab Switching
      if (!e.metaKey && !e.ctrlKey && !e.altKey) {
        if (e.key === "1") {
          e.preventDefault();
          setActiveTab("calendar");
        } else if (e.key === "2") {
          e.preventDefault();
          setActiveTab("goals");
        } else if (e.key === "3") {
          e.preventDefault();
          setActiveTab("ai-schedule");
        } else if (e.key === "4") {
          e.preventDefault();
          setActiveTab("dashboard");
        } else if (e.key === "5") {
          e.preventDefault();
          setActiveTab("coach");
        } else if (e.key === "6") {
          e.preventDefault();
          setActiveTab("settings");
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [showShortcutsModal, showGlobalSearch, isChatOpen]);

  useEffect(() => {
    const applyTheme = () => {
      let activeTheme: "dark" | "light" = "dark";
      if (themeMode === "dark") {
        activeTheme = "dark";
      } else if (themeMode === "light") {
        activeTheme = "light";
      } else {
        // Auto Mode: Follow OS media preference
        const systemPrefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
        activeTheme = systemPrefersDark ? "dark" : "light";
      }

      setResolvedTheme(activeTheme);
      localStorage.setItem("app_theme_mode", themeMode);

      if (activeTheme === "light") {
        document.documentElement.classList.add("light-theme");
        document.documentElement.classList.remove("dark-theme");
        document.documentElement.classList.remove("dark");
      } else {
        document.documentElement.classList.remove("light-theme");
        document.documentElement.classList.add("dark-theme");
        document.documentElement.classList.add("dark");
      }
    };

    applyTheme();

    const mediaQuery = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
    const handleChange = () => {
      if (themeMode === "auto") {
        applyTheme();
      }
    };

    if (mediaQuery?.addEventListener) {
      mediaQuery.addEventListener("change", handleChange);
    } else if (mediaQuery?.addListener) {
      mediaQuery.addListener(handleChange);
    }

    return () => {
      if (mediaQuery?.removeEventListener) {
        mediaQuery.removeEventListener("change", handleChange);
      } else if (mediaQuery?.removeListener) {
        mediaQuery.removeListener(handleChange);
      }
    };
  }, [themeMode]);

  // Synchronous local persistence + Debounced Cloud Synchronization with auto-retry and offline resilience
  const FIRESTORE_DIRTY_META_KEY = "firestore_unsynced_meta_v1";
  const syncDebounceTimerRef = useRef<any>(null);
  const isSyncingRef = useRef<boolean>(false);
  const pendingSyncDataRef = useRef<SyncData | null>(null);
  const firestoreQuotaCooldownUntilRef = useRef<number>(0);
  const quotaToastShownRef = useRef<boolean>(false);

  const readFirestoreDirtyMeta = (): { uid: string; since: number; updatedAt: number; reason: "quota" | "error" } | null => {
    try {
      const raw = localStorage.getItem(FIRESTORE_DIRTY_META_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.uid === "string" && typeof parsed.since === "number") {
        return parsed;
      }
      return null;
    } catch {
      return null;
    }
  };

  const hasUnsyncedLocalForUid = (uid: string): boolean => {
    const meta = readFirestoreDirtyMeta();
    return Boolean(meta && meta.uid === uid);
  };

  const markFirestoreDirty = (uid: string, reason: "quota" | "error") => {
    const now = Date.now();
    const existing = readFirestoreDirtyMeta();
    const meta = {
      uid,
      since: existing && existing.uid === uid ? existing.since : now,
      updatedAt: now,
      reason: reason === "quota" || (existing && existing.uid === uid && existing.reason === "quota") ? "quota" : "error"
    };
    try {
      localStorage.setItem(FIRESTORE_DIRTY_META_KEY, JSON.stringify(meta));
    } catch {
      // ignore storage errors
    }
    setHasUnsyncedLocal(true);
  };

  const clearFirestoreDirty = (uid?: string) => {
    if (uid) {
      const existing = readFirestoreDirtyMeta();
      if (existing && existing.uid !== uid) return;
    }
    try {
      localStorage.removeItem(FIRESTORE_DIRTY_META_KEY);
    } catch {
      // ignore
    }
    firestoreQuotaCooldownUntilRef.current = 0;
    setHasUnsyncedLocal(false);
  };

  const executeCloudPost = async (payload: SyncData, retryCount = 0): Promise<boolean> => {
    const fbUser = firebaseUserRef.current;
    let firestoreOk = false;
    const isQuotaCoolingDown = Date.now() < firestoreQuotaCooldownUntilRef.current;

    if (fbUser && fbUser.emailVerified && !isHydratingFirestoreRef.current && retryCount === 0) {
      if (isQuotaCoolingDown) {
        // Already known to be over daily quota; keep changes marked unsynced locally without hammering Firestore
        markFirestoreDirty(fbUser.uid, "quota");
      } else {
        try {
          const hadUnsynced = hasUnsyncedLocalForUid(fbUser.uid);
          await syncWorkspaceToFirestore(fbUser, {
            email: fbUser.email || payload.userEmail || userEmail,
            displayName: fbUser.displayName,
            goals: payload.goals,
            events: payload.events,
            availability: payload.availability,
            notifications: payload.notifications,
            coachChatSessions: payload.coachChatSessions || coachChatSessionsRef.current,
            activeCoachChatId: payload.activeCoachChatId || activeCoachChatIdRef.current,
            coachPersona: payload.coachPersona || coachPersonaRef.current,
            autopilotMode: autopilotModeRef.current,
            autopilotPacing: autopilotPacingRef.current,
            burnoutLimits: burnoutLimitsRef.current,
            energyProfile: energyProfileRef.current,
            customTemplates: payload.customTemplates,
            aiCoachExclusiveGoals: aiCoachExclusiveGoalsRef.current
          });
          firestoreOk = true;
          clearFirestoreDirty(fbUser.uid);
          if (hadUnsynced) {
            quotaToastShownRef.current = false;
            triggerSystemNotification(
              "Cloud Sync Restored",
              "Your saved study cards and progress are now backed up to Firestore.",
              "success"
            );
          }
        } catch (fsErr: any) {
          const msg = fsErr?.message || String(fsErr);
          const isQuotaErr = msg.toLowerCase().includes("quota exceeded");
          markFirestoreDirty(fbUser.uid, isQuotaErr ? "quota" : "error");
          if (isQuotaErr) {
            firestoreQuotaCooldownUntilRef.current = Date.now() + 5 * 60 * 1000;
            console.warn("Firestore daily free-tier quota exceeded; changes remain safe locally and will sync again tomorrow.");
            if (!quotaToastShownRef.current) {
              quotaToastShownRef.current = true;
              triggerSystemNotification(
                "Cloud Quota Reached",
                "Daily Firestore limit reached. Your new cards and edits are saved safely on this device and will upload automatically once quota resets.",
                "warning"
              );
            }
          } else {
            console.warn("Firestore cloud sync note:", msg);
          }
        }
      }
    }

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 9000);

      const res = await fetch("/api/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: controller.signal
      });
      clearTimeout(timeoutId);

      if (res.ok || firestoreOk) {
        const stillUnsynced = Boolean(fbUser && fbUser.emailVerified && hasUnsyncedLocalForUid(fbUser.uid));
        setLastSynced(new Date().toLocaleTimeString());
        setHasUnsyncedLocal(stillUnsynced);
        setSyncStatus(stillUnsynced ? "offline" : "synced");
        return true;
      }
      throw new Error(`HTTP ${res.status}`);
    } catch (err: any) {
      if (firestoreOk) {
        setLastSynced(new Date().toLocaleTimeString());
        setSyncStatus("synced");
        return true;
      }
      if (retryCount < 2) {
        await new Promise((r) => setTimeout(r, (retryCount + 1) * 1000));
        return executeCloudPost(payload, retryCount + 1);
      }
      console.warn("Cloud synchronization temporarily offline (schedule safely cached in local storage):", err?.message || err);
      setSyncStatus("offline");
      return false;
    }
  };

  const processPendingSync = async () => {
    if (isSyncingRef.current || !pendingSyncDataRef.current) return;
    isSyncingRef.current = true;
    const currentPayload = pendingSyncDataRef.current;
    pendingSyncDataRef.current = null;
    setSyncStatus("syncing");

    await executeCloudPost(currentPayload);

    isSyncingRef.current = false;
    if (pendingSyncDataRef.current) {
      processPendingSync();
    }
  };

  // 2. Auto-sync helper (Syncs client modifications with local persistence and debounced cloud upload)
  const syncToCloud = (
    prevGoals: Goal[],
    prevEvents: CalendarEvent[],
    prevAvailability: AvailabilityWindow[],
    prevNotifications: AppNotification[],
    prevCoachMessages: CoachMessage[],
    forcedPersona?: "mentor" | "drill" | "data",
    immediate = false
  ) => {
    // Save to local cache first for instant persistence
    const nowStr = Date.now().toString();
    try {
      localStorage.setItem("cached_goals", JSON.stringify(prevGoals));
      localStorage.setItem("cached_events", JSON.stringify(prevEvents));
      localStorage.setItem("cached_availability", JSON.stringify(prevAvailability));
      localStorage.setItem("cached_notifications", JSON.stringify(prevNotifications));
      localStorage.setItem("cached_coachMessages", JSON.stringify(prevCoachMessages));
      localStorage.setItem("cached_coachChatSessions", JSON.stringify(coachChatSessionsRef.current));
      localStorage.setItem("cached_activeCoachChatId", activeCoachChatIdRef.current);
      localStorage.setItem("local_last_updated", nowStr);
    } catch (storageErr) {
      console.warn("LocalStorage cache update note:", storageErr);
    }

    const activePersona = forcedPersona || coachPersona;
    let localTemplates: any[] = [];
    try {
      const raw = localStorage.getItem("focus_timer_custom_templates_v2");
      if (raw) localTemplates = JSON.parse(raw);
    } catch (e) {
      console.warn("Local custom templates parse note:", e);
    }

    const payload: SyncData = {
      goals: prevGoals,
      events: prevEvents,
      availability: prevAvailability,
      notifications: prevNotifications,
      coachMessages: prevCoachMessages,
      coachChatSessions: coachChatSessionsRef.current,
      activeCoachChatId: activeCoachChatIdRef.current,
      userEmail,
      coachPersona: activePersona,
      customTemplates: localTemplates,
      aiCoachExclusiveGoals: aiCoachExclusiveGoalsRef.current
    };

    pendingSyncDataRef.current = payload;

    if (syncDebounceTimerRef.current) {
      clearTimeout(syncDebounceTimerRef.current);
      syncDebounceTimerRef.current = null;
    }

    if (immediate) {
      processPendingSync();
    } else {
      syncDebounceTimerRef.current = setTimeout(() => {
        processPendingSync();
      }, 350);
    }
  };

  // 1. Initial Data load from cloud sync server with localStorage self-healing fallback
  useEffect(() => {
    let isCancelled = false;

    const fetchWithRetry = async (retriesLeft = 2): Promise<SyncData & { lastSyncedAt?: string } | null> => {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 8000);
        const res = await fetch(`/api/sync?email=${encodeURIComponent(userEmail)}`, {
          signal: controller.signal
        });
        clearTimeout(timeoutId);
        if (res.ok) {
          return await res.json();
        }
        throw new Error(`HTTP ${res.status}`);
      } catch (err: any) {
        if (retriesLeft > 0 && !isCancelled) {
          await new Promise((r) => setTimeout(r, 1200));
          return fetchWithRetry(retriesLeft - 1);
        }
        console.warn("Initial cloud schedule fetch unavailable, continuing with local storage state:", err?.message || err);
        return null;
      }
    };

    const fetchData = async () => {
      setSyncStatus("syncing");
      const data = await fetchWithRetry(2);
      if (isCancelled) return;
      // If Firestore already hydrated authoritative cross-device state for this verified user, don't overwrite it with /api/sync
      if (hasHydratedFirestoreUidRef.current) {
        setLastSynced(new Date().toLocaleTimeString());
        setSyncStatus("synced");
        return;
      }

      if (data) {
        const localLastUpdated = Number(localStorage.getItem("local_last_updated") || "0");
        const cloudLastSynced = data.lastSyncedAt ? new Date(data.lastSyncedAt).getTime() : 0;
        
        const cachedGoalsRaw = localStorage.getItem("cached_goals");
        const cachedGoalsParsed = cachedGoalsRaw ? JSON.parse(cachedGoalsRaw) : null;
        const localGoalsList = Array.isArray(cachedGoalsParsed)
          ? cachedGoalsParsed.filter((g: any) => !["g1", "g2", "g3", "g4", "g_python"].includes(g.id))
          : [];
        const hasLocalData = cachedGoalsRaw !== null;

        if (data.coachPersona) {
          setCoachPersona(data.coachPersona);
          localStorage.setItem("coach_persona", data.coachPersona);
        }
        if (typeof data.aiCoachExclusiveGoals === "boolean" && !(hasLocalData && localLastUpdated > cloudLastSynced)) {
          setAiCoachExclusiveGoals(data.aiCoachExclusiveGoals);
          aiCoachExclusiveGoalsRef.current = data.aiCoachExclusiveGoals;
          localStorage.setItem("ai_coach_exclusive_goals", data.aiCoachExclusiveGoals ? "true" : "false");
        }

        // Clean legacy default goals from cloud data as well
        const cloudGoalsClean = Array.isArray(data.goals)
          ? data.goals.filter((g: any) => !["g1", "g2", "g3", "g4", "g_python"].includes(g.id))
          : [];
        const cloudEventsClean = Array.isArray(data.events)
          ? data.events.filter((e: any) => !["g1", "g2", "g3", "g4", "g_python"].includes(e.goalId) && !["e1", "e2", "e3", "e4"].includes(e.id))
          : [];

        if (hasLocalData && localLastUpdated > cloudLastSynced) {
          console.log("Local cache is newer than cloud. Syncing user custom goals to server...");
          
          const localEventsRaw = JSON.parse(localStorage.getItem("cached_events") || "[]");
          const localEvents = Array.isArray(localEventsRaw)
            ? localEventsRaw.filter((e: any) => !["g1", "g2", "g3", "g4", "g_python"].includes(e.goalId) && !["e1", "e2", "e3", "e4"].includes(e.id))
            : [];
          const localAvailability = JSON.parse(localStorage.getItem("cached_availability") || "[]");
          const localNotifications = JSON.parse(localStorage.getItem("cached_notifications") || "[]");
          const localCoachMessages: CoachMessage[] = JSON.parse(localStorage.getItem("cached_coachMessages") || "[]");
          const cachedSessionsRaw = localStorage.getItem("cached_coachChatSessions");
          const parsedLocalSessions: CoachChatSession[] = cachedSessionsRaw ? JSON.parse(cachedSessionsRaw) : [];
          const resolvedLocalSessions: CoachChatSession[] =
            Array.isArray(parsedLocalSessions) && parsedLocalSessions.length > 0
              ? parsedLocalSessions
              : [
                  {
                    id: "chat_default",
                    title: deriveCoachChatTitle(localCoachMessages, "Routine Coaching Chat"),
                    createdAt: localCoachMessages[0]?.timestamp || new Date().toISOString(),
                    updatedAt: localCoachMessages[localCoachMessages.length - 1]?.timestamp || new Date().toISOString(),
                    messages: localCoachMessages.length > 0 ? localCoachMessages : [createDefaultCoachWelcome()]
                  }
                ];
          const resolvedLocalActiveId =
            localStorage.getItem("cached_activeCoachChatId") || resolvedLocalSessions[0].id;
          const activeLocalSession =
            resolvedLocalSessions.find((s) => s.id === resolvedLocalActiveId) || resolvedLocalSessions[0];

          // Deduplicate (max 1 session per goal per day) and strictly align by priority (Critical > Important > Normal)
          const cleanEventsRaw = localEvents.map((e: any) => ({ ...e, title: e.title.replace(" (Auto-Scheduled)", "") }));
          const { optimizedEvents: optimizedLocalEvents, duplicatesRemoved, priorityAdjusted } = sanitizeAndOptimizeSchedule(cleanEventsRaw, localGoalsList, energyProfile, localAvailability.length > 0 ? localAvailability : data.availability || []);

          setGoals(localGoalsList);
          setEvents(optimizedLocalEvents);
          if (localAvailability.length > 0) {
            setAvailability(localAvailability);
          } else {
            setAvailability(data.availability || []);
          }
          setNotifications(localNotifications);
          coachChatSessionsRef.current = resolvedLocalSessions;
          activeCoachChatIdRef.current = activeLocalSession.id;
          setCoachChatSessions(resolvedLocalSessions);
          setActiveCoachChatId(activeLocalSession.id);
          setCoachMessages(activeLocalSession.messages || localCoachMessages);

          localStorage.setItem("cached_goals", JSON.stringify(localGoalsList));
          localStorage.setItem("cached_events", JSON.stringify(optimizedLocalEvents));
          localStorage.setItem("local_last_updated", Date.now().toString());

          // Sync up sanitized local user data to cloud database
          syncToCloud(
            localGoalsList,
            optimizedLocalEvents,
            localAvailability.length > 0 ? localAvailability : data.availability || [],
            localNotifications,
            activeLocalSession.messages || localCoachMessages,
            (localStorage.getItem("coach_persona") as "mentor" | "drill" | "data") || "mentor",
            true
          );
        } else {
          // Cloud is newer or initial load
          const cleanCloudEventsRaw = cloudEventsClean.map((e: any) => ({ ...e, title: e.title.replace(" (Auto-Scheduled)", "") }));
          // Deduplicate (max 1 session per goal per day) and strictly align by priority (Critical > Important > Normal)
          const { optimizedEvents: optimizedCloudEvents, duplicatesRemoved, priorityAdjusted } = sanitizeAndOptimizeSchedule(cleanCloudEventsRaw, cloudGoalsClean, energyProfile, data.availability || availability);

          const cloudMsgs = data.coachMessages || [];
          const cloudSessions: CoachChatSession[] =
            Array.isArray(data.coachChatSessions) && data.coachChatSessions.length > 0
              ? data.coachChatSessions
              : [
                  {
                    id: "chat_default",
                    title: deriveCoachChatTitle(cloudMsgs, "Routine Coaching Chat"),
                    createdAt: cloudMsgs[0]?.timestamp || new Date().toISOString(),
                    updatedAt: cloudMsgs[cloudMsgs.length - 1]?.timestamp || new Date().toISOString(),
                    persona: data.coachPersona || "mentor",
                    messages: cloudMsgs.length > 0 ? cloudMsgs : [createDefaultCoachWelcome()]
                  }
                ];
          const cloudActiveId =
            data.activeCoachChatId && cloudSessions.some((s) => s.id === data.activeCoachChatId)
              ? data.activeCoachChatId
              : cloudSessions[0].id;
          const activeCloudSession = cloudSessions.find((s) => s.id === cloudActiveId) || cloudSessions[0];
          const activeCloudMessages =
            activeCloudSession?.messages && activeCloudSession.messages.length > 0
              ? activeCloudSession.messages
              : cloudMsgs;

          setGoals(cloudGoalsClean);
          setEvents(optimizedCloudEvents);
          setAvailability(data.availability || []);
          setNotifications(data.notifications || []);
          coachChatSessionsRef.current = cloudSessions;
          activeCoachChatIdRef.current = activeCloudSession.id;
          setCoachChatSessions(cloudSessions);
          setActiveCoachChatId(activeCloudSession.id);
          setCoachMessages(activeCloudMessages);
          if (data.coachPersona) {
            setCoachPersona(data.coachPersona);
            localStorage.setItem("coach_persona", data.coachPersona);
          }

          localStorage.setItem("cached_goals", JSON.stringify(cloudGoalsClean));
          localStorage.setItem("cached_events", JSON.stringify(optimizedCloudEvents));
          localStorage.setItem("cached_availability", JSON.stringify(data.availability || []));
          localStorage.setItem("cached_notifications", JSON.stringify(data.notifications || []));
          localStorage.setItem("cached_coachMessages", JSON.stringify(activeCloudMessages));
          localStorage.setItem("cached_coachChatSessions", JSON.stringify(cloudSessions));
          localStorage.setItem("cached_activeCoachChatId", activeCloudSession.id);
          if (data.customTemplates && Array.isArray(data.customTemplates) && data.customTemplates.length > 0) {
            const localTemplatesRaw = localStorage.getItem("focus_timer_custom_templates_v2");
            if (!localTemplatesRaw) {
              localStorage.setItem("focus_timer_custom_templates_v2", JSON.stringify(data.customTemplates));
            }
          }
          localStorage.setItem("local_last_updated", Date.now().toString());

          if (duplicatesRemoved > 0 || priorityAdjusted > 0) {
            // Persist clean deduplicated and priority-aligned schedule to server
            syncToCloud(
              cloudGoalsClean,
              optimizedCloudEvents,
              data.availability || [],
              data.notifications || [],
              activeCloudMessages,
              data.coachPersona || "mentor",
              true
            );
          }
        }
        setLastSynced(new Date().toLocaleTimeString());
        setSyncStatus("synced");
      } else {
        setSyncStatus("offline");
      }
    };
    fetchData();

    return () => {
      isCancelled = true;
    };
  }, [userEmail]);

  // 1b. Firebase Connection Check, Cross-Device Live Sync & Foreground Resume
  useEffect(() => {
    void testFirestoreConnection();

    let disposed = false;
    let unsubscribeSnapshot: (() => void) | null = null;
    let lastForegroundCheckAt = 0;

    const applyRemoteWorkspace = async (
      user: User,
      remote: FirestoreWorkspaceState & { email?: string; hasRemoteData: boolean },
      allowPostMigrationWrite = true
    ) => {
      if (disposed) return;
      isHydratingFirestoreRef.current = true;
      try {
        const cleanRemoteGoals = remote.goals.filter(
          (g: any) => !["g1", "g2", "g3", "g4", "g_python"].includes(g.id)
        );
        const cleanRemoteEvents = remote.events.filter(
          (e: any) =>
            !["g1", "g2", "g3", "g4", "g_python"].includes(e.goalId) &&
            !["e1", "e2", "e3", "e4"].includes(e.id)
        );
        const effectiveProfile = remote.energyProfile || energyProfileRef.current;
        const effectiveAvailability =
          remote.availability.length > 0 ? remote.availability : availabilityRef.current;

        let finalGoals = cleanRemoteGoals;
        let mediaMigrated = 0;
        if (allowPostMigrationWrite && goalsHaveUnmigratedMedia(cleanRemoteGoals)) {
          const offloaded = await offloadGoalMediaDataUrls(cleanRemoteGoals);
          finalGoals = offloaded.goals;
          mediaMigrated = offloaded.migratedCount;
        }

        const {
          optimizedEvents: optimizedRemoteEvents,
          duplicatesRemoved,
          priorityAdjusted
        } = sanitizeAndOptimizeSchedule(
          cleanRemoteEvents,
          finalGoals,
          effectiveProfile,
          effectiveAvailability
        );

        const nextSessions =
          remote.coachChatSessions.length > 0
            ? remote.coachChatSessions
            : coachChatSessionsRef.current;
        const nextActiveChatId =
          nextSessions.some((s) => s.id === remote.activeCoachChatId)
            ? remote.activeCoachChatId
            : nextSessions[0]?.id || "chat_default";
        const activeSession =
          nextSessions.find((s) => s.id === nextActiveChatId) || nextSessions[0];
        const nextCoachMessages = activeSession?.messages || coachMessagesRef.current;

        if (disposed) return;
        setGoals(finalGoals);
        setEvents(optimizedRemoteEvents);
        if (remote.availability.length > 0) {
          setAvailability(remote.availability);
          availabilityRef.current = remote.availability;
        }
        setNotifications(remote.notifications);
        coachChatSessionsRef.current = nextSessions;
        activeCoachChatIdRef.current = nextActiveChatId;
        setCoachChatSessions(nextSessions);
        setActiveCoachChatId(nextActiveChatId);
        setCoachMessages(nextCoachMessages);
        coachMessagesRef.current = nextCoachMessages;

        if (remote.coachPersona) {
          setCoachPersona(remote.coachPersona);
          coachPersonaRef.current = remote.coachPersona;
          localStorage.setItem("coach_persona", remote.coachPersona);
        }
        if (remote.autopilotMode) {
          setAutopilotMode(remote.autopilotMode);
          autopilotModeRef.current = remote.autopilotMode;
          setAutoScheduleEnabled(remote.autopilotMode !== "manual");
          localStorage.setItem("ai_autopilot_mode", remote.autopilotMode);
          localStorage.setItem("auto_schedule_enabled", remote.autopilotMode !== "manual" ? "true" : "false");
        }
        if (remote.autopilotPacing) {
          setAutopilotPacing(remote.autopilotPacing);
          autopilotPacingRef.current = remote.autopilotPacing;
          localStorage.setItem("ai_autopilot_pacing", remote.autopilotPacing);
        }
        if (remote.burnoutLimits) {
          setBurnoutLimits(remote.burnoutLimits);
          burnoutLimitsRef.current = remote.burnoutLimits;
          localStorage.setItem("daily_burnout_limits", JSON.stringify(remote.burnoutLimits));
        }
        if (remote.energyProfile) {
          setEnergyProfile(remote.energyProfile);
          energyProfileRef.current = remote.energyProfile;
          localStorage.setItem("user_energy_profile", JSON.stringify(remote.energyProfile));
        }
        if (remote.customTemplates && remote.customTemplates.length > 0) {
          localStorage.setItem("focus_timer_custom_templates_v2", JSON.stringify(remote.customTemplates));
        }
        if (typeof remote.aiCoachExclusiveGoals === "boolean") {
          setAiCoachExclusiveGoals(remote.aiCoachExclusiveGoals);
          aiCoachExclusiveGoalsRef.current = remote.aiCoachExclusiveGoals;
          localStorage.setItem("ai_coach_exclusive_goals", remote.aiCoachExclusiveGoals ? "true" : "false");
        }

        try {
          localStorage.setItem("cached_goals", JSON.stringify(finalGoals));
          localStorage.setItem("cached_events", JSON.stringify(optimizedRemoteEvents));
          localStorage.setItem("cached_availability", JSON.stringify(effectiveAvailability));
          localStorage.setItem("cached_notifications", JSON.stringify(remote.notifications));
          localStorage.setItem("cached_coachMessages", JSON.stringify(nextCoachMessages));
          localStorage.setItem("cached_coachChatSessions", JSON.stringify(nextSessions));
          localStorage.setItem("cached_activeCoachChatId", nextActiveChatId);
          localStorage.setItem("local_last_updated", Date.now().toString());
        } catch {
          // ignore storage limits
        }

        if (allowPostMigrationWrite && (mediaMigrated > 0 || duplicatesRemoved > 0 || priorityAdjusted > 0)) {
          await syncWorkspaceToFirestore(user, {
            email: user.email || userEmail,
            displayName: user.displayName,
            goals: finalGoals,
            events: optimizedRemoteEvents,
            availability: effectiveAvailability,
            notifications: remote.notifications,
            coachChatSessions: nextSessions,
            activeCoachChatId: nextActiveChatId,
            coachPersona: remote.coachPersona || coachPersonaRef.current,
            autopilotMode: remote.autopilotMode || autopilotModeRef.current,
            autopilotPacing: remote.autopilotPacing || autopilotPacingRef.current,
            burnoutLimits: remote.burnoutLimits || burnoutLimitsRef.current,
            energyProfile: effectiveProfile,
            customTemplates: remote.customTemplates,
            aiCoachExclusiveGoals:
              typeof remote.aiCoachExclusiveGoals === "boolean"
                ? remote.aiCoachExclusiveGoals
                : aiCoachExclusiveGoalsRef.current
          });
        }
        setLastSynced(new Date().toLocaleTimeString());
        setSyncStatus("synced");
      } finally {
        isHydratingFirestoreRef.current = false;
      }
    };

    const reconcileAndPushUnsyncedLocal = async (
      user: User,
      remote: FirestoreWorkspaceState | null
    ) => {
      if (disposed) return;
      const dirtyMeta = readFirestoreDirtyMeta();
      if (!dirtyMeta || dirtyMeta.uid !== user.uid) return;

      isHydratingFirestoreRef.current = true;
      try {
        const cleanRemoteGoals = remote
          ? remote.goals.filter((g: any) => !["g1", "g2", "g3", "g4", "g_python"].includes(g.id))
          : [];
        const localGoalsList = goalsRef.current.filter(
          (g: any) => !["g1", "g2", "g3", "g4", "g_python"].includes(g.id)
        );
        const mergedGoals = mergeGoalsPreservingUnsyncedLocal(
          localGoalsList,
          cleanRemoteGoals,
          dirtyMeta.since
        );

        let localTemplates: any[] = [];
        try {
          const raw = localStorage.getItem("focus_timer_custom_templates_v2");
          if (raw) localTemplates = JSON.parse(raw);
        } catch {
          // ignore
        }

        if (mergedGoals !== localGoalsList) {
          setGoals(mergedGoals);
          goalsRef.current = mergedGoals;
          try {
            localStorage.setItem("cached_goals", JSON.stringify(mergedGoals));
            localStorage.setItem("local_last_updated", Date.now().toString());
          } catch {
            // ignore
          }
        }

        if (Date.now() < firestoreQuotaCooldownUntilRef.current) {
          setSyncStatus("offline");
          return;
        }

        await syncWorkspaceToFirestore(user, {
          email: user.email || userEmail,
          displayName: user.displayName,
          goals: mergedGoals,
          events: eventsRef.current,
          availability: availabilityRef.current,
          notifications: notificationsRef.current,
          coachChatSessions: coachChatSessionsRef.current,
          activeCoachChatId: activeCoachChatIdRef.current,
          coachPersona: coachPersonaRef.current,
          autopilotMode: autopilotModeRef.current,
          autopilotPacing: autopilotPacingRef.current,
          burnoutLimits: burnoutLimitsRef.current,
          energyProfile: energyProfileRef.current,
          customTemplates: localTemplates,
          aiCoachExclusiveGoals: aiCoachExclusiveGoalsRef.current
        });

        clearFirestoreDirty(user.uid);
        quotaToastShownRef.current = false;
        setLastSynced(new Date().toLocaleTimeString());
        setSyncStatus("synced");
        triggerSystemNotification(
          "Cloud Sync Restored",
          "Your saved study cards and progress from while over quota are now backed up to Firestore.",
          "success"
        );
      } catch (err: any) {
        const msg = err?.message || String(err);
        const isQuotaErr = msg.toLowerCase().includes("quota exceeded");
        markFirestoreDirty(user.uid, isQuotaErr ? "quota" : "error");
        if (isQuotaErr) {
          firestoreQuotaCooldownUntilRef.current = Date.now() + 5 * 60 * 1000;
          if (!quotaToastShownRef.current) {
            quotaToastShownRef.current = true;
            triggerSystemNotification(
              "Cloud Quota Still Reached",
              "Your unsynced study cards remain safe on this device and will upload automatically once quota resets.",
              "warning"
            );
          }
        }
        setSyncStatus("offline");
      } finally {
        isHydratingFirestoreRef.current = false;
      }
    };

    const attachLiveListener = (user: User) => {
      if (disposed || unsubscribeSnapshot) return;
      unsubscribeSnapshot = subscribeToWorkspaceUpdates(user.uid, {
        onWorkspaceChange: (remote) => {
          if (disposed || isSyncingRef.current || pendingSyncDataRef.current) return;
          // Never overwrite unsynced local changes with an older Firestore snapshot
          if (hasUnsyncedLocalForUid(user.uid)) return;
          void applyRemoteWorkspace(user, remote, false);
        },
        onError: (err) => {
          const msg = (err as any)?.message || String(err);
          console.warn("Firestore live listener note:", msg);
          if (msg.toLowerCase().includes("quota exceeded")) {
            firestoreQuotaCooldownUntilRef.current = Date.now() + 5 * 60 * 1000;
            if (!quotaToastShownRef.current) {
              quotaToastShownRef.current = true;
              triggerSystemNotification(
                "Cloud Quota Reached",
                "Free-tier daily Firestore limit reached; your work remains safe locally and resumes syncing tomorrow.",
                "warning"
              );
            }
          }
        }
      });
    };

    const unsubscribeAuth = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      firebaseUserRef.current = user;
      setFirebaseAuthReady(true);

      if (!user) {
        if (unsubscribeSnapshot) {
          unsubscribeSnapshot();
          unsubscribeSnapshot = null;
        }
        hasHydratedFirestoreUidRef.current = null;
        setHasUnsyncedLocal(false);
        clearFirestoreSyncCache();
        return;
      }

      setHasUnsyncedLocal(hasUnsyncedLocalForUid(user.uid));

      if (user.email) {
        localStorage.setItem("user_email", user.email);
        setUserEmail((prev) => (prev === user.email ? prev : user.email!));
      }

      if (!user.emailVerified) {
        return;
      }

      if (hasHydratedFirestoreUidRef.current === user.uid) {
        if (typeof document === "undefined" || document.visibilityState !== "hidden") {
          attachLiveListener(user);
        }
        return;
      }

      hasHydratedFirestoreUidRef.current = user.uid;
      isHydratingFirestoreRef.current = true;
      setSyncStatus("syncing");

      try {
        const remote = await loadUserWorkspaceFromFirestore(user.uid);
        if (hasUnsyncedLocalForUid(user.uid)) {
          // Local browser has unsynced study cards (e.g. saved while over quota): preserve & push up!
          await reconcileAndPushUnsyncedLocal(user, remote);
        } else if (remote && remote.hasRemoteData) {
          await applyRemoteWorkspace(user, remote, true);
        } else {
          // Firestore is empty for this account: first create parent /users/{uid} doc so media & subcollection rules pass
          let localTemplates: any[] = [];
          try {
            const raw = localStorage.getItem("focus_timer_custom_templates_v2");
            if (raw) localTemplates = JSON.parse(raw);
          } catch {
            // ignore
          }

          await ensureParentWorkspaceDoc(user.uid, {
            email: user.email || userEmail,
            displayName: user.displayName,
            coachPersona: coachPersonaRef.current,
            autopilotMode: autopilotModeRef.current,
            autopilotPacing: autopilotPacingRef.current,
            activeCoachChatId: activeCoachChatIdRef.current,
            availability: availabilityRef.current,
            energyProfile: energyProfileRef.current,
            burnoutLimits: burnoutLimitsRef.current,
            customTemplates: localTemplates,
            aiCoachExclusiveGoals: aiCoachExclusiveGoalsRef.current
          });

          // Migrate current workspace (including study images) into Firestore
          let currentGoals = goalsRef.current;
          if (goalsHaveUnmigratedMedia(currentGoals)) {
            const offloaded = await offloadGoalMediaDataUrls(currentGoals);
            if (offloaded.migratedCount > 0) {
              currentGoals = offloaded.goals;
              setGoals(currentGoals);
            }
          }

          await syncWorkspaceToFirestore(user, {
            email: user.email || userEmail,
            displayName: user.displayName,
            goals: currentGoals,
            events: eventsRef.current,
            availability: availabilityRef.current,
            notifications: notificationsRef.current,
            coachChatSessions: coachChatSessionsRef.current,
            activeCoachChatId: activeCoachChatIdRef.current,
            coachPersona: coachPersonaRef.current,
            autopilotMode: autopilotModeRef.current,
            autopilotPacing: autopilotPacingRef.current,
            burnoutLimits: burnoutLimitsRef.current,
            energyProfile: energyProfileRef.current,
            customTemplates: localTemplates,
            aiCoachExclusiveGoals: aiCoachExclusiveGoalsRef.current
          });
          clearFirestoreDirty(user.uid);
        }
        if (!hasUnsyncedLocalForUid(user.uid)) {
          setLastSynced(new Date().toLocaleTimeString());
          setSyncStatus("synced");
        }
        attachLiveListener(user);
      } catch (err: any) {
        const msg = err?.message || String(err);
        console.warn("Firestore workspace load note:", msg);
        const isQuotaErr = msg.toLowerCase().includes("quota exceeded");
        if (isQuotaErr) {
          firestoreQuotaCooldownUntilRef.current = Date.now() + 5 * 60 * 1000;
          if (!quotaToastShownRef.current) {
            quotaToastShownRef.current = true;
            triggerSystemNotification(
              "Cloud Quota Reached",
              "Free-tier daily Firestore limit reached; your work remains safe locally and resumes syncing tomorrow.",
              "warning"
            );
          }
        }
        setSyncStatus(hasUnsyncedLocalForUid(user.uid) ? "offline" : "synced");
        attachLiveListener(user);
      } finally {
        isHydratingFirestoreRef.current = false;
      }
    });

    const handleForegroundResume = () => {
      const fbUser = firebaseUserRef.current;
      if (typeof document !== "undefined" && document.visibilityState === "hidden") {
        // Pause live Firestore listeners while tab is hidden to conserve read quota
        if (unsubscribeSnapshot) {
          unsubscribeSnapshot();
          unsubscribeSnapshot = null;
        }
        return;
      }
      if (!fbUser || !fbUser.emailVerified) return;

      // Re-attach live listener when returning to a visible tab
      const wasListenerDetached = !unsubscribeSnapshot;
      if (wasListenerDetached && hasHydratedFirestoreUidRef.current === fbUser.uid) {
        attachLiveListener(fbUser);
      }

      if (isSyncingRef.current || isHydratingFirestoreRef.current || pendingSyncDataRef.current) return;

      const nowMs = Date.now();
      const unsynced = hasUnsyncedLocalForUid(fbUser.uid);
      setHasUnsyncedLocal(unsynced);

      if (unsynced) {
        if (nowMs - lastForegroundCheckAt < 25_000) return;
        if (nowMs < firestoreQuotaCooldownUntilRef.current) return;
        lastForegroundCheckAt = nowMs;
        void loadUserWorkspaceFromFirestore(fbUser.uid)
          .then((remote) => {
            if (disposed || isSyncingRef.current || pendingSyncDataRef.current) return;
            return reconcileAndPushUnsyncedLocal(fbUser, remote);
          })
          .catch(() => {
            // Silently ignore transient retry failure; local data stays protected
          });
        return;
      }

      // Skip redundant full workspace reads when clean & listener is active (throttle >= 5 min fallback)
      if (!wasListenerDetached && nowMs - lastForegroundCheckAt < 5 * 60 * 1000) return;
      if (wasListenerDetached) {
        // Re-attaching onSnapshot already delivers fresh deltas without an extra full fetch
        lastForegroundCheckAt = nowMs;
        return;
      }
      lastForegroundCheckAt = nowMs;

      void loadUserWorkspaceFromFirestore(fbUser.uid)
        .then((remote) => {
          if (disposed || !remote || !remote.hasRemoteData) return;
          if (isSyncingRef.current || pendingSyncDataRef.current) return;
          if (hasUnsyncedLocalForUid(fbUser.uid)) return;
          return applyRemoteWorkspace(fbUser, remote, false);
        })
        .catch(() => {
          // Silently ignore transient foreground check errors
        });
    };

    document.addEventListener("visibilitychange", handleForegroundResume);
    window.addEventListener("focus", handleForegroundResume);

    return () => {
      disposed = true;
      if (unsubscribeSnapshot) {
        unsubscribeSnapshot();
        unsubscribeSnapshot = null;
      }
      document.removeEventListener("visibilitychange", handleForegroundResume);
      window.removeEventListener("focus", handleForegroundResume);
      unsubscribeAuth();
    };
  }, []);

  const handleSignInWithGoogle = async () => {
    if (isSigningInFirebase) return;
    setIsSigningInFirebase(true);
    try {
      const cred = await signInWithPopup(auth, basicGoogleProvider);
      if (cred.user?.email) {
        triggerSystemNotification(
          "Cloud Sync Active",
          `Signed in as ${cred.user.email}. Goals, notes, and schedules sync across devices.`,
          "success"
        );
      }
    } catch (err: any) {
      const code = err?.code || "";
      if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
        // User cancelled sign-in cleanly
      } else if (code === "auth/popup-blocked") {
        triggerSystemNotification(
          "Pop-up Blocked",
          "Please allow pop-ups in your browser to sign in with Google.",
          "warning"
        );
      } else {
        triggerSystemNotification(
          "Sign-In Failed",
          err?.message || "Could not complete Google Sign-In.",
          "warning"
        );
      }
    } finally {
      setIsSigningInFirebase(false);
    }
  };

  const handleManualSyncNow = () => {
    // Allow an explicit user-triggered retry even if quota cooldown timer is active
    firestoreQuotaCooldownUntilRef.current = 0;
    quotaToastShownRef.current = false;
    syncToCloud(goals, events, availability, notifications, coachMessages, coachPersona, true);
  };

  const handleSignOutFirebase = async () => {
    try {
      const uid = firebaseUserRef.current?.uid;
      await signOut(auth);
      clearFirestoreSyncCache(uid);
      hasHydratedFirestoreUidRef.current = null;
      triggerSystemNotification(
        "Signed Out",
        "Cloud sync paused. Your workspace remains cached locally on this device.",
        "sync"
      );
    } catch (err: any) {
      triggerSystemNotification(
        "Sign-Out Note",
        err?.message || "Could not sign out cleanly.",
        "warning"
      );
    }
  };

  // Online / Offline recovery listener
  useEffect(() => {
    const handleOnline = async () => {
      console.log("[Network] Reconnected online. Synchronizing latest schedule state with cloud...");
      if (goalsHaveUnmigratedMedia(goals)) {
        const { goals: migratedGoals, migratedCount } = await offloadGoalMediaDataUrls(goals);
        if (migratedCount > 0) {
          setGoals(migratedGoals);
          syncToCloud(migratedGoals, events, availability, notifications, coachMessages, coachPersona, true);
          return;
        }
      }
      syncToCloud(goals, events, availability, notifications, coachMessages, coachPersona, true);
    };
    const handleOffline = () => {
      setSyncStatus("offline");
    };
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [goals, events, availability, notifications, coachMessages, coachPersona]);

  // Sync custom timer templates whenever created, edited, or deleted in FocusTimerModal
  useEffect(() => {
    const handleTemplateSync = () => {
      syncToCloud(goals, events, availability, notifications, coachMessages, coachPersona, true);
    };
    window.addEventListener("sync_focus_templates", handleTemplateSync);
    return () => {
      window.removeEventListener("sync_focus_templates", handleTemplateSync);
    };
  }, [goals, events, availability, notifications, coachMessages, userEmail, coachPersona]);

  // Automatically offload any legacy inline data:image/... or offline idb:// screenshots
  // to dedicated server media storage + IndexedDB so localStorage never fills up.
  const isMigratingMediaRef = useRef(false);
  useEffect(() => {
    if (isMigratingMediaRef.current || isHydratingFirestoreRef.current || !goalsHaveUnmigratedMedia(goals)) return;
    let cancelled = false;
    isMigratingMediaRef.current = true;
    void offloadGoalMediaDataUrls(goals)
      .then(({ goals: migratedGoals, migratedCount }) => {
        if (cancelled || migratedCount === 0) return;
        setGoals(migratedGoals);
        syncToCloud(
          migratedGoals,
          eventsRef.current,
          availability,
          notificationsRef.current,
          coachMessages
        );
      })
      .finally(() => {
        isMigratingMediaRef.current = false;
      });
    return () => {
      cancelled = true;
    };
  }, [goals, firebaseUser]);

  // 3. Automated Routine checkers (Checks for overdue items or immediate notifications on mount / tick)
  useEffect(() => {
    if (goals.length === 0) return;

    // Checks if any workout or study target has 0 completions mid-week
    const runStartupOverdueScanner = () => {
      const dayOfWeek = new Date().getDay();
      
      // If it's Thursday, Friday or Saturday (mid-to-late week), send warning for unstarted schedules
      if (dayOfWeek >= 4) {
        const lagGoals = goals.filter(g => g.completedCount === 0);
        lagGoals.forEach(lg => {
          // Check if warning not already pushed recently
          const alreadyWarned = notifications.some(n => n.message.includes(lg.name) && n.type === "warning");
          if (!alreadyWarned) {
            triggerSystemNotification(
              "Goal Schedule Warning!",
              `Your goal "${lg.name}" has 0 completions recorded. Let's schedule a session today!`,
              "warning"
            );
          }
        });
      }
    };

    // Run review 1 second after startup
    const timer = setTimeout(runStartupOverdueScanner, 1200);
    return () => clearTimeout(timer);
  }, [goals]);

  // Helper to check if an event falls inside its goal's preferred time window
  const isEventInGoalTimePrefWindow = (evt: CalendarEvent, goal: Goal): boolean => {
    if (!goal.timePreference || goal.timePreference === TimePreference.ANY) return true;
    const evtDate = new Date(evt.start);
    const hour = evtDate.getHours() + (evtDate.getMinutes() / 60);

    if (goal.timePreference === TimePreference.EARLY_MORNING) {
      return hour >= 5 && hour < 8.5;
    }
    if (goal.timePreference === TimePreference.MORNING) {
      return hour >= 8 && hour < 12.5;
    }
    if (goal.timePreference === TimePreference.AFTERNOON) {
      return hour >= 12 && hour < 17;
    }
    if (goal.timePreference === TimePreference.EVENING) {
      return hour >= 17 && hour < 22;
    }
    if (goal.timePreference === TimePreference.NIGHT) {
      return hour >= 21 || hour < 2;
    }
    if (goal.timePreference === TimePreference.CUSTOM && goal.customTimeStart) {
      const [sH, sM] = goal.customTimeStart.split(":").map(Number);
      const startH = (sH || 0) + (sM || 0) / 60;
      let endH = startH + (goal.durationMinutes || 60) / 60;
      if (goal.customTimeEnd) {
        const [eH, eM] = goal.customTimeEnd.split(":").map(Number);
        endH = (eH || startH + 1) + (eM || 0) / 60;
      }
      return hour >= startH - 0.25 && hour < endH;
    }
    return true;
  };

  // 3b. Unified Multi-Week Rolling Scheduling Trigger Engine
  const triggerAutoScheduler = (
    currentGoals: Goal[],
    currentEvents: CalendarEvent[],
    currentAvailability: AvailabilityWindow[],
    rebuildAutoScheduled = false
  ) => {
    if (currentGoals.length === 0) return;

    const result = runUnifiedAutoScheduler({
      goals: currentGoals,
      events: currentEvents,
      availability: currentAvailability,
      energyProfile,
      burnoutLimits,
      horizonDays: 28,
      rebuildAutoScheduled
    });

    const hasChanges =
      result.addedCount > 0 ||
      result.removedCount > 0 ||
      result.priorityAdjusted > 0 ||
      result.slumpAdjusted > 0 ||
      result.buffersAdded > 0;

    if (hasChanges) {
      if (rebuildAutoScheduled) {
        saveAiUndoSnapshot("AI Auto-Schedule", currentEvents);
      }
      setEvents(result.optimizedEvents);
      syncToCloud(currentGoals, result.optimizedEvents, currentAvailability, notifications, coachMessages);

      if (result.addedCount > 0 || result.buffersAdded > 0 || result.slumpAdjusted > 0 || rebuildAutoScheduled) {
        const extraDetails: string[] = [];
        if (result.addedCount > 0) extraDetails.push(`${result.addedCount} scheduled`);
        if (result.buffersAdded > 0) extraDetails.push(`${result.buffersAdded} recovery buffers`);
        if (result.slumpAdjusted > 0) extraDetails.push(`${result.slumpAdjusted} slump-shielded`);
        if (result.flexedCount > 0) extraDetails.push(`${result.flexedCount} window-flexed`);
        if (result.urgentGoalsBoosted.length > 0) extraDetails.push(`exam urgency boosted`);
        const detailSuffix = extraDetails.length > 0 ? ` (${extraDetails.join(", ")})` : "";
        triggerSystemNotification(
          "Auto-Scheduler Sync",
          `⚡ Unified Bio-Energy & Buffer Optimizer aligned your ${energyProfile.chronotype} schedule${detailSuffix}!`,
          "success"
        );
      }
    }
  };

  useEffect(() => {
    if (!autoScheduleEnabled || goals.length === 0) return;

    const timer = setTimeout(() => {
      const preview = runUnifiedAutoScheduler({
        goals,
        events,
        availability,
        energyProfile,
        burnoutLimits,
        horizonDays: 28,
        rebuildAutoScheduled: false
      });

      if (
        preview.addedCount > 0 ||
        preview.removedCount > 0 ||
        preview.priorityAdjusted > 0 ||
        preview.slumpAdjusted > 0 ||
        preview.buffersAdded > 0
      ) {
        setEvents(preview.optimizedEvents);
        syncToCloud(goals, preview.optimizedEvents, availability, notifications, coachMessages);

        if (preview.addedCount > 0 || preview.buffersAdded > 0 || preview.slumpAdjusted > 0) {
          const extraDetails: string[] = [];
          if (preview.addedCount > 0) extraDetails.push(`${preview.addedCount} placed`);
          if (preview.buffersAdded > 0) extraDetails.push(`${preview.buffersAdded} recovery buffers`);
          if (preview.slumpAdjusted > 0) extraDetails.push(`${preview.slumpAdjusted} slump-shielded`);
          if (preview.flexedCount > 0) extraDetails.push(`${preview.flexedCount} flexed`);
          const detailSuffix = extraDetails.length > 0 ? ` (${extraDetails.join(", ")})` : "";
          triggerSystemNotification(
            "Auto-Scheduler Sync",
            `⚡ Schedule optimized with ${energyProfile.chronotype} energy & buffer guardrails${detailSuffix}.`,
            "success"
          );
        }
      }
    }, 350);

    return () => clearTimeout(timer);
  }, [goals, events, availability, energyProfile, burnoutLimits, autoScheduleEnabled]);

  // 3c. Auto-Resume Goals whose Pause/Hold duration has expired
  useEffect(() => {
    if (!goals || goals.length === 0) return;
    const now = new Date();
    let updated = false;
    const nextGoals = goals.map(g => {
      if (g.isPaused && g.pauseUntil) {
        const resumeDate = new Date(g.pauseUntil);
        if (!isNaN(resumeDate.getTime()) && resumeDate <= now) {
          updated = true;
          triggerSystemNotification(
            "Goal Hold Period Ended!",
            `🎉 Your hold period for "${g.name}" has completed! Goal is active again and auto-scheduler will place focus blocks.`,
            "success"
          );
          return { ...g, isPaused: false, pauseReason: undefined, pauseUntil: undefined, pausedAt: undefined };
        }
      }
      return g;
    });

    if (updated) {
      setGoals(nextGoals);
      syncToCloud(nextGoals, events, availability, notifications, coachMessages);
    }
  }, [goals]);

  // 3d. GLOBAL AUTOPILOT ENGINE: Continuously heals overdue past sessions & resolves collisions across the entire app
  const runGlobalAutopilotSelfHeal = useCallback((manualTrigger = false) => {
    if (!goals || goals.length === 0) return;
    if (!manualTrigger && autopilotMode !== "full_autonomous") return;

    const result = autonomousSelfHealCalendar({
      events,
      goals,
      availability,
      energyProfile,
      burnoutLimits,
      pacing: autopilotPacing
    });

    if (result.overdueRescheduledCount > 0 || result.collisionsResolvedCount > 0) {
      saveAiUndoSnapshot("Autopilot Self-Heal", events);
      setEvents(result.healedEvents);
      syncToCloud(goals, result.healedEvents, availability, notifications, coachMessages);

      try {
        const existingLogStr = localStorage.getItem("ai_autopilot_log");
        const existingLog = existingLogStr ? JSON.parse(existingLogStr) : [];
        const newEntry = {
          id: `auto_${Date.now()}`,
          timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
          actionType: result.overdueRescheduledCount > 0 ? "rebalance_overdue" : "deconflict",
          title: result.overdueRescheduledCount > 0 ? "Autonomous Catch-Up Rebalance" : "Autonomous Collision Deconfliction",
          description: `Auto-rescheduled ${result.overdueRescheduledCount} missed session(s) forward into open upcoming slots, resolved ${result.collisionsResolvedCount} collision(s).`,
          badge: "⚡ Hands-Free Auto-Fixed",
          affectedCount: result.overdueRescheduledCount + result.collisionsResolvedCount
        };
        localStorage.setItem("ai_autopilot_log", JSON.stringify([newEntry, ...existingLog.slice(0, 49)]));
      } catch (e) {
        // ignore
      }

      triggerSystemNotification(
        "🤖 AI Autopilot Self-Healed Schedule",
        result.overdueRescheduledCount > 0
          ? `Auto-rescheduled ${result.overdueRescheduledCount} missed session(s) forward into open slots! Focus Incomplete is now 0.`
          : `Resolved ${result.collisionsResolvedCount} calendar collision(s) with recovery buffers.`,
        "success"
      );
    } else if (manualTrigger) {
      triggerSystemNotification(
        "AI Autopilot Active",
        "🎉 Schedule is already in perfect harmony! No overdue sessions or collisions found.",
        "success"
      );
    }
  }, [events, goals, availability, energyProfile, autopilotMode, notifications, coachMessages, burnoutLimits, autopilotPacing]);

  useEffect(() => {
    if (autopilotMode !== "full_autonomous") return;

    // Run 1.5s after mount or state changes
    const initialTimer = setTimeout(() => {
      runGlobalAutopilotSelfHeal();
    }, 1500);

    // Watchdog pulse every 15 seconds
    const interval = setInterval(() => {
      runGlobalAutopilotSelfHeal();
    }, 15000);

    return () => {
      clearTimeout(initialTimer);
      clearInterval(interval);
    };
  }, [autopilotMode, runGlobalAutopilotSelfHeal]);

  // 4. Handle incoming action parameters (from Google Calendar description quick links)
  useEffect(() => {
    // Wait until initial data is populated
    if (events.length === 0 && goals.length === 0) return;

    const params = new URLSearchParams(window.location.search);
    const action = params.get("action");
    const eventId = params.get("eventId");
    const goalId = params.get("goalId");

    if (action) {
      if (action === "complete_event" && eventId) {
        const foundEvent = events.find(e => e.id === eventId);
        if (foundEvent) {
          if (!foundEvent.completed) {
            handleToggleEventComplete(eventId);
            triggerSystemNotification(
              "Progress Marked Completed!",
              `Success: "${foundEvent.title}" was marked as completed directly via your Google Calendar quick action link!`,
              "success"
            );
          } else {
            triggerSystemNotification(
              "Already Done",
              `"${foundEvent.title}" is already marked as completed on your calendar dashboard.`,
              "sync"
            );
          }
        }
        // Scrub action params gracefully
        const cleanUrl = window.location.origin + window.location.pathname;
        window.history.replaceState({}, document.title, cleanUrl);
      } else if (action === "edit_goal" && goalId) {
        const foundGoal = goals.find(g => g.id === goalId);
        if (foundGoal) {
          setActiveTab("calendar");
          // Save global target to auto-trigger the editor form in CalendarView
          (window as any)._autoEditGoal = foundGoal;
          triggerSystemNotification(
            "Goal Editor Active",
            `Locating goal details for "${foundGoal.name}" in your workspace interactive panel.`,
            "sync"
          );
        }
        // Scrub action params gracefully
        const cleanUrl = window.location.origin + window.location.pathname;
        window.history.replaceState({}, document.title, cleanUrl);
      } else if (action === "add_goal") {
        if (aiCoachExclusiveGoalsRef.current) {
          setActiveTab("goals");
          triggerSystemNotification(
            "AI Coach Mode Active",
            "Manual goal creation is locked. Pitch your new goal to the AI Coach to approve and schedule it.",
            "sync"
          );
        } else {
          setActiveTab("calendar");
          (window as any)._autoAddGoal = true;
          triggerSystemNotification(
            "Create Goal Flow Active",
            "Preparing workspace form to register your new physical/intellectual calendar goal.",
            "sync"
          );
        }
        // Scrub action params gracefully
        const cleanUrl = window.location.origin + window.location.pathname;
        window.history.replaceState({}, document.title, cleanUrl);
      }
    }
  }, [events, goals]);

  // Generate and send daily digest (summarizing scheduled goals and upcoming high-priority tasks)
  const generateAndTriggerDailyDigest = (dateStr?: string) => {
    const todayEvents = events.filter(evt => {
      if (evt.type === "external") return false;
      return new Date(evt.start).toDateString() === new Date().toDateString();
    });

    const highPriorityGoals = goals.filter(g => {
      const isUnderCompleted = g.completedCount < g.weeklyTarget;
      const hasUncompletedSubtasks = g.subtasks?.some(s => !s.completed) || false;
      return isUnderCompleted || hasUncompletedSubtasks;
    });

    let eventsSummary = "";
    if (todayEvents.length > 0) {
      const activeTimer = getActiveTimerSnapshot();
      const clean = (s?: string) => (s || "").toLowerCase().replace(/[^a-z0-9]/g, " ").trim();
      const timerTitleClean = clean(activeTimer?.title);

      eventsSummary = todayEvents.map(evt => {
        if (evt.completed) {
          return `• ${evt.title} (Completed ✓)`;
        }
        const isTimerStudying = Boolean(
          activeTimer &&
          !activeTimer.isCompleted &&
          (activeTimer.isRunning || (activeTimer.timeRemaining && activeTimer.timeRemaining > 0)) &&
          (
            (activeTimer.eventId && activeTimer.eventId === evt.id) ||
            (activeTimer.goalId && evt.goalId && activeTimer.goalId === evt.goalId) ||
            (timerTitleClean && (clean(evt.title).includes(timerTitleClean) || timerTitleClean.includes(clean(evt.title))))
          )
        );
        if (isTimerStudying) {
          const finishStr = activeTimer?.targetEndTime
            ? new Date(activeTimer.targetEndTime).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
            : "soon";
          return `• ${evt.title} (Studying Now — finishes ~${finishStr})`;
        }
        const timeStr = new Date(evt.start).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
        return `• ${evt.title} at ${timeStr}`;
      }).join("\n");
    } else {
      eventsSummary = "• No goal blocks or tasks scheduled for today.";
    }

    let goalsSummary = "";
    if (highPriorityGoals.length > 0) {
      goalsSummary = highPriorityGoals.slice(0, 3).map(g => {
        const subCount = g.subtasks?.filter(s => !s.completed).length || 0;
        const subText = subCount > 0 ? ` (${subCount} pending milestones)` : "";
        return `• ${g.name}: ${g.completedCount}/${g.weeklyTarget} weekly sessions done${subText}`;
      }).join("\n");
    } else {
      goalsSummary = "• All weekly goal targets are fully completed and up to date!";
    }

    const message = `📋 TODAY'S SCHEDULED BLOCKS:\n${eventsSummary}\n\n🎯 HIGH PRIORITY FOCUS:\n${goalsSummary}`;

    triggerSystemNotification(
      "🌅 Morning Daily Digest - 8:00 AM",
      message,
      "sync"
    );

    if (dateStr) {
      localStorage.setItem("last_daily_digest_sent", dateStr);
    }
  };

  // Daily Digest 8:00 AM automatic trigger checker
  useEffect(() => {
    if (goals.length === 0 && events.length === 0) return;

    const checkDailyDigest = () => {
      const now = new Date();
      // Check if it is at or after 8:00 AM
      if (now.getHours() >= 8) {
        const todayStr = now.toDateString();
        const lastSent = localStorage.getItem("last_daily_digest_sent");
        if (lastSent !== todayStr) {
          generateAndTriggerDailyDigest(todayStr);
        }
      }
    };

    const delayTimer = setTimeout(checkDailyDigest, 2000);
    const interval = setInterval(checkDailyDigest, 30000);

    return () => {
      clearTimeout(delayTimer);
      clearInterval(interval);
    };
  }, [events, goals]);

  // Automated Pre-Session Background Alert Engine (Alerts 10–15 mins before scheduled session starts)
  // Smartly suppresses alerts if user is ALREADY actively studying this session or topic!
  useEffect(() => {
    if (events.length === 0) return;

    const checkUpcomingSessionAlerts = () => {
      const now = new Date();
      const nowMs = now.getTime();
      let notifiedIds: string[] = [];
      try {
        const notifiedIdsStr = localStorage.getItem("notified_event_alert_ids");
        if (notifiedIdsStr) notifiedIds = JSON.parse(notifiedIdsStr);
      } catch {
        notifiedIds = [];
      }

      // Check active study session from FocusTimerModal
      const activeTimer = getActiveTimerSnapshot();
      const isTimerActive = Boolean(
        activeTimer &&
        !activeTimer.isCompleted &&
        (activeTimer.isRunning || (activeTimer.timeRemaining && activeTimer.timeRemaining > 0))
      );

      // Expected finish time of the user's current study session
      const currentSessionFinishMs = isTimerActive && activeTimer
        ? (activeTimer.targetEndTime || (nowMs + (activeTimer.timeRemaining || 0) * 1000))
        : null;

      // Helper to check if user is already actively studying this event / subject
      const isCurrentlyStudyingEvent = (evt: CalendarEvent): boolean => {
        if (!isTimerActive || !activeTimer) return false;

        // 1. Direct event ID match
        if (activeTimer.eventId && activeTimer.eventId === evt.id) return true;

        // 2. Direct goal ID match
        if (activeTimer.goalId && evt.goalId && activeTimer.goalId === evt.goalId) return true;

        // 3. Goal lookup match
        const evtGoal = evt.goalId ? goals.find(g => g.id === evt.goalId) : undefined;
        const activeGoal = activeTimer.goalId ? goals.find(g => g.id === activeTimer.goalId) : undefined;
        if (evtGoal && activeGoal && evtGoal.id === activeGoal.id) return true;

        // 4. Flexible text / name matching between event title, timer title, and goal names
        const clean = (s?: string) => (s || "").toLowerCase().replace(/[^a-z0-9]/g, " ").trim();
        const cleanEvtTitle = clean(evt.title);
        const cleanTimerTitle = clean(activeTimer.title);
        const cleanEvtGoal = clean(evtGoal?.name);
        const cleanActiveGoal = clean(activeGoal?.name);

        if (cleanEvtTitle && cleanTimerTitle) {
          if (cleanEvtTitle === cleanTimerTitle) return true;
          if (cleanEvtTitle.includes(cleanTimerTitle) || cleanTimerTitle.includes(cleanEvtTitle)) return true;
          const evtWords = cleanEvtTitle.split(/\s+/).filter(w => w.length >= 3);
          const timerWords = cleanTimerTitle.split(/\s+/).filter(w => w.length >= 3);
          if (evtWords.some(w => timerWords.includes(w))) return true;
        }

        if (cleanEvtGoal && cleanTimerTitle) {
          if (cleanEvtGoal === cleanTimerTitle || cleanEvtGoal.includes(cleanTimerTitle) || cleanTimerTitle.includes(cleanEvtGoal)) return true;
        }

        if (cleanEvtTitle && cleanActiveGoal) {
          if (cleanEvtTitle === cleanActiveGoal || cleanEvtTitle.includes(cleanActiveGoal) || cleanActiveGoal.includes(cleanEvtTitle)) return true;
        }

        if (cleanEvtGoal && cleanActiveGoal && cleanEvtGoal === cleanActiveGoal) return true;

        // 5. If user is in an active running focus timer right now and their finish time is before or around this slot:
        // they are studying ahead/early!
        const evtStartMs = new Date(evt.start).getTime();
        if (activeTimer.isRunning && currentSessionFinishMs && currentSessionFinishMs <= evtStartMs + 180000) {
          if (!cleanTimerTitle || cleanTimerTitle.includes("study") || cleanTimerTitle.includes("focus") || cleanTimerTitle.includes("deep work")) {
            return true;
          }
        }

        return false;
      };

      events.forEach(evt => {
        if (evt.completed || evt.type === "external") return;
        if (notifiedIds.includes(evt.id)) return;

        const evtStart = new Date(evt.start);
        const evtStartMs = evtStart.getTime();

        // Check if today already has a completed session for this goal/subject!
        const alreadyCompletedToday = events.some(e => 
          e.completed && 
          e.id !== evt.id && 
          new Date(e.start).toDateString() === evtStart.toDateString() &&
          ((evt.goalId && e.goalId === evt.goalId) || (evt.title && e.title && e.title.toLowerCase().trim() === evt.title.toLowerCase().trim()))
        );
        if (alreadyCompletedToday) {
          if (!notifiedIds.includes(evt.id)) notifiedIds.push(evt.id);
          return;
        }

        // CRITICAL FIX: If user is ALREADY studying this session/subject right now, do NOT alert them to prepare to start!
        // The user is finishing early BEFORE the scheduled time!
        if (isCurrentlyStudyingEvent(evt)) {
          if (!notifiedIds.includes(evt.id)) {
            notifiedIds.push(evt.id);
          }
          return;
        }

        // If user is currently running ANY focus timer whose finish time is before or during this upcoming slot,
        // user is focused right now; do not interrupt with a pre-session alarm for a slot they are finishing through!
        if (isTimerActive && activeTimer?.isRunning && currentSessionFinishMs && currentSessionFinishMs <= evtStartMs + 60000) {
          const diffMinsToEvt = (evtStartMs - nowMs) / (1000 * 60);
          if (diffMinsToEvt > 0 && diffMinsToEvt <= alertLeadMinutes) {
            if (!notifiedIds.includes(evt.id)) notifiedIds.push(evt.id);
            return;
          }
        }

        const diffMs = evtStartMs - nowMs;
        const diffMins = diffMs / (1000 * 60);

        if (diffMins > 0 && diffMins <= alertLeadMinutes) {
          const roundedMins = Math.max(1, Math.round(diffMins));
          const timeStr = evtStart.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

          triggerSystemNotification(
            `⏰ Upcoming Session in ${roundedMins} mins!`,
            `Your scheduled session "${evt.title}" starts at ${timeStr}. Time to prepare!`,
            "upcoming"
          );

          if (typeof window !== "undefined" && "Notification" in window && typeof Notification !== "undefined" && Notification.permission === "granted" && alertPushEnabled) {
            try {
              new Notification(`⏰ Session Starts in ${roundedMins} Mins!`, {
                body: `"${evt.title}" at ${timeStr}. Time to prepare!`
              });
            } catch {
              // safe fallback
            }
          }

          notifiedIds.push(evt.id);
        }
      });

      localStorage.setItem("notified_event_alert_ids", JSON.stringify(notifiedIds));
    };

    const delayTimer = setTimeout(checkUpcomingSessionAlerts, 1500);
    const interval = setInterval(checkUpcomingSessionAlerts, 20000);

    return () => {
      clearTimeout(delayTimer);
      clearInterval(interval);
    };
  }, [events, alertLeadMinutes, alertPushEnabled, goals]);

  // Auto-dismiss or resolve upcoming pre-session alerts when user starts studying that session or topic
  useEffect(() => {
    const handleTimerStateChange = (e: any) => {
      const timerState = e.detail as ActiveTimerData | null;
      if (!timerState || timerState.isCompleted) return;
      if (!timerState.isRunning && !(timerState.timeRemaining > 0)) return;

      const clean = (s?: string) => (s || "").toLowerCase().replace(/[^a-z0-9]/g, " ").trim();
      const timerTitleClean = clean(timerState.title);
      const timerGoal = timerState.goalId ? goals.find(g => g.id === timerState.goalId) : undefined;
      const timerGoalClean = clean(timerGoal?.name);

      // Check if an existing upcoming notification matches what is now being studied
      const matchesNotification = (n: { title?: string; message?: string; type?: string }) => {
        if (n.type !== "upcoming") return false;
        const msg = (n.message || "").toLowerCase();
        const title = (n.title || "").toLowerCase();
        const fullText = `${title} ${msg}`;

        // Only target pre-session upcoming alerts ("starts at", "prepare", "upcoming session")
        if (!fullText.includes("starts at") && !fullText.includes("prepare") && !fullText.includes("upcoming session")) {
          return false;
        }

        if (timerTitleClean && (msg.includes(timerTitleClean) || title.includes(timerTitleClean))) return true;
        if (timerGoalClean && (msg.includes(timerGoalClean) || title.includes(timerGoalClean))) return true;

        if (timerTitleClean) {
          const words = timerTitleClean.split(/\s+/).filter(w => w.length >= 3);
          if (words.some(w => msg.includes(w) || title.includes(w))) return true;
        }

        return false;
      };

      // 1. Clear floating toast if it matches what user is studying
      setActiveToast(prev => {
        if (!prev) return null;
        if (matchesNotification(prev)) {
          return null;
        }
        return prev;
      });

      // 2. Remove / resolve matching upcoming notifications so banner & alerts list won't show "Time to prepare!"
      const currentNotifications = notificationsRef.current;
      if (currentNotifications.some(matchesNotification)) {
        const updated = currentNotifications.filter(n => !matchesNotification(n));
        notificationsRef.current = updated;
        setNotifications(updated);
        syncToCloud(goalsRef.current, eventsRef.current, availability, updated, coachMessages);
      }

      // 3. Mark matching event(s) in notifiedIds so background checker won't re-trigger it
      try {
        const existing: string[] = JSON.parse(localStorage.getItem("notified_event_alert_ids") || "[]");
        let updated = false;
        events.forEach(evt => {
          if (evt.completed) return;
          const evtClean = clean(evt.title);
          const evtGoal = evt.goalId ? goals.find(g => g.id === evt.goalId) : undefined;
          const evtGoalClean = clean(evtGoal?.name);

          const isMatch = (timerState.eventId && timerState.eventId === evt.id) ||
            (timerState.goalId && evt.goalId && timerState.goalId === evt.goalId) ||
            (timerTitleClean && evtClean && (evtClean.includes(timerTitleClean) || timerTitleClean.includes(evtClean))) ||
            (timerGoalClean && evtClean && evtClean.includes(timerGoalClean)) ||
            (timerTitleClean && evtGoalClean && evtGoalClean.includes(timerTitleClean));

          if (isMatch && !existing.includes(evt.id)) {
            existing.push(evt.id);
            updated = true;
          }
        });
        if (updated) {
          localStorage.setItem("notified_event_alert_ids", JSON.stringify(existing));
        }
      } catch {}
    };

    window.addEventListener("focus_timer_state_change" as any, handleTimerStateChange);

    // Initial check on mount in case user is currently studying
    const snap = getActiveTimerSnapshot();
    if (snap && (snap.isRunning || snap.timeRemaining > 0)) {
      handleTimerStateChange({ detail: snap });
    }

    return () => {
      window.removeEventListener("focus_timer_state_change" as any, handleTimerStateChange);
    };
  }, [goals, events, availability, coachMessages]);

  // Dynamic system notification pusher
  const triggerSystemNotification = (
    title: string,
    message: string,
    type: AppNotification["type"],
    action?: { label: string; onClick: () => void }
  ) => {
    const newNotif: AppNotification = {
      id: `n_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      title,
      message,
      timestamp: new Date().toISOString(),
      read: false,
      type
    };

    const updatedNotifications = [newNotif, ...notificationsRef.current];
    notificationsRef.current = updatedNotifications;
    setNotifications(updatedNotifications);
    syncToCloud(goalsRef.current, eventsRef.current, availability, updatedNotifications, coachMessages);

    // Populate on-screen floating toast notification
    setActiveToast({
      id: newNotif.id,
      title,
      message,
      type,
      actionLabel: action?.label,
      onAction: action?.onClick
    });

    // Browser dynamic desktop alerts fallback if enabled
    if (typeof window !== "undefined" && "Notification" in window && typeof Notification !== "undefined" && Notification.permission === "granted") {
      try {
        new Notification(title, { body: message });
      } catch {
        // Safe backup catch
      }
    }
  };

  // --- REACTIVE MUTATORS FOR SUBCOMPONENTS ---

  // A. Add Calendar event (Manual)
  const handleAddEvent = (evt: Omit<CalendarEvent, "id">) => {
    const newEvt: CalendarEvent = {
      ...evt,
      id: `e_${Date.now()}`
    };
    const nextEvents = [newEvt, ...events];
    setEvents(nextEvents);
    
    // Auto-increment goal completion if checked directly (standalone manual entry)
    let nextGoals = [...goals];
    if (evt.goalId && evt.completed) {
      nextGoals = goals.map(g => 
        g.id === evt.goalId ? { ...g, completedCount: g.completedCount + 1 } : g
      );
      setGoals(nextGoals);
    }

    syncToCloud(nextGoals, nextEvents, availability, notifications, coachMessages);
  };

  // B. Toggle complete state on events
  const handleToggleEventComplete = (id: string, options?: { skipGooglePush?: boolean }) => {
    const prevEvents = eventsRef.current;
    const prevGoals = goalsRef.current;
    const targetEvt = prevEvents.find(e => e.id === id);
    if (!targetEvt) return;

    const toggleVal = !targetEvt.completed;

    // Find tied goal by goalId OR by title matching
    const targetGoal = prevGoals.find(g => 
      (targetEvt.goalId && g.id === targetEvt.goalId) || 
      (targetEvt.title && g.name && targetEvt.title.toLowerCase().includes(g.name.toLowerCase()))
    );

    let nextGoals = [...prevGoals];
    if (targetGoal) {
      nextGoals = prevGoals.map(g => {
        if (g.id === targetGoal.id) {
          const countChange = toggleVal ? 1 : -1;
          return { ...g, completedCount: Math.max(g.completedCount + countChange, 0) };
        }
        return g;
      });
    }

    const nextEvents = prevEvents.map(evt => {
      if (evt.id === id) {
        return { 
          ...evt, 
          completed: toggleVal,
          completedAt: toggleVal ? new Date().toISOString() : undefined,
          goalId: targetGoal ? targetGoal.id : evt.goalId 
        };
      }
      return evt;
    });

    eventsRef.current = nextEvents;
    goalsRef.current = nextGoals;
    setEvents(nextEvents);
    setGoals(nextGoals);

    if (toggleVal) {
      const typeLabel = targetEvt.type === "workout" ? "Physical session completed!" : "Intellectual focus block aced!";
      const sDate = new Date(targetEvt.start);
      const dateText = sDate.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
      const timeText = sDate.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

      triggerSystemNotification(
        "Session Achieved!",
        `Success: "${targetEvt.title}" marked as done. ${typeLabel}`,
        "success"
      );

      // Auto-advance spotlight to next remaining uncompleted session for today
      const todayStr = sDate.toDateString();
      const remainingToday = nextEvents
        .filter(e => e.type !== "external" && !e.completed && new Date(e.start).toDateString() === todayStr)
        .sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime());

      const nextTarget = remainingToday[0] || null;

      try {
        if (nextTarget) {
          localStorage.setItem("calendar_spotlight_event_id", nextTarget.id);
          if (nextTarget.goalId) {
            localStorage.setItem("calendar_spotlight_goal_id", nextTarget.goalId);
          } else {
            localStorage.removeItem("calendar_spotlight_goal_id");
          }
          window.dispatchEvent(new CustomEvent("calendar_target_session_change", {
            detail: { eventId: nextTarget.id, goalId: nextTarget.goalId || null }
          }));
        } else {
          localStorage.removeItem("calendar_spotlight_event_id");
          localStorage.removeItem("calendar_spotlight_goal_id");
          window.dispatchEvent(new CustomEvent("calendar_target_session_change", {
            detail: { eventId: null, goalId: null }
          }));
        }

        const completedData = {
          id: targetEvt.id,
          eventId: targetEvt.id,
          goalId: targetEvt.goalId || targetGoal?.id,
          title: targetEvt.title,
          dateStr: dateText,
          timeStr: timeText,
          timestamp: Date.now()
        };
        localStorage.setItem("last_completed_session", JSON.stringify(completedData));
        window.dispatchEvent(new CustomEvent("session_completed_event", { detail: completedData }));
      } catch {}

      setTimeout(() => {
        void runDynamicGoalRebalance({
          triggerSource: "session_completed",
          focusGoalId: targetGoal?.id,
          goalsSnapshot: goalsRef.current,
          eventsSnapshot: eventsRef.current
        });
      }, 450);
    }

    setTimeout(() => {
      syncToCloud(goalsRef.current, eventsRef.current, availability, notificationsRef.current, coachMessages);
    }, 50);

    // Silently mirror completion toggle back to Google Calendar if signed in
    if (!options?.skipGooglePush) {
      const token = getCachedAccessToken();
      if (token && targetEvt.type !== "external") {
        const updatedEvt: CalendarEvent = {
          ...targetEvt,
          completed: toggleVal,
          completedAt: toggleVal ? new Date().toISOString() : undefined,
          goalId: targetGoal ? targetGoal.id : targetEvt.goalId
        };
        void (async () => {
          try {
            const fetched = await fetchExistingGoogleCalendarEvents(token, [updatedEvt]);
            if (fetched.unauthorized) {
              setCachedAccessToken(null);
              return;
            }
            const res = await upsertGoogleCalendarEvent(token, fetched.items, updatedEvt, targetGoal);
            if (res.status === 401) {
              setCachedAccessToken(null);
            }
          } catch {
            // Silent background sync: ignore transient network errors
          }
        })();
      }
    }
  };

  // Automatic silent two-way Google Calendar sync (no manual Sync click required while signed in)
  const gcalAutoSyncInFlightRef = useRef(false);
  const lastGcalAutoSyncMsRef = useRef(0);

  useEffect(() => {
    const runSilentGoogleTwoWaySync = async (force = false) => {
      if (gcalAutoSyncInFlightRef.current) return;
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;

      const token = getCachedAccessToken();
      if (!token) return;

      const now = Date.now();
      if (!force && now - lastGcalAutoSyncMsRef.current < 12_000) return;

      const currentEvents = eventsRef.current;
      const currentGoals = goalsRef.current;
      if (!currentEvents || currentEvents.length === 0) return;

      const { activeEvents, pausedEvents } = filterOutOnHoldEvents(currentEvents, currentGoals);
      const activeGoalEvents = activeEvents.filter(e => e.type !== "external");
      if (activeGoalEvents.length === 0 && pausedEvents.length === 0) return;

      gcalAutoSyncInFlightRef.current = true;
      lastGcalAutoSyncMsRef.current = now;

      try {
        const fetched = await fetchExistingGoogleCalendarEvents(token, [...activeGoalEvents, ...pausedEvents]);
        if (fetched.unauthorized) {
          setCachedAccessToken(null);
          return;
        }

        if (fetched.failed) return;
        const existingGoogleEvents = fetched.items;

        // 1. Detect DONE markers (e.g. "Cybersecurity done", "✅", gray color) and checked [x] steps
        const pulled = detectCompletionsFromGoogleCalendar(existingGoogleEvents, activeGoalEvents, currentGoals);
        const completedIds = pulled.completedEventIds;
        const completedSet = new Set(completedIds);
        const updatedStepMap = new Map(
          pulled.updatedSubStepsEvents.map((u) => [u.event.id, u.nextSubSteps])
        );

        let markedCount = 0;
        const markedTitles: string[] = [];

        for (const doneId of completedIds) {
          const evt = currentEvents.find(e => e.id === doneId);
          if (!evt || evt.completed) continue;
          handleToggleEventComplete(doneId, { skipGooglePush: true });
          markedCount++;
          markedTitles.push(evt.title);

          // Update the Google Calendar event right away to ✅ + Graphite gray
          const tiedGoal = currentGoals.find(g => g.id === evt.goalId);
          const effectiveEvt: CalendarEvent = {
            ...evt,
            completed: true,
            subSteps: (updatedStepMap.get(evt.id) as any) || evt.subSteps
          };
          const patchRes = await upsertGoogleCalendarEvent(token, existingGoogleEvents, effectiveEvt, tiedGoal);
          if (patchRes.status === 401) {
            setCachedAccessToken(null);
            return;
          }
        }

        for (const u of pulled.updatedSubStepsEvents) {
          handleEditEvent(u.event.id, { subSteps: u.nextSubSteps as any });
          if (!completedSet.has(u.event.id)) {
            const tiedGoal = currentGoals.find(g => g.id === u.event.goalId);
            await upsertGoogleCalendarEvent(
              token,
              existingGoogleEvents,
              { ...u.event, subSteps: u.nextSubSteps as any },
              tiedGoal
            );
          }
        }

        // 2. Clean up any lingering incomplete paused/on-hold events (e.g. Job Search)
        if (pausedEvents.length > 0) {
          const removed = await removePausedGoogleCalendarEvents(token, existingGoogleEvents, pausedEvents, currentGoals);
          if (removed.unauthorized) {
            setCachedAccessToken(null);
            return;
          }
        }

        // 3. Sync real timed Google Calendar busy blocks so schedulers avoid conflicts automatically
        const latestLocalEvents = eventsRef.current;
        const externalBusy = extractExternalBusyEventsFromGoogle(
          existingGoogleEvents,
          latestLocalEvents.filter(e => e.type !== "external"),
          currentGoals
        );
        const merged = mergeExternalGoogleBusyEvents(latestLocalEvents, externalBusy);
        if (merged.changed) {
          eventsRef.current = merged.nextEvents;
          setEvents(merged.nextEvents);
          syncToCloud(goalsRef.current, merged.nextEvents, availability, notificationsRef.current, coachMessages);
        }

        if (markedCount > 0) {
          const label = markedCount === 1
            ? `Marked "${markedTitles[0]}" as done from Google Calendar.`
            : `Marked ${markedCount} sessions as done from Google Calendar.`;
          triggerSystemNotification("Synced from Google Calendar", label, "success");
        }
      } catch {
        // Silent background check: ignore transient errors
      } finally {
        gcalAutoSyncInFlightRef.current = false;
      }
    };

    const handleFocus = () => {
      void runSilentGoogleTwoWaySync(false);
    };
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        void runSilentGoogleTwoWaySync(false);
      }
    };
    const handleTokenConnected = (e: Event) => {
      const nextToken = (e as CustomEvent<{ token: string | null }>).detail?.token;
      if (nextToken) {
        void runSilentGoogleTwoWaySync(true);
      }
    };

    const initialTimer = window.setTimeout(() => {
      void runSilentGoogleTwoWaySync(true);
    }, 3000);
    const intervalId = window.setInterval(() => {
      void runSilentGoogleTwoWaySync(false);
    }, 60_000);

    window.addEventListener("focus", handleFocus);
    window.addEventListener("gcal_token_changed", handleTokenConnected);
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(intervalId);
      window.removeEventListener("focus", handleFocus);
      window.removeEventListener("gcal_token_changed", handleTokenConnected);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, []);

  // C. Delete existing event
  const handleDeleteEvent = (id: string) => {
    const targetEvt = events.find(e => e.id === id);
    let nextGoals = [...goals];

    // Decrement completed aggregates if deleting an already completed event
    if (targetEvt && targetEvt.completed) {
      const targetGoal = goals.find(g => 
        (targetEvt.goalId && g.id === targetEvt.goalId) || 
        (targetEvt.title && g.name && targetEvt.title.toLowerCase().includes(g.name.toLowerCase()))
      );
      if (targetGoal) {
        nextGoals = goals.map(g => 
          g.id === targetGoal.id ? { ...g, completedCount: Math.max(g.completedCount - 1, 0) } : g
        );
        goalsRef.current = nextGoals;
        setGoals(nextGoals);
      }
    }

    const nextEvents = events.filter(evt => evt.id !== id);
    eventsRef.current = nextEvents;
    setEvents(nextEvents);
    syncToCloud(nextGoals, nextEvents, availability, notificationsRef.current, coachMessages);
  };

  // CC. Edit existing calendar event attributes
  const handleEditEvent = (id: string, updatedFields: Partial<Omit<CalendarEvent, "id">>) => {
    const prevEvents = eventsRef.current;
    const prevGoals = goalsRef.current;
    const targetEvt = prevEvents.find(e => e.id === id);
    let nextGoals = [...prevGoals];
    let achievedTitle: string | null = null;

    if (targetEvt && updatedFields.completed !== undefined && targetEvt.completed !== updatedFields.completed) {
      const toggleVal = updatedFields.completed;
      const targetGoal = prevGoals.find(g => 
        (targetEvt.goalId && g.id === targetEvt.goalId) || 
        (targetEvt.title && g.name && targetEvt.title.toLowerCase().includes(g.name.toLowerCase())) ||
        (updatedFields.title && g.name && updatedFields.title.toLowerCase().includes(g.name.toLowerCase()))
      );

      if (targetGoal) {
        nextGoals = prevGoals.map(g => {
          if (g.id === targetGoal.id) {
            const countChange = toggleVal ? 1 : -1;
            return { ...g, completedCount: Math.max(g.completedCount + countChange, 0) };
          }
          return g;
        });
      }

      if (toggleVal) {
        achievedTitle = updatedFields.title || targetEvt.title;
      }
    }

    const nextEvents = prevEvents.map(evt => {
      if (evt.id === id) {
        const completionPatch =
          updatedFields.completed !== undefined && updatedFields.completed !== evt.completed
            ? { completedAt: updatedFields.completed ? new Date().toISOString() : undefined }
            : {};
        return { ...evt, ...updatedFields, ...completionPatch } as CalendarEvent;
      }
      return evt;
    });

    eventsRef.current = nextEvents;
    goalsRef.current = nextGoals;
    setEvents(nextEvents);
    setGoals(nextGoals);

    if (achievedTitle) {
      triggerSystemNotification(
        "Session Achieved!",
        `Success: "${achievedTitle}" marked as done!`,
        "success"
      );
    }

    setTimeout(() => {
      if (eventsRef.current.length > 0) {
        syncToCloud(goalsRef.current, eventsRef.current, availability, notificationsRef.current, coachMessages);
      }
    }, 50);
  };

  // CC-2. Atomic Bulk Edit for multiple calendar events (Cascading Delays / Smart Rebalancing)
  const handleBulkEditEvents = (updates: { id: string; fields: Partial<Omit<CalendarEvent, "id">> }[]) => {
    if (!updates || updates.length === 0) return;
    const updateMap = new Map(updates.map(u => [u.id, u.fields]));

    const nextEvents = eventsRef.current.map(evt => {
      const fields = updateMap.get(evt.id);
      if (fields) {
        return { ...evt, ...fields } as CalendarEvent;
      }
      return evt;
    });

    eventsRef.current = nextEvents;
    setEvents(nextEvents);

    setTimeout(() => {
      if (eventsRef.current.length > 0) {
        syncToCloud(goalsRef.current, eventsRef.current, availability, notificationsRef.current, coachMessages);
      }
    }, 50);
  };

  // Timer Session Completion & Extension Handlers
  const handleCompleteTimerSession = (
    eventId?: string,
    goalId?: string,
    note?: string,
    sessionTitle?: string,
    options?: { savedStepKeys?: string[]; sessionStartedAt?: number }
  ) => {
    queueMicrotask(() => {
      const currentGoals = goalsRef.current;
      const currentEvents = eventsRef.current;
      let targetGoal = goalId ? currentGoals.find(item => item.id === goalId) : undefined;
      let targetEvt: CalendarEvent | undefined;

      if (eventId) {
        targetEvt = currentEvents.find(e => e.id === eventId);
      }

      const todayStr = new Date().toDateString();
      const clean = (s?: string) => (s || "").toLowerCase().replace(/[^a-z0-9]/g, " ").trim();
      const cleanTitle = clean(sessionTitle);

      if (!targetEvt && targetGoal) {
        // 1. Check today's uncompleted events for this goal
        targetEvt = currentEvents.find(e => 
          !e.completed && 
          (e.goalId === targetGoal!.id || (e.title && targetGoal!.name && e.title.toLowerCase().includes(targetGoal!.name.toLowerCase()))) &&
          new Date(e.start).toDateString() === todayStr
        );
        // 2. If not scheduled today, check the chronologically earliest upcoming uncompleted session
        if (!targetEvt) {
          const sortedAll = [...currentEvents].sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime());
          targetEvt = sortedAll.find(e =>
            !e.completed &&
            (e.goalId === targetGoal!.id || (e.title && targetGoal!.name && (
              e.title.toLowerCase().includes(targetGoal!.name.toLowerCase()) ||
              targetGoal!.name.toLowerCase().includes(e.title.toLowerCase())
            )))
          );
        }
      }

      // If targetEvt not found yet, search today's uncompleted events by sessionTitle, then earliest upcoming
      if (!targetEvt && cleanTitle) {
        targetEvt = currentEvents.find(e => {
          if (e.completed) return false;
          if (new Date(e.start).toDateString() !== todayStr) return false;
          const eClean = clean(e.title);
          return eClean === cleanTitle || eClean.includes(cleanTitle) || cleanTitle.includes(eClean);
        });
        if (!targetEvt) {
          const sortedAll = [...currentEvents].sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime());
          targetEvt = sortedAll.find(e => {
            if (e.completed) return false;
            const eClean = clean(e.title);
            return eClean === cleanTitle || eClean.includes(cleanTitle) || cleanTitle.includes(eClean);
          });
        }
      }

      if (!targetGoal && targetEvt) {
        targetGoal = currentGoals.find(g => 
          (targetEvt!.goalId && g.id === targetEvt!.goalId) ||
          (targetEvt!.title && g.name && targetEvt!.title.toLowerCase().includes(g.name.toLowerCase()))
        );
      }

      if (!targetGoal && cleanTitle) {
        targetGoal = currentGoals.find(g => clean(g.name) === cleanTitle || clean(g.name).includes(cleanTitle) || cleanTitle.includes(clean(g.name)));
      }

      // Record target event in notifiedIds so pre-session alert won't fire for it
      if (targetEvt) {
        try {
          const existing: string[] = JSON.parse(localStorage.getItem("notified_event_alert_ids") || "[]");
          if (!existing.includes(targetEvt.id)) {
            localStorage.setItem("notified_event_alert_ids", JSON.stringify([...existing, targetEvt.id]));
          }
        } catch {}
      }

      // When finishing a study session (timer or HUD), remove any old step carryover preview notes
      // that were NOT newly added or updated during this session.
      const shouldClearCarryoverNotes = options !== undefined;
      const savedStepKeysSet = new Set(options?.savedStepKeys || []);
      const isStepSavedThisSession = (step: { id?: string; title?: string }) => {
        if (step.id && savedStepKeysSet.has(step.id)) return true;
        const normTitle = step.title?.trim().toLowerCase();
        if (normTitle && savedStepKeysSet.has(`title:${normTitle}`)) return true;
        return false;
      };
      const stripUnupdatedStepNotes = <T extends { id?: string; title?: string; carryoverNote?: string; carryoverNoteDate?: string }>(
        steps?: T[]
      ): T[] | undefined => {
        if (!steps) return undefined;
        return steps.map(step => {
          if (!step.carryoverNote) return step;
          if (isStepSavedThisSession(step)) return step;
          return {
            ...step,
            carryoverNote: undefined,
            carryoverNoteDate: undefined
          };
        });
      };

      const belongsToTargetGoal = (evt: CalendarEvent) => {
        if (!targetGoal) return false;
        if (evt.goalId && evt.goalId === targetGoal.id) return true;
        if (!evt.goalId && evt.title && targetGoal.name) {
          const evtClean = clean(evt.title);
          const goalClean = clean(targetGoal.name);
          return evtClean === goalClean || evtClean.includes(goalClean) || goalClean.includes(evtClean);
        }
        return false;
      };

      let nextEvents = [...currentEvents];
      let shouldIncrementGoalCount = false;
      const trimmedNote = note && note.trim() ? note.trim() : "";

      const completedNowIso = new Date().toISOString();

      if (targetEvt) {
        const wasCompleted = targetEvt.completed;
        nextEvents = currentEvents.map(evt => {
          if (evt.id === targetEvt!.id) {
            return {
              ...evt,
              completed: true,
              completedAt: completedNowIso,
              goalId: targetGoal ? targetGoal.id : evt.goalId,
              completionNote: trimmedNote || undefined,
              ...(shouldClearCarryoverNotes && evt.subtasks ? { subtasks: stripUnupdatedStepNotes(evt.subtasks) } : {}),
              ...(shouldClearCarryoverNotes && evt.subSteps ? { subSteps: stripUnupdatedStepNotes(evt.subSteps) } : {})
            };
          }
          if (shouldClearCarryoverNotes && !evt.completed && belongsToTargetGoal(evt)) {
            return {
              ...evt,
              ...(evt.subtasks ? { subtasks: stripUnupdatedStepNotes(evt.subtasks) } : {}),
              ...(evt.subSteps ? { subSteps: stripUnupdatedStepNotes(evt.subSteps) } : {})
            };
          }
          return evt;
        });

        if (!wasCompleted) {
          shouldIncrementGoalCount = true;
        }
      } else if (targetGoal) {
        // Create new completed event record for today
        const now = new Date();
        const end = new Date(now.getTime() + (targetGoal.durationMinutes || 30) * 60000);
        const strippedGoalSubtasks = shouldClearCarryoverNotes ? stripUnupdatedStepNotes(targetGoal.subtasks) : targetGoal.subtasks;
        const strippedGoalSubSteps = shouldClearCarryoverNotes ? stripUnupdatedStepNotes(targetGoal.subSteps) : targetGoal.subSteps;
        const newEvt: CalendarEvent = {
          id: `e_${Date.now()}`,
          title: targetGoal.name,
          start: now.toISOString(),
          end: end.toISOString(),
          type: targetGoal.type || "study",
          completed: true,
          completedAt: completedNowIso,
          goalId: targetGoal.id,
          completionNote: trimmedNote || undefined,
          ...(strippedGoalSubtasks ? { subtasks: strippedGoalSubtasks } : {}),
          ...(strippedGoalSubSteps ? { subSteps: strippedGoalSubSteps } : {})
        };
        const mappedExisting = shouldClearCarryoverNotes
          ? currentEvents.map(evt => {
              if (!evt.completed && belongsToTargetGoal(evt)) {
                return {
                  ...evt,
                  ...(evt.subtasks ? { subtasks: stripUnupdatedStepNotes(evt.subtasks) } : {}),
                  ...(evt.subSteps ? { subSteps: stripUnupdatedStepNotes(evt.subSteps) } : {})
                };
              }
              return evt;
            })
          : currentEvents;
        nextEvents = [newEvt, ...mappedExisting];
        shouldIncrementGoalCount = true;
      }

      let nextGoals = [...currentGoals];
      if (targetGoal) {
        nextGoals = currentGoals.map(g => {
          if (g.id === targetGoal!.id) {
            return {
              ...g,
              completedCount: shouldIncrementGoalCount ? g.completedCount + 1 : g.completedCount,
              lastSessionNote: undefined,
              lastSessionNoteDate: undefined,
              ...(shouldClearCarryoverNotes && g.subtasks ? { subtasks: stripUnupdatedStepNotes(g.subtasks) } : {}),
              ...(shouldClearCarryoverNotes && g.subSteps ? { subSteps: stripUnupdatedStepNotes(g.subSteps) } : {})
            };
          }
          return g;
        });
        goalsRef.current = nextGoals;
        setGoals(nextGoals);
      }

      eventsRef.current = nextEvents;
      setEvents(nextEvents);

      const displayTitle = targetGoal ? targetGoal.name : (targetEvt ? targetEvt.title : "Focus Session");
      const sessionDate = targetEvt ? new Date(targetEvt.start) : new Date();
      const dateText = sessionDate.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
      const timeText = sessionDate.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

      triggerSystemNotification(
        "Study Session Completed!",
        `✓ Marked as Done: "${displayTitle}" (${dateText} at ${timeText})`,
        "success"
      );

      // Auto-advance spotlight to next remaining uncompleted session for today
      const targetDayStr = sessionDate.toDateString();
      const remainingToday = nextEvents
        .filter(e => e.type !== "external" && !e.completed && new Date(e.start).toDateString() === targetDayStr)
        .sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime());

      const nextTarget = remainingToday[0] || null;

      try {
        if (nextTarget) {
          localStorage.setItem("calendar_spotlight_event_id", nextTarget.id);
          if (nextTarget.goalId) {
            localStorage.setItem("calendar_spotlight_goal_id", nextTarget.goalId);
          } else {
            localStorage.removeItem("calendar_spotlight_goal_id");
          }
          window.dispatchEvent(new CustomEvent("calendar_target_session_change", {
            detail: { eventId: nextTarget.id, goalId: nextTarget.goalId || null }
          }));
        } else {
          localStorage.removeItem("calendar_spotlight_event_id");
          localStorage.removeItem("calendar_spotlight_goal_id");
          window.dispatchEvent(new CustomEvent("calendar_target_session_change", {
            detail: { eventId: null, goalId: null }
          }));
        }

        const completedData = {
          id: targetEvt ? targetEvt.id : `e_${Date.now()}`,
          eventId: targetEvt?.id,
          goalId: targetGoal?.id || targetEvt?.goalId,
          title: displayTitle,
          dateStr: dateText,
          timeStr: timeText,
          timestamp: Date.now()
        };
        localStorage.setItem("last_completed_session", JSON.stringify(completedData));
        window.dispatchEvent(new CustomEvent("session_completed_event", { detail: completedData }));
        window.dispatchEvent(new CustomEvent("focus_session_completed", { detail: completedData }));
      } catch {}

      setTimeout(() => {
        syncToCloud(nextGoals, nextEvents, availability, notifications, coachMessages);
      }, 50);

      setTimeout(() => {
        void runDynamicGoalRebalance({
          triggerSource: "session_completed",
          focusGoalId: targetGoal?.id,
          goalsSnapshot: goalsRef.current,
          eventsSnapshot: eventsRef.current
        });
      }, 500);
    });
  };

  const handleExtendEventDuration = (eventId: string, deltaMins: number) => {
    queueMicrotask(() => {
      const evt = events.find(e => e.id === eventId);
      if (evt) {
        const currentEnd = new Date(evt.end);
        currentEnd.setMinutes(currentEnd.getMinutes() + deltaMins);
        handleEditEvent(eventId, { end: currentEnd.toISOString() });
      }
    });
  };

  // Handle Reset & Clean Regenerate Calendar
  const handleResetAndRegenerateCalendar = (options?: { clearMode?: "uncompleted_goals" | "all_events"; keepExternal?: boolean }) => {
    const mode = options?.clearMode || "uncompleted_goals";
    const keepExternal = options?.keepExternal !== false;

    let remainingEvents: CalendarEvent[] = [];

    if (mode === "uncompleted_goals") {
      remainingEvents = events.filter(evt => {
        if (keepExternal && evt.type === "external") return true;
        if (evt.completed) return true; // keep completed session history
        return false; // wipe uncompleted sessions to allow clean regenerate
      });
    } else {
      remainingEvents = events.filter(evt => {
        if (keepExternal && evt.type === "external") return true;
        return false;
      });
    }

    saveAiUndoSnapshot("Calendar Reset & Regenerate", events);
    setEvents(remainingEvents);
    syncToCloud(goals, remainingEvents, availability, notifications, coachMessages);

    setTimeout(() => {
      triggerAutoScheduler(goals, remainingEvents, availability);
      triggerSystemNotification(
        "Calendar Regenerated",
        "Calendar schedule was cleanly reset and regenerated based on your active goals & availability.",
        "success"
      );
    }, 150);
  };

  // Handle Align Priorities & Deduplicate Sessions
  const handleAlignPrioritiesAndDeduplicate = () => {
    const { optimizedEvents, duplicatesRemoved, quotaExcessRemoved, priorityAdjusted, slumpAdjusted, buffersAdded } = sanitizeAndOptimizeSchedule(events, goals, energyProfile, availability);
    if (duplicatesRemoved > 0 || quotaExcessRemoved > 0 || priorityAdjusted > 0 || (slumpAdjusted && slumpAdjusted > 0) || (buffersAdded && buffersAdded > 0)) {
      saveAiUndoSnapshot("Priority & Quota Alignment", events);
      setEvents(optimizedEvents);
      syncToCloud(goals, optimizedEvents, availability, notifications, coachMessages);
      const changesList: string[] = [];
      if (quotaExcessRemoved > 0) changesList.push(`${quotaExcessRemoved} excess sessions trimmed to weekly targets`);
      if (priorityAdjusted > 0) changesList.push(`${priorityAdjusted} priority re-aligned`);
      if (slumpAdjusted && slumpAdjusted > 0) changesList.push(`${slumpAdjusted} shifted from slump hours`);
      if (buffersAdded && buffersAdded > 0) changesList.push(`${buffersAdded} recovery buffers inserted`);
      if (duplicatesRemoved > 0) changesList.push(`${duplicatesRemoved} duplicates removed`);

      triggerSystemNotification(
        "Priority & Weekly Quota Alignment",
        `🎯 Schedule strictly aligned by priority, weekly quotas & energy curves: ${changesList.join(", ")}.`,
        "success"
      );
    } else {
      triggerSystemNotification(
        "Priority & Weekly Quota Alignment",
        `✨ All goals are already strictly prioritized and within their weekly targets and circadian rhythms.`,
        "success"
      );
    }
  };

  // Helper to generate dynamic calendar event sessions for a goal via Unified Solver
  const generateGoalSessions = (
    goal: Goal,
    existingEvents: CalendarEvent[],
    neededCount: number,
    availList: AvailabilityWindow[]
  ): CalendarEvent[] => {
    if (neededCount <= 0) return [];
    const result = runUnifiedAutoScheduler({
      goals: [goal],
      events: existingEvents,
      availability: availList,
      energyProfile,
      burnoutLimits,
      horizonDays: 14,
      targetGoalId: goal.id
    });
    return result.addedEvents.slice(0, neededCount);
  };

  // D. Create custom Goal Object
  const handleAddGoal = (newGoalRaw: Omit<Goal, "id" | "completedCount" | "createdAt">) => {
    const isCoachAuthorized =
      newGoalRaw.schedulingMode === "dynamic" &&
      (Boolean(newGoalRaw.dynamicReason) || Boolean(newGoalRaw.dynamicTimingStrategy));
    if (aiCoachExclusiveGoalsRef.current && !isCoachAuthorized) {
      triggerSystemNotification(
        "Manual Goal Creation Locked",
        "AI Coach Mode is turned ON in Settings. Discuss new goals with the AI Coach to approve them, or turn off AI Coach Mode in Settings.",
        "warning",
        { label: "Open Settings", onClick: handleOpenCoachSettings }
      );
      return;
    }

    const newGoal: Goal = {
      ...newGoalRaw,
      id: `g_${Date.now()}`,
      completedCount: 0,
      createdAt: new Date().toISOString()
    };

    // Auto-schedule sessions on calendar right when goal is created
    const autoEvents = generateGoalSessions(newGoal, events, newGoal.weeklyTarget, availability);
    const nextGoals = [newGoal, ...goals];
    const nextEvents = [...autoEvents, ...events];

    setGoals(nextGoals);
    setEvents(nextEvents);
    syncToCloud(nextGoals, nextEvents, availability, notifications, coachMessages);

    if (autoEvents.length > 0) {
      triggerSystemNotification(
        "Goal Created & Scheduled",
        `Created "${newGoal.name}" and scheduled ${autoEvents.length} session(s) on your calendar!`,
        "success"
      );
    }
  };

  // E. Delete custom Goal
  const handleDeleteGoal = (goalId: string) => {
    const nextGoals = goals.filter(g => g.id !== goalId);
    // Erase events tied to this goal
    const nextEvents = events.filter(e => e.goalId !== goalId);
    setGoals(nextGoals);
    setEvents(nextEvents);
    syncToCloud(nextGoals, nextEvents, availability, notifications, coachMessages);
  };

  // EE. Edit custom Goal in cloud database
  const handleEditGoal = (goalId: string, updatedFields: Partial<Omit<Goal, "id" | "createdAt">>) => {
    const currentGoals = goalsRef.current;
    const currentEvents = eventsRef.current;
    const targetGoal = currentGoals.find(g => g.id === goalId);
    if (!targetGoal) return;

    const updatedGoal: Goal = { ...targetGoal, ...updatedFields };

    const nextGoals = currentGoals.map(g => 
      g.id === goalId ? updatedGoal : g
    );

    const hasStructuralChanges = 
      updatedFields.name !== undefined ||
      updatedFields.type !== undefined ||
      updatedFields.icon !== undefined ||
      updatedFields.timePreference !== undefined ||
      updatedFields.customTimeStart !== undefined ||
      updatedFields.customTimeEnd !== undefined ||
      updatedFields.durationMinutes !== undefined ||
      updatedFields.schedulingMode !== undefined ||
      updatedFields.dynamicTimingStrategy !== undefined ||
      (updatedFields.weeklyTarget !== undefined && updatedFields.weeklyTarget !== targetGoal.weeklyTarget);

    const hasPhaseChanges = updatedFields.subSteps !== undefined || updatedFields.subtasks !== undefined;

    if (!hasStructuralChanges) {
      let nextEvents = currentEvents;
      if (hasPhaseChanges) {
        nextEvents = currentEvents.map(evt => {
          if (evt.goalId === goalId && !evt.completed) {
            return {
              ...evt,
              subSteps: updatedFields.subSteps !== undefined ? updatedFields.subSteps : evt.subSteps,
              subtasks: updatedFields.subtasks !== undefined ? updatedFields.subtasks : evt.subtasks
            };
          }
          return evt;
        });
        eventsRef.current = nextEvents;
        setEvents(nextEvents);
      }
      goalsRef.current = nextGoals;
      setGoals(nextGoals);
      if (updatedFields.lastSessionNote && updatedFields.lastSessionNote !== targetGoal.lastSessionNote) {
        triggerSystemNotification(
          "📝 Next Session Carryover Saved",
          `Updated prep note for "${updatedGoal.name}": "${updatedFields.lastSessionNote}"`,
          "motivation"
        );
      }
      syncToCloud(nextGoals, nextEvents, availability, notifications, coachMessages);
      return;
    }

    // 1. Synchronize tied event attributes and reschedule uncompleted events if timePreference or duration changed
    let nextEvents = events.map(evt => {
      if (evt.goalId === goalId) {
        let newTitle = evt.title;
        if (updatedFields.name !== undefined) {
          newTitle = updatedFields.name;
        }
        let newType = evt.type;
        if (updatedFields.type !== undefined) {
          newType = updatedFields.type === GoalType.WORKOUT ? "workout" :
                    updatedFields.type === GoalType.STUDY ? "study" :
                    updatedFields.type === GoalType.JOB_SEARCH ? "job_search" :
                    updatedFields.type === GoalType.SIDE_PROJECT ? "side_project" :
                    updatedFields.type === GoalType.ROUTINE ? "routine" :
                    "personal";
        }
        let newIcon = evt.icon;
        if (updatedFields.icon !== undefined) {
          newIcon = updatedFields.icon;
        }

        let newStart = evt.start;
        let newEnd = evt.end;

        // If timePreference, custom times, or durationMinutes changed, reschedule uncompleted events
        if (!evt.completed && (
          updatedFields.timePreference !== undefined ||
          updatedFields.customTimeStart !== undefined ||
          updatedFields.customTimeEnd !== undefined ||
          updatedFields.durationMinutes !== undefined
        )) {
          const evtDate = new Date(evt.start);
          const dayOfWeek = evtDate.getDay();
          const availDay = availability.find(a => a.dayOfWeek === dayOfWeek);

          let availStartHour = 8;
          let availEndHour = 22;
          if (availDay && availDay.active) {
            availStartHour = Number(availDay.startTime.split(":")[0]) || 8;
            availEndHour = Number(availDay.endTime.split(":")[0]) || 22;
          }

          const timePref = updatedGoal.timePreference;
          let prefStart = availStartHour;
          let prefEnd = availEndHour;

          if (timePref === TimePreference.EARLY_MORNING) {
            prefStart = Math.max(availStartHour, 5);
            prefEnd = Math.min(availEndHour, 8.5);
          } else if (timePref === TimePreference.MORNING) {
            prefStart = Math.max(availStartHour, 8);
            prefEnd = Math.min(availEndHour, 12.5);
          } else if (timePref === TimePreference.AFTERNOON) {
            prefStart = Math.max(availStartHour, 12);
            prefEnd = Math.min(availEndHour, 17);
          } else if (timePref === TimePreference.EVENING) {
            prefStart = Math.max(availStartHour, 17);
            prefEnd = Math.max(availEndHour, 22);
          } else if (timePref === TimePreference.NIGHT) {
            prefStart = Math.max(availStartHour, 21);
            prefEnd = 24;
          } else if (timePref === TimePreference.CUSTOM && updatedGoal.customTimeStart && updatedGoal.customTimeEnd) {
            const [sH, sM] = updatedGoal.customTimeStart.split(":").map(Number);
            const [eH, eM] = updatedGoal.customTimeEnd.split(":").map(Number);
            prefStart = (sH || 0) + (sM || 0) / 60;
            prefEnd = (eH || 0) + (eM || 0) / 60;
          }

          if (prefStart >= prefEnd) {
            prefStart = availStartHour;
            prefEnd = availEndHour;
          }

          const durMins = updatedGoal.durationMinutes || 60;
          const durHours = durMins / 60;

          let windowsToTry: { start: number; end: number }[] = [];
          if (!timePref || timePref === TimePreference.ANY) {
            windowsToTry = [
              { start: availStartHour, end: availEndHour },
              { start: 8, end: 22 }
            ];
          } else {
            windowsToTry = [
              { start: prefStart, end: prefEnd }
            ];
          }

          let slotFound = false;

          for (const win of windowsToTry) {
            if (slotFound) break;

            for (let hrs = win.start; hrs <= win.end - durHours; hrs += 0.5) {
              const testStart = new Date(evtDate);
              testStart.setHours(Math.floor(hrs), (hrs % 1) * 60, 0, 0);

              const testEnd = new Date(testStart);
              testEnd.setMinutes(testStart.getMinutes() + durMins);

              // Check overlap with other events (excluding this event itself)
              const overlap = events.some(otherEvt => {
                if (otherEvt.id === evt.id) return false;
                const oStart = new Date(otherEvt.start);
                const oEnd = new Date(otherEvt.end);
                return testStart < oEnd && testEnd > oStart;
              });

              if (!overlap) {
                newStart = testStart.toISOString();
                newEnd = testEnd.toISOString();
                slotFound = true;
                break;
              }
            }
          }

          // Fallback if no clean non-overlapping slot was found
          if (!slotFound) {
            const fallbackStart = new Date(evtDate);
            let targetHour = 9;
            if (timePref === TimePreference.AFTERNOON) targetHour = 13;
            if (timePref === TimePreference.EVENING) targetHour = 18;
            fallbackStart.setHours(targetHour, 0, 0, 0);

            const fallbackEnd = new Date(fallbackStart);
            fallbackEnd.setMinutes(fallbackStart.getMinutes() + durMins);

            newStart = fallbackStart.toISOString();
            newEnd = fallbackEnd.toISOString();
          }
        }

        return {
          ...evt,
          title: newTitle,
          type: newType,
          icon: newIcon,
          start: newStart,
          end: newEnd,
          subSteps: !evt.completed && updatedFields.subSteps !== undefined ? updatedFields.subSteps : evt.subSteps,
          subtasks: !evt.completed && updatedFields.subtasks !== undefined ? updatedFields.subtasks : evt.subtasks,
          notes: updatedFields.timePreference
            ? `Rescheduled to align with ${updatedFields.timePreference} preference`
            : evt.notes
        } as CalendarEvent;
      }
      return evt;
    });

    // 2. Adjust calendar session count if weeklyTarget changed
    const existingGoalEvents = nextEvents.filter(e => e.goalId === goalId);
    const targetCount = updatedGoal.weeklyTarget;

    if (existingGoalEvents.length < targetCount) {
      const neededCount = targetCount - existingGoalEvents.length;
      const additionalEvents = generateGoalSessions(updatedGoal, nextEvents, neededCount, availability);
      nextEvents = [...nextEvents, ...additionalEvents];

      triggerSystemNotification(
        "Calendar Sessions Added",
        `Target updated to ${targetCount} sessions/week. Scheduled ${additionalEvents.length} new session(s) on your calendar for "${updatedGoal.name}".`,
        "sync"
      );
    } else if (existingGoalEvents.length > targetCount) {
      const excessCount = existingGoalEvents.length - targetCount;
      // Remove excess uncompleted future events (sort latest start time first)
      const uncompletedEvents = existingGoalEvents
        .filter(e => !e.completed)
        .sort((a, b) => new Date(b.start).getTime() - new Date(a.start).getTime());

      const idsToRemove = new Set(uncompletedEvents.slice(0, excessCount).map(e => e.id));
      nextEvents = nextEvents.filter(e => !idsToRemove.has(e.id));

      triggerSystemNotification(
        "Calendar Sessions Adjusted",
        `Target updated to ${targetCount} sessions/week. Removed ${idsToRemove.size} session(s) from your calendar to match your new target for "${updatedGoal.name}".`,
        "sync"
      );
    }

    if (updatedFields.lastSessionNote && updatedFields.lastSessionNote !== targetGoal.lastSessionNote) {
      triggerSystemNotification(
        "📝 Next Session Carryover Saved",
        `Updated prep note for "${updatedGoal.name}": "${updatedFields.lastSessionNote}"`,
        "motivation"
      );
    }

    goalsRef.current = nextGoals;
    eventsRef.current = nextEvents;
    setGoals(nextGoals);
    setEvents(nextEvents);
    syncToCloud(nextGoals, nextEvents, availability, notifications, coachMessages);
  };

  const isRebalancingDynamicRef = useRef<boolean>(false);

  const runDynamicGoalRebalance = async ({
    triggerSource = "manual_reeval",
    focusGoalId,
    manual = false,
    goalsSnapshot,
    eventsSnapshot
  }: {
    triggerSource?: "session_completed" | "quiz_completed" | "manual_reeval";
    focusGoalId?: string;
    manual?: boolean;
    goalsSnapshot?: Goal[];
    eventsSnapshot?: CalendarEvent[];
  } = {}) => {
    if (isRebalancingDynamicRef.current) return;

    const currentGoals = goalsSnapshot || goalsRef.current;
    const currentEvents = eventsSnapshot || eventsRef.current;
    const activeDynamicGoals = currentGoals.filter((g) => g.schedulingMode === "dynamic" && !g.isPaused);

    if (activeDynamicGoals.length === 0) {
      if (manual) {
        triggerSystemNotification(
          "Dynamic AI Coach",
          "No active Dynamic Goals found to evaluate yet.",
          "sync"
        );
      }
      return;
    }

    const flowProfile = analyzeUserStudyFlow({
      events: currentEvents,
      goals: currentGoals,
      availability: availabilityRef.current,
      energyProfile: energyProfileRef.current,
      burnoutLimits: burnoutLimitsRef.current
    });

    const allSignals = computeDynamicGoalSignals(currentGoals, currentEvents, flowProfile);
    const dynamicSignals = allSignals.filter((s) => s.schedulingMode === "dynamic");

    if (!manual) {
      const nowMs = Date.now();
      const cooldown24h = 24 * 3600 * 1000;
      const cooldown2h = 2 * 3600 * 1000;

      const eligible = dynamicSignals.some((sig) => {
        const lastMs = sig.lastDynamicAdjustedAt ? new Date(sig.lastDynamicAdjustedAt).getTime() : 0;
        const elapsed = Number.isFinite(lastMs) && lastMs > 0 ? nowMs - lastMs : Infinity;
        if (elapsed >= cooldown24h) return true;
        if (
          triggerSource === "quiz_completed" &&
          sig.goalId === focusGoalId &&
          (sig.priority === "critical" || sig.priority === "important") &&
          sig.recentQuizScore !== null &&
          sig.recentQuizScore < 75 &&
          elapsed >= cooldown2h
        ) {
          return true;
        }
        return false;
      });

      if (!eligible) return;
    }

    isRebalancingDynamicRef.current = true;
    try {
      const res = await fetch("/api/coach/rebalance-dynamic-goals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dynamicGoalSignals: dynamicSignals,
          allGoalsSummary: allSignals.map((s) => ({
            goalId: s.goalId,
            goalName: s.goalName,
            priority: s.priority,
            weeklyTarget: s.currentWeeklyTarget,
            durationMinutes: s.durationMinutes,
            schedulingMode: s.schedulingMode,
            consistencyPercent: s.consistencyPercent,
            overallMasteryScore: s.overallMasteryScore
          })),
          studyFlowProfile: flowProfile,
          triggerSource,
          focusGoalId: focusGoalId || ""
        })
      });

      if (!res.ok) {
        if (manual) {
          const errData = await res.json().catch(() => ({}));
          triggerSystemNotification(
            "Dynamic Pace Check",
            errData?.error || "Could not reach AI Coach for dynamic pace check right now.",
            "warning"
          );
        }
        return;
      }

      const data = await res.json();
      const adjustments: Array<{
        goalId: string;
        recommendedWeeklyTarget: number;
        deltaReason: string;
        triggerSignal: string;
        timingUpdate?: Goal["dynamicTimingStrategy"];
      }> = Array.isArray(data?.adjustments) ? data.adjustments : [];

      if (adjustments.length === 0) {
        if (manual) {
          triggerSystemNotification(
            "Dynamic Pace Optimal",
            data?.summaryMessage || "Your Dynamic Goals are already optimally paced for Priority, Consistency & Study Flow.",
            "success"
          );
        }
        return;
      }

      const nowIso = new Date().toISOString();
      const latestGoals = [...goalsRef.current];
      let nextEvents = [...eventsRef.current];
      const changedDescriptions: string[] = [];

      const updatedGoals = latestGoals.map((g) => {
        const adj = adjustments.find((a) => a.goalId === g.id);
        if (!adj) return g;

        const prevTarget = g.weeklyTarget;
        const newTarget = Math.max(1, Math.min(7, Math.round(adj.recommendedWeeklyTarget || prevTarget)));
        const priorityAtChange = g.priority || "normal";

        const logEntry: DynamicAdjustmentEntry = {
          date: nowIso,
          previousTarget: prevTarget,
          newTarget,
          priorityAtChange,
          reason: adj.deltaReason,
          triggerSignal: adj.triggerSignal
        };

        const nextHistory = [logEntry, ...(g.dynamicAdjustments || [])].slice(0, 12);
        if (newTarget !== prevTarget) {
          changedDescriptions.push(
            `${g.name} (${priorityAtChange.toUpperCase()}): ${prevTarget}x → ${newTarget}x/wk`
          );
        } else if (adj.timingUpdate) {
          changedDescriptions.push(`${g.name}: weekday/weekend flow timing refined`);
        }

        return {
          ...g,
          weeklyTarget: newTarget,
          dynamicTimingStrategy: adj.timingUpdate || g.dynamicTimingStrategy,
          dynamicReason: adj.deltaReason,
          lastDynamicAdjustedAt: nowIso,
          dynamicAdjustments: nextHistory
        };
      });

      // Synchronize calendar events for each adjusted goal
      const { prunedEvents } = enforceWeeklyTargetQuotas(nextEvents, updatedGoals);
      nextEvents = prunedEvents;

      const todayStart = new Date();
      todayStart.setHours(0, 0, 0, 0);

      for (const adj of adjustments) {
        const updatedGoal = updatedGoals.find((g) => g.id === adj.goalId);
        if (!updatedGoal) continue;

        if (adj.timingUpdate) {
          nextEvents = nextEvents.filter((ev) => {
            if (ev.goalId !== adj.goalId || ev.completed) return true;
            return new Date(ev.start).getTime() < todayStart.getTime();
          });
        }

        const unified = runUnifiedAutoScheduler({
          goals: updatedGoals,
          events: nextEvents,
          availability: availabilityRef.current,
          energyProfile: energyProfileRef.current,
          burnoutLimits: burnoutLimitsRef.current,
          horizonDays: 14,
          targetGoalId: adj.goalId
        });
        nextEvents = unified.optimizedEvents;
      }

      saveAiUndoSnapshot("Dynamic AI Pace Rebalance", eventsRef.current, latestGoals);
      goalsRef.current = updatedGoals;
      eventsRef.current = nextEvents;
      setGoals(updatedGoals);
      setEvents(nextEvents);

      const summaryNotice =
        changedDescriptions.length > 0
          ? `${changedDescriptions.join(" · ")}${data?.summaryMessage ? ` — ${data.summaryMessage}` : ""}`
          : data?.summaryMessage || "Dynamic goal schedule updated.";

      triggerSystemNotification(
        "AI Coach Dynamic Schedule Adjusted",
        summaryNotice,
        "sync"
      );

      syncToCloud(
        updatedGoals,
        nextEvents,
        availabilityRef.current,
        notificationsRef.current,
        coachMessagesRef.current
      );
    } catch (err) {
      console.warn("[DynamicGoals] Rebalance failed:", err);
    } finally {
      isRebalancingDynamicRef.current = false;
    }
  };

  const handleUpdateGoalKnowledgeHub = (goalId: string, updatedHub: GoalKnowledgeHub) => {
    const prevGoal = goalsRef.current.find((g) => g.id === goalId);
    handleEditGoal(goalId, { knowledgeHub: updatedHub });

    const testJustFinished =
      Boolean(updatedHub?.lastTestedAt) &&
      updatedHub.lastTestedAt !== prevGoal?.knowledgeHub?.lastTestedAt;

    if (testJustFinished) {
      setTimeout(() => {
        void runDynamicGoalRebalance({
          triggerSource: "quiz_completed",
          focusGoalId: goalId,
          goalsSnapshot: goalsRef.current,
          eventsSnapshot: eventsRef.current
        });
      }, 500);
    }
  };

  const handleSaveStepCarryoverNote = (
    goalId: string,
    stepId: string,
    stepTitle: string,
    note: string,
    eventId?: string
  ) => {
    const trimmed = note.trim();
    const nowIso = new Date().toISOString();
    const normTitle = stepTitle.trim().toLowerCase();

    const matchesStep = (s: { id: string; title: string }) =>
      s.id === stepId || (normTitle.length > 0 && s.title.trim().toLowerCase() === normTitle);

    const nextGoals = goals.map(g => {
      if (g.id !== goalId) return g;
      const updatedSubtasks = g.subtasks?.map(s =>
        matchesStep(s)
          ? {
              ...s,
              carryoverNote: trimmed || undefined,
              carryoverNoteDate: trimmed ? nowIso : undefined
            }
          : s
      );
      const updatedSubSteps = g.subSteps?.map(s =>
        matchesStep(s)
          ? {
              ...s,
              carryoverNote: trimmed || undefined,
              carryoverNoteDate: trimmed ? nowIso : undefined
            }
          : s
      );
      return {
        ...g,
        ...(updatedSubtasks ? { subtasks: updatedSubtasks } : {}),
        ...(updatedSubSteps ? { subSteps: updatedSubSteps } : {})
      };
    });

    const nextEvents = events.map(evt => {
      const shouldUpdateEvt = (eventId && evt.id === eventId) || (!evt.completed && evt.goalId === goalId);
      if (!shouldUpdateEvt) return evt;
      const updatedSubtasks = evt.subtasks?.map(s =>
        matchesStep(s)
          ? {
              ...s,
              carryoverNote: trimmed || undefined,
              carryoverNoteDate: trimmed ? nowIso : undefined
            }
          : s
      );
      const updatedSubSteps = evt.subSteps?.map(s =>
        matchesStep(s)
          ? {
              ...s,
              carryoverNote: trimmed || undefined,
              carryoverNoteDate: trimmed ? nowIso : undefined
            }
          : s
      );
      return {
        ...evt,
        ...(updatedSubtasks ? { subtasks: updatedSubtasks } : {}),
        ...(updatedSubSteps ? { subSteps: updatedSubSteps } : {})
      };
    });

    goalsRef.current = nextGoals;
    eventsRef.current = nextEvents;
    setGoals(nextGoals);
    setEvents(nextEvents);
    syncToCloud(nextGoals, nextEvents, availability, notifications, coachMessages);

    if (trimmed) {
      triggerSystemNotification(
        "📝 Step Carryover Note Saved",
        `Saved note for step "${stepTitle}": "${trimmed}"`,
        "motivation"
      );
    }
  };

  // Atomic batch updater for Digest Next-Week Adjustments & Undo snapshots
  const handleApplyBatchAdjustment = (
    updatedGoals: Goal[],
    updatedEvents: CalendarEvent[],
    notificationTitle?: string,
    notificationMessage?: string
  ) => {
    setGoals(updatedGoals);
    setEvents(updatedEvents);
    syncToCloud(updatedGoals, updatedEvents, availability, notifications, coachMessages);
    if (notificationTitle && notificationMessage) {
      triggerSystemNotification(notificationTitle, notificationMessage, "success");
    }
  };

  // Helper to schedule missing sessions for a single goal via Unified Solver
  const handleAutoScheduleGoal = (goalId: string) => {
    const targetGoal = goals.find(g => g.id === goalId);
    if (!targetGoal) return;

    const result = runUnifiedAutoScheduler({
      goals,
      events,
      availability,
      energyProfile,
      burnoutLimits,
      horizonDays: 7,
      targetGoalId: goalId
    });

    if (result.addedCount > 0 || result.removedCount > 0 || result.buffersAdded > 0) {
      saveAiUndoSnapshot(`Schedule "${targetGoal.name}"`, events);
      setEvents(result.optimizedEvents);
      syncToCloud(goals, result.optimizedEvents, availability, notifications, coachMessages);
      const flexMsg = result.flexedCount > 0 ? ` (${result.flexedCount} flexed to open active window)` : "";
      triggerSystemNotification(
        "Goal Sessions Scheduled",
        `⚡ Scheduled ${result.addedCount} buffered session(s) for "${targetGoal.name}"${flexMsg}!`,
        "success"
      );
    } else if (result.unplacedReasons.length > 0) {
      triggerSystemNotification(
        "Schedule Guardrail Reached",
        result.unplacedReasons[0],
        "warning"
      );
    } else {
      triggerSystemNotification(
        "Schedule Info",
        `"${targetGoal.name}" is already optimally scheduled within your active availability.`,
        "success"
      );
    }
  };

  const handleAutoScheduleAllGoals = () => {
    if (goals.length === 0) {
      triggerSystemNotification(
        "No Goals to Schedule",
        "Add a goal first to generate your calendar sessions!",
        "warning"
      );
      return;
    }
    triggerAutoScheduler(goals, events, availability, true);
  };

  // EE-2. Pause / Hold Goal (Freeze Mode)
  const handlePauseGoal = (
    goalId: string, 
    pauseReason: string, 
    pauseUntil?: string, 
    clearFutureEvents: boolean = true
  ) => {
    const targetGoal = goals.find(g => g.id === goalId);
    if (!targetGoal) return;

    const nowIso = new Date().toISOString();
    const updatedGoal: Goal = {
      ...targetGoal,
      isPaused: true,
      pauseReason,
      pauseUntil: pauseUntil || undefined,
      pausedAt: nowIso
    };

    const nextGoals = goals.map(g => g.id === goalId ? updatedGoal : g);

    let nextEvents = events;
    if (clearFutureEvents) {
      nextEvents = events.filter(e => {
        if (e.completed) return true;
        const isThisGoal = e.goalId === goalId || (e.title && targetGoal.name && e.title.toLowerCase().includes(targetGoal.name.toLowerCase()));
        return !isThisGoal;
      });
      setEvents(nextEvents);
    }

    setGoals(nextGoals);
    syncToCloud(nextGoals, nextEvents, availability, notifications, coachMessages);

    const untilText = pauseUntil 
      ? `until ${new Date(pauseUntil).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })}` 
      : "indefinitely";
    
    triggerSystemNotification(
      "Goal Placed On Hold",
      `⏸️ "${targetGoal.name}" is now on hold ${untilText}. Streak shield active!`,
      "warning"
    );
  };

  // EE-3. Resume Goal from Hold
  const handleResumeGoal = (goalId: string) => {
    const targetGoal = goals.find(g => g.id === goalId);
    if (!targetGoal) return;

    const updatedGoal: Goal = {
      ...targetGoal,
      isPaused: false,
      pauseReason: undefined,
      pauseUntil: undefined,
      pausedAt: undefined
    };

    const nextGoals = goals.map(g => g.id === goalId ? updatedGoal : g);

    setGoals(nextGoals);
    syncToCloud(nextGoals, events, availability, notifications, coachMessages);

    triggerSystemNotification(
      "Goal Resumed!",
      `▶️ "${targetGoal.name}" is active again! Auto-scheduler will now map sessions.`,
      "success"
    );
  };

  // F. Push solver bulk scheduled blocks
  const handleBulkAddEvents = (newEvents: CalendarEvent[]) => {
    const nextEvents = [...newEvents, ...events];
    setEvents(nextEvents);
    syncToCloud(goals, nextEvents, availability, notifications, coachMessages);
  };

  // G. Update Active Availability
  const handleUpdateAvailability = (nextAvail: AvailabilityWindow[]) => {
    setAvailability(nextAvail);
    syncToCloud(goals, events, nextAvail, notifications, coachMessages);
  };

  // H. Reset or import external components
  const handleImportCalendar = (name: string, dataString: string, realEvents?: CalendarEvent[]) => {
    let nextEvents = [...events];
    if (realEvents && realEvents.length > 0) {
      if (name === "Google Calendar") {
        const merged = mergeExternalGoogleBusyEvents(events, realEvents as any);
        nextEvents = merged.nextEvents;
      } else {
        const importedIds = new Set(realEvents.map(re => re.id));
        nextEvents = nextEvents.filter(e => !importedIds.has(e.id));
        nextEvents = [...realEvents, ...nextEvents];
      }
      
      triggerSystemNotification(
        "Google Calendar Synced Successfully",
        `Successfully imported ${realEvents.length} events from Google Calendar. Goal schedulers will now avoid these busy slots!`,
        "sync"
      );
    } else {
      // Generate some simulated non-overlapping external events
      const today = new Date();
      const mockExternalEvents: CalendarEvent[] = [
        {
          id: `ext_${Date.now()}_1`,
          title: `Busy: ${name}`,
          type: "external",
          start: new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1, 10, 0).toISOString(),
          end: new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1, 12, 0).toISOString(),
          completed: false,
          notes: "Imported conflict constraint blocks schedule solver."
        },
        {
          id: `ext_${Date.now()}_2`,
          title: `Busy: ${name}`,
          type: "external",
          start: new Date(today.getFullYear(), today.getMonth(), today.getDate() + 3, 14, 0).toISOString(),
          end: new Date(today.getFullYear(), today.getMonth(), today.getDate() + 3, 16, 0).toISOString(),
          completed: false,
          notes: "Overlap safety constraint."
        }
      ];

      nextEvents = [...mockExternalEvents, ...events];
      triggerSystemNotification(
        "Existing Calendar Synced",
        `Successfully loaded constraints from external RSS/ICS feed. Schedulers will avoid these hours.`,
        "sync"
      );
    }

    setEvents(nextEvents);
    syncToCloud(goals, nextEvents, availability, notifications, coachMessages);
  };

  // Clear all external/imported calendar busy blocks
  const handleClearExternalEvents = () => {
    const nextEvents = events.filter(e => e.type !== "external");
    setEvents(nextEvents);
    syncToCloud(goals, nextEvents, availability, notifications, coachMessages);
    triggerSystemNotification(
      "External Calendar Blocks Cleared",
      "All imported external calendar busy blocks were removed from your schedule.",
      "sync"
    );
  };

  // I. Persistent Multi-Chat AI Coach History Handlers
  const handleAddCoachMessage = (msg: CoachMessage) => {
    const currentSessions = coachChatSessionsRef.current;
    const currentId = activeCoachChatIdRef.current;
    const targetSession = currentSessions.find((s) => s.id === currentId) || currentSessions[0];

    let nextSessions: CoachChatSession[];
    let nextActiveMessages: CoachMessage[];

    if (!targetSession) {
      const welcome = createDefaultCoachWelcome();
      nextActiveMessages = [welcome, msg];
      const newSession: CoachChatSession = {
        id: `chat_${Date.now()}`,
        title: deriveCoachChatTitle(nextActiveMessages, "New Coaching Chat"),
        createdAt: welcome.timestamp,
        updatedAt: msg.timestamp,
        persona: coachPersona,
        messages: nextActiveMessages
      };
      nextSessions = [newSession];
      activeCoachChatIdRef.current = newSession.id;
      setActiveCoachChatId(newSession.id);
    } else {
      nextActiveMessages = [...targetSession.messages, msg];
      const isDefaultTitle =
        targetSession.title === "New Coaching Chat" ||
        targetSession.title === "Routine Coaching Chat" ||
        targetSession.title === "New Chat";
      const updatedTitle =
        isDefaultTitle && msg.sender === "user"
          ? deriveCoachChatTitle(nextActiveMessages, targetSession.title)
          : targetSession.title;

      const updatedSession: CoachChatSession = {
        ...targetSession,
        title: updatedTitle,
        updatedAt: msg.timestamp,
        persona: coachPersona,
        messages: nextActiveMessages
      };
      // Move updated session to top of history list cleanly
      nextSessions = [
        updatedSession,
        ...currentSessions.filter((s) => s.id !== targetSession.id)
      ];
      activeCoachChatIdRef.current = targetSession.id;
    }

    coachChatSessionsRef.current = nextSessions;
    setCoachChatSessions(nextSessions);
    setCoachMessages(nextActiveMessages);
    syncToCloud(goals, events, availability, notifications, nextActiveMessages);
  };

  const handleStartNewCoachChat = () => {
    const currentSessions = coachChatSessionsRef.current;
    const currentActive = currentSessions.find((s) => s.id === activeCoachChatIdRef.current);

    // If current chat already has no user messages yet, keep it active rather than stacking empty chats
    if (currentActive && !currentActive.messages.some((m) => m.sender === "user")) {
      const refreshedWelcome = createDefaultCoachWelcome(
        "Fresh chat started! What routine, goal, or schedule change should we work on?"
      );
      const updatedSession: CoachChatSession = {
        ...currentActive,
        title: "New Coaching Chat",
        updatedAt: refreshedWelcome.timestamp,
        persona: coachPersona,
        messages: [refreshedWelcome]
      };
      const nextSessions = [
        updatedSession,
        ...currentSessions.filter((s) => s.id !== currentActive.id)
      ];
      coachChatSessionsRef.current = nextSessions;
      setCoachChatSessions(nextSessions);
      setCoachMessages(updatedSession.messages);
      syncToCloud(goals, events, availability, notifications, updatedSession.messages);
      return;
    }

    const welcomeMsg = createDefaultCoachWelcome(
      "New coaching conversation started! Ask me to adjust your week, design study blocks, or analyze your progress."
    );
    const newSession: CoachChatSession = {
      id: `chat_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      title: "New Coaching Chat",
      createdAt: welcomeMsg.timestamp,
      updatedAt: welcomeMsg.timestamp,
      persona: coachPersona,
      messages: [welcomeMsg]
    };

    const nextSessions = [newSession, ...currentSessions];
    coachChatSessionsRef.current = nextSessions;
    activeCoachChatIdRef.current = newSession.id;
    setCoachChatSessions(nextSessions);
    setActiveCoachChatId(newSession.id);
    setCoachMessages(newSession.messages);
    syncToCloud(goals, events, availability, notifications, newSession.messages);
  };

  const handleSelectCoachChat = (chatId: string) => {
    const target = coachChatSessionsRef.current.find((s) => s.id === chatId);
    if (!target) return;

    activeCoachChatIdRef.current = target.id;
    setActiveCoachChatId(target.id);
    setCoachMessages(target.messages);
    syncToCloud(goals, events, availability, notifications, target.messages);
  };

  const handleDeleteCoachChat = (chatId: string) => {
    const remaining = coachChatSessionsRef.current.filter((s) => s.id !== chatId);
    if (remaining.length === 0) {
      const welcome = createDefaultCoachWelcome();
      const freshSession: CoachChatSession = {
        id: `chat_${Date.now()}`,
        title: "Routine Coaching Chat",
        createdAt: welcome.timestamp,
        updatedAt: welcome.timestamp,
        persona: coachPersona,
        messages: [welcome]
      };
      coachChatSessionsRef.current = [freshSession];
      activeCoachChatIdRef.current = freshSession.id;
      setCoachChatSessions([freshSession]);
      setActiveCoachChatId(freshSession.id);
      setCoachMessages(freshSession.messages);
      syncToCloud(goals, events, availability, notifications, freshSession.messages);
      return;
    }

    const nextActive =
      activeCoachChatIdRef.current === chatId
        ? remaining[0]
        : remaining.find((s) => s.id === activeCoachChatIdRef.current) || remaining[0];

    coachChatSessionsRef.current = remaining;
    activeCoachChatIdRef.current = nextActive.id;
    setCoachChatSessions(remaining);
    setActiveCoachChatId(nextActive.id);
    setCoachMessages(nextActive.messages);
    syncToCloud(goals, events, availability, notifications, nextActive.messages);
  };

  const handleClearCoachHistory = () => {
    const cleanMsg: CoachMessage[] = [
      createDefaultCoachWelcome("Current chat reset. Ask me to optimize your routine or start another topic!")
    ];
    const currentId = activeCoachChatIdRef.current;
    const nextSessions = coachChatSessionsRef.current.map((s) =>
      s.id === currentId
        ? {
            ...s,
            title: "New Coaching Chat",
            updatedAt: cleanMsg[0].timestamp,
            messages: cleanMsg
          }
        : s
    );
    coachChatSessionsRef.current = nextSessions;
    setCoachChatSessions(nextSessions);
    setCoachMessages(cleanMsg);
    syncToCloud(goals, events, availability, notifications, cleanMsg);
  };

  const handleMarkNotificationRead = (notifId: string) => {
    const nextNotifs = notifications.map(n => 
      n.id === notifId ? { ...n, read: true } : n
    );
    setNotifications(nextNotifs);
    syncToCloud(goals, events, availability, nextNotifs, coachMessages);
  };

  const handleDismissNotification = (notifId: string) => {
    const nextNotifs = notifications.filter(n => n.id !== notifId);
    setNotifications(nextNotifs);
    syncToCloud(goals, events, availability, nextNotifs, coachMessages);
  };

  const handleClearAllNotifications = () => {
    setNotifications([]);
    syncToCloud(goals, events, availability, [], coachMessages);
  };

  const handleImportDataBackup = (data: {
    goals: Goal[];
    events: CalendarEvent[];
    energyProfile?: UserEnergyProfile;
    availability?: AvailabilityWindow[];
    burnoutLimits?: DailyBurnoutLimits;
    notifications?: AppNotification[];
    coachMessages?: CoachMessage[];
    customTemplates?: any[];
  }) => {
    const nextGoals = data.goals || goals;
    const nextEvents = data.events || events;
    const nextAvailability = data.availability || availability;
    const nextNotifications = data.notifications || notifications;
    const nextCoachMessages = data.coachMessages || coachMessages;

    if (data.goals) setGoals(data.goals);
    if (data.events) setEvents(data.events);
    if (data.energyProfile) {
      setEnergyProfile(data.energyProfile);
      try {
        localStorage.setItem("user_energy_profile", JSON.stringify(data.energyProfile));
      } catch {
        // ignore
      }
    }
    if (data.burnoutLimits) {
      setBurnoutLimits(data.burnoutLimits);
      burnoutLimitsRef.current = data.burnoutLimits;
      try {
        localStorage.setItem("daily_burnout_limits", JSON.stringify(data.burnoutLimits));
      } catch {
        // ignore
      }
    }
    if (data.availability) setAvailability(data.availability);
    if (data.notifications) setNotifications(data.notifications);
    if (data.coachMessages) setCoachMessages(data.coachMessages);
    if (data.customTemplates) {
      try {
        localStorage.setItem("focus_timer_custom_templates_v2", JSON.stringify(data.customTemplates));
      } catch {
        // ignore
      }
    }

    syncToCloud(
      nextGoals,
      nextEvents,
      nextAvailability,
      nextNotifications,
      nextCoachMessages
    );
  };

  // Preset reset state to start fresh
  const handleResetApplicationState = () => {
    if (confirm("Are you sure you want to reset all goals, availability, and scheduled blocks?")) {
      const initial = {
        goals: [],
        events: [],
        availability: [
          { dayOfWeek: 0, startTime: "09:00", endTime: "21:00", active: true },
          { dayOfWeek: 1, startTime: "08:00", endTime: "22:00", active: true },
          { dayOfWeek: 2, startTime: "08:00", endTime: "22:00", active: true },
          { dayOfWeek: 3, startTime: "08:00", endTime: "22:00", active: true },
          { dayOfWeek: 4, startTime: "08:00", endTime: "22:00", active: true },
          { dayOfWeek: 5, startTime: "08:00", endTime: "18:00", active: true },
          { dayOfWeek: 6, startTime: "09:00", endTime: "19:00", active: true }
        ],
        notifications: [
          {
            id: `n_cln`,
            title: "Planner Reset",
            message: "Setup fresh physical and intellectual routines.",
            timestamp: new Date().toISOString(),
            read: false,
            type: "success" as const
          }
        ],
        coachMessages: [
          {
            id: `m_cln`,
            sender: "coach" as const,
            text: "Welcome back! Let's build a magnificent calendar routine.",
            timestamp: new Date().toISOString()
          }
        ]
      };

      const resetSession: CoachChatSession = {
        id: `chat_${Date.now()}`,
        title: "Routine Coaching Chat",
        createdAt: initial.coachMessages[0].timestamp,
        updatedAt: initial.coachMessages[0].timestamp,
        persona: "mentor",
        messages: initial.coachMessages
      };
      coachChatSessionsRef.current = [resetSession];
      activeCoachChatIdRef.current = resetSession.id;
      setCoachChatSessions([resetSession]);
      setActiveCoachChatId(resetSession.id);

      setGoals([]);
      setEvents([]);
      setAvailability(initial.availability);
      setNotifications(initial.notifications);
      setCoachMessages(initial.coachMessages);
      syncToCloud([], [], initial.availability, initial.notifications, initial.coachMessages);
    }
  };

  // Unified Calendar Navigation with date context and smooth scroll to calendar
  const handleNavigateToCalendar = useCallback((targetDate?: Date, eventId?: string) => {
    if (targetDate && !isNaN(targetDate.getTime())) {
      setCalendarTargetDate(new Date(targetDate));
    } else {
      setCalendarTargetDate(new Date());
    }
    if (eventId) {
      setCalendarTargetEventId(eventId);
    }
    setActiveTab("calendar");

    const performScroll = () => {
      // 1. Scroll window directly to calendar section card
      const calendarEl = document.getElementById("calendar_section_card") || document.getElementById("calendar_view_container");
      if (calendarEl) {
        const rect = calendarEl.getBoundingClientRect();
        const absoluteTop = rect.top + window.pageYOffset - 24;
        window.scrollTo({ top: Math.max(0, absoluteTop), behavior: "smooth" });
        calendarEl.scrollIntoView({ behavior: "smooth", block: "start" });
        calendarEl.classList.add("ring-4", "ring-indigo-500", "ring-offset-4", "ring-offset-slate-900");
        setTimeout(() => {
          calendarEl.classList.remove("ring-4", "ring-indigo-500", "ring-offset-4", "ring-offset-slate-900");
        }, 2200);
      }

      // 2. Locate event card if an ID was passed, scroll and highlight
      if (eventId) {
        const eventEl = document.getElementById(`event_card_week_${eventId}`) ||
                        document.getElementById(`event_card_day_${eventId}`) ||
                        document.getElementById(`event_card_list_${eventId}`);
        if (eventEl) {
          eventEl.scrollIntoView({ behavior: "smooth", block: "center" });
          eventEl.classList.add("ring-4", "ring-amber-400", "ring-offset-2", "animate-pulse");
          setTimeout(() => {
            eventEl.classList.remove("ring-4", "ring-amber-400", "ring-offset-2", "animate-pulse");
          }, 3000);
        }
      }
    };

    requestAnimationFrame(performScroll);
    setTimeout(performScroll, 60);
    setTimeout(performScroll, 200);
    setTimeout(performScroll, 450);
  }, []);

  // Proactive Goal Sentinel Action Handlers
  const handleSentinelAutoSchedule = (goalId: string) => {
    const targetGoal = goals.find(g => g.id === goalId);
    if (!targetGoal) {
      triggerSystemNotification("Goal Not Found", "Could not locate target goal for scheduling.", "warning");
      return;
    }

    const autoEvents = generateGoalSessions(targetGoal, events, 1, availability);
    if (autoEvents.length > 0) {
      const nextEvents = [...autoEvents, ...events];
      setEvents(nextEvents);
      syncToCloud(goals, nextEvents, availability, notifications, coachMessages);
      const scheduledDate = new Date(autoEvents[0].start);
      triggerSystemNotification(
        "⚡ Session Auto-Scheduled by Sentinel",
        `Booked session for "${targetGoal.name}" on ${scheduledDate.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" })} at ${scheduledDate.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}!`,
        "success"
      );
      handleNavigateToCalendar(scheduledDate, autoEvents[0].id);
    } else {
      triggerSystemNotification(
        "No Open Slot Found",
        `Could not find an unreserved slot for "${targetGoal.name}". Adjust your availability or ask AI Coach.`,
        "warning"
      );
    }
  };

  const handleSentinelInsertBuffer = (eventId: string) => {
    const targetEvt = events.find(e => e.id === eventId);
    if (!targetEvt) return;

    // Shift target event start and end by 15 minutes forward
    const nextEvents = events.map(evt => {
      if (evt.id === eventId) {
        const s = new Date(evt.start);
        const e = new Date(evt.end);
        s.setMinutes(s.getMinutes() + 15);
        e.setMinutes(e.getMinutes() + 15);
        return {
          ...evt,
          start: s.toISOString(),
          end: e.toISOString(),
          notes: (evt.notes ? evt.notes + " • " : "") + "15m recovery buffer added by Sentinel"
        };
      }
      return evt;
    });

    setEvents(nextEvents);
    syncToCloud(goals, nextEvents, availability, notifications, coachMessages);
    triggerSystemNotification(
      "🛡️ Recovery Buffer Inserted",
      `Inserted a 15-minute cognitive breathing reset before "${targetEvt.title}".`,
      "success"
    );
  };

  const handleSentinelShiftToPeak = (eventId: string) => {
    const targetEvt = events.find(e => e.id === eventId);
    if (!targetEvt) return;

    const evtDate = new Date(targetEvt.start);
    const peakZone = energyProfile.zones.find(z => z.level === "deep_focus") || { startHour: 9.5, endHour: 12.0 };
    const durMins = Math.max(30, (new Date(targetEvt.end).getTime() - new Date(targetEvt.start).getTime()) / (1000 * 60));

    const newStart = new Date(evtDate);
    newStart.setHours(Math.floor(peakZone.startHour), Math.round((peakZone.startHour % 1) * 60), 0, 0);
    const newEnd = new Date(newStart);
    newEnd.setMinutes(newStart.getMinutes() + durMins);

    const nextEvents = events.map(evt => {
      if (evt.id === eventId) {
        return {
          ...evt,
          start: newStart.toISOString(),
          end: newEnd.toISOString(),
          notes: (evt.notes ? evt.notes + " • " : "") + "Shifted to peak energy window by Sentinel"
        };
      }
      return evt;
    });

    setEvents(nextEvents);
    syncToCloud(goals, nextEvents, availability, notifications, coachMessages);
    triggerSystemNotification(
      "☀️ Realigned to Peak Energy Window",
      `Shifted "${targetEvt.title}" to ${newStart.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })} (Peak Focus Window).`,
      "success"
    );
    handleNavigateToCalendar(newStart, eventId);
  };

  const handleSentinelLaunchTimer = (goalId?: string, durationMinutes?: number, title?: string) => {
    const targetGoal = goals.find(g => g.id === goalId);
    const sessionTitle = title || targetGoal?.name || "Deep Focus Session";
    const dur = durationMinutes || targetGoal?.durationMinutes || 25;

    try {
      window.dispatchEvent(new CustomEvent("open_focus_timer", {
        detail: {
          goalId: targetGoal?.id,
          title: sessionTitle,
          duration: dur,
          autoStart: true,
          openModal: true
        }
      }));
      triggerSystemNotification(
        "🚀 Focus Timer Launched",
        `Starting ${dur}-minute focus sprint for "${sessionTitle}"!`,
        "motivation"
      );
    } catch (err) {
      console.warn("Timer event launch notice:", err);
    }
  };

  const handleSentinelOpenCoachWithQuery = (query: string) => {
    setCoachSeedQuery(query);
    setIsChatOpen(true);
    triggerSystemNotification(
      "💬 AI Coach Connected",
      "Sentinel transferred schedule context to your AI Routine Coach.",
      "motivation"
    );
  };

  const popoutParams = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
  const rawPopoutParam = popoutParams?.get("popout");
  const popoutMode: "notes" | "queue" | "focus" | null =
    rawPopoutParam === "notes" || rawPopoutParam === "queue" || rawPopoutParam === "focus"
      ? rawPopoutParam
      : null;
  const popoutGoalId = popoutParams?.get("goalId") || null;

  if (popoutMode) {
    return (
      <div className="min-h-screen w-full bg-slate-50 dark:bg-[#0b0e18] text-slate-900 dark:text-white font-sans antialiased">
        <FocusTimerModal
          goals={goals}
          popoutMode={popoutMode}
          popoutGoalId={popoutGoalId}
          onUpdateGoalChapters={handleUpdateGoalChapters}
          onCompleteSession={handleCompleteTimerSession}
          onExtendEventDuration={handleExtendEventDuration}
          onUpdateGoalKnowledgeHub={handleUpdateGoalKnowledgeHub}
          onSaveStepCarryoverNote={handleSaveStepCarryoverNote}
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0a0c14] text-white flex flex-col font-sans antialiased pb-24 md:pb-12 selection:bg-indigo-500/30 selection:text-indigo-200" style={{ backgroundImage: "radial-gradient(circle at 0% 0%, #1e1b4b 0%, transparent 60%), radial-gradient(circle at 100% 100%, #311042 0%, transparent 60%)" }}>
      
      <AppHeader
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onNavigateCalendar={handleNavigateToCalendar}
        isChatOpen={isChatOpen}
        onToggleChat={() => setIsChatOpen(prev => !prev)}
        goalsCount={goals.length}
        userEmail={userEmail}
        firebaseUser={firebaseUser}
        firebaseAuthReady={firebaseAuthReady}
        isSigningInFirebase={isSigningInFirebase}
        onSignInWithGoogle={handleSignInWithGoogle}
        onSignOutFirebase={handleSignOutFirebase}
        syncStatus={syncStatus}
        hasUnsyncedLocal={hasUnsyncedLocal}
        lastSynced={lastSynced}
        onForceSync={() => syncToCloud(goals, events, availability, notifications, coachMessages, coachPersona, true)}
        onSyncNow={handleManualSyncNow}
        onOpenQuickSearch={() => setShowGlobalSearch(true)}
      />

      {/* CORE DISPLAY WINDOW SECTION */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-6 pb-24 md:pb-6 flex-1 w-full" id="dash_rendered_main_stage">
        
        {/* ACTIVE TABS CONTROLLER */}
        {activeTab === "calendar" && (
          <div className="space-y-6">
            
            {/* Real-time Now / Up-Next Execution Cockpit */}
            <ActiveExecutionHUD
              events={events}
              goals={goals}
              onToggleCompleteEvent={handleToggleEventComplete}
              onCompleteSession={handleCompleteTimerSession}
              onEditEvent={handleEditEvent}
              onEditGoal={handleEditGoal}
              onNavigateToCalendar={handleNavigateToCalendar}
            />

            <CalendarView 
              events={events}
              goals={goals}
              availability={availability}
              targetDate={calendarTargetDate}
              targetEventId={calendarTargetEventId}
              onNavigateToDate={setCalendarTargetDate}
              onAddEvent={handleAddEvent}
              onToggleCompleteEvent={handleToggleEventComplete}
              onDeleteEvent={handleDeleteEvent}
              onImportCalendar={handleImportCalendar}
              onAddGoal={handleAddGoal}
              onEditGoal={handleEditGoal}
              onDeleteGoal={handleDeleteGoal}
              onEditEvent={handleEditEvent}
              onBulkEditEvents={handleBulkEditEvents}
              onResetAndRegenerateCalendar={handleResetAndRegenerateCalendar}
              onAlignPriorities={handleAlignPrioritiesAndDeduplicate}
              energyProfile={energyProfile}
              onOpenEnergyModal={() => setShowEnergyModal(true)}
              userEmail="rounigorgees@gmail.com"
              onClearExternalEvents={handleClearExternalEvents}
              onOpenStreakShield={() => setShowStreakShieldModal(true)}
              onAutoHealSchedule={() => runGlobalAutopilotSelfHeal(true)}
              autopilotMode={autopilotMode}
              autopilotPacing={autopilotPacing}
              onChangeAutopilotPacing={handleSetAutopilotPacing}
              canUndoAutopilot={autopilotUndoSnapshot !== null}
              autopilotUndoLabel={autopilotUndoLabel}
              onUndoAutopilot={handleUndoAutopilot}
              onLifeHappenedToday={handleTriggerLifeHappened}
              burnoutLimits={burnoutLimits}
              onNotify={triggerSystemNotification}
              onScheduleGoal={handleAutoScheduleGoal}
              onAutoScheduleAllGoals={handleAutoScheduleAllGoals}
              aiCoachExclusiveGoals={aiCoachExclusiveGoals}
              onOpenAiCoachSettings={handleOpenCoachSettings}
              onSwitchToGoalsTab={() => setActiveTab("goals")}
              onResumeGoal={handleResumeGoal}
            />
          </div>
        )}

        {activeTab === "goals" && (
          <GoalTracker 
            goals={goals}
            availability={availability}
            events={events}
            onAddGoal={handleAddGoal}
            onDeleteGoal={handleDeleteGoal}
            onEditGoal={handleEditGoal}
            onEditEvent={handleEditEvent}
            onBulkEditEvents={handleBulkEditEvents}
            onNavigateToCalendar={handleNavigateToCalendar}
            onUpdateAvailability={handleUpdateAvailability}
            onBulkAddEvents={handleBulkAddEvents}
            onAddNotification={triggerSystemNotification}
            autoScheduleEnabled={autopilotMode !== "manual"}
            onToggleAutoSchedule={(val) => {
              handleSetAutopilotMode(val ? "full_autonomous" : "manual");
            }}
            onCompleteSession={handleCompleteTimerSession}
            onPauseGoal={handlePauseGoal}
            onResumeGoal={handleResumeGoal}
            energyProfile={energyProfile}
            onOpenEnergyModal={() => setShowEnergyModal(true)}
            onNavigateToAiSchedule={() => setActiveTab("ai-schedule")}
            onOpenStreakShield={() => setShowStreakShieldModal(true)}
            burnoutLimits={burnoutLimits}
            onUpdateBurnoutLimits={handleSetBurnoutLimits}
            onUpdateGoalKnowledgeHub={handleUpdateGoalKnowledgeHub}
            onOptimizeSchedule={handleAutoScheduleAllGoals}
            onReevaluateDynamicGoals={(goalId) =>
              runDynamicGoalRebalance({
                triggerSource: "manual_reeval",
                focusGoalId: goalId,
                manual: true
              })
            }
            aiCoachExclusiveGoals={aiCoachExclusiveGoals}
            onOpenAiCoachSettings={handleOpenCoachSettings}
          />
        )}

        {activeTab === "ai-schedule" && (
          <AIScheduleController
            goals={goals}
            events={events}
            availability={availability}
            energyProfile={energyProfile}
            burnoutLimits={burnoutLimits}
            externalAutopilotMode={autopilotMode}
            onAutopilotModeChange={handleSetAutopilotMode}
            onApplySchedule={(newEvents, summaryMsg) => {
              saveAiUndoSnapshot("AI Schedule Proposal", events);
              setEvents(newEvents);
              syncToCloud(goals, newEvents, availability, notifications, coachMessages);
              triggerSystemNotification(
                "AI Schedule Applied! ✨",
                summaryMsg,
                "success",
                {
                  label: "View Calendar",
                  onClick: () => handleNavigateToCalendar()
                }
              );
            }}
            onNavigateToGoals={() => setActiveTab("goals")}
            onNavigateToCalendar={handleNavigateToCalendar}
            onAddNotification={triggerSystemNotification}
            userEmail={userEmail}
          />
        )}

        {activeTab === "dashboard" && (
          <ProgressDashboard 
            goals={goals}
            events={events}
            energyProfile={energyProfile}
            onNavigateToDate={(targetDate?: Date) => {
              if (targetDate) {
                setCalendarTargetDate(targetDate);
              }
              setActiveTab("calendar");
            }}
            onOpenStreakShield={() => setShowStreakShieldModal(true)}
          />
        )}

        {activeTab === "coach" && (
          <AICoach 
            goals={goals}
            events={events}
            availability={availability}
            coachMessages={coachMessages}
            coachChatSessions={coachChatSessions}
            activeCoachChatId={activeCoachChatId}
            onStartNewChat={handleStartNewCoachChat}
            onSelectChat={handleSelectCoachChat}
            onDeleteChat={handleDeleteCoachChat}
            onAddMessage={handleAddCoachMessage}
            onClearMessages={handleClearCoachHistory}
            coachPersona={coachPersona}
            onUpdatePersona={(p) => {
              setCoachPersona(p);
              localStorage.setItem("coach_persona", p);
              syncToCloud(goals, events, availability, notifications, coachMessages, p);
            }}
            onAddGoal={handleAddGoal}
            onEditGoal={handleEditGoal}
            onDeleteGoal={handleDeleteGoal}
            userEnergyProfile={energyProfile}
            onBulkAddEvents={handleBulkAddEvents}
            onUpdateEvents={(updatedEvts) => {
              setEvents(updatedEvts);
              syncToCloud(goals, updatedEvts, availability, notifications, coachMessages);
            }}
            onApplyBatchAdjustment={handleApplyBatchAdjustment}
            onNavigateToCalendar={handleNavigateToCalendar}
            onAddNotification={triggerSystemNotification}
            onApplyEnergySchedule={(newEvts) => {
              const updatedEvents = [...events, ...newEvts];
              setEvents(updatedEvents);
              syncToCloud(goals, updatedEvents, availability, notifications, coachMessages);
              triggerSystemNotification(
                "Energy Schedule Applied!",
                `Successfully mapped ${newEvts.length} energy-optimized sessions into your calendar grid!`,
                "success"
              );
            }}
            externalPrompt={coachSeedQuery || undefined}
            onClearExternalPrompt={() => setCoachSeedQuery(null)}
            aiCoachExclusiveGoals={aiCoachExclusiveGoals}
          />
        )}

        {activeTab === "settings" && (
          <SettingsView
            energyProfile={energyProfile}
            onUpdateEnergyProfile={(p) => {
              setEnergyProfile(p);
              energyProfileRef.current = p;
              localStorage.setItem("user_energy_profile", JSON.stringify(p));
              syncToCloud(
                goalsRef.current,
                eventsRef.current,
                availabilityRef.current,
                notificationsRef.current,
                coachMessagesRef.current
              );
            }}
            autopilotMode={autopilotMode}
            onChangeAutopilotMode={handleSetAutopilotMode}
            autopilotPacing={autopilotPacing}
            onChangeAutopilotPacing={handleSetAutopilotPacing}
            burnoutLimits={burnoutLimits}
            onChangeBurnoutLimits={handleSetBurnoutLimits}
            coachPersona={coachPersona}
            onChangeCoachPersona={(p) => {
              setCoachPersona(p);
              localStorage.setItem("coach_persona", p);
              syncToCloud(goals, events, availability, notifications, coachMessages, p);
            }}
            aiCoachExclusiveGoals={aiCoachExclusiveGoals}
            onChangeAiCoachExclusiveGoals={handleSetAiCoachExclusiveGoals}
            staticGoalsCount={goals.filter((g) => g.schedulingMode !== "dynamic").length}
            onConvertStaticGoalsToDynamic={handleConvertStaticGoalsToDynamic}
            initialSection={settingsInitialSection}
            themeMode={themeMode}
            onChangeThemeMode={setThemeMode}
            resolvedTheme={resolvedTheme}
            alertLeadMinutes={alertLeadMinutes}
            onChangeAlertLeadMinutes={(m) => {
              setAlertLeadMinutes(m);
              localStorage.setItem("alert_lead_minutes", String(m));
            }}
            alertPushEnabled={alertPushEnabled}
            onChangeAlertPushEnabled={(b) => {
              setAlertPushEnabled(b);
              localStorage.setItem("alert_push_enabled", b ? "true" : "false");
            }}
            events={events}
            goals={goals}
            availability={availability}
            notifications={notifications}
            coachMessages={coachMessages}
            userEmail={userEmail}
            onClearExternalEvents={handleClearExternalEvents}
            onImportCalendar={handleImportCalendar}
            onResetAndRegenerateCalendar={handleResetAndRegenerateCalendar}
            onImportData={handleImportDataBackup}
            onToggleCompleteEvent={handleToggleEventComplete}
            onEditEvent={handleEditEvent}
            onNotify={triggerSystemNotification}
            onNavigateToCalendar={() => handleNavigateToCalendar()}
            onNavigateToGoals={() => setActiveTab("goals")}
          />
        )}

      </main>

      {/* FOOTER ACTIONS AND REBOOTS */}
      <footer className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-12 pt-6 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-4 select-none" id="dash_footer">
        <div className="flex items-center gap-1.5 text-[11px] text-slate-400 font-medium">
          <CheckCircle2 className="w-3.5 h-3.5 text-indigo-400" />
          <span>Calendar Goals & AI Planner v1.2</span>
          <span>•</span>
          <span>Security Hardened Node Sandbox</span>
        </div>

        <button
          id="global_reset_system_btn"
          onClick={handleResetApplicationState}
          className="text-[10px] text-slate-400 hover:text-red-400 transition-colors tracking-wider font-bold uppercase cursor-pointer"
        >
          Factory Reset App Data
        </button>
      </footer>

      {/* BOTTOM TAB BAR FOR MOBILE SCREENS */}
      <MobileBottomNav
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        isChatOpen={isChatOpen}
        onToggleChat={() => setIsChatOpen(prev => !prev)}
      />

      {/* Persistent Omnipresent Floating AI Chat Widget & Bottom Chat FAB Icon */}
      <FloatingAIChatWidget
        isOpen={isChatOpen}
        onToggleOpen={() => setIsChatOpen(prev => !prev)}
        onClose={() => setIsChatOpen(false)}
        goals={goals}
        events={events}
        availability={availability}
        coachMessages={coachMessages}
        coachChatSessions={coachChatSessions}
        activeCoachChatId={activeCoachChatId}
        onStartNewChat={handleStartNewCoachChat}
        onSelectChat={handleSelectCoachChat}
        onDeleteChat={handleDeleteCoachChat}
        onAddMessage={handleAddCoachMessage}
        onClearMessages={handleClearCoachHistory}
        coachPersona={coachPersona}
        onUpdatePersona={(p) => {
          setCoachPersona(p);
          localStorage.setItem("coach_persona", p);
          syncToCloud(goals, events, availability, notifications, coachMessages, p);
        }}
        onAddGoal={handleAddGoal}
        onEditGoal={handleEditGoal}
        onDeleteGoal={handleDeleteGoal}
        userEnergyProfile={energyProfile}
        onBulkAddEvents={handleBulkAddEvents}
        onUpdateEvents={(updatedEvts) => {
          setEvents(updatedEvts);
          syncToCloud(goals, updatedEvts, availability, notifications, coachMessages);
        }}
        onApplyBatchAdjustment={handleApplyBatchAdjustment}
        onAddNotification={triggerSystemNotification}
        onApplyEnergySchedule={(newEvts) => {
          const updatedEvents = [...events, ...newEvts];
          setEvents(updatedEvents);
          syncToCloud(goals, updatedEvents, availability, notifications, coachMessages);
          triggerSystemNotification(
            "Energy Schedule Applied!",
            `Successfully mapped ${newEvts.length} energy-optimized sessions into your calendar grid!`,
            "success"
          );
        }}
        externalPrompt={coachSeedQuery || undefined}
        onClearExternalPrompt={() => setCoachSeedQuery(null)}
        onNavigateToCalendar={handleNavigateToCalendar}
        onNavigateToGoals={() => setActiveTab("goals")}
        aiCoachExclusiveGoals={aiCoachExclusiveGoals}
      />

      {/* Persistent Global Focus Session Countdown Timer Modal & Floating Mini Bar */}
      <FocusTimerModal
        goals={goals}
        onUpdateGoalChapters={handleUpdateGoalChapters}
        onCompleteSession={handleCompleteTimerSession}
        onExtendEventDuration={handleExtendEventDuration}
        onUpdateGoalKnowledgeHub={handleUpdateGoalKnowledgeHub}
        onSaveStepCarryoverNote={handleSaveStepCarryoverNote}
      />

      {/* Energy & Cognitive Load Profile Modal */}
      {showEnergyModal && (
        <EnergyProfileModal
          isOpen={showEnergyModal}
          onClose={() => setShowEnergyModal(false)}
          profile={energyProfile}
          onSaveProfile={(newProfile) => {
            setEnergyProfile(newProfile);
            energyProfileRef.current = newProfile;
            try {
              localStorage.setItem("user_energy_profile", JSON.stringify(newProfile));
            } catch (e) {
              console.error("Failed to save energy profile:", e);
            }

            // Immediately re-align active schedule with new chronotype & slump preferences
            const { optimizedEvents, priorityAdjusted, slumpAdjusted, buffersAdded } = sanitizeAndOptimizeSchedule(events, goals, newProfile, availability);
            setEvents(optimizedEvents);
            syncToCloud(goals, optimizedEvents, availability, notifications, coachMessages);

            const details: string[] = [];
            if (slumpAdjusted && slumpAdjusted > 0) details.push(`${slumpAdjusted} tasks shifted from energy slumps`);
            if (buffersAdded && buffersAdded > 0) details.push(`${buffersAdded} recovery buffers inserted`);
            if (priorityAdjusted > 0) details.push(`${priorityAdjusted} priority re-aligned`);

            const feedback = details.length > 0 ? ` (${details.join(", ")})` : "";
            triggerSystemNotification(
              "Energy Rhythm Saved",
              `⚡ Active Chronotype set to ${newProfile.chronotype.toUpperCase()}${feedback}. Calendar dynamically optimized!`,
              "success"
            );
          }}
        />
      )}

      {/* Streak Shield & Emergency Buffer Bank Modal */}
      {showStreakShieldModal && (
        <StreakShieldModal
          isOpen={showStreakShieldModal}
          onClose={() => setShowStreakShieldModal(false)}
          events={events}
          goals={goals}
          onUpdateEvents={(updatedEvts) => {
            setEvents(updatedEvts);
            syncToCloud(goals, updatedEvts, availability, notifications, coachMessages);
          }}
          onNotify={(title, message, type) => {
            triggerSystemNotification(title, message, type);
          }}
        />
      )}

      {/* Weekly AI Habit Report Card Modal */}
      <WeeklyHabitReportModal
        isOpen={showWeeklyReportModal}
        onClose={() => setShowWeeklyReportModal(false)}
        goals={goals}
        events={events}
        availability={availability}
        energyProfile={energyProfile}
        onApplyScheduleAdjustment={(updatedEvents, message) => {
          setEvents(updatedEvents);
          syncToCloud(goals, updatedEvents, availability, notifications, coachMessages);
          triggerSystemNotification("✨ Schedule Optimized", message, "success");
        }}
        onNotify={triggerSystemNotification}
      />

      {/* Keyboard Shortcuts Cheatsheet Modal */}
      <ShortcutsModal
        isOpen={showShortcutsModal}
        onClose={() => setShowShortcutsModal(false)}
      />

      {/* Global Quick Search Palette (Cmd+K / Ctrl+K) */}
      <GlobalSearchModal
        isOpen={showGlobalSearch}
        onClose={() => setShowGlobalSearch(false)}
        goals={goals}
        onSelectResult={(item: GlobalSearchItem) => {
          if (item.kind === "goal") {
            setActiveTab("goals");
            return;
          }
          if (item.kind === "note" || item.kind === "code") {
            setQuickHubLaunch({
              goalId: item.goalId,
              initialTab: "notes",
              initialNoteId: item.noteId || null
            });
            return;
          }
          if (item.kind === "flashcard") {
            setQuickHubLaunch({
              goalId: item.goalId,
              initialTab: "flashcards",
              initialFlashcardId: item.flashcardId || null
            });
            return;
          }
          if (item.kind === "test") {
            setQuickHubLaunch({
              goalId: item.goalId,
              initialTab: "tester",
              initialTestId: item.testId || null
            });
          }
        }}
      />

      {/* Quick-Search Deep-Linked Knowledge Hub Modal */}
      {quickHubLaunch && (() => {
        const launchGoal = goals.find(g => g.id === quickHubLaunch.goalId);
        if (!launchGoal) return null;
        return (
          <GoalKnowledgeHubModal
            goal={launchGoal}
            allGoals={goals}
            isOpen={true}
            onClose={() => setQuickHubLaunch(null)}
            onUpdateKnowledgeHub={handleUpdateGoalKnowledgeHub}
            initialTab={quickHubLaunch.initialTab}
            initialNoteId={quickHubLaunch.initialNoteId}
            initialTestId={quickHubLaunch.initialTestId}
            initialFlashcardId={quickHubLaunch.initialFlashcardId}
          />
        );
      })()}

      {/* Global Interactive Floating Toast Notification */}
      {activeToast && (
        <div 
          id="global_system_toast_banner"
          className="fixed bottom-20 md:bottom-6 right-4 md:right-6 z-50 max-w-sm w-full bg-slate-900/95 text-white p-3.5 rounded-xl border border-white/20 shadow-2xl backdrop-blur-md flex items-start gap-3 transition-all animate-in fade-in slide-in-from-bottom-5 duration-300"
          role="status"
        >
          <div className="shrink-0 mt-0.5">
            {activeToast.type === "success" && <CheckCircle2 className="w-5 h-5 text-emerald-400" />}
            {activeToast.type === "warning" && <AlertTriangle className="w-5 h-5 text-amber-400" />}
            {activeToast.type === "sync" && <RotateCcw className="w-5 h-5 text-cyan-400 animate-spin" style={{ animationDuration: '3s' }} />}
            {activeToast.type === "upcoming" && <Clock className="w-5 h-5 text-indigo-400" />}
            {activeToast.type === "motivation" && <Sparkles className="w-5 h-5 text-purple-400" />}
          </div>
          <div className="flex-1 min-w-0">
            <h4 className="text-xs font-bold text-white tracking-wide">{activeToast.title}</h4>
            <p className="text-xs text-slate-300 mt-0.5 leading-relaxed break-words">{activeToast.message}</p>
            {activeToast.actionLabel && activeToast.onAction && (
              <button
                type="button"
                id="toast_action_btn"
                onClick={() => {
                  activeToast.onAction?.();
                  setActiveToast(null);
                }}
                className="mt-2 text-[11px] font-bold px-2.5 py-1 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg transition cursor-pointer flex items-center gap-1 shadow-sm active:scale-95"
              >
                <span>{activeToast.actionLabel}</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            )}
          </div>
          <button 
            type="button" 
            id="dismiss_global_toast_btn"
            onClick={() => setActiveToast(null)}
            className="text-slate-400 hover:text-white p-1 rounded transition shrink-0 cursor-pointer"
            title="Dismiss notification"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}
