import React, { useState, useEffect } from "react";
import { 
  Settings as SettingsIcon, 
  Brain, 
  Zap, 
  Bot, 
  Calendar, 
  Bell, 
  Sun, 
  Moon, 
  Monitor, 
  Database, 
  Shield, 
  Check, 
  ChevronRight, 
  RotateCcw, 
  Download, 
  Upload, 
  Trash2, 
  Sparkles, 
  Clock, 
  Activity, 
  Sliders, 
  Flame, 
  Info,
  CheckCircle2,
  ExternalLink,
  Laptop,
  Trophy,
  BookOpen,
  FileText,
  Lock,
  Unlock,
  Keyboard
} from "lucide-react";
import { 
  Goal, 
  CalendarEvent, 
  AvailabilityWindow, 
  AutopilotMode, 
  AutopilotPacing, 
  DailyBurnoutLimits,
  AppNotification,
  CoachMessage
} from "../types";
import { 
  UserEnergyProfile, 
  DEFAULT_CHRONOTYPE_PROFILES, 
  Chronotype, 
  DEFAULT_USER_ENERGY_PROFILE 
} from "../lib/energyProfile";
import { generateIcsCalendar, downloadIcsFile } from "../lib/icalParser";
import { googleSignIn, disconnectGoogleCalendar, getCachedAccessToken, setCachedAccessToken } from "../lib/googleAuth";
import {
  fetchExistingGoogleCalendarEvents,
  upsertGoogleCalendarEvent,
  filterOutOnHoldEvents,
  removePausedGoogleCalendarEvents,
  detectCompletionsFromGoogleCalendar
} from "../lib/calendarExportFormat";
import CalendarSyncModal from "./CalendarSyncModal";
import BackupRestoreCard, { FullWorkspaceBackup } from "./BackupRestoreCard";
import ShortcutsReferencePanel from "./ShortcutsReferencePanel";

export interface SettingsViewProps {
  energyProfile: UserEnergyProfile;
  onUpdateEnergyProfile: (profile: UserEnergyProfile) => void;
  autopilotMode: AutopilotMode;
  onChangeAutopilotMode: (mode: AutopilotMode) => void;
  autopilotPacing: AutopilotPacing;
  onChangeAutopilotPacing: (pacing: AutopilotPacing) => void;
  burnoutLimits: DailyBurnoutLimits;
  onChangeBurnoutLimits: (limits: DailyBurnoutLimits) => void;
  coachPersona: "mentor" | "drill" | "data";
  onChangeCoachPersona: (persona: "mentor" | "drill" | "data") => void;
  aiCoachExclusiveGoals: boolean;
  onChangeAiCoachExclusiveGoals: (enabled: boolean) => void;
  staticGoalsCount?: number;
  onConvertStaticGoalsToDynamic?: () => void;
  initialSection?: SettingsSection;
  themeMode: "auto" | "dark" | "light";
  onChangeThemeMode: (theme: "auto" | "dark" | "light") => void;
  resolvedTheme: "dark" | "light";
  alertLeadMinutes: number;
  onChangeAlertLeadMinutes: (mins: number) => void;
  alertPushEnabled: boolean;
  onChangeAlertPushEnabled: (enabled: boolean) => void;
  events: CalendarEvent[];
  goals: Goal[];
  availability: AvailabilityWindow[];
  notifications?: AppNotification[];
  coachMessages?: CoachMessage[];
  userEmail: string;
  onClearExternalEvents?: () => void;
  onImportCalendar?: (name: string, dataString: string, realEvents?: CalendarEvent[]) => void;
  onResetAndRegenerateCalendar?: (options?: { clearMode?: "uncompleted_goals" | "all_events"; keepExternal?: boolean }) => void;
  onImportData?: (data: FullWorkspaceBackup) => void;
  onToggleCompleteEvent?: (id: string) => void;
  onEditEvent?: (id: string, updatedFields: Partial<Omit<CalendarEvent, "id">>) => void;
  onNotify?: (title: string, message: string, type: any) => void;
  onNavigateToCalendar?: () => void;
  onNavigateToGoals?: () => void;
}

type SettingsSection = 
  | "energy" 
  | "autopilot" 
  | "coach" 
  | "calendar" 
  | "notifications" 
  | "appearance" 
  | "shortcuts"
  | "data";

