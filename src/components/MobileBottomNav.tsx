import React from "react";
import {
  Bot,
  Calendar as CalendarIcon,
  Layers,
  Settings as SettingsIcon,
  Sparkles
} from "lucide-react";
import type { AppTab } from "./AppHeader";

interface MobileBottomNavProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  isChatOpen: boolean;
  onToggleChat: () => void;
}

export default function MobileBottomNav({
  activeTab,
  onSelectTab,
  isChatOpen,
  onToggleChat
}: MobileBottomNavProps) {
  return (
    <div
      className="md:hidden fixed bottom-0 left-0 right-0 bg-[#0a0c14]/90 backdrop-blur-lg border-t border-white/10 px-1 py-2 z-50 flex items-center justify-around select-none shadow-2xl"
      id="mobile_bottom_tab_bar"
    >
      <button
        id="tab_trigger_calendar_mobile"
        onClick={() => onSelectTab("calendar")}
        className={`flex-1 flex flex-col items-center gap-1 py-1 px-1 rounded-xl transition-all duration-200 cursor-pointer ${
          activeTab === "calendar"
            ? "text-indigo-400 font-bold scale-105"
            : "text-slate-400 hover:text-slate-200"
        }`}
      >
        <CalendarIcon className="w-5 h-5" />
        <span className="text-[10px] tracking-wide font-medium">Schedule</span>
      </button>

      <button
        id="tab_trigger_goals_mobile"
        onClick={() => onSelectTab("goals")}
        className={`flex-1 flex flex-col items-center gap-1 py-1 px-1 rounded-xl transition-all duration-200 cursor-pointer ${
          activeTab === "goals"
            ? "text-indigo-400 font-bold scale-105"
            : "text-slate-400 hover:text-slate-200"
        }`}
        title="Goals & Constraints"
      >
        <div className="relative">
          <Layers className="w-5 h-5" />
          {activeTab === "goals" && (
            <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-indigo-500 animate-pulse" />
          )}
        </div>
        <span className="text-[10px] tracking-wide font-medium">Goals</span>
      </button>

      <button
        id="tab_trigger_ai_schedule_mobile"
        onClick={() => onSelectTab("ai-schedule")}
        className={`flex-1 flex flex-col items-center gap-1 py-1 px-1 rounded-xl transition-all duration-200 cursor-pointer ${
          activeTab === "ai-schedule"
            ? "text-purple-400 font-bold scale-105"
            : "text-slate-400 hover:text-slate-200"
        }`}
        title="AI Schedule Autopilot Controller"
      >
        <div className="relative">
          <Bot className={`w-5 h-5 ${activeTab === "ai-schedule" ? "text-yellow-300 animate-bounce" : "text-yellow-400/80"}`} />
          {activeTab === "ai-schedule" && (
            <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-amber-400 animate-ping" />
          )}
        </div>
        <span className="text-[10px] tracking-wide font-medium">Autopilot</span>
      </button>

      <button
        id="tab_trigger_dashboard_mobile"
        onClick={() => onSelectTab("dashboard")}
        className={`flex-1 flex flex-col items-center gap-1 py-1 px-1 rounded-xl transition-all duration-200 cursor-pointer ${
          activeTab === "dashboard"
            ? "text-indigo-400 font-bold scale-105"
            : "text-slate-400 hover:text-slate-200"
        }`}
      >
        <Sparkles className="w-5 h-5" />
        <span className="text-[10px] tracking-wide font-medium">Metrics</span>
      </button>

      <button
        id="tab_trigger_coach_mobile"
        type="button"
        onClick={onToggleChat}
        className={`flex-1 flex flex-col items-center gap-1 py-1 px-1 rounded-xl transition-all duration-200 cursor-pointer ${
          isChatOpen
            ? "text-purple-400 font-bold scale-105"
            : "text-slate-400 hover:text-slate-200"
        }`}
        title="Toggle AI Routine Coach & Goal Chat"
      >
        <div className="relative">
          <Bot className={`w-5 h-5 ${isChatOpen ? "text-purple-400 animate-pulse" : "text-slate-400"}`} />
          <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-emerald-400" />
        </div>
        <span className="text-[10px] tracking-wide font-medium">Chat AI</span>
      </button>

      <button
        id="tab_trigger_settings_mobile"
        onClick={() => onSelectTab("settings")}
        className={`flex-1 flex flex-col items-center gap-1 py-1 px-1 rounded-xl transition-all duration-200 cursor-pointer ${
          activeTab === "settings"
            ? "text-indigo-400 font-bold scale-105"
            : "text-slate-400 hover:text-slate-200"
        }`}
        title="System Settings"
      >
        <SettingsIcon className="w-5 h-5" />
        <span className="text-[10px] tracking-wide font-medium">Settings</span>
      </button>
    </div>
  );
}
