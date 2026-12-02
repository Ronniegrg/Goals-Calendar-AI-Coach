import React, { useMemo, useState, useRef, useEffect } from "react";
import {
  Bot,
  Send,
  Loader2,
  CheckCircle2,
  XCircle,
  Sparkles,
  Clock,
  AlertTriangle,
  Calendar,
  RotateCcw
} from "lucide-react";
import {
  AvailabilityWindow,
  CalendarEvent,
  DailyBurnoutLimits,
  DynamicTimingStrategy,
  EnergyLevel,
  Goal,
  GoalPriority,
  GoalType,
  TimePreference,
  UserEnergyProfile
} from "../types";
import {
  analyzeUserStudyFlow,
  formatDecimalHour
} from "../lib/studyFlow";

interface AcceptedProposal {
  name: string;
  type: GoalType;
  category: string;
  priority: GoalPriority;
  weeklyTarget: number;
  durationMinutes: number;
  energyLevel: EnergyLevel;
  targetExamTitle?: string;
  targetExamDate?: string;
  targetTotalHours?: number;
  description?: string;
  rationale: string;
  dynamicTimingStrategy: DynamicTimingStrategy;
}

interface CoachChatTurn {
  id: string;
  sender: "user" | "coach";
  text: string;
  verdict?: "pending" | "accepted" | "rejected";
  rejectionReasons?: string[];
}

interface DynamicGoalCoachPanelProps {
  goals: Goal[];
  events: CalendarEvent[];
  availability: AvailabilityWindow[];
  energyProfile?: UserEnergyProfile;
  burnoutLimits?: DailyBurnoutLimits;
  onAcceptGoal: (goal: Omit<Goal, "id" | "completedCount" | "createdAt">) => void;
  onCancel: () => void;
}

const DEFAULT_COLORS_BY_TYPE: Record<GoalType, string> = {
  [GoalType.STUDY]: "#6366f1",
  [GoalType.WORKOUT]: "#f43f5e",
  [GoalType.JOB_SEARCH]: "#3b82f6",
  [GoalType.SIDE_PROJECT]: "#8b5cf6",
  [GoalType.ROUTINE]: "#10b981",
  [GoalType.PERSONAL]: "#f59e0b"
};

const DEFAULT_ICONS_BY_TYPE: Record<GoalType, string> = {
  [GoalType.STUDY]: "book",
  [GoalType.WORKOUT]: "dumbbell",
  [GoalType.JOB_SEARCH]: "briefcase",
  [GoalType.SIDE_PROJECT]: "laptop",
  [GoalType.ROUTINE]: "coffee",
  [GoalType.PERSONAL]: "smile"
};

