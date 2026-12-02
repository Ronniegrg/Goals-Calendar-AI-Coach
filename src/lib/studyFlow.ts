import {
  AvailabilityWindow,
  CalendarEvent,
  DailyBurnoutLimits,
  DynamicTimingStrategy,
  Goal,
  GoalPriority,
  UserEnergyProfile
} from "../types";
import { DEFAULT_USER_ENERGY_PROFILE } from "./energyProfile";

export interface StudyFlowProfile {
  weekdayCompletedCount: number;
  weekendCompletedCount: number;
  weekdayStartHour: number;
  weekdayEndHour: number;
  weekdayPreferredHour: number;
  weekendStartHour: number;
  weekendEndHour: number;
  weekendPreferredHour: number;
  weekdayPeakLabel: string;
  weekendPeakLabel: string;
  weekdayAvailHoursAvg: number;
  weekendAvailHoursAvg: number;
  weeklyCapacityHours: number;
  totalCommittedWeeklyHours: number;
  overallConsistencyPercent: number;
  hasObservedWeekdayData: boolean;
  hasObservedWeekendData: boolean;
}

export interface DynamicGoalSignal {
  goalId: string;
  goalName: string;
  priority: GoalPriority;
  isPaidOrDeadlineDriven: boolean;
  daysUntilDeadline: number | null;
  schedulingMode: "static" | "dynamic";
  currentWeeklyTarget: number;
  durationMinutes: number;
  completedLast7d: number;
  completedLast14d: number;
  scheduledLast7d: number;
  missedLast7d: number;
  consistencyPercent: number;
  quizScoreAvg: number | null;
  recentQuizScore: number | null;
  overallMasteryScore: number;
  hasQuizData: boolean;
  lastDynamicAdjustedAt?: string;
  dynamicTimingStrategy?: DynamicTimingStrategy;
}

export function formatDecimalHour(hourDecimal: number): string {
  const clamped = Math.max(0, Math.min(23.75, hourDecimal));
  const hrs = Math.floor(clamped);
  const mins = Math.round((clamped - hrs) * 60);
  const adjHrs = mins === 60 ? (hrs + 1) % 24 : hrs;
  const adjMins = mins === 60 ? 0 : mins;
  return `${String(adjHrs).padStart(2, "0")}:${String(adjMins).padStart(2, "0")}`;
}

export function formatDynamicTimingLabel(strategy?: DynamicTimingStrategy): string {
  if (!strategy) return "Adaptive Study Flow";
  return `Wkdays ${formatDecimalHour(strategy.weekdayPreferredHour)} (${formatDecimalHour(strategy.weekdayStartHour)}–${formatDecimalHour(strategy.weekdayEndHour)}) · Wkends ${formatDecimalHour(strategy.weekendPreferredHour)} (${formatDecimalHour(strategy.weekendStartHour)}–${formatDecimalHour(strategy.weekendEndHour)})`;
}

function parseTimeDecimal(timeStr: string | undefined, fallback: number): number {
  if (!timeStr) return fallback;
  const parts = timeStr.split(":");
  const h = Number(parts[0]);
  const m = Number(parts[1] || 0);
  if (!Number.isFinite(h)) return fallback;
  return h + (Number.isFinite(m) ? m / 60 : 0);
}

function roundToQuarterHour(val: number): number {
  return Math.round(val * 4) / 4;
}

function computeWeightedPreferredHour(samples: Array<{ hour: number; weight: number }>): number | null {
  if (samples.length === 0) return null;
  // Cluster into 2-hour buckets to find dominant habit peak rather than averaging morning + night into midday
  const bucketScores = new Map<number, { weightedSum: number; totalWeight: number }>();
  for (const s of samples) {
    const bucket = Math.floor(s.hour / 2) * 2;
    const prev = bucketScores.get(bucket) || { weightedSum: 0, totalWeight: 0 };
    bucketScores.set(bucket, {
      weightedSum: prev.weightedSum + s.hour * s.weight,
      totalWeight: prev.totalWeight + s.weight
    });
  }
  let bestBucket: { weightedSum: number; totalWeight: number } | null = null;
  for (const entry of bucketScores.values()) {
    if (!bestBucket || entry.totalWeight > bestBucket.totalWeight) {
      bestBucket = entry;
    }
  }
  if (!bestBucket || bestBucket.totalWeight <= 0) return null;
  return roundToQuarterHour(bestBucket.weightedSum / bestBucket.totalWeight);
}

