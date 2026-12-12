import React from "react";
import {
  BookOpen,
  Brain,
  CheckCircle2,
  FileText,
  Layers,
  Target
} from "lucide-react";
import { Goal, GoalKnowledgeHub } from "../../types";

interface HubOverviewTabProps {
  goal: Goal;
  currentHub: GoalKnowledgeHub;
  masteryScore: number;
  masteredFlashcards: number;
  totalFlashcards: number;
  dueFlashcardsCount: number;
  onGenerateNotesForChapter: (chapterTitle: string) => void;
}

export const HubOverviewTab: React.FC<HubOverviewTabProps> = ({
  goal,
  currentHub,
  masteryScore,
  masteredFlashcards,
  totalFlashcards,
  dueFlashcardsCount,
  onGenerateNotesForChapter
}) => {
  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {/* Mastery Banner */}
      <div className="p-6 rounded-2xl bg-gradient-to-r from-violet-50 via-white to-indigo-50 border border-violet-200 shadow-sm dark:from-violet-950/60 dark:via-[#181b33] dark:to-indigo-950/60 dark:border-violet-800/40 dark:shadow-xl flex items-center justify-between gap-4">
        <div>
          <span className="text-xs uppercase tracking-wider font-semibold text-violet-700 dark:text-violet-400">
            Comprehensive Mastery Index
          </span>
          <h3 className="text-2xl font-bold text-slate-900 dark:text-white mt-1">
            {goal.name} Knowledge Hub
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 max-w-md">
            Calculated from diagnostic test scores, active recall cards mastered, and study note artifacts.
          </p>
        </div>

        <div className="text-center p-4 rounded-xl bg-white border border-violet-200 shadow-sm dark:shadow-none dark:bg-black/40 dark:border-white/10 min-w-[120px] tabular-nums">
          <span className="text-3xl font-black text-amber-600 dark:text-amber-400">{masteryScore}%</span>
          <span className="block text-[10px] text-slate-500 dark:text-slate-400 uppercase tracking-wider mt-0.5">
            Mastery Rating
          </span>
        </div>
      </div>

      {/* Metric Breakdown Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 tabular-nums">
        <div className="p-5 rounded-xl bg-white border border-slate-200 shadow-sm dark:shadow-none dark:bg-[#141727] dark:border-violet-900/30">
          <div className="flex items-center gap-2 text-violet-700 dark:text-violet-400 mb-2">
            <FileText className="w-5 h-5" />
            <span className="text-xs font-semibold uppercase">Study Notes</span>
          </div>
          <p className="text-2xl font-bold text-slate-900 dark:text-white">{currentHub.notes.length}</p>
          <span className="text-xs text-slate-500 dark:text-slate-400 mt-1 block">Artifacts compiled</span>
        </div>

        <div className="p-5 rounded-xl bg-white border border-slate-200 shadow-sm dark:shadow-none dark:bg-[#141727] dark:border-indigo-900/30">
          <div className="flex items-center gap-2 text-indigo-700 dark:text-indigo-400 mb-2">
            <Brain className="w-5 h-5" />
            <span className="text-xs font-semibold uppercase">Assessments</span>
          </div>
          <p className="text-2xl font-bold text-slate-900 dark:text-white">{currentHub.tests.length}</p>
          <span className="text-xs text-slate-500 dark:text-slate-400 mt-1 block">Tests created</span>
        </div>

        <div className="p-5 rounded-xl bg-white border border-slate-200 shadow-sm dark:shadow-none dark:bg-[#141727] dark:border-emerald-900/30">
          <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400 mb-2">
            <Layers className="w-5 h-5" />
            <span className="text-xs font-semibold uppercase">Flashcards</span>
          </div>
          <p className="text-2xl font-bold text-slate-900 dark:text-white">{masteredFlashcards}/{totalFlashcards}</p>
          <span className="text-xs text-slate-500 dark:text-slate-400 mt-1 block">
            Cards mastered{dueFlashcardsCount > 0 ? ` · ${dueFlashcardsCount} due` : " · All due done"}
          </span>
        </div>
      </div>

      {/* Target Exam or Milestone Details */}
      {(goal.targetExamTitle || goal.targetExamDate) && (
        <div className="p-5 rounded-xl bg-amber-50/70 border border-amber-200 dark:bg-[#161a2f] dark:border-amber-900/40 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-lg bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300">
              <Target className="w-5 h-5" />
            </div>
            <div>
              <span className="text-xs font-bold text-amber-800 dark:text-amber-300">
                Target Certification Exam / Milestone
              </span>
              <h4 className="text-base font-bold text-slate-900 dark:text-white">
                {goal.targetExamTitle || "Exam Assessment"}
              </h4>
              {goal.targetExamDate && (
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  Scheduled Target Date: <span className="text-slate-900 dark:text-white font-medium">{goal.targetExamDate}</span>
                </p>
              )}
            </div>
          </div>

          <div className="text-right">
            <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase">Readiness</span>
            <p className="text-sm font-bold text-emerald-700 dark:text-emerald-400">
              {masteryScore >= 75 ? "Exam Ready" : "In Training"}
            </p>
          </div>
        </div>
      )}

      {/* Chapters Progress Checklist */}
      {goal.chapters && goal.chapters.length > 0 && (
        <div className="p-5 rounded-xl bg-white border border-slate-200 shadow-sm dark:shadow-none dark:bg-[#141727] dark:border-slate-800 space-y-3">
          <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2 tabular-nums">
            <BookOpen className="w-4 h-4 text-violet-700 dark:text-violet-400" />
            Syllabus Chapters ({goal.chapters.filter(c => c.completed).length}/{goal.chapters.length} Completed)
          </h4>
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {goal.chapters.map(ch => (
              <div key={ch.id} className="py-2.5 flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  {ch.completed ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <div className="w-4 h-4 rounded-full border border-slate-400 dark:border-slate-600" />
                  )}
                  <span className={ch.completed ? "text-slate-400 line-through" : "text-slate-900 dark:text-white font-medium"}>
                    {ch.title}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onGenerateNotesForChapter(ch.title)}
                  className="text-violet-700 hover:text-violet-900 dark:text-violet-400 dark:hover:text-violet-300 font-medium cursor-pointer"
                >
                  Generate Notes
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
