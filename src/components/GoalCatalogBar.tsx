import React from "react";
import { Activity, ArrowUpDown, Filter, Pause } from "lucide-react";
import { Goal, GoalPriority } from "../types";

interface GoalCatalogBarProps {
  goals: Goal[];
  statusFilter: "all" | "active" | "on_hold";
  onChangeStatusFilter: (status: "all" | "active" | "on_hold") => void;
  priorityFilter: "all" | GoalPriority;
  onChangePriorityFilter: (priority: "all" | GoalPriority) => void;
  showConsistencyHeatmap: boolean;
  onToggleConsistencyHeatmap: () => void;
  sortByPriority: boolean;
  onToggleSortByPriority: () => void;
}

export default function GoalCatalogBar({
  goals,
  statusFilter,
  onChangeStatusFilter,
  priorityFilter,
  onChangePriorityFilter,
  showConsistencyHeatmap,
  onToggleConsistencyHeatmap,
  sortByPriority,
  onToggleSortByPriority
}: GoalCatalogBarProps) {
  if (goals.length === 0) return null;

  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2.5 sm:gap-3 bg-black/20 p-2.5 rounded-xl border border-white/5 text-xs">
      <div className="flex items-center gap-2 flex-wrap">
        {/* Status Filter Tabs */}
        <div className="flex items-center gap-1 border-r border-white/10 pr-2">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1 mr-1">
            Status:
          </span>
          <button
            onClick={() => onChangeStatusFilter("all")}
            className={`px-2 py-1 rounded-md text-[11px] font-semibold transition cursor-pointer ${
              statusFilter === "all" ? "bg-indigo-600 text-white shadow-sm" : "bg-white/5 text-slate-300 hover:bg-white/10"
            }`}
          >
            All ({goals.length})
          </button>
          <button
            onClick={() => onChangeStatusFilter("active")}
            className={`px-2 py-1 rounded-md text-[11px] font-semibold transition cursor-pointer ${
              statusFilter === "active" ? "bg-emerald-600 text-white shadow-sm" : "bg-white/5 text-slate-300 hover:bg-white/10"
            }`}
          >
            Active ({goals.filter((g) => !g.isPaused).length})
          </button>
          <button
            onClick={() => onChangeStatusFilter("on_hold")}
            className={`px-2 py-1 rounded-md text-[11px] font-semibold transition flex items-center gap-1 cursor-pointer ${
              statusFilter === "on_hold"
                ? "bg-amber-600 text-white shadow-sm ring-1 ring-amber-400"
                : "bg-white/5 text-slate-300 hover:bg-white/10"
            }`}
          >
            <Pause className="w-2.5 h-2.5" />
            On Hold ({goals.filter((g) => g.isPaused).length})
          </button>
        </div>

        {/* Priority Filters */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1 mr-1">
            <Filter className="w-3 h-3 text-indigo-400" /> Priority:
          </span>
          <button
            onClick={() => onChangePriorityFilter("all")}
            className={`px-2 py-1 rounded-md text-[11px] font-semibold transition cursor-pointer ${
              priorityFilter === "all" ? "bg-indigo-600 text-white shadow-sm" : "bg-white/5 text-slate-300 hover:bg-white/10"
            }`}
          >
            All ({goals.length})
          </button>
          <button
            onClick={() => onChangePriorityFilter("critical")}
            className={`px-2 py-1 rounded-md text-[11px] font-semibold transition flex items-center gap-1 cursor-pointer ${
              priorityFilter === "critical"
                ? "bg-rose-500 text-white shadow-sm ring-1 ring-rose-400"
                : "bg-white/5 text-slate-300 hover:bg-white/10"
            }`}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-rose-400 animate-pulse" />
            Critical ({goals.filter((g) => g.priority === "critical").length})
          </button>
          <button
            onClick={() => onChangePriorityFilter("important")}
            className={`px-2 py-1 rounded-md text-[11px] font-semibold transition flex items-center gap-1 cursor-pointer ${
              priorityFilter === "important"
                ? "bg-amber-500 text-white shadow-sm ring-1 ring-amber-400"
                : "bg-white/5 text-slate-300 hover:bg-white/10"
            }`}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
            Important ({goals.filter((g) => g.priority === "important").length})
          </button>
          <button
            onClick={() => onChangePriorityFilter("normal")}
            className={`px-2 py-1 rounded-md text-[11px] font-semibold transition flex items-center gap-1 cursor-pointer ${
              priorityFilter === "normal"
                ? "bg-slate-700 text-white shadow-sm"
                : "bg-white/5 text-slate-300 hover:bg-white/10"
            }`}
          >
            Normal ({goals.filter((g) => (g.priority || "normal") === "normal").length})
          </button>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          id="toggle_goal_consistency_heatmap_btn"
          onClick={onToggleConsistencyHeatmap}
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium border transition cursor-pointer ${
            showConsistencyHeatmap
              ? "bg-emerald-600 text-white border-emerald-500 shadow-sm ring-1 ring-emerald-400"
              : "bg-white/5 hover:bg-white/10 text-slate-300 border-white/10"
          }`}
          title="Toggle GitHub-style Habit Consistency Matrix"
        >
          <Activity className="w-3 h-3 text-emerald-400" />
          <span>{showConsistencyHeatmap ? "Hide Heatmap" : "Habit Heatmap"}</span>
        </button>

        <button
          onClick={onToggleSortByPriority}
          className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium bg-white/5 hover:bg-white/10 text-slate-300 border border-white/10 transition cursor-pointer"
          title="Toggle Priority Sorting"
        >
          <ArrowUpDown className="w-3 h-3 text-indigo-400" />
          <span>{sortByPriority ? "Sorted by Priority (Top First)" : "Standard Order"}</span>
        </button>
      </div>
    </div>
  );
}
