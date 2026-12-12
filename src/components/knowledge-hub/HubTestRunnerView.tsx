import React from "react";
import {
  ArrowRight,
  Award,
  BookOpen,
  Check,
  CheckCircle2,
  ExternalLink,
  Lightbulb,
  Loader2,
  RotateCw,
  Sparkles,
  XCircle
} from "lucide-react";
import { Goal, GoalKnowledgeHub, KnowledgeTestArtifact } from "../../types";
import {
  formatQuestionCorrectAnswerText,
  formatQuestionUserAnswerText,
  getQuestionCorrectIndices,
  isMultiSelectQuestion,
  isQuestionAnswerCorrect
} from "../../lib/studyNotesContext";
import {
  findMatchingNotesForQuestion,
  isSafePublicHttpUrl,
  mergeMatchedNotesWithGenerated,
  TopicLessonStyle
} from "../../lib/readingSuggestions";
import { resolveNoteTableData } from "../../lib/tableNote";
import { StudyNoteTableView } from "../TableNoteEditor";
import { FormattedStudyText } from "../StudyNoteTextEditor";

interface MissedQuestionPayloadItem {
  question: string;
  correctAnswer: string;
  userAnswer: string;
  explanation: string;
}

interface HubTestRunnerViewProps {
  goal: Goal;
  currentHub: GoalKnowledgeHub;
  activeTest: KnowledgeTestArtifact;
  currentQuestionIndex: number;
  selectedOptionIndex: number | null;
  selectedMultiIndices: number[];
  isAnswerSubmitted: boolean;
  testUserAnswers: { [qIndex: number]: number };
  testUserMultiAnswers: { [qIndex: number]: number[] };
  isTestCompleted: boolean;
  previewReviewNoteId: string | null;
  setPreviewReviewNoteId: React.Dispatch<React.SetStateAction<string | null>>;
  isGeneratingReadings: boolean;
  generatingLessonQKey: string | null;
  topicLessonStyle: TopicLessonStyle;
  generatedLessonNoteByQKey: Record<string, string>;
  topicLessonErrorByQKey: Record<string, string>;
  formatCategoryLabel: (cat: string) => string;
  onExitTest: () => void;
  onRetakeTest: (test: KnowledgeTestArtifact) => void;
  onSelectOption: (optIndex: number) => void;
  onToggleMultiOption: (optIndex: number) => void;
  onSubmitQuestionAnswer: () => void;
  onNextQuestion: () => void;
  onOpenSavedNote: (noteId: string, fromTest?: boolean) => void;
  onGenerateReadingRecommendations: (missedItems: MissedQuestionPayloadItem[], label?: string) => void;
  onGenerateTopicLessonForQuestion: (
    qKey: string,
    payload: MissedQuestionPayloadItem,
    style: TopicLessonStyle
  ) => void;
  renderReadingRecommendationsPanel: () => React.ReactNode;
}

