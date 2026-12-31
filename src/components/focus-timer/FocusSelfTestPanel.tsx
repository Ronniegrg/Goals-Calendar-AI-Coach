import React, { useState } from "react";
import {
  ArrowRight,
  Award,
  BookOpen,
  Check,
  ExternalLink,
  Link2,
  Loader2,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  Upload
} from "lucide-react";
import {
  Goal,
  KnowledgeQuestion,
  KnowledgeTestArtifact,
  ReadingRecommendationItem,
  SrsRating,
  StudyArtifactNote
} from "../../types";
import {
  formatReadingDueBadge,
  previewSrsIntervals
} from "../../lib/spacedRepetition";
import {
  formatQuestionCorrectAnswerText,
  formatQuestionUserAnswerText,
  getQuestionCorrectIndices,
  isMultiSelectQuestion,
  isQuestionAnswerCorrect,
  TestSourceMode
} from "../../lib/studyNotesContext";
import {
  findMatchingNotesForQuestion,
  getRecommendationOpenUrl,
  isRecommendationSaved,
  isSafePublicHttpUrl,
  mergeMatchedNotesWithGenerated,
  TopicLessonStyle
} from "../../lib/readingSuggestions";
import { FormattedStudyText } from "../StudyNoteTextEditor";
import {
  ReadingProgressNoteBar,
  ReadingProgressTriggerButton
} from "../ReadingProgressNoteBar";

export interface PromptedStudyLinkItem {
  id: string;
  title: string;
  url: string;
  isSavedNote: boolean;
  noteObj?: StudyArtifactNote;
  reviewCompleted: boolean;
  studyCount: number;
}

interface FocusSelfTestPanelProps {
  activeGoal: Goal | undefined;
  otherGoals?: Goal[];
  activeStepId: string;
  isLastStep: boolean;
  linksToPrompt: PromptedStudyLinkItem[];
  activeSelfTest: KnowledgeTestArtifact | null;
  selfTestAnswers: Record<string, number>;
  setSelfTestAnswers: React.Dispatch<React.SetStateAction<Record<string, number>>>;
  selfTestMultiAnswers: Record<string, number[]>;
  setSelfTestMultiAnswers: React.Dispatch<React.SetStateAction<Record<string, number[]>>>;
  selfTestSubmitted: boolean;
  isGeneratingSelfTest: boolean;
  selfTestSourceMode: TestSourceMode;
  setSelfTestSourceMode: React.Dispatch<React.SetStateAction<TestSourceMode>>;
  selfTestError: string | null;
  selfTestReadingRecs: ReadingRecommendationItem[];
  isGeneratingSelfTestReadings: boolean;
  generatingSelfTestLessonTarget: { qId: string; style: TopicLessonStyle } | null;
  generatedSelfTestLessonNoteByQId: Record<string, string>;
  standaloneGeneratedLessonsByQId: Record<string, StudyArtifactNote>;
  selfTestLessonErrorByQId: Record<string, string>;
  onToggleLiveLinkAssignment: (noteId: string) => void;
  onToggleCustomStepLink: (stepId: string) => void;
  onRateLiveReadingLink: (noteId: string, rating: SrsRating) => void;
  onSaveLiveReadingProgress?: (noteId: string, progressText: string) => void;
  onOpenHubTesterModal: () => void;
  onLoadOrGenerateSelfTest: (forceNew: boolean, modeOverride?: TestSourceMode) => void;
  onRemoveOrMoveActiveTest?: (targetGoalId?: string) => void;
  onOpenSavedNoteFromSelfTest: (noteId: string) => void;
  onGenerateLessonForSelfTestQuestion: (
    q: KnowledgeQuestion,
    userPickedText: string,
    style: TopicLessonStyle
  ) => void;
  onGenerateSelfTestReadings: () => void;
  onSaveSelfTestReading: (rec: ReadingRecommendationItem) => void;
  onSubmitSelfTest: () => void;
  onCompleteAndAdvancePhase: () => void;
}

