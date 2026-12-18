import React, { useState, useEffect } from "react";
import {
  Play,
  Zap,
  StickyNote,
  Clock,
  CheckCircle2,
  X,
  Edit3,
  Check,
  BookOpen,
  Layers,
  Plus,
  ArrowRight
} from "lucide-react";
import { Goal, CalendarEvent } from "../types";
import { isStepActive } from "../lib/stepOrdering";

export interface GoalStartBriefingModalProps {
  isOpen: boolean;
  onClose: () => void;
  goal: Goal;
  event?: CalendarEvent | null;
  isStudyAhead?: boolean;
  onConfirmStart: (startStepId?: string) => void;
  onUpdateStepNote?: (goalId: string, stepId: string, stepTitle: string, updatedNote: string) => void;
}

export default function GoalStartBriefingModal({
  isOpen,
  onClose,
  goal,
  event,
  isStudyAhead = false,
  onConfirmStart,
  onUpdateStepNote
}: GoalStartBriefingModalProps) {
  const [editingStepId, setEditingStepId] = useState<string | null>(null);
  const [editedStepText, setEditedStepText] = useState("");
  const [localStepNotes, setLocalStepNotes] = useState<Record<string, string>>({});
  const [showAllSteps, setShowAllSteps] = useState<boolean>(false);

  useEffect(() => {
    setEditingStepId(null);
    setEditedStepText("");
    setLocalStepNotes({});
    setShowAllSteps(false);
  }, [goal.id, isOpen]);

  if (!isOpen) return null;

  // Merge steps from goal.subtasks & goal.subSteps (deduped by id / normalized title)
  const mergedSteps: {
    id: string;
    index: number;
    title: string;
    durationMinutes?: number;
    completed?: boolean;
    enabled?: boolean;
    carryoverNote?: string;
    carryoverNoteDate?: string;
  }[] = [];
  const seenKeys = new Set<string>();
  const rawCombined = [
    ...(goal.subtasks || []),
    ...(goal.subSteps || []),
    ...(event?.subtasks || []),
    ...(event?.subSteps || [])
  ];
  rawCombined.forEach((step) => {
    const normTitle = step.title.trim().toLowerCase();
    const key = step.id || normTitle;
    if (seenKeys.has(key) || (normTitle && seenKeys.has(normTitle))) {
      const existing = mergedSteps.find(
        m => m.id === step.id || m.title.trim().toLowerCase() === normTitle
      );
      if (existing) {
        if (!existing.carryoverNote && step.carryoverNote) {
          existing.carryoverNote = localStepNotes[existing.id] !== undefined ? localStepNotes[existing.id] : step.carryoverNote;
          existing.carryoverNoteDate = step.carryoverNoteDate;
        }
        if (!existing.durationMinutes && step.durationMinutes) {
          existing.durationMinutes = step.durationMinutes;
        }
      }
      return;
    }
    seenKeys.add(key);
    if (normTitle) seenKeys.add(normTitle);
    mergedSteps.push({
      id: step.id,
      index: mergedSteps.length + 1,
      title: step.title,
      durationMinutes: step.durationMinutes,
      completed: step.completed,
      enabled: step.enabled,
      carryoverNote: localStepNotes[step.id] !== undefined ? localStepNotes[step.id] : step.carryoverNote,
      carryoverNoteDate: step.carryoverNoteDate
    });
  });

  const activeMergedSteps = mergedSteps.filter(s => isStepActive(s));
  const firstActiveStep = activeMergedSteps[0] || null;
  const stepsWithNotes = mergedSteps.filter(s => s.carryoverNote && s.carryoverNote.trim().length > 0);
  const firstNotedActiveStep = activeMergedSteps.find(s => s.carryoverNote && s.carryoverNote.trim().length > 0 && !s.completed)
    || activeMergedSteps.find(s => s.carryoverNote && s.carryoverNote.trim().length > 0);
  const nextPendingStep = activeMergedSteps.find(s => !s.completed) || firstActiveStep;
  const resumeStep = firstNotedActiveStep || nextPendingStep;
  const hasLaterResumeStep = Boolean(
    resumeStep && firstActiveStep && resumeStep.id !== firstActiveStep.id && resumeStep.index > 1
  );

  // Ensure the event genuinely belongs to this goal
  const isMatchingEvent = Boolean(
    event && (
      event.goalId === goal.id ||
      (event.title && (
        event.title.toLowerCase().includes(goal.name.toLowerCase()) ||
        goal.name.toLowerCase().includes(event.title.toLowerCase())
      ))
    )
  );
  const matchedEvent = isMatchingEvent ? event : null;

  const durationMins = matchedEvent
    ? Math.max(15, Math.round((new Date(matchedEvent.end).getTime() - new Date(matchedEvent.start).getTime()) / 60000))
    : (goal.durationMinutes || 45);

  const nextChapter = goal.chapters?.find(c => !c.completed);

  const handleSaveStepEdit = (stepId: string, stepTitle: string, nextVal: string) => {
    const trimmed = nextVal.trim();
    setLocalStepNotes(prev => ({ ...prev, [stepId]: trimmed }));
    if (onUpdateStepNote) {
      onUpdateStepNote(goal.id, stepId, stepTitle, trimmed);
    }
    setEditingStepId(null);
  };

  const handleStart = (startStepId?: string) => {
    onConfirmStart(startStepId);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-in fade-in duration-200">
      <div
        className="w-full max-w-lg bg-white dark:bg-[#121624] border border-slate-200 dark:border-slate-700/80 rounded-2xl shadow-2xl overflow-hidden flex flex-col text-slate-800 dark:text-slate-100 animate-in zoom-in-95 duration-200"
        role="dialog"
        aria-modal="true"
        aria-labelledby="briefing_modal_title"
      >
        {/* Header Bar */}
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800/80 flex items-center justify-between bg-slate-50/60 dark:bg-white/[0.02]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className={`w-9 h-9 rounded-xl flex items-center justify-center shadow-xs shrink-0 ${
              isStudyAhead
                ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25"
                : "bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border border-indigo-500/25"
            }`}>
              {isStudyAhead ? (
                <Zap className="w-5 h-5 fill-current" />
              ) : (
                <StickyNote className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 id="briefing_modal_title" className="text-sm font-bold text-slate-900 dark:text-white">
                  {isStudyAhead ? "Study Ahead · Where You Left Off" : "Where You Left Off · Step Notes"}
                </h3>
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider ${
                  isStudyAhead
                    ? "bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300"
                    : "bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300"
                }`}>
                  {`${stepsWithNotes.length} Step Note${stepsWithNotes.length === 1 ? "" : "s"}`}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-xs">
                {goal.name} {goal.category ? `• ${goal.category}` : ""}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 transition cursor-pointer shrink-0"
            aria-label="Close dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-5 space-y-4 overflow-y-auto max-h-[72vh]">
          {/* Goal & Session Info Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-100 dark:bg-white/5 border border-slate-200/80 dark:border-white/10 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="w-3 h-3 rounded-full shrink-0"
                style={{ backgroundColor: goal.color || "#6366f1" }}
              />
              <span className="font-semibold text-slate-800 dark:text-white truncate">
                {matchedEvent?.title || goal.name}
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400 text-[11px] font-medium shrink-0">
              <Clock className="w-3.5 h-3.5 text-slate-400" />
              <span>{`${durationMins}m session`}</span>
            </div>
          </div>

          {/* Goal-level carryover prep note if present */}
          {goal.lastSessionNote && (
            <div className="p-3 rounded-xl border border-amber-300/70 dark:border-amber-500/30 bg-amber-50/80 dark:bg-amber-500/10 text-xs space-y-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300 block">
                Goal Carryover Prep Note
              </span>
              <p className="italic text-slate-800 dark:text-amber-100 leading-relaxed">
                "{goal.lastSessionNote}"
              </p>
            </div>
          )}

          {/* Per-Step Carryover Notes Section */}
          {stepsWithNotes.length > 0 && (
            <div className="rounded-xl border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50/60 dark:bg-indigo-950/20 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-indigo-800 dark:text-indigo-300">
                  <StickyNote className="w-4 h-4 text-amber-500 shrink-0" />
                  <span className="text-xs font-bold uppercase tracking-wider">
                    Saved Step Carryover Notes ({stepsWithNotes.length})
                  </span>
                </div>
              </div>

              <div className="space-y-2 max-h-56 overflow-y-auto pr-0.5">
                {stepsWithNotes.map((step) => {
                  const isEditingThisStep = editingStepId === step.id;
                  const stepDateStr = step.carryoverNoteDate
                    ? new Date(step.carryoverNoteDate).toLocaleDateString([], { month: "short", day: "numeric" })
                    : null;
                  const isStepEnabled = isStepActive(step);

                  return (
                    <div
                      key={step.id}
                      className="p-2.5 rounded-lg bg-white/90 dark:bg-black/35 border border-indigo-200/80 dark:border-indigo-500/25 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-500/25 text-indigo-800 dark:text-indigo-200 font-mono text-[10px] font-bold shrink-0">
                            Step {step.index}
                          </span>
                          <span className={`text-xs font-bold truncate ${step.completed ? "line-through text-slate-400" : "text-slate-800 dark:text-slate-100"}`}>
                            {step.title}
                          </span>
                          {step.completed && (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {stepDateStr && (
                            <span className="text-[10px] font-mono text-slate-400">{stepDateStr}</span>
                          )}
                          {!isEditingThisStep && onUpdateStepNote && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingStepId(step.id);
                                setEditedStepText(step.carryoverNote || "");
                              }}
                              className="flex items-center gap-1 text-[10px] font-semibold text-indigo-700 dark:text-indigo-300 hover:underline cursor-pointer"
                            >
                              <Edit3 className="w-3 h-3" />
                              <span>Edit</span>
                            </button>
                          )}
                          {isStepEnabled && !isEditingThisStep && (
                            <button
                              type="button"
                              onClick={() => handleStart(step.id)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold cursor-pointer transition"
                              title={`Open Focus Timer jumped directly to Step ${step.index}`}
                            >
                              <span>Start Here</span>
                              <ArrowRight className="w-2.5 h-2.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {isEditingThisStep ? (
                        <div className="space-y-1.5 pt-1">
                          <textarea
                            value={editedStepText}
                            onChange={(e) => setEditedStepText(e.target.value)}
                            rows={2}
                            autoFocus
                            className="w-full text-xs p-2 rounded-lg border border-indigo-300 dark:border-indigo-500/50 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 focus:outline-hidden focus:ring-2 focus:ring-indigo-500"
                            placeholder="Update carryover note for this step..."
                          />
                          <div className="flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => handleSaveStepEdit(step.id, step.title, "")}
                              className="px-2 py-1 text-[10px] font-semibold text-rose-500 hover:underline cursor-pointer"
                            >
                              Clear Note
                            </button>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setEditingStepId(null)}
                                className="px-2 py-1 text-[10px] font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSaveStepEdit(step.id, step.title, editedStepText)}
                                className="flex items-center gap-1 px-2.5 py-1 bg-indigo-600 hover:bg-indigo-500 text-white rounded-md text-[10px] font-bold cursor-pointer"
                              >
                                <Check className="w-3 h-3" />
                                <span>Save</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <p className="text-xs text-slate-700 dark:text-amber-100/95 italic leading-relaxed whitespace-pre-wrap pl-2 border-l-2 border-amber-400/80">
                          "{step.carryoverNote}"
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* All Steps Overview / Add Note to Any Step */}
          {mergedSteps.length > 0 && (
            <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.03] p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-indigo-400" />
                  <span>All Goal Steps ({mergedSteps.filter(s => s.completed).length}/{mergedSteps.length} done)</span>
                </span>
                <button
                  type="button"
                  onClick={() => setShowAllSteps(prev => !prev)}
                  className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-300 hover:underline cursor-pointer"
                >
                  {showAllSteps ? "Hide steps" : "Add note / pick step"}
                </button>
              </div>

              {showAllSteps && (
                <div className="space-y-1.5 max-h-48 overflow-y-auto pr-0.5 pt-1">
                  {mergedSteps.map((step) => {
                    const isEditingThis = editingStepId === step.id;
                    const isUpNext = nextPendingStep?.id === step.id;
                    const hasNote = Boolean(step.carryoverNote && step.carryoverNote.trim().length > 0);
                    return (
                      <div
                        key={`all_${step.id}`}
                        className={`p-2 rounded-lg border text-xs space-y-1.5 ${
                          isUpNext
                            ? "bg-indigo-50/90 dark:bg-indigo-500/15 border-indigo-300 dark:border-indigo-400/40"
                            : "bg-white dark:bg-black/25 border-slate-200/80 dark:border-white/10"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="font-mono text-[10px] text-slate-400 shrink-0">{step.index}.</span>
                            <span className={`font-semibold truncate ${step.completed ? "line-through text-slate-400" : "text-slate-800 dark:text-slate-100"}`}>
                              {step.title}
                            </span>
                            {isUpNext && (
                              <span className="px-1.5 py-0.5 rounded bg-indigo-600 text-white text-[9px] font-bold uppercase shrink-0">
                                Up Next
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {onUpdateStepNote && !isEditingThis && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingStepId(step.id);
                                  setEditedStepText(step.carryoverNote || "");
                                }}
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold border cursor-pointer ${
                                  hasNote
                                    ? "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-400/40"
                                    : "bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/10 hover:text-amber-500"
                                }`}
                              >
                                {hasNote ? <Edit3 className="w-2.5 h-2.5" /> : <Plus className="w-2.5 h-2.5" />}
                                <span>{hasNote ? "Note" : "+ Note"}</span>
                              </button>
                            )}
                            {isStepActive(step) && (
                              <button
                                type="button"
                                onClick={() => handleStart(step.id)}
                                className="px-2 py-0.5 rounded bg-emerald-600/20 hover:bg-emerald-600 text-emerald-700 dark:text-emerald-300 hover:text-white border border-emerald-500/30 text-[10px] font-bold cursor-pointer transition"
                              >
                                Start
                              </button>
                            )}
                          </div>
                        </div>

                        {isEditingThis && (
                          <div className="space-y-1.5">
                            <textarea
                              value={editedStepText}
                              onChange={(e) => setEditedStepText(e.target.value)}
                              rows={2}
                              autoFocus
                              placeholder={`Where to start next for "${step.title}"...`}
                              className="w-full text-xs p-2 rounded-lg border border-indigo-300 dark:border-indigo-500/50 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 focus:outline-hidden focus:ring-2 focus:ring-indigo-500"
                            />
                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setEditingStepId(null)}
                                className="px-2 py-0.5 text-[10px] font-semibold text-slate-500 dark:text-slate-400 cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSaveStepEdit(step.id, step.title, editedStepText)}
                                className="px-2.5 py-0.5 rounded bg-amber-600 hover:bg-amber-500 text-white text-[10px] font-bold cursor-pointer"
                              >
                                Save Note
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Next Up in Curriculum */}
          {(nextChapter || nextPendingStep) && (
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200/70 dark:border-white/5 space-y-1.5 text-xs">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                Where You Are At:
              </span>
              {nextChapter && (
                <div className="flex items-center gap-2 text-indigo-700 dark:text-indigo-300">
                  <BookOpen className="w-3.5 h-3.5 shrink-0" />
                  <span className="font-semibold truncate">Chapter: {nextChapter.title}</span>
                </div>
              )}
              {nextPendingStep && (
                <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300">
                  <Layers className="w-3.5 h-3.5 shrink-0" />
                  <span className="font-semibold truncate">
                    Step {nextPendingStep.index}: {nextPendingStep.title}
                  </span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 border-t border-slate-100 dark:border-slate-800/80 bg-slate-50/60 dark:bg-white/[0.02] flex flex-wrap items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 transition cursor-pointer"
          >
            Cancel
          </button>

          <div className="flex items-center gap-2 flex-wrap">
            {hasLaterResumeStep && resumeStep && (
              <button
                type="button"
                onClick={() => handleStart(resumeStep.id)}
                className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-bold text-indigo-700 dark:text-indigo-200 bg-indigo-100 dark:bg-indigo-500/20 hover:bg-indigo-200 dark:hover:bg-indigo-500/30 border border-indigo-300 dark:border-indigo-400/40 transition cursor-pointer"
                title={`Skip ahead directly to Step ${resumeStep.index}: ${resumeStep.title}`}
              >
                <ArrowRight className="w-3.5 h-3.5" />
                <span>Jump to Step {resumeStep.index}</span>
              </button>
            )}
            <button
              type="button"
              id="briefing_confirm_start_btn"
              onClick={() => handleStart(firstActiveStep?.id)}
              title={firstActiveStep ? `Start session from Step ${firstActiveStep.index}: ${firstActiveStep.title}` : undefined}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold text-white shadow-md transition active:scale-95 cursor-pointer bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 shadow-emerald-900/30"
            >
              {isStudyAhead ? (
                <>
                  <Zap className="w-4 h-4 fill-amber-300 text-amber-300" />
                  <span>{hasLaterResumeStep ? "Study Ahead from Step 1" : "Got it, Study Ahead Now"}</span>
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 fill-white" />
                  <span>{hasLaterResumeStep ? "Start from Step 1" : "Got it, Start Studying Now"}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