export function analyzeUserStudyFlow({
  events = [],
  goals = [],
  availability = [],
  energyProfile = DEFAULT_USER_ENERGY_PROFILE,
  burnoutLimits
}: {
  events: CalendarEvent[];
  goals: Goal[];
  availability: AvailabilityWindow[];
  energyProfile?: UserEnergyProfile;
  burnoutLimits?: DailyBurnoutLimits;
}): StudyFlowProfile {
  const nowMs = Date.now();
  const weekdaySamples: Array<{ hour: number; weight: number }> = [];
  const weekendSamples: Array<{ hour: number; weight: number }> = [];

  for (const evt of events) {
    if (!evt || !evt.completed || evt.type === "external") continue;
    const start = new Date(evt.start);
    if (Number.isNaN(start.getTime())) continue;
    const dow = start.getDay();
    const hour = start.getHours() + start.getMinutes() / 60;
    const ageDays = Math.max(0, (nowMs - start.getTime()) / (24 * 3600 * 1000));
    const recencyWeight = ageDays <= 14 ? 2.0 : ageDays <= 35 ? 1.3 : 1.0;

    if (dow === 0 || dow === 6) {
      weekendSamples.push({ hour, weight: recencyWeight });
    } else {
      weekdaySamples.push({ hour, weight: recencyWeight });
    }
  }

  // Availability bounds for weekdays vs weekends
  const weekdayAvail = availability.filter((a) => a.active && a.dayOfWeek >= 1 && a.dayOfWeek <= 5);
  const weekendAvail = availability.filter((a) => a.active && (a.dayOfWeek === 0 || a.dayOfWeek === 6));

  const avgBounds = (list: AvailabilityWindow[], defStart: number, defEnd: number) => {
    if (list.length === 0) return { start: defStart, end: defEnd, avgHours: Math.max(0, defEnd - defStart) };
    let sSum = 0;
    let eSum = 0;
    let hSum = 0;
    for (const a of list) {
      const s = parseTimeDecimal(a.startTime, defStart);
      const e = parseTimeDecimal(a.endTime, defEnd);
      sSum += s;
      eSum += e;
      hSum += Math.max(0, e - s);
    }
    return {
      start: roundToQuarterHour(sSum / list.length),
      end: roundToQuarterHour(eSum / list.length),
      avgHours: Math.round((hSum / list.length) * 10) / 10
    };
  };

  const wkdayAvailStats = avgBounds(weekdayAvail, 8, 22);
  const wkendAvailStats = avgBounds(weekendAvail, 9, 20);

  // Determine weekday preferred window
  const observedWeekdayPref = computeWeightedPreferredHour(weekdaySamples);
  const deepZone = (energyProfile?.zones || []).find((z) => z.level === "deep_focus");

  let weekdayPreferredHour =
    observedWeekdayPref !== null
      ? observedWeekdayPref
      : energyProfile?.chronotype === "early_bird"
      ? 7.5
      : energyProfile?.chronotype === "night_owl"
      ? 19.5
      : deepZone && deepZone.startHour >= wkdayAvailStats.start && deepZone.startHour <= wkdayAvailStats.end - 1
      ? roundToQuarterHour((deepZone.startHour + Math.min(deepZone.endHour, deepZone.startHour + 2)) / 2)
      : Math.max(wkdayAvailStats.start, Math.min(18.5, wkdayAvailStats.end - 2));

  weekdayPreferredHour = roundToQuarterHour(
    Math.max(wkdayAvailStats.start, Math.min(Math.max(wkdayAvailStats.start, wkdayAvailStats.end - 1.5), weekdayPreferredHour))
  );

  let weekdayStartHour = roundToQuarterHour(Math.max(wkdayAvailStats.start, weekdayPreferredHour - 1.5));
  let weekdayEndHour = roundToQuarterHour(Math.min(wkdayAvailStats.end, weekdayPreferredHour + 2.5));
  if (weekdayEndHour - weekdayStartHour < 2) {
    weekdayStartHour = wkdayAvailStats.start;
    weekdayEndHour = wkdayAvailStats.end;
  }

  // Determine weekend preferred window
  const observedWeekendPref = computeWeightedPreferredHour(weekendSamples);
  let weekendPreferredHour =
    observedWeekendPref !== null
      ? observedWeekendPref
      : energyProfile?.chronotype === "night_owl"
      ? 14.0
      : Math.max(wkendAvailStats.start, Math.min(10.5, wkendAvailStats.end - 2));

  weekendPreferredHour = roundToQuarterHour(
    Math.max(wkendAvailStats.start, Math.min(Math.max(wkendAvailStats.start, wkendAvailStats.end - 1.5), weekendPreferredHour))
  );

  let weekendStartHour = roundToQuarterHour(Math.max(wkendAvailStats.start, weekendPreferredHour - 1.5));
  let weekendEndHour = roundToQuarterHour(Math.min(wkendAvailStats.end, weekendPreferredHour + 3.0));
  if (weekendEndHour - weekendStartHour < 2) {
    weekendStartHour = wkendAvailStats.start;
    weekendEndHour = wkendAvailStats.end;
  }

  const weekdayPeakLabel =
    weekdaySamples.length > 0
      ? `Around ${formatDecimalHour(weekdayPreferredHour)} (${formatDecimalHour(weekdayStartHour)}–${formatDecimalHour(weekdayEndHour)}, from ${weekdaySamples.length} completed)`
      : `Best open window ${formatDecimalHour(weekdayStartHour)}–${formatDecimalHour(weekdayEndHour)} (focus ~${formatDecimalHour(weekdayPreferredHour)})`;

  const weekendPeakLabel =
    weekendSamples.length > 0
      ? `Around ${formatDecimalHour(weekendPreferredHour)} (${formatDecimalHour(weekendStartHour)}–${formatDecimalHour(weekendEndHour)}, from ${weekendSamples.length} completed)`
      : `Best open window ${formatDecimalHour(weekendStartHour)}–${formatDecimalHour(weekendEndHour)} (focus ~${formatDecimalHour(weekendPreferredHour)})`;

  const weekdayMax = burnoutLimits?.weekdayMaxHours ?? 3.5;
  const weekendMax = burnoutLimits?.weekendMaxHours ?? 5.0;
  const activeWeekdays = weekdayAvail.length || 5;
  const activeWeekends = weekendAvail.length || 2;
  const weeklyCapacityHours = Math.round((activeWeekdays * weekdayMax + activeWeekends * weekendMax) * 10) / 10;

  const totalCommittedWeeklyHours = Math.round(
    goals
      .filter((g) => !g.isPaused)
      .reduce((sum, g) => sum + ((g.weeklyTarget || 0) * (g.durationMinutes || 45)) / 60, 0) * 10
  ) / 10;

  // Overall consistency across last 14 days
  const cutoff14d = nowMs - 14 * 24 * 3600 * 1000;
  const recentGoalEvents = events.filter((e) => {
    if (!e || e.type === "external") return false;
    const ms = new Date(e.start).getTime();
    return Number.isFinite(ms) && ms >= cutoff14d && ms <= nowMs;
  });
  const recentCompleted = recentGoalEvents.filter((e) => e.completed).length;
  const overallConsistencyPercent =
    recentGoalEvents.length > 0
      ? Math.round((recentCompleted / recentGoalEvents.length) * 100)
      : 100;

  return {
    weekdayCompletedCount: weekdaySamples.length,
    weekendCompletedCount: weekendSamples.length,
    weekdayStartHour,
    weekdayEndHour,
    weekdayPreferredHour,
    weekendStartHour,
    weekendEndHour,
    weekendPreferredHour,
    weekdayPeakLabel,
    weekendPeakLabel,
    weekdayAvailHoursAvg: wkdayAvailStats.avgHours,
    weekendAvailHoursAvg: wkendAvailStats.avgHours,
    weeklyCapacityHours,
    totalCommittedWeeklyHours,
    overallConsistencyPercent,
    hasObservedWeekdayData: weekdaySamples.length > 0,
    hasObservedWeekendData: weekendSamples.length > 0
  };
}