export const FocusSelfTestPanel: React.FC<FocusSelfTestPanelProps> = ({
  activeGoal,
  otherGoals = [],
  activeStepId,
  isLastStep,
  linksToPrompt,
  activeSelfTest,
  selfTestAnswers,
  setSelfTestAnswers,
  selfTestMultiAnswers,
  setSelfTestMultiAnswers,
  selfTestSubmitted,
  isGeneratingSelfTest,
  selfTestSourceMode,
  setSelfTestSourceMode,
  selfTestError,
  selfTestReadingRecs,
  isGeneratingSelfTestReadings,
  generatingSelfTestLessonTarget,
  generatedSelfTestLessonNoteByQId,
  standaloneGeneratedLessonsByQId,
  selfTestLessonErrorByQId,
  onToggleLiveLinkAssignment,
  onToggleCustomStepLink,
  onRateLiveReadingLink,
  onSaveLiveReadingProgress,
  onOpenHubTesterModal,
  onLoadOrGenerateSelfTest,
  onRemoveOrMoveActiveTest,
  onOpenSavedNoteFromSelfTest,
  onGenerateLessonForSelfTestQuestion,
  onGenerateSelfTestReadings,
  onSaveSelfTestReading,
  onSubmitSelfTest,
  onCompleteAndAdvancePhase
}) => {
  const [editingReadingProgressId, setEditingReadingProgressId] = useState<string | null>(null);

  return (
    <div className="pt-2 border-t border-violet-500/25 space-y-3 animate-fade-in">
      {/* 1. Login Link Reading / Review Prompt */}
      {linksToPrompt.length > 0 && (
        <div className="p-2.5 rounded-xl bg-cyan-950/35 border border-cyan-500/30 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-cyan-200 flex items-center gap-1.5">
              <Link2 className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
              <span>Review or read this login-required link as part of your test:</span>
            </span>
          </div>
          <div className="space-y-1.5">
            {linksToPrompt.map(lk => {
              const dueBadge = lk.noteObj ? formatReadingDueBadge(lk.noteObj) : null;
              const previews = lk.noteObj ? previewSrsIntervals(lk.noteObj, "reading") : null;
              return (
                <div
                  key={lk.id}
                  className={`px-2.5 py-1.5 rounded-lg border text-[11px] space-y-1.5 ${
                    lk.reviewCompleted
                      ? "bg-emerald-950/25 border-emerald-700/35"
                      : "bg-slate-900/75 border-cyan-500/25"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (lk.isSavedNote) {
                          onToggleLiveLinkAssignment(lk.id);
                        } else {
                          onToggleCustomStepLink(activeStepId);
                        }
                      }}
                      className="flex items-center gap-2 min-w-0 text-left cursor-pointer group"
                    >
                      <span className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border ${
                        lk.reviewCompleted
                          ? "bg-emerald-500 border-emerald-500 text-white"
                          : "border-cyan-400/60 group-hover:border-cyan-300"
                      }`}>
                        {lk.reviewCompleted && <Check className="w-3 h-3" />}
                      </span>
                      <span className={`font-medium truncate ${
                        lk.reviewCompleted ? "line-through text-slate-400" : "text-slate-100"
                      }`}>
                        {lk.title}
                      </span>
                      {dueBadge && (
                        <span className={`text-[9px] px-1.5 py-0.5 rounded font-semibold shrink-0 ${
                          !dueBadge.isDue ? "bg-emerald-500/20 text-emerald-300" : "bg-amber-500/20 text-amber-300"
                        }`}>
                          {dueBadge.label}
                        </span>
                      )}
                    </button>
                    <a
                      href={lk.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-cyan-600 hover:bg-cyan-500 text-white text-[10px] font-semibold whitespace-nowrap shrink-0"
                    >
                      <span>{lk.reviewCompleted ? "Reviewed ↗" : "Go read / review ↗"}</span>
                    </a>
                  </div>

                  {lk.isSavedNote && lk.noteObj && onSaveLiveReadingProgress && (lk.noteObj.readingProgressNote || editingReadingProgressId === lk.id) && (
                    <ReadingProgressNoteBar
                      noteId={lk.id}
                      progressNote={lk.noteObj.readingProgressNote}
                      updatedAt={lk.noteObj.readingProgressUpdatedAt}
                      itemTitle={lk.title}
                      onSaveProgress={onSaveLiveReadingProgress}
                      isEditing={editingReadingProgressId === lk.id}
                      onStartEdit={() => setEditingReadingProgressId(lk.id)}
                      onCloseEdit={() => setEditingReadingProgressId(null)}
                      tone="dark"
                      className="ml-6"
                    />
                  )}

                  {lk.isSavedNote && previews && (
                    <div className="flex flex-wrap items-center justify-between gap-1 pl-6">
                      <div className="flex flex-wrap items-center gap-1">
                        {(
                          [
                            { key: "again", label: "Again", cls: "bg-rose-500/15 hover:bg-rose-500/25 border-rose-500/35 text-rose-200" },
                            { key: "hard", label: "Hard", cls: "bg-amber-500/15 hover:bg-amber-500/25 border-amber-500/35 text-amber-200" },
                            { key: "good", label: "Good", cls: "bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-500/35 text-emerald-200" },
                            { key: "easy", label: "Easy", cls: "bg-cyan-500/15 hover:bg-cyan-500/25 border-cyan-500/35 text-cyan-200" }
                          ] as const
                        ).map(btn => (
                          <button
                            key={btn.key}
                            type="button"
                            onClick={() => onRateLiveReadingLink(lk.id, btn.key)}
                            className={`px-1.5 py-0.5 rounded border text-[9px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${btn.cls}`}
                          >
                            <span>{btn.label}</span>
                            <span className="opacity-75 font-mono">{previews[btn.key]}</span>
                          </button>
                        ))}
                      </div>

                      {onSaveLiveReadingProgress && !lk.noteObj?.readingProgressNote && editingReadingProgressId !== lk.id && (
                        <ReadingProgressTriggerButton
                          hasNote={false}
                          onClick={() => setEditingReadingProgressId(lk.id)}
                          tone="dark"
                        />
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 2. Multiple Choice Questions on Material */}
      <div className="p-2.5 rounded-xl bg-slate-950/70 border border-violet-500/30 space-y-2.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="text-[11px] font-bold text-violet-200 flex items-center gap-1.5">
            <Award className="w-3.5 h-3.5 text-amber-400" />
            <span>
              {activeSelfTest ? activeSelfTest.title : "Multiple-Choice Self Test"}
            </span>
          </span>
          <div className="flex items-center gap-1.5">
            {activeGoal && (
              <button
                type="button"
                onClick={onOpenHubTesterModal}
                className="px-2 py-1 rounded-lg bg-cyan-600/20 hover:bg-cyan-600/35 text-cyan-200 border border-cyan-500/35 text-[10px] font-semibold flex items-center gap-1 cursor-pointer"
                title="Upload a downloaded video & transcript text to generate notes and quiz questions"
              >
                <Upload className="w-3 h-3" />
                <span>Upload Video / Text</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onLoadOrGenerateSelfTest(true)}
              disabled={isGeneratingSelfTest}
              className="px-2 py-1 rounded-lg bg-violet-500/20 hover:bg-violet-500/35 text-violet-200 border border-violet-400/35 text-[10px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              {isGeneratingSelfTest ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <RefreshCw className="w-3 h-3" />
              )}
              <span>New Questions</span>
            </button>
            {activeSelfTest && onRemoveOrMoveActiveTest && !isGeneratingSelfTest && (
              <>
                {otherGoals.length > 0 && (
                  <select
                    aria-label="Move this quiz to another goal"
                    value=""
                    onChange={(e) => {
                      const targetId = e.target.value;
                      if (targetId) onRemoveOrMoveActiveTest(targetId);
                    }}
                    className="px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-200 border border-white/15 text-[10px] font-medium cursor-pointer max-w-[130px]"
                    title="Wrong goal? Move this quiz to another goal"
                  >
                    <option value="">Move quiz...</option>
                    {otherGoals.map(g => (
                      <option key={g.id} value={g.id}>
                        Move to {g.name}
                      </option>
                    ))}
                  </select>
                )}
                <button
                  type="button"
                  onClick={() => onRemoveOrMoveActiveTest()}
                  className="p-1 rounded-lg text-slate-400 hover:text-rose-300 hover:bg-rose-500/15 border border-transparent hover:border-rose-500/30 transition-colors cursor-pointer"
                  title="Delete this quiz from this goal and generate a new one"
                  aria-label="Delete this quiz"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1 flex-wrap">
          <span className="text-[10px] text-slate-400 mr-1">Mix:</span>
          {(
            [
              { id: "hybrid", label: "AI + Notes" },
              { id: "notes_only", label: "Notes Only" },
              { id: "ai_only", label: "AI Only" }
            ] as const
          ).map(opt => (
            <button
              key={opt.id}
              type="button"
              disabled={isGeneratingSelfTest}
              onClick={() => {
                setSelfTestSourceMode(opt.id);
                onLoadOrGenerateSelfTest(true, opt.id);
              }}
              className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border transition cursor-pointer disabled:opacity-50 ${
                selfTestSourceMode === opt.id
                  ? "bg-violet-600 border-violet-400 text-white"
                  : "bg-white/5 border-white/10 text-slate-300 hover:bg-white/10"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {selfTestError && (
          <p className="text-[11px] text-rose-300 bg-rose-950/30 border border-rose-500/30 rounded-lg p-2">
            {selfTestError}
          </p>
        )}

        {isGeneratingSelfTest ? (
          <div className="py-5 text-center space-y-2 text-xs text-slate-300">
            <Loader2 className="w-5 h-5 animate-spin text-violet-400 mx-auto" />
            <p>Building multiple-choice questions from your study material...</p>
          </div>
        ) : activeSelfTest && activeSelfTest.questions.length > 0 ? (
          <div className="space-y-3 max-h-64 overflow-y-auto pr-1">
            {activeSelfTest.questions.map((q, qIdx) => {
              const isMultiSelect = isMultiSelectQuestion(q);
              const expectedCorrectIndices = getQuestionCorrectIndices(q);
              const picked = selfTestAnswers[q.id];
              const pickedMulti = selfTestMultiAnswers[q.id] || [];
              const isQuestionCorrect = isQuestionAnswerCorrect(q, picked, pickedMulti);
              const correctText = formatQuestionCorrectAnswerText(q);
              const userPickedText = formatQuestionUserAnswerText(q, picked, pickedMulti);
              return (
                <div key={q.id} className="p-2.5 rounded-lg bg-white/[0.03] border border-white/10 space-y-2 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-semibold text-slate-100 leading-snug">
                      {qIdx + 1}. {q.question}
                    </p>
                    <div className="flex items-center gap-1 shrink-0">
                      {isMultiSelect && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded font-semibold whitespace-nowrap border bg-blue-500/15 text-blue-200 border-blue-400/35">
                          Select all
                        </span>
                      )}
                      {q.sourceLabel && (
                        <span
                          className={`text-[9px] px-1.5 py-0.5 rounded font-semibold whitespace-nowrap shrink-0 border ${
                            q.sourceType === "note"
                              ? "bg-teal-500/15 text-teal-200 border-teal-400/35"
                              : "bg-indigo-500/15 text-indigo-200 border-indigo-400/35"
                          }`}
                        >
                          {q.sourceLabel}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="space-y-1">
                    {q.options.map((opt, optIdx) => {
                      const isSelected = isMultiSelect
                        ? pickedMulti.includes(optIdx)
                        : picked === optIdx;
                      const isCorrectOpt = expectedCorrectIndices.includes(optIdx);
                      let optionStyle = "bg-white/5 border-white/10 text-slate-300 hover:bg-white/10";
                      if (selfTestSubmitted) {
                        if (isCorrectOpt) {
                          optionStyle = "bg-emerald-500/20 border-emerald-400/60 text-emerald-200 font-semibold";
                        } else if (isSelected && !isCorrectOpt) {
                          optionStyle = "bg-rose-500/20 border-rose-400/60 text-rose-200";
                        } else {
                          optionStyle = "bg-white/[0.02] border-white/5 text-slate-500";
                        }
                      } else if (isSelected) {
                        optionStyle = isMultiSelect
                          ? "bg-blue-600/30 border-blue-400 text-white font-semibold"
                          : "bg-violet-600/30 border-violet-400 text-white font-semibold";
                      }

                      return (
                        <button
                          key={optIdx}
                          type="button"
                          disabled={selfTestSubmitted}
                          onClick={() => {
                            if (isMultiSelect) {
                              setSelfTestMultiAnswers(prev => {
                                const cur = prev[q.id] || [];
                                const next = cur.includes(optIdx)
                                  ? cur.filter(i => i !== optIdx)
                                  : [...cur, optIdx].sort((a, b) => a - b);
                                return { ...prev, [q.id]: next };
                              });
                            } else {
                              setSelfTestAnswers(prev => ({ ...prev, [q.id]: optIdx }));
                            }
                          }}
                          className={`w-full text-left px-2.5 py-1.5 rounded-lg border text-[11px] transition flex items-center gap-2 cursor-pointer disabled:cursor-default ${optionStyle}`}
                        >
                          {isMultiSelect && (
                            <span
                              className={`w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 ${
                                selfTestSubmitted && isCorrectOpt
                                  ? "bg-emerald-500/30 border-emerald-300 text-emerald-100"
                                  : selfTestSubmitted && isSelected && !isCorrectOpt
                                  ? "bg-rose-500/30 border-rose-300 text-rose-100"
                                  : isSelected
                                  ? "bg-blue-500 border-blue-300 text-white"
                                  : "border-white/25 bg-black/20 text-transparent"
                              }`}
                            >
                              {(isSelected || (selfTestSubmitted && isCorrectOpt)) && (
                                <Check className="w-2.5 h-2.5" />
                              )}
                            </span>
                          )}
                          <span className="font-mono text-[10px] opacity-75 shrink-0">
                            {String.fromCharCode(65 + optIdx)}.
                          </span>
                          <span className="flex-1">{opt}</span>
                        </button>
                      );
                    })}
                  </div>
                  {selfTestSubmitted && q.explanation && (
                    <div className="bg-black/30 px-2.5 py-1.5 rounded border border-white/10">
                      <FormattedStudyText
                        text={q.explanation}
                        className="!text-[10.5px] !text-slate-300"
                      />
                    </div>
                  )}
                  {selfTestSubmitted && !isQuestionCorrect && (() => {
                    const allNotes = activeGoal?.knowledgeHub?.notes || [];
                    const rawMatched = findMatchingNotesForQuestion(
                      q.question,
                      q.explanation || "",
                      correctText,
                      allNotes,
                      2
                    );
                    const matchedNotes = mergeMatchedNotesWithGenerated(
                      rawMatched,
                      generatedSelfTestLessonNoteByQId[q.id],
                      allNotes,
                      3
                    );
                    const standaloneLesson = !activeGoal ? standaloneGeneratedLessonsByQId[q.id] : undefined;
                    const isGeneratingThis = generatingSelfTestLessonTarget?.qId === q.id;
                    const genError = selfTestLessonErrorByQId[q.id];

                    if (matchedNotes.length > 0) {
                      return (
                        <div className="p-2 rounded-lg bg-amber-950/35 border border-amber-500/30 space-y-1.5">
                          <span className="text-[10px] font-bold text-amber-300 flex items-center gap-1">
                            <BookOpen className="w-3 h-3" />
                            <span>Review From Your Notes (click to open):</span>
                          </span>
                          <div className="space-y-1">
                            {matchedNotes.map(mn => (
                              <div
                                key={mn.id}
                                className="flex items-center justify-between gap-2 rounded-md bg-black/25 hover:bg-amber-500/15 border border-amber-500/20 hover:border-amber-400/50 transition px-2 py-1"
                              >
                                <button
                                  type="button"
                                  onClick={() => onOpenSavedNoteFromSelfTest(mn.id)}
                                  title="Open this saved note"
                                  className="flex items-center gap-1.5 min-w-0 flex-1 text-left text-[10.5px] text-amber-100 hover:text-white cursor-pointer group/stnote"
                                >
                                  <span className="truncate group-hover/stnote:underline">• {mn.title}</span>
                                  <span className="text-[9.5px] font-semibold text-amber-300 shrink-0 inline-flex items-center gap-0.5">
                                    <span>Open Note</span>
                                    <ArrowRight className="w-2.5 h-2.5" />
                                  </span>
                                </button>
                                {mn.url && isSafePublicHttpUrl(mn.url) && (
                                  <a
                                    href={mn.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    onClick={(e) => e.stopPropagation()}
                                    className="text-[10px] text-cyan-300 hover:underline shrink-0 inline-flex items-center gap-0.5"
                                  >
                                    <span>Link</span>
                                    <ExternalLink className="w-2.5 h-2.5" />
                                  </a>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    }

                    if (standaloneLesson) {
                      return (
                        <div className="p-2.5 rounded-lg bg-violet-950/35 border border-violet-500/35 space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10.5px] font-bold text-violet-200 flex items-center gap-1">
                              <Sparkles className="w-3 h-3 text-amber-300 shrink-0" />
                              <span>{standaloneLesson.title}</span>
                            </span>
                          </div>
                          <div className="max-h-40 overflow-y-auto pr-1 text-slate-200 [&_p]:text-slate-200 [&_li]:text-slate-200">
                            <FormattedStudyText
                              text={standaloneLesson.content}
                              richContent={standaloneLesson.richContentHtml}
                              className="text-[10.5px]"
                            />
                          </div>
                        </div>
                      );
                    }

                    return (
                      <div className="p-2 rounded-lg bg-amber-950/30 border border-amber-500/25 space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[10px] font-semibold text-amber-200 flex items-center gap-1">
                            <BookOpen className="w-3 h-3 text-amber-300 shrink-0" />
                            <span>No saved note for this topic yet — generate &amp; save:</span>
                          </span>
                          <div className="flex items-center gap-1 flex-wrap">
                            {(["lesson", "lecture", "note"] as TopicLessonStyle[]).map(style => {
                              const isThisSpinning =
                                isGeneratingThis && generatingSelfTestLessonTarget?.style === style;
                              return (
                                <button
                                  key={style}
                                  type="button"
                                  disabled={Boolean(generatingSelfTestLessonTarget)}
                                  onClick={() =>
                                    onGenerateLessonForSelfTestQuestion(
                                      q,
                                      userPickedText,
                                      style
                                    )
                                  }
                                  className="px-2 py-0.5 rounded bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  {isThisSpinning ? (
                                    <Loader2 className="w-2.5 h-2.5 animate-spin" />
                                  ) : (
                                    <Sparkles className="w-2.5 h-2.5 text-amber-200" />
                                  )}
                                  <span>
                                    AI {style === "lesson" ? "Lesson" : style === "lecture" ? "Lecture" : "Note"}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                        {isGeneratingThis && (
                          <p className="text-[10px] text-violet-200 flex items-center gap-1">
                            <Loader2 className="w-3 h-3 animate-spin" />
                            <span>Generating &amp; saving topic study material...</span>
                          </p>
                        )}
                        {genError && (
                          <p className="text-[10px] text-rose-200 bg-rose-950/50 border border-rose-500/35 rounded px-2 py-1">
                            {genError}
                          </p>
                        )}
                      </div>
                    );
                  })()}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="text-center py-3">
            <button
              type="button"
              onClick={() => onLoadOrGenerateSelfTest(false)}
              className="px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold cursor-pointer"
            >
              Load Multiple-Choice Questions
            </button>
          </div>
        )}

        {selfTestSubmitted && activeSelfTest && activeSelfTest.questions.length > 0 && (
          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-[10.5px] text-cyan-200 font-semibold flex items-center gap-1">
                <BookOpen className="w-3.5 h-3.5 text-cyan-400" />
                <span>
                  {activeSelfTest.questions.some(q => !isQuestionAnswerCorrect(q, selfTestAnswers[q.id], selfTestMultiAnswers[q.id]))
                    ? "Missed questions? Get targeted readings & save them:"
                    : "Want deeper follow-up reading?"}
                </span>
              </span>
              <button
                type="button"
                disabled={isGeneratingSelfTestReadings}
                onClick={onGenerateSelfTestReadings}
                className="px-2.5 py-1 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                {isGeneratingSelfTestReadings ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <Sparkles className="w-3 h-3 text-amber-200" />
                )}
                <span>
                  {isGeneratingSelfTestReadings ? "Finding Readings..." : "AI Recommend Readings"}
                </span>
              </button>
            </div>

            {selfTestReadingRecs.length > 0 && (
              <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                {selfTestReadingRecs.map(rec => {
                  const saved = isRecommendationSaved(rec, activeGoal?.knowledgeHub?.notes || []);
                  return (
                    <div
                      key={rec.id}
                      className="p-2 rounded-lg bg-cyan-950/35 border border-cyan-500/30 space-y-1 text-[11px]"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-semibold text-cyan-100 leading-snug">{rec.title}</span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <a
                            href={getRecommendationOpenUrl(rec)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-cyan-200 text-[10px] font-semibold inline-flex items-center gap-0.5"
                          >
                            <ExternalLink className="w-2.5 h-2.5" />
                            <span>Read</span>
                          </a>
                          {activeGoal && (
                            <button
                              type="button"
                              disabled={saved}
                              onClick={() => onSaveSelfTestReading(rec)}
                              className={`px-2 py-0.5 rounded text-[10px] font-semibold inline-flex items-center gap-0.5 cursor-pointer ${
                                saved
                                  ? "bg-emerald-500/25 text-emerald-200 border border-emerald-400/40 cursor-default"
                                  : "bg-cyan-600 hover:bg-cyan-500 text-white"
                              }`}
                            >
                              {saved ? <Check className="w-2.5 h-2.5" /> : <Plus className="w-2.5 h-2.5" />}
                              <span>{saved ? "Saved" : "Save"}</span>
                            </button>
                          )}
                        </div>
                      </div>
                      <p className="text-[10px] text-slate-300 leading-snug">{rec.whyItHelps}</p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {activeSelfTest && activeSelfTest.questions.length > 0 && (
          <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-white/10">
            {selfTestSubmitted ? (
              <>
                <span className="text-xs font-bold text-emerald-300 tabular-nums">
                  Score: {activeSelfTest.lastScoreFraction} ({activeSelfTest.lastScore}%)
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onLoadOrGenerateSelfTest(true)}
                    className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-slate-200 text-[11px] font-semibold cursor-pointer"
                  >
                    Retry / New Quiz
                  </button>
                  <button
                    type="button"
                    onClick={onCompleteAndAdvancePhase}
                    className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold cursor-pointer"
                  >
                    {isLastStep ? "Finish Session ✓" : "Complete & Next Phase →"}
                  </button>
                </div>
              </>
            ) : (() => {
              const answeredSelfTestCount = activeSelfTest.questions.filter(q =>
                isMultiSelectQuestion(q)
                  ? (selfTestMultiAnswers[q.id]?.length || 0) > 0
                  : selfTestAnswers[q.id] !== undefined
              ).length;
              return (
                <>
                  <span className="text-[10px] text-slate-400 tabular-nums">
                    {answeredSelfTestCount}/{activeSelfTest.questions.length} answered
                  </span>
                  <button
                    type="button"
                    disabled={answeredSelfTestCount < activeSelfTest.questions.length}
                    onClick={onSubmitSelfTest}
                    className="px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white text-[11px] font-bold cursor-pointer"
                  >
                    Submit Answers
                  </button>
                </>
              );
            })()}
          </div>
        )}
      </div>
    </div>
  );
};
