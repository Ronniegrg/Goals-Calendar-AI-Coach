import React from "react";
import {
  Bot,
  Calendar as CalendarIcon,
  CalendarCheck,
  Layers,
  LogIn,
  LogOut,
  RotateCcw,
  Search,
  Settings as SettingsIcon,
  Sparkles,
  Wifi,
  WifiOff
} from "lucide-react";
import type { User } from "firebase/auth";

export type AppTab = "calendar" | "goals" | "dashboard" | "coach" | "ai-schedule" | "settings";

interface AppHeaderProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  onNavigateCalendar: () => void;
  isChatOpen: boolean;
  onToggleChat: () => void;
  goalsCount: number;
  userEmail: string;
  firebaseUser: User | null;
  firebaseAuthReady: boolean;
  isSigningInFirebase: boolean;
  onSignInWithGoogle: () => void;
  onSignOutFirebase: () => void;
  syncStatus: "synced" | "syncing" | "offline";
  hasUnsyncedLocal?: boolean;
  lastSynced: string;
  onForceSync: () => void;
  onSyncNow?: () => void;
  onOpenQuickSearch: () => void;
}

export default function AppHeader({
  activeTab,
  onSelectTab,
  onNavigateCalendar,
  isChatOpen,
  onToggleChat,
  goalsCount,
  userEmail,
  firebaseUser,
  firebaseAuthReady,
  isSigningInFirebase,
  onSignInWithGoogle,
  onSignOutFirebase,
  syncStatus,
  hasUnsyncedLocal = false,
  lastSynced,
  onForceSync,
  onSyncNow,
  onOpenQuickSearch
}: AppHeaderProps) {
  return (
    <>
      {/* TOP REGION (Frosted Glass Theme) */}
      <div
        className="bg-white/5 backdrop-blur-md border-b border-white/10 shadow-lg relative overflow-hidden"
        id="dash_global_accent_header"
      >
        <div className="absolute right-0 top-0 bottom-0 w-1/3 bg-radial from-indigo-500/20 to-transparent opacity-80 z-0" />
        <div className="absolute left-1/4 -top-12 w-64 h-64 rounded-full bg-indigo-500/5 blur-3xl z-0" />

        <div className="max-w-7xl mx-auto px-3 py-2 sm:px-6 sm:py-2.5 lg:px-8 relative z-10 flex flex-wrap items-center justify-between gap-2 sm:gap-3">
          {/* Brand & Identity */}
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
            <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-xl bg-gradient-to-tr from-indigo-600 via-indigo-500 to-purple-600 flex items-center justify-center text-white shadow-sm shadow-indigo-500/30 shrink-0">
              <CalendarCheck className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[2.5]" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-xs sm:text-sm font-extrabold text-white tracking-tight leading-none truncate">
                  Goals Calendar & AI Coach
                </span>
                <span className="hidden sm:inline-flex text-[9px] font-mono font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                  Adaptive
                </span>
              </div>
              <p className="text-[10.5px] text-slate-400 font-medium leading-none mt-1 hidden sm:block">
                Conflict-free learning & workout routines aligned with your circadian energy
              </p>
            </div>
          </div>

          {/* Controls: Quick Search, Profile, Google Account Sign-In & Cloud Sync */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 text-xs font-medium" id="sync_status_anchor_indicators">
            <button
              type="button"
              id="header_quick_search_btn"
              onClick={onOpenQuickSearch}
              title="Search across goals, study notes, colored code, flashcards & tests (Cmd/Ctrl + K)"
              className="flex items-center gap-1.5 bg-white/5 hover:bg-white/15 text-slate-200 hover:text-white px-2.5 py-1 rounded-xl border border-white/10 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Search className="w-3.5 h-3.5 text-indigo-300 shrink-0" />
              <span className="hidden sm:inline text-[11px] font-semibold">Search</span>
              <kbd className="hidden md:inline-block px-1.5 py-0.5 rounded bg-black/30 border border-white/10 font-mono text-[9.5px] text-slate-300 tabular-nums">
                ⌘K
              </kbd>
            </button>

            <div className="flex items-center gap-1.5 bg-white/5 px-2.5 sm:px-3 py-1 rounded-full border border-white/10 text-[11px] sm:text-xs">
              {firebaseUser?.emailVerified && (
                <span
                  className="w-2 h-2 rounded-full bg-emerald-400 shrink-0"
                  title="Signed in with Google for cross-device Firestore sync"
                />
              )}
              <span className="text-slate-400 hidden sm:inline">Profile:</span>
              <span className="font-mono text-indigo-300 font-bold max-w-[115px] sm:max-w-[170px] truncate">
                {firebaseUser?.email || userEmail}
              </span>
            </div>

            {firebaseAuthReady && !firebaseUser && (
              <button
                id="firebase-google-signin-btn"
                onClick={onSignInWithGoogle}
                disabled={isSigningInFirebase}
                title="Sign in with Google to sync your goals, study notes, screenshots, and calendar across all devices"
                className="flex items-center gap-1 sm:gap-1.5 bg-indigo-500/20 hover:bg-indigo-500/35 disabled:opacity-60 text-indigo-200 px-2.5 sm:px-3 py-1 rounded-full border border-indigo-400/30 cursor-pointer transition-colors text-[10.5px] sm:text-[11px] font-bold whitespace-nowrap"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>{isSigningInFirebase ? "Signing in..." : "Sign in"}</span>
              </button>
            )}

            {firebaseUser && (
              <button
                id="firebase-google-signout-btn"
                onClick={onSignOutFirebase}
                title={`Signed in as ${firebaseUser.email || userEmail}. Click to sign out.`}
                className="flex items-center gap-1 bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white px-2 sm:px-2.5 py-1 rounded-full border border-white/10 cursor-pointer transition-colors text-[10px] font-bold whitespace-nowrap"
              >
                <LogOut className="w-3 h-3" />
                <span className="hidden sm:inline">Sign out</span>
              </button>
            )}

            <div className="flex items-center gap-1.5">
              {syncStatus === "syncing" ? (
                <div
                  id="sync-status-syncing-indicator"
                  className="flex items-center gap-1 sm:gap-1.5 bg-amber-500/15 text-amber-400 px-2 sm:px-3 py-1 rounded-full border border-amber-500/20"
                >
                  <RotateCcw className="w-3.5 h-3.5 animate-spin" />
                  <span className="font-bold text-[10px] uppercase">Syncing...</span>
                </div>
              ) : hasUnsyncedLocal ? (
                <button
                  id="sync-status-unsynced-btn"
                  type="button"
                  onClick={onSyncNow || onForceSync}
                  title="Local changes are saved safely on this device and waiting for Firestore sync (e.g. quota reset). Click to retry syncing now."
                  className="flex items-center gap-1 sm:gap-1.5 bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 px-2.5 sm:px-3 py-1 rounded-full border border-amber-500/30 cursor-pointer transition-colors whitespace-nowrap"
                >
                  <WifiOff className="w-3.5 h-3.5 shrink-0" />
                  <span className="font-bold text-[10px] tracking-tight">Unsynced · Sync Now</span>
                </button>
              ) : syncStatus === "synced" ? (
                <button
                  id="sync-status-synced-btn"
                  onClick={onForceSync}
                  title={
                    lastSynced
                      ? `Last synchronized at ${lastSynced}${firebaseUser?.emailVerified ? " (Firestore live sync)" : ""}. Click to force sync now.`
                      : "Schedule synchronized with cloud. Click to force sync."
                  }
                  className="flex items-center gap-1 sm:gap-1.5 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-400 px-2 sm:px-3 py-1 rounded-full border border-emerald-500/20 shadow-xs cursor-pointer transition-colors"
                >
                  <Wifi className="w-3.5 h-3.5" />
                  <span className="font-bold text-[10px] uppercase">Synced</span>
                </button>
              ) : (
                <button
                  id="sync-status-offline-btn"
                  onClick={onSyncNow || onForceSync}
                  title="Operating in offline mode (all data safely preserved in local storage). Click to retry connecting to cloud server."
                  className="flex items-center gap-1 sm:gap-1.5 bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 dark:text-rose-400 px-2 sm:px-3 py-1 rounded-full border border-rose-500/30 cursor-pointer transition-colors"
                >
                  <WifiOff className="w-3.5 h-3.5" />
                  <span className="font-bold text-[10px] uppercase">Offline</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* DESKTOP TAB NAVIGATION BAR */}
      <div
        className="hidden md:block bg-white/95 dark:bg-[#0a0c14]/90 backdrop-blur-md border-b border-slate-200 dark:border-white/10 sticky top-0 z-40 shadow-xs"
        id="dash_navigation_row"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <nav aria-label="Main Navigation" className="flex items-center justify-between gap-3 py-2.5">
            <div className="flex space-x-2 overflow-x-auto scrollbar-none items-center py-1 px-1 -my-1 -mx-1 w-full">
              <button
                id="tab_trigger_calendar"
                onClick={() => {
                  onSelectTab("calendar");
                  onNavigateCalendar();
                }}
                className={`text-xs font-semibold px-3.5 py-2 rounded-xl transition-all flex items-center gap-2 shrink-0 whitespace-nowrap cursor-pointer ${
                  activeTab === "calendar"
                    ? "bg-indigo-600 text-white shadow-sm shadow-indigo-500/25"
                    : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5"
                }`}
              >
                <CalendarIcon className="w-4 h-4 shrink-0" />
                <span>Schedule Grid</span>
              </button>

              <button
                id="tab_trigger_goals"
                onClick={() => onSelectTab("goals")}
                className={`text-xs font-semibold px-3.5 py-2 rounded-xl transition-all flex items-center gap-2 shrink-0 whitespace-nowrap cursor-pointer tabular-nums ${
                  activeTab === "goals"
                    ? "bg-indigo-600 text-white shadow-sm shadow-indigo-600/25"
                    : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5"
                }`}
                title="Manage goals, milestones, and constraints"
              >
                <Layers className={`w-4 h-4 shrink-0 ${activeTab === "goals" ? "text-white" : "text-indigo-400"}`} />
                <span>Goals</span>
                <span
                  className={`text-[10.5px] font-mono font-bold ${
                    activeTab === "goals"
                      ? "text-indigo-100"
                      : "text-slate-500 dark:text-slate-400"
                  }`}
                >
                  {goalsCount}
                </span>
              </button>

              <button
                id="tab_trigger_ai_schedule"
                onClick={() => onSelectTab("ai-schedule")}
                className={`text-xs font-semibold px-3.5 py-2 rounded-xl transition-all flex items-center gap-2 shrink-0 whitespace-nowrap cursor-pointer ${
                  activeTab === "ai-schedule"
                    ? "bg-gradient-to-r from-purple-600 via-indigo-600 to-pink-600 text-white shadow-sm shadow-purple-600/25"
                    : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5"
                }`}
                title="Autonomous AI Schedule Controller & Deconflictor"
              >
                <Bot className={`w-4 h-4 shrink-0 ${activeTab === "ai-schedule" ? "text-yellow-300" : "text-amber-400"}`} />
                <span>AI Schedule</span>
              </button>

              <button
                id="tab_trigger_dashboard"
                onClick={() => onSelectTab("dashboard")}
                className={`text-xs font-semibold px-3.5 py-2 rounded-xl transition-all flex items-center gap-2 shrink-0 whitespace-nowrap cursor-pointer ${
                  activeTab === "dashboard"
                    ? "bg-indigo-600 text-white shadow-sm shadow-indigo-500/25"
                    : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5"
                }`}
              >
                <Sparkles className="w-4 h-4 shrink-0" />
                <span>Progress Metrics</span>
              </button>

              <button
                id="tab_trigger_coach"
                type="button"
                onClick={onToggleChat}
                className={`text-xs font-semibold px-3.5 py-2 rounded-xl transition-all flex items-center gap-2 shrink-0 whitespace-nowrap cursor-pointer ${
                  isChatOpen
                    ? "bg-gradient-to-r from-purple-600 to-indigo-600 text-white shadow-sm shadow-purple-600/25"
                    : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5"
                }`}
                title="Chat with AI Routine Coach & Goal Builder (Press C)"
              >
                <Bot className={`w-4 h-4 shrink-0 ${isChatOpen ? "text-yellow-300" : "text-purple-400"}`} />
                <span>Chat with AI</span>
              </button>

              <button
                id="tab_trigger_settings"
                onClick={() => onSelectTab("settings")}
                className={`text-xs font-semibold px-3.5 py-2 rounded-xl transition-all flex items-center gap-2 shrink-0 whitespace-nowrap cursor-pointer ${
                  activeTab === "settings"
                    ? "bg-indigo-600 text-white shadow-sm shadow-indigo-600/25"
                    : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5"
                }`}
                title="System Settings, Circadian Rhythm, Autopilot & Sync"
              >
                <SettingsIcon className={`w-4 h-4 shrink-0 ${activeTab === "settings" ? "text-white" : "text-slate-400"}`} />
                <span>Settings</span>
              </button>
            </div>
          </nav>
        </div>
      </div>
    </>
  );
}