export const HubTestRunnerView: React.FC<HubTestRunnerViewProps> = ({
  goal,
  currentHub,
  activeTest,
  currentQuestionIndex,
  selectedOptionIndex,
  selectedMultiIndices,
  isAnswerSubmitted,
  testUserAnswers,
  testUserMultiAnswers,
  isTestCompleted,
  previewReviewNoteId,
  setPreviewReviewNoteId,
  isGeneratingReadings,
  generatingLessonQKey,
  topicLessonStyle,
  generatedLessonNoteByQKey,
  topicLessonErrorByQKey,
  formatCategoryLabel,
  onExitTest,
  onRetakeTest,
  onSelectOption,
  onToggleMultiOption,
  onSubmitQuestionAnswer,
  onNextQuestion,
  onOpenSavedNote,
  onGenerateReadingRecommendations,
  onGenerateTopicLessonForQuestion,
  renderReadingRecommendationsPanel
}) => {
  return (
    <div className="max-w-3xl mx-auto space-y-6 animate-fadeIn">
      {/* Test Top Nav */}
      <div className="flex items-center justify-between p-4 rounded-xl bg-slate-50 border border-indigo-200 dark:bg-[#161828] dark:border-indigo-900/40">
        <div>
          <span className="text-xs font-semibold text-indigo-700 dark:text-indigo-400 uppercase tracking-wider">
            Active Diagnostic Assessment
          </span>
          <h3 className="text-lg font-bold text-slate-900 dark:text-white">{activeTest.title}</h3>
        </div>

        <div className="flex items-center gap-3">
          <div className="text-right tabular-nums">
            <span className="text-xs text-slate-500 dark:text-slate-400">Progress</span>
            <p className="text-sm font-bold text-indigo-700 dark:text-indigo-300">
              Question {currentQuestionIndex + 1} of {activeTest.questions.length}
            </p>
          </div>
          <button
            type="button"
            onClick={onExitTest}
            className="px-3 py-1.5 text-xs text-slate-700 hover:text-slate-900 bg-white hover:bg-slate-100 border border-slate-300 dark:border-transparent dark:text-slate-400 dark:hover:text-white dark:bg-slate-800 rounded-lg cursor-pointer"
          >
            Exit Test
          </button>
        </div>
      </div>

      {/* Test Finished Score Card */}
      {isTestCompleted ? (
        <div className="p-6 sm:p-8 rounded-2xl bg-gradient-to-b from-indigo-50 via-white to-slate-50 border border-indigo-200 dark:from-[#1b1c35] dark:via-[#15162c] dark:to-[#121324] dark:border-indigo-500/40 text-center space-y-6 shadow-xl dark:shadow-2xl">
          <div className="w-20 h-20 mx-auto rounded-full bg-indigo-100 border-2 border-indigo-400 flex items-center justify-center text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">
            <Award className="w-10 h-10" />
          </div>

          <div>
            <h4 className="text-2xl font-bold text-slate-900 dark:text-white">Assessment Complete!</h4>
            <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
              Diagnostic knowledge evaluation recorded for {goal.name}
            </p>
          </div>

          <div className="grid grid-cols-3 gap-4 max-w-md mx-auto tabular-nums">
            <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-sm dark:shadow-none dark:bg-slate-900/60 dark:border-slate-800">
              <span className="text-xs text-slate-500 dark:text-slate-400">Final Score</span>
              <p className="text-2xl font-bold text-emerald-700 dark:text-emerald-400">{activeTest.lastScore}%</p>
            </div>
            <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-sm dark:shadow-none dark:bg-slate-900/60 dark:border-slate-800">
              <span className="text-xs text-slate-500 dark:text-slate-400">Correct</span>
              <p className="text-2xl font-bold text-indigo-700 dark:text-indigo-300">{activeTest.lastScoreFraction}</p>
            </div>
            <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-sm dark:shadow-none dark:bg-slate-900/60 dark:border-slate-800">
              <span className="text-xs text-slate-500 dark:text-slate-400">Mastery</span>
              <p className="text-sm font-bold text-amber-700 dark:text-amber-400 mt-1">
                {(activeTest.lastScore || 0) >= 80 ? "Distinction" : (activeTest.lastScore || 0) >= 60 ? "Proficient" : "Needs Review"}
              </p>
            </div>
          </div>

          {(() => {
            const missedItems = activeTest.questions
              .map((q, idx) => ({
                q,
                idx,
                userChoice: testUserAnswers[idx],
                userMulti: testUserMultiAnswers[idx]
              }))
              .filter(item => !isQuestionAnswerCorrect(item.q, item.userChoice, item.userMulti));

            const missedPayload = missedItems.map(({ q, userChoice, userMulti }) => ({
              question: q.question,
              correctAnswer: formatQuestionCorrectAnswerText(q),
              userAnswer: formatQuestionUserAnswerText(q, userChoice, userMulti),
              explanation: q.explanation || ""
            }));

            return (
              <div className="space-y-4 text-left pt-2">
                {missedItems.length > 0 ? (
                  <div className="p-4 rounded-xl bg-amber-50/90 border border-amber-200 dark:bg-amber-950/20 dark:border-amber-700/35 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <BookOpen className="w-4 h-4 text-amber-700 dark:text-amber-300 shrink-0" />
                        <h5 className="text-xs sm:text-sm font-bold text-amber-950 dark:text-amber-200">
                          Missed Questions &amp; Material to Review ({missedItems.length})
                        </h5>
                      </div>
                      <button
                        type="button"
                        disabled={isGeneratingReadings}
                        onClick={() =>
                          onGenerateReadingRecommendations(
                            missedPayload,
                            `Missed Questions (${missedItems.length}) · ${activeTest.title}`
                          )
                        }
                        className="keep-white px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-[11px] font-semibold text-white !text-white inline-flex items-center gap-1.5 cursor-pointer shadow-sm"
                      >
                        {isGeneratingReadings ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="w-3.5 h-3.5 text-amber-200" />
                        )}
                        <span>
                          {isGeneratingReadings
                            ? "Generating Readings..."
                            : "AI Recommend Readings for Missed"}
                        </span>
                      </button>
                    </div>

                    <div className="space-y-2.5">
                      {missedItems.map(({ q, idx, userChoice, userMulti }) => {
                        const qKey = `score_${q.id || idx}`;
                        const correctAnswerText = formatQuestionCorrectAnswerText(q);
                        const userAnswerText = formatQuestionUserAnswerText(q, userChoice, userMulti);
                        const rawMatched = findMatchingNotesForQuestion(
                          q.question,
                          q.explanation || "",
                          correctAnswerText,
                          currentHub.notes,
                          2
                        );
                        const matchingNotes = mergeMatchedNotesWithGenerated(
                          rawMatched,
                          generatedLessonNoteByQKey[qKey],
                          currentHub.notes,
                          3
                        );
                        const isGeneratingThis = generatingLessonQKey === qKey;
                        const genError = topicLessonErrorByQKey[qKey];
                        return (
                          <div
                            key={q.id}
                            className="p-3 rounded-xl bg-white dark:bg-slate-900/75 border border-amber-200/80 dark:border-amber-800/30 space-y-2"
                          >
                            <p className="text-xs font-semibold text-slate-900 dark:text-white leading-snug">
                              Q{idx + 1}: {q.question}
                            </p>
                            <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px]">
                              {userAnswerText && (
                                <span className="text-rose-700 dark:text-rose-300">
                                  Your answer: <strong>{userAnswerText}</strong>
                                </span>
                              )}
                              <span className="text-emerald-700 dark:text-emerald-300">
                                Correct: <strong>{correctAnswerText}</strong>
                              </span>
                            </div>

                            {matchingNotes.length > 0 ? (
                              <div className="pt-1.5 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
                                <span className="text-[10px] font-bold uppercase tracking-wider text-teal-700 dark:text-teal-300 block">
                                  Suggested From Your Notes (click to open saved note):
                                </span>
                                {matchingNotes.map((mn) => (
                                  <div
                                    key={mn.id}
                                    className="p-2 rounded-lg bg-teal-50/80 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-800/35 space-y-1 hover:border-teal-400 dark:hover:border-teal-500/60 transition-colors"
                                  >
                                    <div className="flex items-center justify-between gap-2">
                                      <button
                                        type="button"
                                        onClick={() => onOpenSavedNote(mn.id, true)}
                                        title="Open this saved note in Study Notes"
                                        className="flex items-center gap-1.5 min-w-0 flex-1 text-left group/note cursor-pointer"
                                      >
                                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-teal-100 text-teal-800 dark:bg-teal-900/60 dark:text-teal-200 uppercase font-semibold shrink-0">
                                          {formatCategoryLabel(mn.category)}
                                        </span>
                                        <span className="text-xs font-semibold text-teal-950 dark:text-teal-100 group-hover/note:text-teal-700 dark:group-hover/note:text-amber-300 group-hover/note:underline truncate">
                                          {mn.title}
                                        </span>
                                        <span className="text-[10px] font-semibold text-teal-700 dark:text-teal-300 shrink-0 inline-flex items-center gap-0.5 opacity-80 group-hover/note:opacity-100">
                                          <span>Open Note</span>
                                          <ArrowRight className="w-2.5 h-2.5" />
                                        </span>
                                      </button>
                                      <div className="flex items-center gap-2 shrink-0">
                                        {mn.url && isSafePublicHttpUrl(mn.url) && (
                                          <a
                                            href={mn.url}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            onClick={(e) => e.stopPropagation()}
                                            className="text-[10px] font-semibold text-cyan-700 hover:underline dark:text-cyan-300 inline-flex items-center gap-0.5"
                                          >
                                            <span>Link</span>
                                            <ExternalLink className="w-2.5 h-2.5" />
                                          </a>
                                        )}
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setPreviewReviewNoteId(prev => (prev === mn.id ? null : mn.id));
                                          }}
                                          className="text-[10px] font-semibold text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white underline cursor-pointer"
                                        >
                                          {previewReviewNoteId === mn.id ? "Hide" : "Quick Preview"}
                                        </button>
                                      </div>
                                    </div>
                                    {previewReviewNoteId === mn.id && (
                                      mn.category === "table" && resolveNoteTableData(mn) ? (
                                        <div className="pt-1.5 border-t border-teal-200/70 dark:border-teal-800/40">
                                          <StudyNoteTableView
                                            headers={resolveNoteTableData(mn)!.headers}
                                            rows={resolveNoteTableData(mn)!.rows}
                                            compact
                                          />
                                        </div>
                                      ) : (
                                        <div className="pt-1 border-t border-teal-200/70 dark:border-teal-800/40 max-h-32 overflow-y-auto custom-scrollbar">
                                          <FormattedStudyText
                                            text={mn.definition || mn.answer || mn.urlNotes || mn.content}
                                            richContent={mn.richContentHtml}
                                            preserveCodeWhitespace={mn.category === "code_snippet"}
                                            className="text-[11px]"
                                          />
                                        </div>
                                      )
                                    )}
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="text-[11px] text-amber-900 dark:text-amber-200/90 font-medium">
                                    No saved note covers this topic yet. Generate study material &amp; save to Notes:
                                  </span>
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    {(["lesson", "lecture", "note"] as TopicLessonStyle[]).map(style => (
                                      <button
                                        key={style}
                                        type="button"
                                        disabled={Boolean(generatingLessonQKey)}
                                        onClick={() =>
                                          onGenerateTopicLessonForQuestion(
                                            qKey,
                                            {
                                              question: q.question,
                                              correctAnswer: correctAnswerText,
                                              userAnswer: userAnswerText,
                                              explanation: q.explanation || ""
                                            },
                                            style
                                          )
                                        }
                                        className="keep-white px-2.5 py-1 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-[10.5px] font-semibold !text-white inline-flex items-center gap-1 cursor-pointer shadow-xs"
                                      >
                                        {isGeneratingThis && topicLessonStyle === style ? (
                                          <Loader2 className="w-3 h-3 animate-spin" />
                                        ) : (
                                          <Sparkles className="w-3 h-3 text-amber-200" />
                                        )}
                                        <span className="capitalize">AI {style === "note" ? "Note" : style}</span>
                                      </button>
                                    ))}
                                  </div>
                                </div>
                                {isGeneratingThis && (
                                  <p className="text-[10.5px] text-violet-700 dark:text-violet-300 flex items-center gap-1.5">
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                    <span>Generating &amp; saving study material on this topic...</span>
                                  </p>
                                )}
                                {genError && (
                                  <p className="text-[11px] text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/40 rounded-lg px-2.5 py-1.5">
                                    {genError}
                                  </p>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 dark:bg-emerald-950/25 dark:border-emerald-800/35 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-medium text-emerald-900 dark:text-emerald-200">
                      Perfect score! Want deeper reading material to master the next level?
                    </span>
                    <button
                      type="button"
                      disabled={isGeneratingReadings}
                      onClick={() => onGenerateReadingRecommendations([], `Next-Level Reading · ${goal.name}`)}
                      className="keep-white px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-[11px] font-semibold text-white !text-white inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Generate Reading Recommendations</span>
                    </button>
                  </div>
                )}

                {renderReadingRecommendationsPanel()}
              </div>
            );
          })()}

          <div className="flex items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => onRetakeTest(activeTest)}
              className="keep-white px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white !text-white shadow-lg shadow-indigo-500/20 dark:shadow-indigo-900/40 inline-flex items-center gap-2 cursor-pointer"
            >
              <RotateCw className="w-4 h-4" />
              <span>Retake Assessment</span>
            </button>
            <button
              type="button"
              onClick={onExitTest}
              className="px-5 py-2.5 rounded-xl bg-slate-200 hover:bg-slate-300 text-xs font-semibold text-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-200 cursor-pointer"
            >
              Back to Test Bank
            </button>
          </div>
        </div>
      ) : (
        /* Active Question Card */
        <div className="p-6 rounded-2xl bg-white border border-slate-200 dark:bg-[#141727] dark:border-indigo-900/30 space-y-6 shadow-md dark:shadow-xl">
          {(() => {
            const q = activeTest.questions[currentQuestionIndex];
            const isMultiSelect = isMultiSelectQuestion(q);
            const expectedCorrectIndices = getQuestionCorrectIndices(q);
            const isCurrentCorrect = isQuestionAnswerCorrect(
              q,
              selectedOptionIndex ?? undefined,
              selectedMultiIndices
            );
            const currentCorrectText = formatQuestionCorrectAnswerText(q);
            const currentUserAnswerText = formatQuestionUserAnswerText(
              q,
              selectedOptionIndex ?? undefined,
              selectedMultiIndices
            );
            return (
              <>
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-xs font-mono font-semibold text-indigo-700 dark:text-indigo-400">
                      Question {currentQuestionIndex + 1}
                    </span>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {isMultiSelect && (
                        <span className="text-[10px] px-2 py-0.5 rounded font-semibold border bg-blue-50 text-blue-800 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-700/40">
                          Select all that apply
                        </span>
                      )}
                      {q.sourceLabel && (
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded font-semibold border ${
                            q.sourceType === "note"
                              ? "bg-teal-50 text-teal-800 border-teal-200 dark:bg-teal-950/60 dark:text-teal-300 dark:border-teal-700/40"
                              : "bg-indigo-50 text-indigo-800 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-700/40"
                          }`}
                        >
                          {q.sourceLabel}
                        </span>
                      )}
                      <span className={`text-[10px] px-2 py-0.5 rounded uppercase font-semibold tracking-wider ${
                        q.difficulty === "hard"
                          ? "bg-rose-100 text-rose-800 border border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/40"
                          : q.difficulty === "medium"
                          ? "bg-amber-100 text-amber-800 border border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/40"
                          : "bg-emerald-100 text-emerald-800 border border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/40"
                      }`}>
                        {q.difficulty || "medium"}
                      </span>
                    </div>
                  </div>
                  <h4 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white leading-relaxed">
                    {q.question}
                  </h4>
                </div>

                {/* Answer Options */}
                <div className="space-y-2.5">
                  {q.options.map((option, optIdx) => {
                    const isSelected = isMultiSelect
                      ? selectedMultiIndices.includes(optIdx)
                      : selectedOptionIndex === optIdx;
                    const isCorrect = expectedCorrectIndices.includes(optIdx);

                    let btnClasses = "w-full text-left p-4 rounded-xl border text-sm font-medium transition-all flex items-center justify-between cursor-pointer disabled:cursor-default ";

                    if (!isAnswerSubmitted) {
                      btnClasses += isSelected
                        ? isMultiSelect
                          ? "bg-blue-50 border-blue-500 text-blue-950 shadow-md shadow-blue-500/10 dark:bg-blue-600/20 dark:border-blue-500 dark:text-white dark:shadow-blue-900/30"
                          : "bg-indigo-50 border-indigo-500 text-indigo-950 shadow-md shadow-indigo-500/10 dark:bg-indigo-600/20 dark:border-indigo-500 dark:text-white dark:shadow-indigo-900/30"
                        : "bg-slate-50 border-slate-200 text-slate-800 hover:border-slate-300 hover:bg-slate-100 dark:bg-slate-900/60 dark:border-slate-800/80 dark:text-slate-300 dark:hover:border-slate-600 dark:hover:bg-slate-900";
                    } else {
                      if (isCorrect) {
                        btnClasses += "bg-emerald-50 border-emerald-500 text-emerald-950 shadow-md shadow-emerald-500/10 dark:bg-emerald-950/70 dark:border-emerald-500 dark:text-emerald-200 dark:shadow-emerald-950/40";
                      } else if (isSelected && !isCorrect) {
                        btnClasses += "bg-rose-50 border-rose-500 text-rose-950 shadow-md shadow-rose-500/10 dark:bg-rose-950/70 dark:border-rose-500 dark:text-rose-200 dark:shadow-rose-950/40";
                      } else {
                        btnClasses += "bg-slate-50/70 border-slate-200 text-slate-400 opacity-70 dark:bg-slate-900/40 dark:border-slate-800/40 dark:text-slate-500 dark:opacity-60";
                      }
                    }

                    return (
                      <button
                        key={optIdx}
                        type="button"
                        onClick={() => (isMultiSelect ? onToggleMultiOption(optIdx) : onSelectOption(optIdx))}
                        disabled={isAnswerSubmitted}
                        className={btnClasses}
                      >
                        <div className="flex items-center gap-3">
                          {isMultiSelect && (
                            <span
                              className={`w-5 h-5 rounded border flex items-center justify-center shrink-0 ${
                                isAnswerSubmitted && isCorrect
                                  ? isSelected
                                    ? "keep-white bg-emerald-600 border-emerald-600 text-white !text-white"
                                    : "bg-emerald-100 dark:bg-emerald-900/50 border-emerald-500 text-emerald-700 dark:text-emerald-300"
                                  : isAnswerSubmitted && isSelected && !isCorrect
                                  ? "keep-white bg-rose-600 border-rose-600 text-white !text-white"
                                  : isSelected
                                  ? "keep-white bg-blue-600 border-blue-600 text-white !text-white"
                                  : "bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-600 text-transparent"
                              }`}
                            >
                              {(isSelected || (isAnswerSubmitted && isCorrect)) && (
                                <Check className="w-3.5 h-3.5" />
                              )}
                            </span>
                          )}
                          <span className="w-6 h-6 rounded-lg bg-white border border-slate-300 text-slate-700 dark:bg-black/40 dark:border-white/10 dark:text-slate-200 flex items-center justify-center text-xs font-mono font-bold shrink-0">
                            {String.fromCharCode(65 + optIdx)}
                          </span>
                          <span>{option}</span>
                        </div>

                        {isAnswerSubmitted && (
                          <div>
                            {isCorrect && <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />}
                            {isSelected && !isCorrect && <XCircle className="w-5 h-5 text-rose-600 dark:text-rose-400" />}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Explanation Card after submission */}
                {isAnswerSubmitted && (
                  <div className="space-y-3 animate-fadeIn">
                    <div className="p-4 rounded-xl bg-indigo-50 border border-indigo-200 dark:bg-indigo-950/40 dark:border-indigo-700/30 space-y-2">
                      <div className="flex items-center gap-2 text-xs font-semibold text-indigo-800 dark:text-indigo-300">
                        <Lightbulb className="w-4 h-4 text-amber-600 dark:text-amber-300" />
                        <span>Explanation &amp; Concept Application</span>
                      </div>
                      <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                        {q.explanation}
                      </p>
                    </div>

                    {!isCurrentCorrect && (() => {
                      const qKey = `active_${q.id || currentQuestionIndex}`;
                      const rawMatched = findMatchingNotesForQuestion(
                        q.question,
                        q.explanation || "",
                        currentCorrectText,
                        currentHub.notes,
                        3
                      );
                      const matchingNotes = mergeMatchedNotesWithGenerated(
                        rawMatched,
                        generatedLessonNoteByQKey[qKey],
                        currentHub.notes,
                        3
                      );
                      const isGeneratingThis = generatingLessonQKey === qKey;
                      const genError = topicLessonErrorByQKey[qKey];
                      return (
                        <div className="p-4 rounded-xl bg-amber-50/90 border border-amber-200 dark:bg-amber-950/25 dark:border-amber-700/35 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 text-xs font-bold text-amber-950 dark:text-amber-200">
                              <BookOpen className="w-4 h-4 text-amber-700 dark:text-amber-300 shrink-0" />
                              <span>Suggested Material to Read / Review</span>
                            </div>
                            <button
                              type="button"
                              disabled={isGeneratingReadings}
                              onClick={() =>
                                onGenerateReadingRecommendations(
                                  [
                                    {
                                      question: q.question,
                                      correctAnswer: currentCorrectText,
                                      userAnswer: currentUserAnswerText,
                                      explanation: q.explanation || ""
                                    }
                                  ],
                                  `For Question ${currentQuestionIndex + 1}`
                                )
                              }
                              className="keep-white px-2.5 py-1 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-[11px] font-semibold text-white !text-white inline-flex items-center gap-1 cursor-pointer shadow-xs"
                            >
                              {isGeneratingReadings ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <Sparkles className="w-3 h-3 text-amber-200" />
                              )}
                              <span>
                                {isGeneratingReadings ? "Finding Readings..." : "AI Recommend Reading"}
                              </span>
                            </button>
                          </div>

                          {matchingNotes.length > 0 ? (
                            <div className="space-y-2">
                              <p className="text-[11px] text-amber-900 dark:text-amber-200/80">
                                Related study notes &amp; links in your hub (click a note to open it):
                              </p>
                              {matchingNotes.map((mn) => (
                                <div
                                  key={mn.id}
                                  className="p-2.5 rounded-lg bg-white dark:bg-slate-900/75 border border-amber-200/80 dark:border-amber-800/30 hover:border-amber-400 dark:hover:border-amber-500/60 transition-colors space-y-1.5"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <button
                                      type="button"
                                      onClick={() => onOpenSavedNote(mn.id, true)}
                                      title="Open this saved note in Study Notes"
                                      className="flex items-center gap-1.5 min-w-0 flex-1 text-left group/note cursor-pointer"
                                    >
                                      <span className="text-[9px] px-1.5 py-0.5 rounded bg-teal-100 text-teal-800 dark:bg-teal-900/50 dark:text-teal-200 uppercase font-semibold shrink-0">
                                        {formatCategoryLabel(mn.category)}
                                      </span>
                                      <span className="text-xs font-semibold text-slate-900 dark:text-white group-hover/note:text-amber-700 dark:group-hover/note:text-amber-300 group-hover/note:underline truncate">
                                        {mn.title}
                                      </span>
                                      <span className="text-[10px] font-semibold text-amber-700 dark:text-amber-300 shrink-0 inline-flex items-center gap-0.5">
                                        <span>Open Note</span>
                                        <ArrowRight className="w-2.5 h-2.5" />
                                      </span>
                                    </button>
                                    <div className="flex items-center gap-2 shrink-0">
                                      {mn.url && isSafePublicHttpUrl(mn.url) && (
                                        <a
                                          href={mn.url}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          onClick={(e) => e.stopPropagation()}
                                          className="text-[11px] font-semibold text-cyan-700 hover:underline dark:text-cyan-300 inline-flex items-center gap-0.5"
                                        >
                                          <span>Open Link</span>
                                          <ExternalLink className="w-3 h-3" />
                                        </a>
                                      )}
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setPreviewReviewNoteId(prev => (prev === mn.id ? null : mn.id));
                                        }}
                                        className="text-[11px] font-semibold text-indigo-700 hover:text-indigo-900 dark:text-indigo-300 underline cursor-pointer"
                                      >
                                        {previewReviewNoteId === mn.id ? "Hide Note" : "Preview Note"}
                                      </button>
                                    </div>
                                  </div>
                                  {previewReviewNoteId === mn.id && (
                                    mn.category === "table" && resolveNoteTableData(mn) ? (
                                      <div className="pt-1.5 border-t border-slate-200 dark:border-slate-800">
                                        <StudyNoteTableView
                                          headers={resolveNoteTableData(mn)!.headers}
                                          rows={resolveNoteTableData(mn)!.rows}
                                          compact
                                        />
                                      </div>
                                    ) : (
                                      <div className="pt-1.5 border-t border-slate-200 dark:border-slate-800 max-h-36 overflow-y-auto custom-scrollbar">
                                        <FormattedStudyText
                                          text={mn.definition || mn.answer || mn.urlNotes || mn.content}
                                          richContent={mn.richContentHtml}
                                          preserveCodeWhitespace={mn.category === "code_snippet"}
                                        />
                                      </div>
                                    )
                                  )}
                                </div>
                              ))}
                            </div>
                          ) : (
                            <div className="p-3 rounded-lg bg-white/80 dark:bg-slate-900/60 border border-amber-200 dark:border-amber-800/35 space-y-2">
                              <p className="text-[11px] text-amber-950 dark:text-amber-200 font-medium">
                                No saved note matches this topic yet. Let AI generate study material &amp; save it to your Notes:
                              </p>
                              <div className="flex flex-wrap items-center gap-1.5">
                                {(["lesson", "lecture", "note"] as TopicLessonStyle[]).map(style => (
                                  <button
                                    key={style}
                                    type="button"
                                    disabled={Boolean(generatingLessonQKey)}
                                    onClick={() =>
                                      onGenerateTopicLessonForQuestion(
                                        qKey,
                                        {
                                          question: q.question,
                                          correctAnswer: currentCorrectText,
                                          userAnswer: currentUserAnswerText,
                                          explanation: q.explanation || ""
                                        },
                                        style
                                      )
                                    }
                                    className="keep-white px-2.5 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-[11px] font-semibold !text-white inline-flex items-center gap-1 cursor-pointer shadow-xs"
                                  >
                                    {isGeneratingThis && topicLessonStyle === style ? (
                                      <Loader2 className="w-3 h-3 animate-spin" />
                                    ) : (
                                      <Sparkles className="w-3 h-3 text-amber-200" />
                                    )}
                                    <span>
                                      Generate {style === "lesson" ? "Lesson" : style === "lecture" ? "Lecture" : "Study Note"}
                                    </span>
                                  </button>
                                ))}
                              </div>
                              {isGeneratingThis && (
                                <p className="text-[11px] text-violet-700 dark:text-violet-300 flex items-center gap-1.5">
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                  <span>Writing &amp; saving study material for this concept...</span>
                                </p>
                              )}
                              {genError && (
                                <p className="text-[11px] text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/40 rounded-lg px-2.5 py-1.5">
                                  {genError}
                                </p>
                              )}
                            </div>
                          )}

                          {renderReadingRecommendationsPanel()}
                        </div>
                      );
                    })()}
                  </div>
                )}

                {/* Actions */}
                <div className="flex items-center justify-between pt-2">
                  {!isAnswerSubmitted ? (
                    <button
                      type="button"
                      onClick={onSubmitQuestionAnswer}
                      disabled={isMultiSelect ? selectedMultiIndices.length === 0 : selectedOptionIndex === null}
                      className="keep-white px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-bold text-white !text-white shadow-lg shadow-indigo-500/20 dark:shadow-indigo-900/40 disabled:opacity-50 transition-all ml-auto cursor-pointer"
                    >
                      Submit Answer
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={onNextQuestion}
                      className="keep-white px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white !text-white shadow-lg shadow-emerald-500/20 dark:shadow-emerald-900/40 inline-flex items-center gap-2 ml-auto cursor-pointer"
                    >
                      <span>
                        {currentQuestionIndex + 1 < activeTest.questions.length ? "Next Question" : "View Scorecard"}
                      </span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </>
            );
          })()}
        </div>
      )}
    </div>
  );
};