export default function SettingsView({
  energyProfile,
  onUpdateEnergyProfile,
  autopilotMode,
  onChangeAutopilotMode,
  autopilotPacing,
  onChangeAutopilotPacing,
  burnoutLimits,
  onChangeBurnoutLimits,
  coachPersona,
  onChangeCoachPersona,
  aiCoachExclusiveGoals,
  onChangeAiCoachExclusiveGoals,
  staticGoalsCount = 0,
  onConvertStaticGoalsToDynamic,
  initialSection,
  themeMode,
  onChangeThemeMode,
  resolvedTheme,
  alertLeadMinutes,
  onChangeAlertLeadMinutes,
  alertPushEnabled,
  onChangeAlertPushEnabled,
  events,
  goals,
  availability,
  notifications = [],
  coachMessages = [],
  userEmail,
  onClearExternalEvents,
  onImportCalendar,
  onResetAndRegenerateCalendar,
  onImportData,
  onToggleCompleteEvent,
  onEditEvent,
  onNotify,
  onNavigateToCalendar,
  onNavigateToGoals
}: SettingsViewProps) {
  const [activeSection, setActiveSection] = useState<SettingsSection>(initialSection || "energy");
  const [showSyncModal, setShowSyncModal] = useState<boolean>(false);

  useEffect(() => {
    if (initialSection) {
      setActiveSection(initialSection);
    }
  }, [initialSection]);

  // Local settings state with instant localStorage backup
  const [soundAlerts, setSoundAlerts] = useState<boolean>(() => {
    return localStorage.getItem("sound_alerts_enabled") !== "false";
  });

  const [sundayRecapEnabled, setSundayRecapEnabled] = useState<boolean>(() => {
    return localStorage.getItem("weekly_report_auto_display") !== "false" && localStorage.getItem("sunday_recap_prompt_enabled") !== "false";
  });

  const [weeklyReportDay, setWeeklyReportDay] = useState<number>(() => {
    const val = localStorage.getItem("weekly_report_day");
    return val !== null ? Number(val) : 0; // 0 = Sunday
  });

  const [weeklyReportTimeMode, setWeeklyReportTimeMode] = useState<"anytime" | "evening" | "custom">(() => {
    return (localStorage.getItem("weekly_report_time_mode") as any) || "anytime";
  });

  const [weeklyReportCustomTime, setWeeklyReportCustomTime] = useState<string>(() => {
    return localStorage.getItem("weekly_report_custom_time") || "18:00";
  });

  const [lastSeenReportDate, setLastSeenReportDate] = useState<string | null>(() => {
    return localStorage.getItem("last_weekly_report_seen_date") || localStorage.getItem("last_sunday_report_seen") || null;
  });

  const [sentinelFrequency, setSentinelFrequency] = useState<"instant" | "hourly" | "quiet">(() => {
    return (localStorage.getItem("sentinel_alert_frequency") as "instant" | "hourly" | "quiet") || "instant";
  });

  const [focusTimerDuration, setFocusTimerDuration] = useState<number>(() => {
    const val = localStorage.getItem("default_focus_duration");
    return val ? Number(val) : 50;
  });

  const [autoGcalExport, setAutoGcalExport] = useState<boolean>(() => {
    return localStorage.getItem("auto_gcal_export") === "true";
  });

  // Google Calendar Direct API state (in-memory token via googleAuth helper)
  const [googleAccessToken, setGoogleAccessToken] = useState<string>(() => getCachedAccessToken() || "");
  const [googleEmail, setGoogleEmail] = useState<string>(() => localStorage.getItem("gcal_email") || "");
  const [googleAuthError, setGoogleAuthError] = useState<string>("");
  const [exportingGcalAll, setExportingGcalAll] = useState<boolean>(false);
  const [pendingBulkExport, setPendingBulkExport] = useState<CalendarEvent[] | null>(null);

  const [isResetConfirmOpen, setIsResetConfirmOpen] = useState(false);
  const [resetKeepExternal, setResetKeepExternal] = useState(true);

  useEffect(() => {
    const handleTokenChanged = (e: Event) => {
      const nextToken = (e as CustomEvent<{ token: string | null }>).detail?.token || "";
      setGoogleAccessToken(nextToken);
    };
    window.addEventListener("gcal_token_changed", handleTokenChanged);
    return () => window.removeEventListener("gcal_token_changed", handleTokenChanged);
  }, []);

  const handleConnectGoogleOAuth = async () => {
    setGoogleAuthError("");
    try {
      const result = await googleSignIn(googleEmail || userEmail);
      if (result?.accessToken) {
        setGoogleAccessToken(result.accessToken);
        setCachedAccessToken(result.accessToken);
        if (result.user.email) {
          setGoogleEmail(result.user.email);
          localStorage.setItem("gcal_email", result.user.email);
        }
        onNotify?.("Google Calendar Connected", `Signed in as ${result.user.email || "Google User"}.`, "success");
      }
    } catch (err: any) {
      if (err?.code === "auth/popup-blocked") {
        const msg = "Browser blocked the Google sign-in popup. Please allow pop-ups for this site and try again.";
        setGoogleAuthError(msg);
        onNotify?.("Popup Blocked", msg, "warning");
      } else if (err?.code !== "auth/popup-closed-by-user") {
        const msg = err?.message || "Failed to sign in with Google Calendar.";
        setGoogleAuthError(msg);
        onNotify?.("Google Sign-In Error", msg, "error");
      }
    }
  };

  const handleDisconnectGoogleOAuth = async () => {
    disconnectGoogleCalendar();
    setGoogleAccessToken("");
    setGoogleAuthError("");
    onNotify?.("Google Calendar Disconnected", "Google Calendar disconnected. You remain signed in to the app.", "info");
  };

  const handleRequestBulkExportGoogle = () => {
    if (!googleAccessToken) return;
    const { activeEvents, pausedEvents } = filterOutOnHoldEvents(events, goals);
    const activeGoalEvents = activeEvents.filter(e => e.type !== "external");
    if (activeGoalEvents.length === 0 && pausedEvents.length === 0) {
      onNotify?.("Nothing to Sync", "No scheduled active goal sessions found to sync.", "info");
      return;
    }
    setPendingBulkExport(activeGoalEvents);
  };

  const handleConfirmBulkExportGoogle = async () => {
    const toExport = pendingBulkExport;
    setPendingBulkExport(null);
    if (!toExport || !googleAccessToken) return;

    setExportingGcalAll(true);
    setGoogleAuthError("");
    let createdCount = 0;
    let updatedCount = 0;
    let markedDoneCount = 0;
    let removedPausedCount = 0;
    let failCount = 0;

    const { activeEvents, pausedEvents } = filterOutOnHoldEvents(events, goals);
    const activeGoalEvents = activeEvents.filter(e => e.type !== "external");

    let existingGoogleEvents: any[] = [];
    try {
      const fetched = await fetchExistingGoogleCalendarEvents(googleAccessToken, [...activeGoalEvents, ...pausedEvents]);
      if (fetched.unauthorized) {
        await handleDisconnectGoogleOAuth();
        setExportingGcalAll(false);
        setGoogleAuthError("Your Google Calendar session expired. Please sign in again.");
        return;
      }
      existingGoogleEvents = fetched.items;
    } catch {
      // Proceed even if lookup fails transiently
    }

    // 1. Pull DONE markers and checked [x] steps directly from Google Calendar before pushing
    const pulled = detectCompletionsFromGoogleCalendar(existingGoogleEvents, activeGoalEvents, goals);
    const newlyCompletedSet = new Set<string>(pulled.completedEventIds);
    const updatedSubStepsMap = new Map(
      pulled.updatedSubStepsEvents.map((u) => [u.event.id, u.nextSubSteps])
    );

    if (pulled.completedEventIds.length > 0 && onToggleCompleteEvent) {
      for (const doneId of pulled.completedEventIds) {
        onToggleCompleteEvent(doneId);
        markedDoneCount++;
      }
    }
    if (pulled.updatedSubStepsEvents.length > 0 && onEditEvent) {
      for (const u of pulled.updatedSubStepsEvents) {
        onEditEvent(u.event.id, { subSteps: u.nextSubSteps as any });
      }
    }

    // 2. Remove stale incomplete events belonging to on-hold/paused goals (e.g. Job Search)
    if (pausedEvents.length > 0 && existingGoogleEvents.length > 0) {
      const removed = await removePausedGoogleCalendarEvents(
        googleAccessToken,
        existingGoogleEvents,
        pausedEvents,
        goals
      );
      if (removed.unauthorized) {
        await handleDisconnectGoogleOAuth();
        setExportingGcalAll(false);
        setGoogleAuthError("Your Google Calendar session expired. Please sign in again.");
        return;
      }
      removedPausedCount = removed.removedCount;
    }

    // 3. Upsert active goal events (preserving any session just marked DONE from Google Calendar)
    for (const evt of activeGoalEvents) {
      try {
        const tiedGoal = goals.find(g => g.id === evt.goalId);
        const effectiveEvt = {
          ...evt,
          completed: evt.completed || newlyCompletedSet.has(evt.id),
          subSteps: (updatedSubStepsMap.get(evt.id) as any) || evt.subSteps
        };
        const result = await upsertGoogleCalendarEvent(
          googleAccessToken,
          existingGoogleEvents,
          effectiveEvt,
          tiedGoal
        );
        if (result.ok) {
          if (result.mode === "updated") {
            updatedCount++;
          } else {
            createdCount++;
          }
        } else if (result.status === 401) {
          await handleDisconnectGoogleOAuth();
          setGoogleAuthError("Your Google Calendar session expired. Please sign in again.");
          failCount += activeGoalEvents.length - (createdCount + updatedCount);
          break;
        } else {
          failCount++;
        }
      } catch {
        failCount++;
      }
    }

    setExportingGcalAll(false);
    const totalSynced = createdCount + updatedCount;
    const parts: string[] = [];
    if (updatedCount > 0) parts.push(`${updatedCount} updated`);
    if (createdCount > 0) parts.push(`${createdCount} added`);
    if (markedDoneCount > 0) parts.push(`${markedDoneCount} marked done`);
    if (removedPausedCount > 0) parts.push(`${removedPausedCount} on-hold removed`);
    const summaryDetail = parts.length > 0 ? parts.join(", ") : "up to date";
    if (failCount > 0) {
      onNotify?.("Sync Completed with Errors", `Synced ${totalSynced} active session(s) (${summaryDetail}); ${failCount} failed.`, "warning");
    } else {
      onNotify?.("Google Calendar Synced", `Done! ${summaryDetail}.`, "success");
    }
  };

  // Sync settings helpers
  const handleToggleSound = (enabled: boolean) => {
    setSoundAlerts(enabled);
    const val = enabled ? "true" : "false";
    localStorage.setItem("sound_alerts_enabled", val);
    localStorage.setItem("focus_timer_sound_enabled_v2", val);
    try {
      window.dispatchEvent(new CustomEvent("focus_sound_pref_changed", { detail: { enabled } }));
    } catch {}
    onNotify?.("Sound Preferences", `Audio chime ${enabled ? "enabled" : "muted"}.`, "success");
  };

  const handleToggleSundayRecap = (enabled: boolean) => {
    setSundayRecapEnabled(enabled);
    localStorage.setItem("weekly_report_auto_display", enabled ? "true" : "false");
    localStorage.setItem("sunday_recap_prompt_enabled", enabled ? "true" : "false");
    onNotify?.("Weekly Report Card", `Weekly habit report auto-display ${enabled ? "enabled" : "disabled"}.`, "success");
  };

  const handleSetWeeklyReportDay = (day: number) => {
    setWeeklyReportDay(day);
    localStorage.setItem("weekly_report_day", String(day));
    const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
    onNotify?.("Weekly Report Schedule", `Automatic habit review scheduled for ${dayNames[day]}.`, "success");
  };

  const handleSetWeeklyReportTimeMode = (mode: "anytime" | "evening" | "custom") => {
    setWeeklyReportTimeMode(mode);
    localStorage.setItem("weekly_report_time_mode", mode);
    const label = mode === "anytime" ? "Anytime on launch" : mode === "evening" ? "Evening (After 6:00 PM)" : "Custom time";
    onNotify?.("Delivery Timing", `Habit report timing set to: ${label}.`, "success");
  };

  const handleSetWeeklyReportCustomTime = (time: string) => {
    setWeeklyReportCustomTime(time);
    localStorage.setItem("weekly_report_custom_time", time);
  };

  const handleResetReportSeenStatus = () => {
    localStorage.removeItem("last_weekly_report_seen_date");
    localStorage.removeItem("last_sunday_report_seen");
    setLastSeenReportDate(null);
    onNotify?.("Report Status Reset", "Weekly Report delivery status reset! It will pop up next time you open the app on your selected schedule.", "success");
  };

  const handlePreviewReportCard = () => {
    window.dispatchEvent(new CustomEvent("open_weekly_habit_report"));
  };

  const handleSetSentinelFrequency = (freq: "instant" | "hourly" | "quiet") => {
    setSentinelFrequency(freq);
    localStorage.setItem("sentinel_alert_frequency", freq);
    onNotify?.("Goal Sentinel Mode", `Proactive sentinel alerts set to ${freq}.`, "success");
  };

  const handleSetFocusTimerDuration = (mins: number) => {
    setFocusTimerDuration(mins);
    localStorage.setItem("default_focus_duration", String(mins));
    onNotify?.("Timer Interval", `Default focus session duration set to ${mins} minutes.`, "success");
  };

  const handleToggleAutoGcal = (enabled: boolean) => {
    setAutoGcalExport(enabled);
    localStorage.setItem("auto_gcal_export", enabled ? "true" : "false");
    onNotify?.("Google Calendar Sync", `Background auto-export ${enabled ? "enabled" : "disabled"}.`, "success");
  };

  // Chronotype switch helper
  const handleSelectChronotype = (chrono: Chronotype) => {
    if (chrono === "custom") return;
    const profilePreset = DEFAULT_CHRONOTYPE_PROFILES[chrono];
    if (profilePreset) {
      const updated: UserEnergyProfile = {
        ...energyProfile,
        chronotype: chrono,
        zones: profilePreset.zones
      };
      onUpdateEnergyProfile(updated);
      localStorage.setItem("user_energy_profile", JSON.stringify(updated));
      onNotify?.("Bio-Energy Updated", `Switched chronotype rhythm to ${profilePreset.name}.`, "success");
    }
  };

  // Slump protection toggle
  const handleToggleSlumpProtection = () => {
    const updated: UserEnergyProfile = {
      ...energyProfile,
      slumpProtection: !energyProfile.slumpProtection
    };
    onUpdateEnergyProfile(updated);
    localStorage.setItem("user_energy_profile", JSON.stringify(updated));
    onNotify?.(
      "Slump Shield", 
      `Biological slump shield ${updated.slumpProtection ? "activated" : "deactivated"}.`, 
      "success"
    );
  };

  // Export JSON backup
  const handleExportJsonBackup = () => {
    try {
      const payload = {
        appName: "Goals Calendar & AI Coach",
        exportedAt: new Date().toISOString(),
        userEmail,
        goals,
        events,
        energyProfile,
        availability,
        autopilotMode,
        autopilotPacing,
        burnoutLimits,
        coachPersona,
        aiCoachExclusiveGoals
      };
      const jsonStr = JSON.stringify(payload, null, 2);
      const blob = new Blob([jsonStr], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `goals-routine-backup-${new Date().toISOString().split("T")[0]}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      onNotify?.("Backup Created", "Successfully exported complete routine data to JSON file.", "success");
    } catch (e) {
      onNotify?.("Export Failed", "Could not generate backup file.", "warning");
    }
  };

  // Import JSON backup
  const handleImportJsonFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const parsed = JSON.parse(evt.target?.result as string);
        if (parsed.goals && Array.isArray(parsed.goals)) {
          onImportData?.({
            version: typeof parsed.version === "number" ? parsed.version : 1,
            exportedAt: typeof parsed.exportedAt === "string" ? parsed.exportedAt : new Date().toISOString(),
            goals: parsed.goals,
            events: Array.isArray(parsed.events) ? parsed.events : [],
            energyProfile: parsed.energyProfile || energyProfile,
            availability: Array.isArray(parsed.availability) ? parsed.availability : availability
          });
          onNotify?.(
            "Backup Restored", 
            `Imported ${parsed.goals.length} goals and ${parsed.events?.length || 0} events.`, 
            "success"
          );
        } else {
          onNotify?.("Invalid Backup", "The selected file does not contain valid routine goals.", "warning");
        }
      } catch (err) {
        onNotify?.("Import Error", "Failed to parse backup JSON file.", "warning");
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  // One-click iCal download
  const handleDownloadIcs = () => {
    const icsContent = generateIcsCalendar(events, goals);
    downloadIcsFile(icsContent, "calendar-goals-schedule.ics");
    onNotify?.("Calendar Exported", "Downloaded .ics calendar file for Apple/Outlook/Google Calendar.", "success");
  };

  // Navigation menu items
  const navItems: { id: SettingsSection; label: string; icon: React.ReactNode; desc: string }[] = [
    { id: "energy", label: "Bio-Energy & Circadian", icon: <Brain className="w-4 h-4 text-purple-400" />, desc: "Chronotype, Slump Shield, peak focus windows" },
    { id: "autopilot", label: "Autopilot & Pacing", icon: <Zap className="w-4 h-4 text-amber-400" />, desc: "Autonomous rescheduling, burnout thresholds" },
    {
      id: "coach",
      label: "AI Coach & Sentinel",
      icon: <Bot className="w-4 h-4 text-indigo-400" />,
      desc: aiCoachExclusiveGoals
        ? "AI Coach Exclusive ON, persona, alerts"
        : "Goal mode switch, persona, alerts"
    },
    { id: "calendar", label: "Sync & Feeds", icon: <Calendar className="w-4 h-4 text-blue-400" />, desc: "Google Calendar, Apple iCal, feed exports" },
    { id: "notifications", label: "Alerts & Timer", icon: <Bell className="w-4 h-4 text-emerald-400" />, desc: "Lead time, sounds, Sunday report prompt" },
    { id: "appearance", label: "Appearance & Theme", icon: <Sun className="w-4 h-4 text-yellow-400" />, desc: "Dark mode, daylight auto-switch" },
    { id: "shortcuts", label: "Keyboard Shortcuts", icon: <Keyboard className="w-4 h-4 text-violet-400" />, desc: "All app hotkeys & note type switchers" },
    { id: "data", label: "Data & Routine Reset", icon: <Database className="w-4 h-4 text-rose-400" />, desc: "Backup JSON, import, full slate regeneration" }
  ];

  return (
    <div className="space-y-6" id="settings_page_view">
      
      {/* HEADER SECTION */}
      <div className="bg-white/80 dark:bg-[#0f111a]/90 backdrop-blur-md border border-slate-200 dark:border-white/10 rounded-3xl p-5 sm:p-6 shadow-xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-indigo-600 via-purple-600 to-amber-500 flex items-center justify-center text-white shadow-lg shadow-indigo-600/25 shrink-0">
              <SettingsIcon className="w-6 h-6 animate-spin-slow" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">System Settings</h2>
                <span className="text-[10px] font-mono font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest bg-slate-100 dark:bg-white/5 px-2 py-0.5 rounded-md">
                  v2.6
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Configure your circadian biological rhythms, AI autonomous scheduler, coach persona, and sync feeds.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExportJsonBackup}
              className="text-xs font-bold px-3 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-white/5 dark:hover:bg-white/10 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-white/10 rounded-xl transition cursor-pointer flex items-center gap-1.5 active:scale-95 shadow-2xs"
              title="Download full routine backup (JSON)"
            >
              <Download className="w-3.5 h-3.5 text-indigo-500" />
              <span>Export Routine</span>
            </button>
            {onNavigateToCalendar && (
              <button
                type="button"
                onClick={onNavigateToCalendar}
                className="text-xs font-bold px-3.5 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl shadow-md shadow-indigo-600/25 transition cursor-pointer flex items-center gap-1.5 active:scale-95"
              >
                <span>Back to Grid</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* MAIN TWO-COLUMN WORKSPACE */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        
        {/* LEFT COLUMN: SECTION SELECTOR (HORIZONTAL SCROLL ON MOBILE, VERTICAL LIST ON DESKTOP) */}
        <aside className="lg:col-span-4 bg-white/70 dark:bg-[#0f111a]/70 backdrop-blur-md border border-slate-200 dark:border-white/10 rounded-3xl p-3 sm:p-4 shadow-lg space-y-1.5">
          <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 dark:text-slate-500 px-3 py-1">
            Configuration Modules
          </p>
          <div className="flex lg:flex-col gap-1.5 overflow-x-auto scrollbar-none pb-1 lg:pb-0">
            {navItems.map((item) => {
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  id={`settings_nav_${item.id}`}
                  onClick={() => setActiveSection(item.id)}
                  className={`text-left p-3 rounded-2xl transition-all cursor-pointer flex items-center justify-between gap-3 shrink-0 lg:shrink w-auto lg:w-full select-none ${
                    isActive
                      ? "bg-indigo-600 text-white shadow-lg shadow-indigo-600/25 font-bold"
                      : "text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5 font-medium"
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className={`p-2 rounded-xl shrink-0 ${isActive ? "bg-white/20 text-white" : "bg-slate-100 dark:bg-white/5"}`}>
                      {item.icon}
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold leading-snug truncate">{item.label}</div>
                      <div className={`text-[10.5px] truncate hidden sm:block ${isActive ? "text-indigo-100" : "text-slate-400 dark:text-slate-500"}`}>
                        {item.desc}
                      </div>
                    </div>
                  </div>
                  {isActive && <ChevronRight className="w-4 h-4 shrink-0 hidden lg:block opacity-80" />}
                </button>
              );
            })}
          </div>
        </aside>

        {/* RIGHT COLUMN: ACTIVE SECTION PANEL */}
        <main className="lg:col-span-8 space-y-6">
          
          {/* 1. BIO-ENERGY & CIRCADIAN RHYTHM */}
          {activeSection === "energy" && (
            <div className="bg-white/80 dark:bg-[#0f111a]/80 backdrop-blur-md border border-slate-200 dark:border-white/10 rounded-3xl p-6 shadow-xl space-y-6 animate-in fade-in duration-200">
              <div className="border-b border-slate-200 dark:border-white/10 pb-4">
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                  <Brain className="w-5 h-5 text-purple-500" />
                  <span>Bio-Energy & Chronotype Rhythm</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                  The auto-scheduler aligns your heavy focus sessions (e.g. Calculus, LeetCode, Heavy Lifts) strictly to biological peak windows while sheltering you during fatigue valleys.
                </p>
              </div>

              {/* Chronotype Selector Cards */}
              <div className="space-y-3">
                <label className="text-xs font-black uppercase tracking-wider text-slate-400 dark:text-slate-500 block">
                  Select Your Primary Chronotype
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {(["early_bird", "steady", "night_owl"] as const).map((chrono) => {
                    const preset = DEFAULT_CHRONOTYPE_PROFILES[chrono];
                    const isSelected = energyProfile.chronotype === chrono;
                    return (
                      <div
                        key={chrono}
                        id={`chronotype_card_${chrono}`}
                        onClick={() => handleSelectChronotype(chrono)}
                        className={`p-4 rounded-2xl border cursor-pointer transition-all flex flex-col justify-between gap-3 ${
                          isSelected
                            ? "bg-purple-500/15 border-purple-500 text-slate-900 dark:text-white shadow-lg shadow-purple-500/10 ring-2 ring-purple-400/50"
                            : "bg-slate-50 dark:bg-white/5 border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-white/20"
                        }`}
                      >
                        <div className="space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="text-xl">
                              {chrono === "early_bird" ? "🌅" : chrono === "steady" ? "⚖️" : "🦉"}
                            </span>
                            {isSelected && (
                              <span className="w-2 h-2 rounded-full bg-purple-500 ring-4 ring-purple-500/20" />
                            )}
                          </div>
                          <h4 className="text-xs font-extrabold mt-1">{preset.name}</h4>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                            {preset.description}
                          </p>
                        </div>
                        <div className="text-[10px] font-mono font-bold text-purple-600 dark:text-purple-300 pt-2 border-t border-slate-200/50 dark:border-white/5">
                          {chrono === "early_bird" && "Peak: 05:30 – 10:30 AM"}
                          {chrono === "steady" && "Peak: 08:30 AM – 12:30 PM"}
                          {chrono === "night_owl" && "Peak: 06:30 – 10:30 PM"}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Slump Shield Protection Switch */}
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 flex items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm">🛡️</span>
                    <span className="text-xs font-bold text-slate-900 dark:text-white">Slump Shield Protection</span>
                    <span className="text-[9px] bg-amber-500/20 text-amber-600 dark:text-amber-300 px-1.5 py-0.5 rounded font-mono font-bold">Recommended</span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                    Strictly locks out high-stakes learning or max-effort workout sessions during the post-lunch biological dip (12:30 PM – 2:30 PM).
                  </p>
                </div>
                <button
                  type="button"
                  id="toggle_slump_shield_btn"
                  onClick={handleToggleSlumpProtection}
                  className={`w-12 h-6.5 rounded-full transition-colors relative cursor-pointer shrink-0 p-0.5 ${
                    energyProfile.slumpProtection ? "bg-emerald-600" : "bg-slate-300 dark:bg-white/20"
                  }`}
                >
                  <div
                    className={`w-5.5 h-5.5 rounded-full bg-white shadow-md transition-transform duration-200 ${
                      energyProfile.slumpProtection ? "translate-x-5.5" : "translate-x-0"
                    }`}
                  />
                </button>
              </div>

              {/* Deep Focus Daily Cap Slider */}
              <div className="space-y-2 p-4 rounded-2xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Flame className="w-3.5 h-3.5 text-amber-500" />
                    <span>Max Daily Deep Focus Limit</span>
                  </span>
                  <span className="font-mono text-xs font-black text-purple-600 dark:text-purple-300">
                    {energyProfile.maxDailyDeepFocusHours || 4.0} hours / day
                  </span>
                </div>
                <input
                  type="range"
                  min="2.0"
                  max="8.0"
                  step="0.5"
                  value={energyProfile.maxDailyDeepFocusHours || 4.0}
                  onChange={(e) => {
                    const updated = { ...energyProfile, maxDailyDeepFocusHours: parseFloat(e.target.value) };
                    onUpdateEnergyProfile(updated);
                    localStorage.setItem("user_energy_profile", JSON.stringify(updated));
                  }}
                  className="w-full accent-purple-600 cursor-pointer"
                />
                <div className="flex justify-between text-[10px] text-slate-400 font-mono">
                  <span>2.0h (Sprint)</span>
                  <span>4.0h (Optimal cognitive threshold)</span>
                  <span>8.0h (Heavy load)</span>
                </div>
              </div>
            </div>
          )}

          {/* 2. AUTOPILOT & PACING */}
          {activeSection === "autopilot" && (
            <div className="bg-white/80 dark:bg-[#0f111a]/80 backdrop-blur-md border border-slate-200 dark:border-white/10 rounded-3xl p-6 shadow-xl space-y-6 animate-in fade-in duration-200">
              <div className="border-b border-slate-200 dark:border-white/10 pb-4">
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                  <Zap className="w-5 h-5 text-amber-500" />
                  <span>Autonomous AI Scheduling & Pacing Engine</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                  Controls how aggressively the scheduler reacts when you miss or delay study sessions.
                </p>
              </div>

              {/* Mode Selection */}
              <div className="space-y-3">
                <label className="text-xs font-black uppercase tracking-wider text-slate-400 dark:text-slate-500 block">
                  Autopilot Operating Mode
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {[
                    { mode: "full_autonomous" as const, title: "Autonomous (Self-Healing)", desc: "Automatically catches up missed sessions without prompt hurdles." },
                    { mode: "copilot_sentinel" as const, title: "Assisted (Proactive Sentinel)", desc: "Notifies you with 1-click resolve buttons when delays occur." },
                    { mode: "manual" as const, title: "Manual (User Driven)", desc: "Leaves missed sessions untouched until you manually reschedule." }
                  ].map((item) => {
                    const isSelected = autopilotMode === item.mode;
                    return (
                      <div
                        key={item.mode}
                        id={`autopilot_mode_${item.mode}`}
                        onClick={() => onChangeAutopilotMode(item.mode)}
                        className={`p-4 rounded-2xl border cursor-pointer transition-all flex flex-col justify-between gap-2 ${
                          isSelected
                            ? "bg-indigo-500/15 border-indigo-500 text-slate-900 dark:text-white shadow-md shadow-indigo-500/10 ring-2 ring-indigo-400/50"
                            : "bg-slate-50 dark:bg-white/5 border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-white/20"
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <span className="text-xs font-extrabold">{item.title}</span>
                            {isSelected && <CheckCircle2 className="w-4 h-4 text-indigo-500 shrink-0" />}
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                            {item.desc}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Pacing Speed */}
              <div className="space-y-3">
                <label className="text-xs font-black uppercase tracking-wider text-slate-400 dark:text-slate-500 block">
                  Weekly Schedule Pacing & Density
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {[
                    { pacing: "aggressive" as const, title: "Aggressive Sprint", desc: "Front-loads targets into early week slots for maximum milestone velocity." },
                    { pacing: "balanced" as const, title: "Balanced Steady", desc: "Evenly spaces workouts and focus blocks with healthy daily buffer windows." },
                    { pacing: "gentle" as const, title: "Sustainable & Rest-Heavy", desc: "Prioritizes recovery days and ensures zero back-to-back heavy days." }
                  ].map((item) => {
                    const isSelected = autopilotPacing === item.pacing;
                    return (
                      <div
                        key={item.pacing}
                        id={`autopilot_pacing_${item.pacing}`}
                        onClick={() => onChangeAutopilotPacing(item.pacing)}
                        className={`p-4 rounded-2xl border cursor-pointer transition-all flex flex-col justify-between gap-2 ${
                          isSelected
                            ? "bg-amber-500/15 border-amber-500 text-slate-900 dark:text-white shadow-md shadow-amber-500/10 ring-2 ring-amber-400/50"
                            : "bg-slate-50 dark:bg-white/5 border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-white/20"
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <span className="text-xs font-extrabold">{item.title}</span>
                            {isSelected && <CheckCircle2 className="w-4 h-4 text-amber-500 shrink-0" />}
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                            {item.desc}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Burnout Limits Controls */}
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="text-xs font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <Shield className="w-3.5 h-3.5 text-teal-500" />
                      <span>Daily Burnout Guardrails</span>
                    </h4>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Caps scheduled routine intensity to prevent cognitive exhaustion.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 flex justify-between">
                      <span>Weekday Max Hours:</span>
                      <span className="font-mono text-indigo-600 dark:text-indigo-400">{burnoutLimits.weekdayMaxHours} hrs</span>
                    </label>
                    <input
                      type="range"
                      min="1.5"
                      max="7.0"
                      step="0.5"
                      value={burnoutLimits.weekdayMaxHours}
                      onChange={(e) => onChangeBurnoutLimits({ ...burnoutLimits, weekdayMaxHours: parseFloat(e.target.value) })}
                      className="w-full accent-indigo-600 cursor-pointer"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 flex justify-between">
                      <span>Weekend Max Hours:</span>
                      <span className="font-mono text-indigo-600 dark:text-indigo-400">{burnoutLimits.weekendMaxHours} hrs</span>
                    </label>
                    <input
                      type="range"
                      min="1.0"
                      max="8.0"
                      step="0.5"
                      value={burnoutLimits.weekendMaxHours}
                      onChange={(e) => onChangeBurnoutLimits({ ...burnoutLimits, weekendMaxHours: parseFloat(e.target.value) })}
                      className="w-full accent-indigo-600 cursor-pointer"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 3. AI COACH & SENTINEL */}
          {activeSection === "coach" && (
            <div className="bg-white/80 dark:bg-[#0f111a]/80 backdrop-blur-md border border-slate-200 dark:border-white/10 rounded-3xl p-6 shadow-xl space-y-6 animate-in fade-in duration-200">
              <div className="border-b border-slate-200 dark:border-white/10 pb-4">
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                  <Bot className="w-5 h-5 text-indigo-500" />
                  <span>AI Coach & Sentinel Control</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                  Control whether AI Coach has exclusive authority over goal creation and scheduling, plus coaching personality and alert timing.
                </p>
              </div>

              {/* Goal Creation Authority Switch: Manual Form vs. AI Coach */}
              <div
                className={`p-5 rounded-2xl border transition-all space-y-4 ${
                  aiCoachExclusiveGoals
                    ? "bg-emerald-500/10 border-emerald-500/40"
                    : "bg-slate-50 dark:bg-white/5 border-slate-200 dark:border-white/10"
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <h4 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                      {aiCoachExclusiveGoals ? (
                        <Lock className="w-4 h-4 text-emerald-500 shrink-0" />
                      ) : (
                        <Unlock className="w-4 h-4 text-indigo-500 shrink-0" />
                      )}
                      <span>Goal Creation Mode: {aiCoachExclusiveGoals ? "AI Coach Only" : "Manual Form Allowed"}</span>
                    </h4>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl">
                      {aiCoachExclusiveGoals
                        ? "AI Coach is responsible for everything. Manual goal forms and quick-add presets are locked until you turn this switch off—new goals can only be added through AI Coach approval, with automatic pacing and study-flow timing."
                        : "Manual goal forms and presets are unlocked. You can add goals manually or choose to discuss dynamic goals with the AI Coach."}
                    </p>
                  </div>

                  {/* Accessible Switch + Direct Labels */}
                  <div className="flex items-center gap-3 shrink-0 self-start sm:self-center">
                    <button
                      type="button"
                      onClick={() => aiCoachExclusiveGoals && onChangeAiCoachExclusiveGoals(false)}
                      className={`text-xs font-bold transition cursor-pointer ${
                        !aiCoachExclusiveGoals
                          ? "text-indigo-600 dark:text-indigo-300"
                          : "text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                      }`}
                    >
                      Manual Form
                    </button>

                    <button
                      id="settings_ai_coach_exclusive_toggle"
                      type="button"
                      role="switch"
                      aria-checked={aiCoachExclusiveGoals}
                      aria-label="Toggle between Manual Form and AI Coach Exclusive Mode"
                      onClick={() => onChangeAiCoachExclusiveGoals(!aiCoachExclusiveGoals)}
                      className={`w-14 h-7 rounded-full transition-colors relative cursor-pointer p-0.5 focus:outline-none focus:ring-2 focus:ring-emerald-400/60 ${
                        aiCoachExclusiveGoals
                          ? "bg-emerald-600"
                          : "bg-slate-300 dark:bg-white/20"
                      }`}
                    >
                      <div
                        className={`w-6 h-6 rounded-full bg-white shadow-md transition-transform duration-200 ${
                          aiCoachExclusiveGoals ? "translate-x-7" : "translate-x-0"
                        }`}
                      />
                    </button>

                    <button
                      type="button"
                      onClick={() => !aiCoachExclusiveGoals && onChangeAiCoachExclusiveGoals(true)}
                      className={`text-xs font-bold transition cursor-pointer ${
                        aiCoachExclusiveGoals
                          ? "text-emerald-700 dark:text-emerald-300"
                          : "text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                      }`}
                    >
                      AI Coach
                    </button>
                  </div>
                </div>

                {(onNavigateToGoals || (onConvertStaticGoalsToDynamic && staticGoalsCount > 0)) && (
                  <div className="pt-3 border-t border-slate-200/70 dark:border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                    <span>
                      {aiCoachExclusiveGoals
                        ? "Active rule: Manual + Goal creation is disabled across Goals & Calendar."
                        : "Active rule: Both Manual Form and Discuss with AI Coach are available."}
                    </span>
                    <div className="flex items-center gap-3 shrink-0">
                      {onConvertStaticGoalsToDynamic && staticGoalsCount > 0 && (
                        <button
                          type="button"
                          onClick={onConvertStaticGoalsToDynamic}
                          className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition cursor-pointer shadow-xs"
                        >
                          Convert {staticGoalsCount} Static {staticGoalsCount === 1 ? "Goal" : "Goals"} to Dynamic
                        </button>
                      )}
                      {onNavigateToGoals && (
                        <button
                          type="button"
                          onClick={onNavigateToGoals}
                          className="text-xs font-bold text-indigo-600 dark:text-indigo-300 hover:underline cursor-pointer shrink-0"
                        >
                          Go to Goals &rarr;
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Persona Switcher */}
              <div className="space-y-3">
                <label className="text-xs font-black uppercase tracking-wider text-slate-400 dark:text-slate-500 block">
                  Coaching Persona
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {[
                    { id: "mentor" as const, title: "Empathetic Mentor", desc: "Constructive feedback, encouragement, and cognitive neuroscience pacing.", icon: "🌸" },
                    { id: "drill" as const, title: "Disciplined Drill Sergeant", desc: "Direct, no-nonsense accountability, zero excuses, and streak defense.", icon: "🎖️" },
                    { id: "data" as const, title: "Data Analyst", desc: "Metric-driven, completion velocity statistics, and circadian fit ratings.", icon: "📊" }
                  ].map((p) => {
                    const isSelected = coachPersona === p.id;
                    return (
                      <div
                        key={p.id}
                        id={`settings_persona_${p.id}`}
                        onClick={() => onChangeCoachPersona(p.id)}
                        className={`p-4 rounded-2xl border cursor-pointer transition-all flex flex-col justify-between gap-2 ${
                          isSelected
                            ? "bg-indigo-600/15 border-indigo-500 text-slate-900 dark:text-white shadow-md shadow-indigo-500/10 ring-2 ring-indigo-400/50"
                            : "bg-slate-50 dark:bg-white/5 border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-white/20"
                        }`}
                      >
                        <div className="space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="text-2xl">{p.icon}</span>
                            {isSelected && <Check className="w-4 h-4 text-indigo-500 stroke-[3]" />}
                          </div>
                          <h4 className="text-xs font-extrabold">{p.title}</h4>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                            {p.desc}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Proactive Sentinel Frequency */}
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 space-y-3">
                <div>
                  <h4 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                    <span>Goal Sentinel Alert Sensitivity</span>
                  </h4>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Controls how frequently the proactive banner suggests routine adjustments.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {[
                    { id: "instant" as const, label: "Immediate Reactive", sub: "Alerts as soon as a session expires" },
                    { id: "hourly" as const, label: "Hourly Batch", sub: "Gathers adjustments once per hour" },
                    { id: "quiet" as const, label: "Quiet Mode", sub: "Only show when opened directly" }
                  ].map(item => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSetSentinelFrequency(item.id)}
                      className={`p-2.5 rounded-xl border text-left cursor-pointer transition ${
                        sentinelFrequency === item.id 
                          ? "bg-indigo-600 text-white border-indigo-500 font-bold shadow-xs" 
                          : "bg-white dark:bg-white/5 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-white/10 hover:border-slate-300"
                      }`}
                    >
                      <div className="text-xs font-bold">{item.label}</div>
                      <div className={`text-[10px] ${sentinelFrequency === item.id ? "text-indigo-100" : "text-slate-400"}`}>{item.sub}</div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* 4. CALENDAR SYNC & FEEDS */}
          {activeSection === "calendar" && (
            <div className="bg-white/80 dark:bg-[#0f111a]/80 backdrop-blur-md border border-slate-200 dark:border-white/10 rounded-3xl p-6 shadow-xl space-y-6 animate-in fade-in duration-200">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-200 dark:border-white/10 gap-3">
                <div>
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                    <Calendar className="w-5 h-5 text-blue-500" />
                    <span>Calendar Synchronization & Feeds</span>
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                    Direct sync with Apple Calendar, Google Calendar, and Microsoft Outlook. Keep your devices updated and protect against double-booking.
                  </p>
                </div>
                <button
                  type="button"
                  id="settings_launch_sync_hub_btn"
                  onClick={() => setShowSyncModal(true)}
                  className="px-4 py-2 bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 hover:from-blue-500 hover:to-indigo-500 text-white rounded-xl text-xs font-bold transition shadow-md shadow-blue-500/20 cursor-pointer flex items-center gap-2 shrink-0 active:scale-95"
                >
                  <Calendar className="w-4 h-4" />
                  <span>Launch Sync Wizard</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Provider Integration Cards Grid */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {/* 1. Google Calendar Card */}
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 flex flex-col justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                        <span className="text-sm">🌐</span> Google Calendar
                      </span>
                      <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-700 dark:text-emerald-300">
                        Active
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Sync routines directly with your Google account. Push schedules and exclude busy work events.
                    </p>
                    <p className="text-[10.5px] font-mono text-indigo-600 dark:text-indigo-300 truncate">
                      {userEmail}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowSyncModal(true)}
                    className="w-full text-center px-3 py-1.5 bg-blue-50 dark:bg-blue-500/10 hover:bg-blue-100 dark:hover:bg-blue-500/20 text-blue-700 dark:text-blue-300 rounded-lg text-xs font-bold border border-blue-200 dark:border-blue-500/30 transition cursor-pointer"
                  >
                    Manage Google Sync
                  </button>
                </div>

                {/* 2. Apple Calendar Card */}
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 flex flex-col justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                        <span className="text-sm">🍎</span> Apple Calendar
                      </span>
                      <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-700 dark:text-indigo-300">
                        iCal Feed
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Subscribe on iPhone, iPad, and Mac. Sessions automatically update when your study schedule changes.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleDownloadIcs}
                    className="w-full text-center px-3 py-1.5 bg-indigo-50 dark:bg-indigo-500/10 hover:bg-indigo-100 dark:hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 rounded-lg text-xs font-bold border border-indigo-200 dark:border-indigo-500/30 transition cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download .ICS Feed</span>
                  </button>
                </div>

                {/* 3. Microsoft Outlook Card */}
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 flex flex-col justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                        <span className="text-sm">💼</span> Microsoft Outlook
                      </span>
                      <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-700 dark:text-amber-300">
                        Outlook Live
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Import study routines into Outlook on the web or Windows desktop calendar with conflict prevention.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowSyncModal(true)}
                    className="w-full text-center px-3 py-1.5 bg-amber-50 dark:bg-amber-500/10 hover:bg-amber-100 dark:hover:bg-amber-500/20 text-amber-800 dark:text-amber-300 rounded-lg text-xs font-bold border border-amber-200 dark:border-amber-500/30 transition cursor-pointer"
                  >
                    Outlook Sync Guide
                  </button>
                </div>
              </div>

              {/* Auto Gcal Export Toggle */}
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 flex items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-indigo-500" />
                    <span className="text-xs font-bold text-slate-900 dark:text-white">Auto-Push to Google Calendar</span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                    When you schedule or complete a study slot, automatically sync the event state to Google Calendar in the background.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleToggleAutoGcal(!autoGcalExport)}
                  className={`w-12 h-6.5 rounded-full transition-colors relative cursor-pointer shrink-0 p-0.5 ${
                    autoGcalExport ? "bg-indigo-600" : "bg-slate-300 dark:bg-white/20"
                  }`}
                >
                  <div
                    className={`w-5.5 h-5.5 rounded-full bg-white shadow-md transition-transform duration-200 ${
                      autoGcalExport ? "translate-x-5.5" : "translate-x-0"
                    }`}
                  />
                </button>
              </div>

              {/* Clear External Events Helper */}
              {onClearExternalEvents && (
                <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/20 flex items-center justify-between gap-4">
                  <div className="space-y-0.5">
                    <span className="text-xs font-bold text-rose-900 dark:text-rose-200 block">Clear Imported External Events</span>
                    <span className="text-[11px] text-rose-700 dark:text-rose-300 block">
                      Removes imported Google/Apple busy blocks from the calendar without affecting your active goals.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClearExternalEvents();
                      onNotify?.("Cleaned Calendar", "Cleared all imported external busy blocks.", "success");
                    }}
                    className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold transition cursor-pointer shrink-0 shadow-sm"
                  >
                    Clear Busy Slots
                  </button>
                </div>
              )}
            </div>
          )}



          {/* 5. NOTIFICATIONS & TIMER */}
          {activeSection === "notifications" && (
            <div className="bg-white/80 dark:bg-[#0f111a]/80 backdrop-blur-md border border-slate-200 dark:border-white/10 rounded-3xl p-6 shadow-xl space-y-6 animate-in fade-in duration-200">
              <div className="border-b border-slate-200 dark:border-white/10 pb-4">
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                  <Bell className="w-5 h-5 text-emerald-500" />
                  <span>Notifications & Focus Timer Preferences</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                  Fine-tune session countdown chimes, desktop alerts, and weekly habit retrospectives.
                </p>
              </div>

              {/* Alert Lead Time Selector */}
              <div className="space-y-2 p-4 rounded-2xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-indigo-500" />
                    <span>Session Head-Start Alert Lead Time</span>
                  </span>
                  <span className="font-mono text-xs font-black text-indigo-600 dark:text-indigo-400">
                    {alertLeadMinutes} minutes prior
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-2 pt-1">
                  {[5, 10, 15, 30].map(mins => (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => onChangeAlertLeadMinutes(mins)}
                      className={`py-2 rounded-xl text-xs font-mono font-bold transition cursor-pointer text-center ${
                        alertLeadMinutes === mins
                          ? "bg-indigo-600 text-white shadow-md shadow-indigo-600/25"
                          : "bg-white dark:bg-white/5 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-white/10 hover:bg-slate-100"
                      }`}
                    >
                      {mins}m
                    </button>
                  ))}
                </div>
              </div>

              {/* Default Focus Interval Duration */}
              <div className="space-y-2 p-4 rounded-2xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Activity className="w-3.5 h-3.5 text-emerald-500" />
                    <span>Default Focus Timer Duration</span>
                  </span>
                  <span className="font-mono text-xs font-black text-emerald-600 dark:text-emerald-400">
                    {focusTimerDuration} minutes
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-2 pt-1">
                  {[
                    { label: "25m (Pomodoro)", val: 25 },
                    { label: "50m (Classic)", val: 50 },
                    { label: "60m (1 Hour)", val: 60 },
                    { label: "90m (Ultradian)", val: 90 }
                  ].map(item => (
                    <button
                      key={item.val}
                      type="button"
                      onClick={() => handleSetFocusTimerDuration(item.val)}
                      className={`py-2 px-1 rounded-xl text-xs font-bold transition cursor-pointer text-center ${
                        focusTimerDuration === item.val
                          ? "bg-emerald-600 text-white shadow-md shadow-emerald-600/25"
                          : "bg-white dark:bg-white/5 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-white/10 hover:bg-slate-100"
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Sound Audio Toggles */}
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 flex items-center justify-between gap-4">
                <div className="space-y-1">
                  <span className="text-xs font-bold text-slate-900 dark:text-white block">Timer Completion Chime</span>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                    Plays an acoustic crystal bowl chime when a scheduled study session finishes.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleToggleSound(!soundAlerts)}
                  className={`w-12 h-6.5 rounded-full transition-colors relative cursor-pointer shrink-0 p-0.5 ${
                    soundAlerts ? "bg-emerald-600" : "bg-slate-300 dark:bg-white/20"
                  }`}
                >
                  <div
                    className={`w-5.5 h-5.5 rounded-full bg-white shadow-md transition-transform duration-200 ${
                      soundAlerts ? "translate-x-5.5" : "translate-x-0"
                    }`}
                  />
                </button>
              </div>

              {/* Weekly Habit Report Card Auto-Display Configuration */}
              <div className="p-5 rounded-2xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 space-y-4">
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <div className="w-7 h-7 rounded-lg bg-amber-500/20 text-amber-500 flex items-center justify-center shrink-0">
                        <Trophy className="w-4 h-4" />
                      </div>
                      <span className="text-xs font-bold text-slate-900 dark:text-white block">
                        Weekly Habit Report Card Auto-Display
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                      Automatically pops up your weekly habit performance grades, circadian alignment score, and 1-click schedule optimizations when you launch the application.
                    </p>
                  </div>
                  <button
                    type="button"
                    id="toggle_weekly_report_auto_display"
                    onClick={() => handleToggleSundayRecap(!sundayRecapEnabled)}
                    className={`w-12 h-6.5 rounded-full transition-colors relative cursor-pointer shrink-0 p-0.5 ${
                      sundayRecapEnabled ? "bg-amber-500" : "bg-slate-300 dark:bg-white/20"
                    }`}
                    title={sundayRecapEnabled ? "Auto-display enabled" : "Auto-display disabled"}
                  >
                    <div
                      className={`w-5.5 h-5.5 rounded-full bg-white shadow-md transition-transform duration-200 ${
                        sundayRecapEnabled ? "translate-x-5.5" : "translate-x-0"
                      }`}
                    />
                  </button>
                </div>

                {sundayRecapEnabled && (
                  <div className="pt-3 border-t border-slate-200 dark:border-white/10 space-y-4 animate-in fade-in duration-200">
                    {/* 1. Day of the Week Picker */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                          Auto-Display Day of Week
                        </span>
                        <span className="text-[10px] text-amber-600 dark:text-amber-400 font-semibold font-mono">
                          {["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][weeklyReportDay]}
                        </span>
                      </div>
                      <div className="grid grid-cols-7 gap-1.5 pt-0.5">
                        {[
                          { day: 0, label: "Sun", rec: true },
                          { day: 1, label: "Mon", rec: false },
                          { day: 2, label: "Tue", rec: false },
                          { day: 3, label: "Wed", rec: false },
                          { day: 4, label: "Thu", rec: false },
                          { day: 5, label: "Fri", rec: false },
                          { day: 6, label: "Sat", rec: false }
                        ].map(item => (
                          <button
                            key={item.day}
                            type="button"
                            onClick={() => handleSetWeeklyReportDay(item.day)}
                            className={`py-2 px-1 rounded-xl text-xs font-bold transition flex flex-col items-center justify-center cursor-pointer relative ${
                              weeklyReportDay === item.day
                                ? "bg-amber-500 text-slate-950 shadow-md shadow-amber-500/25 ring-2 ring-amber-400/40"
                                : "bg-white dark:bg-white/10 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-white/10 hover:bg-slate-100 dark:hover:bg-white/15"
                            }`}
                          >
                            <span>{item.label}</span>
                            {item.rec && (
                              <span className={`text-[8px] font-black uppercase tracking-tight scale-90 ${weeklyReportDay === item.day ? "text-amber-950" : "text-amber-500"}`}>
                                Rec
                              </span>
                            )}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* 2. Timing Condition Rule */}
                    <div className="space-y-1.5">
                      <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block">
                        Launch Delivery Timing
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <button
                          type="button"
                          onClick={() => handleSetWeeklyReportTimeMode("anytime")}
                          className={`p-2.5 rounded-xl text-left border transition cursor-pointer text-xs ${
                            weeklyReportTimeMode === "anytime"
                              ? "bg-amber-500/15 border-amber-500 text-amber-950 dark:text-amber-200 font-bold shadow-xs"
                              : "bg-white dark:bg-white/5 border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:bg-slate-100"
                          }`}
                        >
                          <span className="block font-bold">Anytime on Launch</span>
                          <span className="text-[10px] text-slate-500 dark:text-slate-400 font-normal block mt-0.5">
                            Pops up the first time you open the app on {["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][weeklyReportDay]}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleSetWeeklyReportTimeMode("evening")}
                          className={`p-2.5 rounded-xl text-left border transition cursor-pointer text-xs ${
                            weeklyReportTimeMode === "evening"
                              ? "bg-amber-500/15 border-amber-500 text-amber-950 dark:text-amber-200 font-bold shadow-xs"
                              : "bg-white dark:bg-white/5 border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:bg-slate-100"
                          }`}
                        >
                          <span className="block font-bold">Evening (After 6:00 PM)</span>
                          <span className="text-[10px] text-slate-500 dark:text-slate-400 font-normal block mt-0.5">
                            Only displays during evening unwind hours to review the full week
                          </span>
                        </button>

                        <div
                          onClick={() => handleSetWeeklyReportTimeMode("custom")}
                          className={`p-2.5 rounded-xl text-left border transition cursor-pointer text-xs flex flex-col justify-between ${
                            weeklyReportTimeMode === "custom"
                              ? "bg-amber-500/15 border-amber-500 text-amber-950 dark:text-amber-200 font-bold shadow-xs"
                              : "bg-white dark:bg-white/5 border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:bg-slate-100"
                          }`}
                        >
                          <div>
                            <span className="block font-bold">Custom Time</span>
                            <span className="text-[10px] text-slate-500 dark:text-slate-400 font-normal block mt-0.5">
                              Deliver after a specific hour
                            </span>
                          </div>
                          {weeklyReportTimeMode === "custom" && (
                            <input
                              type="time"
                              value={weeklyReportCustomTime}
                              onChange={(e) => handleSetWeeklyReportCustomTime(e.target.value)}
                              className="mt-1.5 px-2 py-1 rounded bg-white dark:bg-[#151726] border border-amber-400 dark:border-amber-500 text-xs font-mono font-bold text-slate-900 dark:text-white"
                            />
                          )}
                        </div>
                      </div>
                    </div>

                    {/* 3. Delivery Status & Quick Actions Bar */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 bg-white dark:bg-white/5 p-3 rounded-xl border border-slate-200 dark:border-white/10">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-800 dark:text-slate-200">
                          <Clock className="w-3.5 h-3.5 text-indigo-500" />
                          <span>Status:</span>
                          <span className="font-mono text-xs text-indigo-600 dark:text-indigo-400">
                            {lastSeenReportDate ? `Last viewed ${lastSeenReportDate}` : "Ready to auto-display on schedule"}
                          </span>
                        </div>
                        <p className="text-[10px] text-slate-500 dark:text-slate-400">
                          Once viewed, it will not interrupt you again until next week.
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        {lastSeenReportDate && (
                          <button
                            type="button"
                            id="reset_weekly_report_seen_btn"
                            onClick={handleResetReportSeenStatus}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/15 text-[11px] font-bold text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-white/10 transition cursor-pointer flex items-center gap-1"
                            title="Reset delivery status so you can test auto-display on your next page refresh"
                          >
                            <RotateCcw className="w-3 h-3 text-slate-500" />
                            <span>Reset Status</span>
                          </button>
                        )}

                        <button
                          type="button"
                          id="preview_weekly_report_btn"
                          onClick={handlePreviewReportCard}
                          className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-amber-500 to-indigo-600 hover:from-amber-400 hover:to-indigo-500 text-white text-[11px] font-bold transition shadow-sm cursor-pointer flex items-center gap-1.5 active:scale-95"
                          title="Preview the Weekly Habit Report Card immediately"
                        >
                          <Trophy className="w-3.5 h-3.5 text-amber-200" />
                          <span>Preview Report Card Now</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 6. APPEARANCE & THEME */}
          {activeSection === "appearance" && (
            <div className="bg-white/80 dark:bg-[#0f111a]/80 backdrop-blur-md border border-slate-200 dark:border-white/10 rounded-3xl p-6 shadow-xl space-y-6 animate-in fade-in duration-200">
              <div className="border-b border-slate-200 dark:border-white/10 pb-4">
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                  <Sun className="w-5 h-5 text-yellow-500" />
                  <span>Appearance & Interface Theme</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                  Personalize light or dark mode styling or let daylight rhythm automatically determine the theme.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {[
                  { id: "auto" as const, title: "Daylight Rhythm (Auto)", desc: "Light theme during daytime (6am–6pm), switches to Dark mode at twilight.", icon: <Monitor className="w-5 h-5 text-indigo-400" /> },
                  { id: "dark" as const, title: "Dark Midnight", desc: "Deep contrast obsidian palette. Minimizes eye fatigue during late study blocks.", icon: <Moon className="w-5 h-5 text-purple-400" /> },
                  { id: "light" as const, title: "Daylight Crisp", desc: "Clean, high-legibility white canvas with crisp borders for daylight reading.", icon: <Sun className="w-5 h-5 text-amber-500" /> }
                ].map(item => {
                  const isSelected = themeMode === item.id;
                  return (
                    <div
                      key={item.id}
                      onClick={() => onChangeThemeMode(item.id)}
                      className={`p-4 rounded-2xl border cursor-pointer transition-all flex flex-col justify-between gap-3 ${
                        isSelected
                          ? "bg-indigo-600/15 border-indigo-500 text-slate-900 dark:text-white shadow-lg shadow-indigo-600/10 ring-2 ring-indigo-400/50"
                          : "bg-slate-50 dark:bg-white/5 border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:border-slate-300"
                      }`}
                    >
                      <div className="space-y-1">
                        <div className="flex items-center justify-between">
                          <div className="p-2 rounded-xl bg-white dark:bg-white/10 shadow-xs">
                            {item.icon}
                          </div>
                          {isSelected && <Check className="w-4 h-4 text-indigo-500 stroke-[3]" />}
                        </div>
                        <h4 className="text-xs font-extrabold mt-1">{item.title}</h4>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                          {item.desc}
                        </p>
                      </div>
                      <div className="text-[10px] font-mono text-slate-400 pt-2 border-t border-slate-200/50 dark:border-white/5">
                        {item.id === "auto" && `Currently resolved: ${resolvedTheme === "dark" ? "🌙 Dark" : "☀️ Light"}`}
                        {item.id === "dark" && "Fixed dark theme"}
                        {item.id === "light" && "Fixed light theme"}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 7. DATA, BACKUP & REGENERATE */}
          {activeSection === "data" && (
            <div className="bg-white/80 dark:bg-[#0f111a]/80 backdrop-blur-md border border-slate-200 dark:border-white/10 rounded-3xl p-6 shadow-xl space-y-6 animate-in fade-in duration-200">
              <div className="border-b border-slate-200 dark:border-white/10 pb-4">
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                  <Database className="w-5 h-5 text-rose-500" />
                  <span>Data Maintenance, Backup & Routine Reset</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                  Safely export backups, restore data, or re-run the auto-scheduler from your active goals.
                </p>
              </div>

              {/* Backup & Restore Card */}
              <BackupRestoreCard
                goals={goals}
                events={events}
                availability={availability}
                energyProfile={energyProfile}
                burnoutLimits={burnoutLimits}
                notifications={notifications}
                coachMessages={coachMessages}
                userEmail={userEmail}
                onRestoreBackup={(backup) => {
                  onImportData?.(backup);
                }}
                onNotify={onNotify}
              />

              {/* Reset & Regenerate Schedule from Active Goals */}
              <div className="p-5 rounded-2xl bg-purple-500/10 border border-purple-500/20 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <h4 className="text-xs font-bold text-purple-900 dark:text-purple-200 flex items-center gap-1.5">
                      <RotateCcw className="w-4 h-4 text-purple-600 dark:text-purple-400" />
                      <span>Clean Reset & Regenerate Schedule</span>
                    </h4>
                    <p className="text-[11px] text-purple-800 dark:text-purple-300 leading-relaxed">
                      Wipes uncompleted future sessions and cleanly recalculates conflict-free time slots based on your active goals, availability, and biological energy curve for the next 4 weeks.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (onResetAndRegenerateCalendar) {
                        onResetAndRegenerateCalendar({
                          clearMode: "uncompleted_goals",
                          keepExternal: resetKeepExternal
                        });
                        onNotify?.("Calendar Regenerated", "Schedule re-mapped cleanly for all active goals.", "success");
                      }
                    }}
                    className="px-4 py-2 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white rounded-xl text-xs font-bold transition cursor-pointer shrink-0 shadow-md flex items-center gap-1.5 active:scale-95"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Regenerate Now</span>
                  </button>
                </div>
                <label className="flex items-center gap-2 pt-1 text-[11px] text-purple-900 dark:text-purple-300 font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={resetKeepExternal}
                    onChange={(e) => setResetKeepExternal(e.target.checked)}
                    className="w-3.5 h-3.5 rounded text-purple-600 accent-purple-600 cursor-pointer"
                  />
                  <span>Preserve imported Google / Apple busy calendar events</span>
                </label>
              </div>

              {/* Stats & Storage Info */}
              <div className="flex items-center justify-between text-xs text-slate-400 font-mono pt-2">
                <span>Stored Active Goals: {goals.length}</span>
                <span>Scheduled Sessions: {events.length}</span>
                <span>Active Availability Windows: {availability.filter(a => a.active).length}</span>
              </div>
            </div>
          )}

          {/* KEYBOARD SHORTCUTS REFERENCE SECTION */}
          {activeSection === "shortcuts" && (
            <div className="bg-white/80 dark:bg-[#0f111a]/90 backdrop-blur-md border border-slate-200 dark:border-white/10 rounded-3xl p-5 sm:p-6 shadow-xl space-y-5">
              <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-200 dark:border-white/10">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-violet-500/15 text-violet-600 dark:text-violet-400 flex items-center justify-center shrink-0">
                    <Keyboard className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                      Keyboard Shortcuts Reference
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Complete guide to every shortcut for notes, formatting, navigation, timer, and study drills.
                    </p>
                  </div>
                </div>
              </div>
              <ShortcutsReferencePanel />
            </div>
          )}

        </main>
      </div>

      {/* Interactive Calendar Sync Hub Modal (Apple • Google • Outlook) */}
      <CalendarSyncModal
        isOpen={showSyncModal}
        onClose={() => setShowSyncModal(false)}
        events={events}
        goals={goals}
        userEmail={userEmail || "rounigorgees@gmail.com"}
        onImportCalendar={onImportCalendar || (() => {})}
        onClearExternalEvents={onClearExternalEvents}
        googleAccessToken={googleAccessToken}
        googleEmail={googleEmail}
        googleAuthError={googleAuthError}
        onConnectGoogleOAuth={handleConnectGoogleOAuth}
        onDisconnectGoogleOAuth={handleDisconnectGoogleOAuth}
        onBulkExportGoogle={handleRequestBulkExportGoogle}
        exportingAll={exportingGcalAll}
        autoGcalExport={autoGcalExport}
        onToggleAutoGcalExport={handleToggleAutoGcal}
      />

      {/* Confirmation dialog before pushing sessions to Google Calendar */}
      {pendingBulkExport && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-900/60 dark:bg-black/80 backdrop-blur-sm"
          onClick={() => setPendingBulkExport(null)}
        >
          <div
            className="bg-white dark:bg-[#121624] border border-slate-200 dark:border-white/15 rounded-2xl p-5 max-w-md w-full shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Sync {pendingBulkExport.length} session{pendingBulkExport.length === 1 ? "" : "s"} to Google Calendar?
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              This will create {pendingBulkExport.length} event{pendingBulkExport.length === 1 ? "" : "s"} in your primary Google Calendar ({googleEmail || userEmail}).
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingBulkExport(null)}
                className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-white/15 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmBulkExportGoogle}
                className="keep-white px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 !text-white text-xs font-bold transition cursor-pointer"
              >
                Confirm Sync
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