export function buildDefaultDynamicTimingFromFlow(
  flow: StudyFlowProfile,
  rationale?: string
): DynamicTimingStrategy {
  return {
    weekdayStartHour: flow.weekdayStartHour,
    weekdayEndHour: flow.weekdayEndHour,
    weekdayPreferredHour: flow.weekdayPreferredHour,
    weekendStartHour: flow.weekendStartHour,
    weekendEndHour: flow.weekendEndHour,
    weekendPreferredHour: flow.weekendPreferredHour,
    rationale: rationale || `Weekday peak ~${formatDecimalHour(flow.weekdayPreferredHour)}, Weekend peak ~${formatDecimalHour(flow.weekendPreferredHour)}`
  };
}

const PRIORITY_RANK: Record<GoalPriority, number> = {
  critical: 3,
  important: 2,
  normal: 1
};

export function computeDynamicGoalSignals(
  goals: Goal[],
  events: CalendarEvent[],
  _flowProfile?: StudyFlowProfile
): DynamicGoalSignal[] {
  const nowMs = Date.now();
  const cutoff7d = nowMs - 7 * 24 * 3600 * 1000;
  const cutoff14d = nowMs - 14 * 24 * 3600 * 1000;

  const activeGoals = goals.filter((g) => !g.isPaused);

  const signals: DynamicGoalSignal[] = activeGoals.map((goal) => {
    const priority: GoalPriority =
      goal.priority === "critical" || goal.priority === "important" ? goal.priority : "normal";

    const matchingEvents = events.filter(
      (e) =>
        e &&
        e.type !== "external" &&
        (e.goalId === goal.id ||
          (e.title && goal.name && e.title.trim().toLowerCase() === goal.name.trim().toLowerCase()))
    );

    const last7dPast = matchingEvents.filter((e) => {
      const sMs = new Date(e.start).getTime();
      return Number.isFinite(sMs) && sMs >= cutoff7d && sMs <= nowMs;
    });
    const last14dCompleted = matchingEvents.filter((e) => {
      const sMs = new Date(e.start).getTime();
      return e.completed && Number.isFinite(sMs) && sMs >= cutoff14d && sMs <= nowMs;
    });

    const completedLast7d = last7dPast.filter((e) => e.completed).length;
    const missedLast7d = last7dPast.filter((e) => !e.completed).length;
    const scheduledLast7d = last7dPast.length;
    const expectedWeekly = Math.max(1, goal.weeklyTarget || 1);

    // Consistency combines completed vs scheduled past slots and vs weekly target
    const rawConsistency =
      scheduledLast7d > 0
        ? Math.round((completedLast7d / Math.max(scheduledLast7d, Math.min(expectedWeekly, scheduledLast7d))) * 100)
        : goal.completedCount > 0
        ? Math.min(100, Math.round((goal.completedCount / expectedWeekly) * 100))
        : 100;

    // Knowledge Hub quiz signals
    const completedTests = (goal.knowledgeHub?.tests || [])
      .filter((t) => typeof t.lastScore === "number")
      .sort(
        (a, b) =>
          new Date(b.completedAt || b.createdAt).getTime() -
          new Date(a.completedAt || a.createdAt).getTime()
      );
    const quizScoreAvg =
      completedTests.length > 0
        ? Math.round(
            completedTests.reduce((acc, t) => acc + (t.lastScore || 0), 0) / completedTests.length
          )
        : null;
    const recentQuizScore = completedTests.length > 0 ? (completedTests[0].lastScore ?? null) : null;
    const overallMasteryScore = goal.knowledgeHub?.overallMasteryScore ?? (quizScoreAvg ?? 0);

    const deadlineRaw = goal.targetExamDate || goal.targetCompletionDate;
    let daysUntilDeadline: number | null = null;
    if (deadlineRaw) {
      const d = new Date(deadlineRaw);
      if (!Number.isNaN(d.getTime())) {
        daysUntilDeadline = Math.ceil((d.getTime() - nowMs) / (24 * 3600 * 1000));
      }
    }

    const descLower = `${goal.name} ${goal.description || ""} ${goal.targetExamTitle || ""}`.toLowerCase();
    const isPaidOrDeadlineDriven =
      priority === "critical" ||
      Boolean(deadlineRaw) ||
      /\b(paid|course|cert|certification|exam|bootcamp|deadline|tuition)\b/i.test(descLower);

    return {
      goalId: goal.id,
      goalName: goal.name,
      priority,
      isPaidOrDeadlineDriven,
      daysUntilDeadline,
      schedulingMode: goal.schedulingMode === "dynamic" ? "dynamic" : "static",
      currentWeeklyTarget: goal.weeklyTarget,
      durationMinutes: goal.durationMinutes || 45,
      completedLast7d,
      completedLast14d: last14dCompleted.length,
      scheduledLast7d,
      missedLast7d,
      consistencyPercent: Math.max(0, Math.min(100, rawConsistency)),
      quizScoreAvg,
      recentQuizScore,
      overallMasteryScore,
      hasQuizData: completedTests.length > 0,
      lastDynamicAdjustedAt: goal.lastDynamicAdjustedAt,
      dynamicTimingStrategy: goal.dynamicTimingStrategy
    };
  });

  // Sort strictly by Priority (critical > important > normal), then deadline urgency
  return signals.sort((a, b) => {
    const pDiff = PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority];
    if (pDiff !== 0) return pDiff;
    const aDead = a.daysUntilDeadline !== null ? a.daysUntilDeadline : 9999;
    const bDead = b.daysUntilDeadline !== null ? b.daysUntilDeadline : 9999;
    return aDead - bDead;
  });
}