export default function DynamicGoalCoachPanel({
  goals,
  events,
  availability,
  energyProfile,
  burnoutLimits,
  onAcceptGoal,
  onCancel
}: DynamicGoalCoachPanelProps) {
  const studyFlow = useMemo(
    () =>
      analyzeUserStudyFlow({
        events,
        goals,
        availability,
        energyProfile,
        burnoutLimits
      }),
    [events, goals, availability, energyProfile, burnoutLimits]
  );

  const availabilitySummary = useMemo(() => {
    const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    return availability
      .map((a) =>
        a.active
          ? `${dayNames[a.dayOfWeek]}: ${a.startTime}-${a.endTime}`
          : `${dayNames[a.dayOfWeek]}: Off`
      )
      .join(" | ");
  }, [availability]);

  const [messages, setMessages] = useState<CoachChatTurn[]>([
    {
      id: "coach_welcome",
      sender: "coach",
      text: "Tell me about the goal you want to add—what you're studying or building, whether it's a paid course or has a deadline, and any constraints. I'll weigh it against your Critical/Important priorities, study consistency, and weekday vs. weekend study flow before approving."
    }
  ]);
  const [inputText, setInputText] = useState("");
  const [hintedPriority, setHintedPriority] = useState<"" | GoalPriority>("");
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [verdict, setVerdict] = useState<"idle" | "pending" | "accepted" | "rejected">("idle");
  const [rejectionReasons, setRejectionReasons] = useState<string[]>([]);
  const [acceptedProposal, setAcceptedProposal] = useState<AcceptedProposal | null>(null);

  const transcriptEndRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isEvaluating, acceptedProposal]);

  const handleSendPitch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = inputText.trim();
    if (!trimmed || isEvaluating) return;

    const userTurn: CoachChatTurn = {
      id: `u_${Date.now()}`,
      sender: "user",
      text: trimmed
    };
    const nextMessages = [...messages, userTurn];
    setMessages(nextMessages);
    setInputText("");
    setErrorMsg(null);
    setIsEvaluating(true);

    try {
      const res = await fetch("/api/coach/evaluate-dynamic-goal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: nextMessages.map((m) => ({ role: m.sender, text: m.text })),
          existingGoals: goals.map((g) => ({
            id: g.id,
            name: g.name,
            type: g.type,
            priority: g.priority || "normal",
            weeklyTarget: g.weeklyTarget,
            durationMinutes: g.durationMinutes,
            isPaused: Boolean(g.isPaused),
            schedulingMode: g.schedulingMode || "static",
            targetExamDate: g.targetExamDate || g.targetCompletionDate
          })),
          studyFlowProfile: studyFlow,
          availabilitySummary,
          burnoutLimits: burnoutLimits || { weekdayMaxHours: 3.5, weekendMaxHours: 5.0 },
          hintedPriority
        })
      });

      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data?.error || "Could not evaluate your goal right now.");
        setIsEvaluating(false);
        return;
      }

      const nextVerdict: "pending" | "accepted" | "rejected" =
        data?.verdict === "accepted"
          ? "accepted"
          : data?.verdict === "rejected"
          ? "rejected"
          : "pending";
      const nextReasons = Array.isArray(data?.rejectionReasons) ? data.rejectionReasons : [];

      setVerdict(nextVerdict);
      setRejectionReasons(nextReasons);
      setAcceptedProposal(
        nextVerdict === "accepted" && data?.acceptedGoalProposal
          ? data.acceptedGoalProposal
          : null
      );

      setMessages((prev) => [
        ...prev,
        {
          id: `c_${Date.now()}`,
          sender: "coach",
          text: String(data?.coachReply || "Please refine your pitch so I can evaluate it."),
          verdict: nextVerdict,
          rejectionReasons: nextReasons
        }
      ]);
    } catch (err: any) {
      setErrorMsg(err?.message || "Network error contacting AI Coach.");
    } finally {
      setIsEvaluating(false);
    }
  };

  const handleConfirmCreateDynamicGoal = () => {
    if (verdict !== "accepted" || !acceptedProposal) return;

    const goalType = (Object.values(GoalType).includes(acceptedProposal.type as GoalType)
      ? acceptedProposal.type
      : GoalType.STUDY) as GoalType;
    const dur = Math.max(15, acceptedProposal.durationMinutes || 45);
    const revMins = Math.min(15, Math.max(5, Math.floor(dur * 0.25)));
    const coreMins = Math.max(10, dur - revMins);
    const nowIso = new Date().toISOString();

    const defaultPhases = [
      {
        id: `phase_rev_${Date.now()}`,
        title: "Concept Review & Carryover Notes",
        durationMinutes: revMins,
        completed: false
      },
      {
        id: `phase_core_${Date.now() + 1}`,
        title: `${acceptedProposal.name} Core Practice`,
        durationMinutes: coreMins,
        completed: false
      }
    ];

    const enableHub =
      goalType === GoalType.STUDY ||
      goalType === GoalType.JOB_SEARCH ||
      goalType === GoalType.SIDE_PROJECT;

    onAcceptGoal({
      name: acceptedProposal.name,
      type: goalType,
      category: acceptedProposal.category || "Learning",
      weeklyTarget: acceptedProposal.weeklyTarget,
      durationMinutes: dur,
      timePreference: TimePreference.ANY,
      color: DEFAULT_COLORS_BY_TYPE[goalType] || "#6366f1",
      icon: DEFAULT_ICONS_BY_TYPE[goalType] || "book",
      priority: acceptedProposal.priority,
      energyLevel: acceptedProposal.energyLevel,
      description: acceptedProposal.description || acceptedProposal.rationale,
      targetExamTitle: acceptedProposal.targetExamTitle,
      targetExamDate: acceptedProposal.targetExamDate,
      targetTotalHours: acceptedProposal.targetTotalHours,
      schedulingMode: "dynamic",
      dynamicTimingStrategy: acceptedProposal.dynamicTimingStrategy,
      dynamicReason: acceptedProposal.rationale,
      lastDynamicAdjustedAt: nowIso,
      dynamicAdjustments: [
        {
          date: nowIso,
          previousTarget: 0,
          newTarget: acceptedProposal.weeklyTarget,
          priorityAtChange: acceptedProposal.priority,
          reason: acceptedProposal.rationale,
          triggerSignal: "initial_approval"
        }
      ],
      enableKnowledgeHub: enableHub,
      subSteps: defaultPhases,
      subtasks: defaultPhases.map((p) => ({
        id: p.id,
        title: p.title,
        completed: false,
        durationMinutes: p.durationMinutes
      }))
    });
  };

  const handleResetNegotiation = () => {
    setMessages([
      {
        id: "coach_welcome_reset",
        sender: "coach",
        text: "Let's start a fresh pitch. Share your goal, whether it's a paid course or deadline-driven, and your current priorities."
      }
    ]);
    setVerdict("idle");
    setRejectionReasons([]);
    setAcceptedProposal(null);
    setErrorMsg(null);
    setInputText("");
  };

  return (
    <div className="space-y-3.5">
      {/* Study Flow & Capacity Snapshot */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 bg-[#0b0d17] border border-white/10 rounded-xl p-3">
        <div className="space-y-0.5">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Observed Weekday Flow (Mon–Fri)
          </div>
          <div className="text-xs font-semibold text-indigo-300 tabular-nums">
            {studyFlow.weekdayPeakLabel}
          </div>
        </div>
        <div className="space-y-0.5">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Observed Weekend Flow (Sat–Sun)
          </div>
          <div className="text-xs font-semibold text-emerald-300 tabular-nums">
            {studyFlow.weekendPeakLabel}
          </div>
        </div>
        <div className="space-y-0.5">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Active Priority Load
          </div>
          <div className="text-xs font-semibold text-white tabular-nums">
            {studyFlow.totalCommittedWeeklyHours}h / {studyFlow.weeklyCapacityHours}h wkly ·{" "}
            <span className="text-rose-300">
              {goals.filter((g) => !g.isPaused && g.priority === "critical").length} Critical
            </span>
          </div>
        </div>
      </div>

      {/* Priority Hint Controls */}
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mr-1">
            Stakes Hint:
          </span>
          {(
            [
              { id: "", label: "Let Coach Decide" },
              { id: "critical", label: "Critical (Paid / Deadline)" },
              { id: "important", label: "Important" },
              { id: "normal", label: "Normal" }
            ] as const
          ).map((opt) => (
            <button
              key={opt.id || "auto"}
              type="button"
              onClick={() => setHintedPriority(opt.id)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition cursor-pointer ${
                hintedPriority === opt.id
                  ? opt.id === "critical"
                    ? "bg-rose-500/20 border-rose-500/50 text-rose-200"
                    : opt.id === "important"
                    ? "bg-amber-500/20 border-amber-500/50 text-amber-200"
                    : "bg-indigo-500/20 border-indigo-500/50 text-indigo-200"
                  : "bg-white/5 border-white/10 text-slate-400 hover:text-slate-200"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {messages.length > 1 && (
          <button
            type="button"
            onClick={handleResetNegotiation}
            className="text-[11px] font-semibold text-slate-400 hover:text-white flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" /> New Pitch
          </button>
        )}
      </div>

      {/* Conversation Transcript */}
      <div className="bg-[#0a0c15] border border-white/10 rounded-xl p-3 max-h-64 overflow-y-auto space-y-2.5">
        {messages.map((m) => (
          <div
            key={m.id}
            className={`flex ${m.sender === "user" ? "justify-end" : "justify-start"}`}
          >
            <div
              className={`max-w-[88%] rounded-xl px-3 py-2 text-xs leading-relaxed ${
                m.sender === "user"
                  ? "bg-indigo-600/30 border border-indigo-500/35 text-indigo-50"
                  : "bg-white/5 border border-white/10 text-slate-200"
              }`}
            >
              <div className="flex items-center gap-1.5 mb-1">
                {m.sender === "coach" ? (
                  <>
                    <Bot className="w-3.5 h-3.5 text-indigo-400" />
                    <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-300">
                      AI Coach Gatekeeper
                    </span>
                    {m.verdict === "accepted" && (
                      <span className="ml-1 text-[10px] font-bold text-emerald-300 flex items-center gap-0.5">
                        <CheckCircle2 className="w-3 h-3" /> Accepted
                      </span>
                    )}
                    {m.verdict === "rejected" && (
                      <span className="ml-1 text-[10px] font-bold text-rose-300 flex items-center gap-0.5">
                        <XCircle className="w-3 h-3" /> Not Approved Yet
                      </span>
                    )}
                  </>
                ) : (
                  <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-200">
                    Your Pitch
                  </span>
                )}
              </div>
              <p className="whitespace-pre-wrap">{m.text}</p>
            </div>
          </div>
        ))}

        {isEvaluating && (
          <div className="flex items-center gap-2 text-xs text-indigo-300 px-2 py-1">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            <span>Evaluating priority ranking, weekly capacity, and weekday/weekend study flow...</span>
          </div>
        )}
        <div ref={transcriptEndRef} />
      </div>

      {/* Rejection Guidance Banner (Creation strictly blocked) */}
      {verdict === "rejected" && (
        <div className="p-3 rounded-xl bg-rose-950/30 border border-rose-500/35 space-y-1.5">
          <div className="flex items-center gap-1.5 text-xs font-bold text-rose-300">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>Goal Not Approved Yet — Revise in Chat to Proceed</span>
          </div>
          {rejectionReasons.length > 0 && (
            <ul className="text-[11px] text-rose-200/90 list-disc pl-4 space-y-0.5">
              {rejectionReasons.map((r, i) => (
                <li key={i}>{r}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {errorMsg && (
        <div className="text-xs text-rose-300 bg-rose-500/15 border border-rose-500/30 px-3 py-2 rounded-xl">
          {errorMsg}
        </div>
      )}

      {/* Approved Dynamic Goal Summary Card */}
      {verdict === "accepted" && acceptedProposal && (
        <div className="p-3.5 rounded-xl bg-emerald-950/25 border border-emerald-500/40 space-y-2.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span className="text-xs font-bold text-white">
                Approved Dynamic Goal: {acceptedProposal.name}
              </span>
            </div>
            <span
              className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded border ${
                acceptedProposal.priority === "critical"
                  ? "bg-rose-500/20 text-rose-200 border-rose-500/40"
                  : acceptedProposal.priority === "important"
                  ? "bg-amber-500/20 text-amber-200 border-amber-500/40"
                  : "bg-slate-700/60 text-slate-200 border-white/15"
              }`}
            >
              {acceptedProposal.priority} Priority
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
            <div className="bg-black/25 border border-white/10 rounded-lg p-2">
              <div className="text-[9px] uppercase text-slate-400 font-bold">Initial Pace</div>
              <div className="font-bold text-white tabular-nums">
                {acceptedProposal.weeklyTarget}x / week
              </div>
            </div>
            <div className="bg-black/25 border border-white/10 rounded-lg p-2">
              <div className="text-[9px] uppercase text-slate-400 font-bold">Session Length</div>
              <div className="font-bold text-white tabular-nums">
                {acceptedProposal.durationMinutes} mins
              </div>
            </div>
            <div className="bg-black/25 border border-white/10 rounded-lg p-2">
              <div className="text-[9px] uppercase text-slate-400 font-bold">Weekday Flow</div>
              <div className="font-bold text-indigo-300 tabular-nums">
                ~{formatDecimalHour(acceptedProposal.dynamicTimingStrategy.weekdayPreferredHour)} (
                {formatDecimalHour(acceptedProposal.dynamicTimingStrategy.weekdayStartHour)}–
                {formatDecimalHour(acceptedProposal.dynamicTimingStrategy.weekdayEndHour)})
              </div>
            </div>
            <div className="bg-black/25 border border-white/10 rounded-lg p-2">
              <div className="text-[9px] uppercase text-slate-400 font-bold">Weekend Flow</div>
              <div className="font-bold text-emerald-300 tabular-nums">
                ~{formatDecimalHour(acceptedProposal.dynamicTimingStrategy.weekendPreferredHour)} (
                {formatDecimalHour(acceptedProposal.dynamicTimingStrategy.weekendStartHour)}–
                {formatDecimalHour(acceptedProposal.dynamicTimingStrategy.weekendEndHour)})
              </div>
            </div>
          </div>

          <div className="text-[11px] text-slate-300 flex items-start gap-1.5">
            <Clock className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
            <span>{acceptedProposal.dynamicTimingStrategy.rationale || acceptedProposal.rationale}</span>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onCancel}
              className="text-xs px-3 py-1.5 text-slate-400 hover:text-white font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              id="confirm_create_dynamic_goal_btn"
              onClick={handleConfirmCreateDynamicGoal}
              className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs px-4 py-2 rounded-lg font-bold flex items-center gap-1.5 shadow-lg shadow-emerald-600/20 transition cursor-pointer"
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>Create Dynamic Goal & Auto-Book</span>
            </button>
          </div>
        </div>
      )}

      {/* Pitch Input Bar */}
      <form onSubmit={handleSendPitch} className="flex items-center gap-2">
        <input
          type="text"
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          disabled={isEvaluating}
          placeholder={
            verdict === "rejected"
              ? "Revise your pitch (e.g. narrow scope, pause another goal, or explain deadline)..."
              : "Pitch a goal (e.g. Paid AWS Solutions Architect course, exam Dec 20, critical priority)..."
          }
          className="flex-1 text-xs p-2.5 bg-[#0f111a] border border-white/15 rounded-lg text-white placeholder:text-slate-500 focus:outline-none focus:border-indigo-400"
        />
        <button
          type="submit"
          disabled={isEvaluating || !inputText.trim()}
          className="px-3.5 py-2.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-bold rounded-lg flex items-center gap-1.5 transition cursor-pointer shrink-0"
        >
          {isEvaluating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
          <span>{verdict === "rejected" ? "Revise & Ask Coach" : "Discuss with Coach"}</span>
        </button>
        {verdict !== "accepted" && (
          <button
            type="button"
            onClick={onCancel}
            className="text-xs px-2.5 py-2 text-slate-400 hover:text-white font-semibold cursor-pointer"
          >
            Cancel
          </button>
        )}
      </form>

      <div className="flex items-center gap-1.5 text-[10px] text-slate-400">
        <Sparkles className="w-3 h-3 text-indigo-400 shrink-0" />
        <span>
          Dynamic Goals let the AI Coach freely adjust weekly sessions based on Priority &gt; Consistency &amp; Quiz Mastery, using your weekday vs. weekend flow.
        </span>
      </div>
    </div>
  );
}
