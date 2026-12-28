import React, { useMemo, useState, useEffect } from "react";
import {
  Trophy,
  Zap,
  Sparkles,
  X,
  ArrowRight,
  Brain,
  Check,
  Share2,
  Target,
  Calendar,
  Info
} from "lucide-react";
import { Goal, CalendarEvent, AvailabilityWindow } from "../types";
import { UserEnergyProfile } from "../lib/energyProfile";

export interface WeeklyHabitReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  goals: Goal[];
  events: CalendarEvent[];
  availability: AvailabilityWindow[];
  energyProfile: UserEnergyProfile;
  onApplyScheduleAdjustment?: (updatedEvents: CalendarEvent[], message: string) => void;
  onNotify?: (title: string, message: string, type: any) => void;
}

type ReportRange = "last_7_days" | "this_week";

interface ActionableTweak {
  id: string;
  title: string;
  desc: string;
  impact: string;
  type: "energy" | "timing" | "cleanup";
  apply: (allEvents: CalendarEvent[]) => { updatedEvents: CalendarEvent[]; changedCount: number };
}

function formatHourDecimal(hourDec: number): string {
  const normalized = ((hourDec % 24) + 24) % 24;
  const h = Math.floor(normalized);
  const m = Math.round((normalized - h) * 60);
  const finalH = m === 60 ? (h + 1) % 24 : h;
  const finalM = m === 60 ? 0 : m;
  const period = finalH >= 12 ? "PM" : "AM";
  const displayH = finalH % 12 === 0 ? 12 : finalH % 12;
  return finalM === 0 ? `${displayH}:00 ${period}` : `${displayH}:${String(finalM).padStart(2, "0")} ${period}`;
}

function isInHourRange(hourDec: number, startHour: number, endHour: number): boolean {
  if (endHour >= startHour) {
    return hourDec >= startHour && hourDec < endHour;
  }
  // Wraps past midnight (e.g. 22.5 -> 1.5)
  return hourDec >= startHour || hourDec < endHour;
}

function getEventDurationMinutes(evt: CalendarEvent): number {
  const s = new Date(evt.start).getTime();
  const e = new Date(evt.end).getTime();
  if (!Number.isFinite(s) || !Number.isFinite(e) || e <= s) return 0;
  return Math.max(1, Math.round((e - s) / 60000));
}

function eventsOverlap(startA: number, endA: number, startB: number, endB: number): boolean {
  return startA < endB && endA > startB;
}

export default function WeeklyHabitReportModal({
  isOpen,
  onClose,
  goals,
  events,
  energyProfile,
  onApplyScheduleAdjustment,
  onNotify
}: WeeklyHabitReportModalProps) {
  const [range, setRange] = useState<ReportRange>("last_7_days");
  const [appliedTweaks, setAppliedTweaks] = useState<Record<string, boolean>>({});
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setAppliedTweaks({});
      setCopiedLink(false);
    }
  }, [isOpen]);

  const report = useMemo(() => {
    const now = new Date();
    const windowStart = new Date(now);
    const windowEnd = new Date(now);

    if (range === "last_7_days") {
      // Past 7 calendar days including today (e.g., on Sunday Dec 27 -> Dec 21 00:00 to Dec 27 23:59:59)
      windowStart.setDate(now.getDate() - 6);
      windowStart.setHours(0, 0, 0, 0);
      windowEnd.setHours(23, 59, 59, 999);
    } else {
      // Current Sunday–Saturday week
      windowStart.setDate(now.getDate() - now.getDay());
      windowStart.setHours(0, 0, 0, 0);
      windowEnd.setTime(windowStart.getTime());
      windowEnd.setDate(windowStart.getDate() + 6);
      windowEnd.setHours(23, 59, 59, 999);
    }

    const activeGoals = goals.filter(g => !g.isPaused);
    const pausedGoals = goals.filter(g => Boolean(g.isPaused));
    const pausedGoalIds = new Set(pausedGoals.map(g => g.id));

    const weekEvents = events.filter(e => {
      if (e.type === "external") return false;
      if (e.goalId && pausedGoalIds.has(e.goalId)) return false;
      const d = new Date(e.start);
      return Number.isFinite(d.getTime()) && d >= windowStart && d <= windowEnd;
    });

    const totalScheduled = weekEvents.length;
    const completedEvents = weekEvents.filter(e => e.completed);
    const completedCount = completedEvents.length;
    const completionRate = totalScheduled > 0 ? Math.round((completedCount / totalScheduled) * 100) : null;

    const totalMinutesCompleted = completedEvents.reduce((acc, evt) => acc + getEventDurationMinutes(evt), 0);
    const totalHoursCompleted = (totalMinutesCompleted / 60).toFixed(1);

    // Grade & momentum computed strictly from real data
    let letterGrade = "—";
    let gradeColor = "text-slate-600 border-slate-300 bg-slate-100 dark:text-slate-300 dark:border-white/20 dark:bg-white/5";
    let momentumTitle = "No Sessions Logged Yet";
    let momentumDesc =
      totalScheduled === 0
        ? "No goal or routine sessions fall inside this window yet. Schedule or complete a session to build your weekly score."
        : `${totalScheduled} session${totalScheduled === 1 ? "" : "s"} scheduled in this window, with 0 marked complete so far.`;

    if (completionRate !== null) {
      if (completionRate >= 90) {
        letterGrade = "A+";
        gradeColor = "text-emerald-700 border-emerald-300 bg-emerald-50 dark:text-emerald-300 dark:border-emerald-500/40 dark:bg-emerald-500/15";
        momentumTitle = "Peak Consistency";
        momentumDesc = `You completed ${completedCount} of ${totalScheduled} scheduled sessions in this period.`;
      } else if (completionRate >= 80) {
        letterGrade = "A";
        gradeColor = "text-emerald-700 border-emerald-300 bg-emerald-50 dark:text-emerald-300 dark:border-emerald-500/30 dark:bg-emerald-500/10";
        momentumTitle = "Solid Consistency";
        momentumDesc = `Strong momentum: ${completedCount} of ${totalScheduled} sessions completed with steady follow-through.`;
      } else if (completionRate >= 65) {
        letterGrade = "B";
        gradeColor = "text-indigo-700 border-indigo-300 bg-indigo-50 dark:text-indigo-300 dark:border-indigo-500/30 dark:bg-indigo-500/15";
        momentumTitle = "Good Progress";
        momentumDesc = `You hit ${completedCount} of ${totalScheduled} sessions. A few adjustments can close the remaining gap.`;
      } else if (completedCount > 0) {
        letterGrade = "C";
        gradeColor = "text-amber-800 border-amber-300 bg-amber-50 dark:text-amber-300 dark:border-amber-500/30 dark:bg-amber-500/15";
        momentumTitle = "Building Momentum";
        momentumDesc = `${completedCount} of ${totalScheduled} sessions completed. Consider lighter session lengths or fewer weekly blocks.`;
      } else {
        letterGrade = "D";
        gradeColor = "text-amber-800 border-amber-300 bg-amber-50 dark:text-amber-300 dark:border-amber-500/30 dark:bg-amber-500/15";
        momentumTitle = "Fresh Start Needed";
        momentumDesc = `${totalScheduled} session${totalScheduled === 1 ? "" : "s"} scheduled, none completed yet in this window.`;
      }
    }

    // Real circadian zones from user's profile
    const deepFocusZones = energyProfile.zones.filter(z => z.level === "deep_focus");
    const primaryZone = deepFocusZones[0] || energyProfile.zones.find(z => z.level === "moderate") || energyProfile.zones[0];
    const configuredPeakLabel = primaryZone
      ? `${formatHourDecimal(primaryZone.startHour)} – ${formatHourDecimal(primaryZone.endHour)}`
      : "Not configured";

    const isPeakHour = (hourDec: number) => {
      if (deepFocusZones.length > 0) {
        return deepFocusZones.some(z => isInHourRange(hourDec, z.startHour, z.endHour));
      }
      if (energyProfile.chronotype === "early_bird") return hourDec >= 6 && hourDec < 11;
      if (energyProfile.chronotype === "night_owl") return hourDec >= 16 && hourDec < 22.5;
      return hourDec >= 8.5 && hourDec < 12.5;
    };

    const peakMatches = completedEvents.filter(e => {
      const d = new Date(e.start);
      return isPeakHour(d.getHours() + d.getMinutes() / 60);
    }).length;
    const energyAdherenceRate = completedCount > 0 ? Math.round((peakMatches / completedCount) * 100) : null;

    // Real best-performing focus window calculated from completed sessions
    let bestWindowLabel = configuredPeakLabel;
    let bestWindowSummary =
      "Based on your saved chronotype profile. Complete more sessions to measure your actual best hours.";
    let bestWindowConfirmed = false;

    if (completedCount >= 2) {
      const bucketMap = new Map<number, number>();
      completedEvents.forEach(e => {
        const h = new Date(e.start).getHours();
        bucketMap.set(h, (bucketMap.get(h) || 0) + 1);
      });
      let bestStartHour = 9;
      let bestSum = -1;
      for (let h = 5; h <= 21; h++) {
        const sum = (bucketMap.get(h) || 0) + (bucketMap.get(h + 1) || 0) + (bucketMap.get(h + 2) || 0);
        if (sum > bestSum) {
          bestSum = sum;
          bestStartHour = h;
        }
      }
      if (bestSum > 0) {
        bestWindowLabel = `${formatHourDecimal(bestStartHour)} – ${formatHourDecimal(bestStartHour + 3)}`;
        bestWindowSummary = `${bestSum} of your ${completedCount} completed session${completedCount === 1 ? "" : "s"} finished inside this 3-hour window.`;
        bestWindowConfirmed = true;
      }
    }

    // Per-goal real stats (active goals only)
    const goalStats = activeGoals.map(goal => {
      const goalEvents = weekEvents.filter(e => e.goalId === goal.id);
      const goalCompletedEvents = goalEvents.filter(e => e.completed);
      const goalDone = goalCompletedEvents.length;
      const goalScheduled = goalEvents.length;
      const goalMinutes = goalCompletedEvents.reduce((acc, evt) => acc + getEventDurationMinutes(evt), 0);
      const target = goal.weeklyTarget || 3;
      const pct = Math.min(100, Math.round((goalDone / target) * 100));
      return {
        goal,
        goalDone,
        goalScheduled,
        goalMinutes,
        target,
        pct,
        isHit: goalDone >= target
      };
    });

    // Build genuine, executable schedule tweaks against upcoming uncompleted events
    const upcomingHorizonEnd = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const upcomingEvents = events.filter(e => {
      const s = new Date(e.start).getTime();
      return !e.completed && s > now.getTime() && s <= upcomingHorizonEnd.getTime();
    });

    const tweaks: ActionableTweak[] = [];

    // Tweak 1: Remove stale future events belonging to paused goals
    const stalePausedEvents = upcomingEvents.filter(e => e.goalId && pausedGoalIds.has(e.goalId));
    if (stalePausedEvents.length > 0) {
      const staleIds = new Set(stalePausedEvents.map(e => e.id));
      tweaks.push({
        id: "cleanup_paused",
        title: `Clear ${stalePausedEvents.length} Upcoming Paused-Goal Session${stalePausedEvents.length === 1 ? "" : "s"}`,
        desc: "Removes future uncompleted blocks for goals currently marked On Hold so your calendar matches your active focus.",
        impact: `${stalePausedEvents.length} cleared`,
        type: "cleanup",
        apply: allEvents => {
          const updatedEvents = allEvents.filter(e => !staleIds.has(e.id));
          return { updatedEvents, changedCount: allEvents.length - updatedEvents.length };
        }
      });
    }

    // Tweak 2: Trim upcoming late-evening sessions (>45m starting at/after 8:00 PM) to 45m
    const longLateEvents = upcomingEvents.filter(e => {
      if (e.type === "external") return false;
      if (e.goalId && pausedGoalIds.has(e.goalId)) return false;
      const h = new Date(e.start).getHours();
      return h >= 20 && getEventDurationMinutes(e) > 45;
    });
    if (longLateEvents.length > 0) {
      const targetIds = new Set(longLateEvents.map(e => e.id));
      tweaks.push({
        id: "cap_evening_45m",
        title: `Cap ${longLateEvents.length} Late-Evening Session${longLateEvents.length === 1 ? "" : "s"} to 45m`,
        desc: "Shortens upcoming uncompleted sessions starting at 8:00 PM or later to 45 minutes to reduce end-of-day fatigue.",
        impact: `${longLateEvents.length} trimmed`,
        type: "timing",
        apply: allEvents => {
          let changedCount = 0;
          const updatedEvents = allEvents.map(e => {
            if (!targetIds.has(e.id)) return e;
            const startMs = new Date(e.start).getTime();
            if (!Number.isFinite(startMs)) return e;
            changedCount += 1;
            return { ...e, end: new Date(startMs + 45 * 60000).toISOString() };
          });
          return { updatedEvents, changedCount };
        }
      });
    }

    // Tweak 3: Move upcoming off-peak active-goal sessions into conflict-free slots inside primary deep_focus zone
    if (primaryZone && primaryZone.endHour > primaryZone.startHour) {
      const offPeakCandidates = upcomingEvents.filter(e => {
        if (e.type === "external") return false;
        if (e.goalId && pausedGoalIds.has(e.goalId)) return false;
        const d = new Date(e.start);
        return !isPeakHour(d.getHours() + d.getMinutes() / 60);
      });

      const movePlan = new Map<string, { start: string; end: string }>();
      const workingSlots = events.map(e => ({
        id: e.id,
        startMs: new Date(e.start).getTime(),
        endMs: new Date(e.end).getTime()
      }));

      for (const candidate of offPeakCandidates) {
        if (movePlan.size >= 4) break;
        const durMins = getEventDurationMinutes(candidate);
        if (durMins <= 0 || durMins > 180) continue;
        const candDate = new Date(candidate.start);
        const slotStartBase = new Date(candDate);
        slotStartBase.setHours(Math.floor(primaryZone.startHour), Math.round((primaryZone.startHour % 1) * 60), 0, 0);
        const zoneEndBase = new Date(candDate);
        zoneEndBase.setHours(Math.floor(primaryZone.endHour), Math.round((primaryZone.endHour % 1) * 60), 0, 0);

        for (let t = slotStartBase.getTime(); t + durMins * 60000 <= zoneEndBase.getTime(); t += 30 * 60000) {
          if (t <= now.getTime()) continue;
          const endT = t + durMins * 60000;
          const conflict = workingSlots.some(ws => ws.id !== candidate.id && eventsOverlap(t, endT, ws.startMs, ws.endMs));
          if (!conflict) {
            movePlan.set(candidate.id, {
              start: new Date(t).toISOString(),
              end: new Date(endT).toISOString()
            });
            const wsEntry = workingSlots.find(ws => ws.id === candidate.id);
            if (wsEntry) {
              wsEntry.startMs = t;
              wsEntry.endMs = endT;
            }
            break;
          }
        }
      }

      if (movePlan.size > 0) {
        tweaks.push({
          id: "align_peak_energy",
          title: `Shift ${movePlan.size} Session${movePlan.size === 1 ? "" : "s"} into Peak Window (${configuredPeakLabel})`,
          desc: `Moves upcoming off-peak blocks into open, conflict-free slots inside your ${primaryZone.name} zone.`,
          impact: `${movePlan.size} shifted`,
          type: "energy",
          apply: allEvents => {
            let changedCount = 0;
            const updatedEvents = allEvents.map(e => {
              const next = movePlan.get(e.id);
              if (!next) return e;
              changedCount += 1;
              return { ...e, start: next.start, end: next.end };
            });
            return { updatedEvents, changedCount };
          }
        });
      }
    }

    return {
      windowStart,
      windowEnd,
      activeGoals,
      pausedCount: pausedGoals.length,
      totalScheduled,
      completedCount,
      completionRate,
      totalHoursCompleted,
      letterGrade,
      gradeColor,
      momentumTitle,
      momentumDesc,
      energyAdherenceRate,
      configuredPeakLabel,
      bestWindowLabel,
      bestWindowSummary,
      bestWindowConfirmed,
      goalStats,
      tweaks
    };
  }, [goals, events, energyProfile, range]);

  const remainingTweaks = report.tweaks.filter(t => !appliedTweaks[t.id]);

  const handleApplySingleTweak = (tweak: ActionableTweak) => {
    if (!onApplyScheduleAdjustment) return;
    const { updatedEvents, changedCount } = tweak.apply(events);
    if (changedCount === 0) {
      onNotify?.("Nothing to Update", "Those calendar sessions were already updated or removed.", "info");
      setAppliedTweaks(prev => ({ ...prev, [tweak.id]: true }));
      return;
    }
    onApplyScheduleAdjustment(updatedEvents, `${tweak.title} (${changedCount} updated).`);
    setAppliedTweaks(prev => ({ ...prev, [tweak.id]: true }));
  };

  const handleApplyAllTweaks = () => {
    if (!onApplyScheduleAdjustment || remainingTweaks.length === 0) return;
    let workingEvents = events;
    let totalChanged = 0;
    const nextApplied: Record<string, boolean> = { ...appliedTweaks };
    for (const tweak of remainingTweaks) {
      const result = tweak.apply(workingEvents);
      workingEvents = result.updatedEvents;
      totalChanged += result.changedCount;
      nextApplied[tweak.id] = true;
    }
    setAppliedTweaks(nextApplied);
    if (totalChanged > 0) {
      onApplyScheduleAdjustment(
        workingEvents,
        `Applied ${remainingTweaks.length} schedule optimization${remainingTweaks.length === 1 ? "" : "s"} (${totalChanged} change${totalChanged === 1 ? "" : "s"}).`
      );
    } else {
      onNotify?.("Already Optimized", "No upcoming calendar blocks needed changing.", "info");
    }
  };

  const handleShareReport = () => {
    const scoreText = report.completionRate !== null ? `${report.completionRate}% consistency` : "No sessions yet";
    const energyText =
      report.energyAdherenceRate !== null
        ? `${report.energyAdherenceRate}% peak energy match`
        : "Not enough completed sessions yet";
    navigator.clipboard?.writeText(
      `🏆 My Weekly Habit Report Card (${report.windowStart.toLocaleDateString()} – ${report.windowEnd.toLocaleDateString()}):\n• Grade: ${report.letterGrade} (${scoreText})\n• Focus Hours: ${report.totalHoursCompleted} hrs logged (${report.completedCount}/${report.totalScheduled} sessions)\n• Chronotype: ${energyProfile.chronotype.replace("_", " ").toUpperCase()} (${energyText})`
    );
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2500);
    onNotify?.("Report Copied!", "Summary copied to clipboard. Ready to share!", "sync");
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/60 backdrop-blur-md animate-in fade-in duration-200 overflow-y-auto"
      onClick={onClose}
      id="weekly_habit_report_modal"
    >
      <div
        className="w-full max-w-2xl bg-slate-50 dark:bg-[#0e111e] border border-slate-200 dark:border-white/15 rounded-3xl shadow-2xl text-slate-900 dark:text-white relative overflow-hidden my-auto max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Glowing Ambient Accents */}
        <div className="absolute top-0 right-0 w-72 h-72 rounded-full bg-indigo-500/10 blur-3xl pointer-events-none opacity-40 dark:opacity-100" />
        <div className="absolute top-0 left-0 w-72 h-72 rounded-full bg-purple-500/10 blur-3xl pointer-events-none opacity-40 dark:opacity-100" />

        {/* Modal Header */}
        <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-3 shrink-0 bg-white dark:bg-[#131729]/90 relative z-10">
          <div className="flex items-center gap-3 min-w-0">
            <div className="keep-white w-10 h-10 rounded-2xl bg-gradient-to-tr from-amber-500 to-indigo-600 flex items-center justify-center !text-white shadow-lg shadow-indigo-500/20 shrink-0">
              <Trophy className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base sm:text-lg font-extrabold tracking-tight text-slate-900 dark:text-white">
                  Weekly AI Habit Report Card
                </h3>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-medium mt-0.5 flex items-center gap-1.5 flex-wrap">
                <Calendar className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {report.windowStart.toLocaleDateString([], { month: "short", day: "numeric" })} –{" "}
                  {report.windowEnd.toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" })}
                </span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Date window switcher */}
            <div className="flex items-center bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl p-0.5">
              <button
                type="button"
                onClick={() => setRange("last_7_days")}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer whitespace-nowrap ${
                  range === "last_7_days"
                    ? "bg-white dark:bg-indigo-600 text-indigo-700 dark:text-white shadow-xs"
                    : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                Past 7 Days
              </button>
              <button
                type="button"
                onClick={() => setRange("this_week")}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer whitespace-nowrap ${
                  range === "this_week"
                    ? "bg-white dark:bg-indigo-600 text-indigo-700 dark:text-white shadow-xs"
                    : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                This Week
              </button>
            </div>

            <button
              type="button"
              onClick={handleShareReport}
              className="p-2 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 dark:bg-white/5 dark:hover:bg-white/10 dark:text-slate-300 dark:hover:text-white dark:border-white/10 transition cursor-pointer text-xs font-semibold flex items-center gap-1.5"
              title="Copy Summary to Clipboard"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{copiedLink ? "Copied!" : "Share"}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-slate-100 hover:bg-rose-100 text-slate-600 hover:text-rose-700 border border-slate-200 dark:bg-white/5 dark:hover:bg-rose-500/20 dark:text-slate-300 dark:hover:text-rose-300 dark:border-white/10 transition cursor-pointer"
              title="Close Report (Esc)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Report Content */}
        <div className="p-5 sm:p-6 space-y-5 overflow-y-auto flex-1 relative z-10">
          {/* 1. HERO GRADE & MOMENTUM CARD */}
          <div className="bg-gradient-to-r from-indigo-50 via-white to-purple-50 dark:from-[#151a2e] dark:via-[#1b1938] dark:to-[#151a2e] border border-indigo-200/80 dark:border-white/10 p-4 sm:p-5 rounded-3xl flex flex-col sm:flex-row items-center justify-between gap-4 shadow-sm dark:shadow-xl">
            <div className="flex items-center gap-4 text-center sm:text-left">
              <div className={`w-20 h-20 rounded-2xl flex flex-col items-center justify-center border-2 font-black shadow-sm dark:shadow-lg shrink-0 ${report.gradeColor}`}>
                <span className="text-3xl leading-none font-extrabold">{report.letterGrade}</span>
                <span className="text-[10px] font-mono tracking-wider uppercase mt-1 opacity-90">
                  {report.completionRate !== null ? `${report.completionRate}% Score` : "No Data"}
                </span>
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-center sm:justify-start gap-2">
                  <h4 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">{report.momentumTitle}</h4>
                  {report.completionRate !== null && report.completionRate >= 80 && (
                    <Sparkles className="w-4 h-4 text-amber-500 dark:text-amber-300 shrink-0" />
                  )}
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed max-w-sm">
                  {report.momentumDesc}
                </p>
              </div>
            </div>

            {/* Quick KPI Counters */}
            <div className="grid grid-cols-2 gap-2.5 w-full sm:w-auto shrink-0">
              <div className="bg-white dark:bg-[#0b0e19]/80 border border-slate-200 dark:border-white/10 px-3.5 py-2.5 rounded-2xl text-center shadow-2xs dark:shadow-none">
                <span className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 block">Logged Focus</span>
                <span className="text-sm font-extrabold text-indigo-700 dark:text-indigo-300 tabular-nums">{report.totalHoursCompleted} hrs</span>
              </div>
              <div className="bg-white dark:bg-[#0b0e19]/80 border border-slate-200 dark:border-white/10 px-3.5 py-2.5 rounded-2xl text-center shadow-2xs dark:shadow-none">
                <span className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 block">Sessions Hit</span>
                <span className="text-sm font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums">
                  {report.completedCount} / {report.totalScheduled}
                </span>
              </div>
            </div>
          </div>

          {/* 2. CHRONOTYPE & ENERGY FIT INSIGHT */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div className="bg-white dark:bg-[#131729] border border-slate-200 dark:border-white/10 p-4 rounded-2xl space-y-2 shadow-xs dark:shadow-none">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                  <Zap className="w-4 h-4 text-amber-500 dark:text-amber-400 shrink-0" />
                  Circadian Energy Adherence
                </span>
                <span className="text-xs font-mono font-extrabold text-amber-700 dark:text-amber-300 tabular-nums shrink-0">
                  {report.energyAdherenceRate !== null ? `${report.energyAdherenceRate}%` : "—"}
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {report.energyAdherenceRate !== null ? (
                  <>
                    {report.energyAdherenceRate}% of your completed sessions fell inside your{" "}
                    <strong className="text-slate-900 dark:text-white">
                      {energyProfile.chronotype.replace("_", " ").toUpperCase()}
                    </strong>{" "}
                    peak window ({report.configuredPeakLabel}).
                  </>
                ) : (
                  <>
                    Complete sessions to measure how well they align with your{" "}
                    <strong className="text-slate-900 dark:text-white">
                      {energyProfile.chronotype.replace("_", " ").toUpperCase()}
                    </strong>{" "}
                    peak window ({report.configuredPeakLabel}).
                  </>
                )}
              </p>
              <div className="w-full bg-slate-200 dark:bg-slate-800 h-2 rounded-full overflow-hidden">
                <div
                  className="bg-gradient-to-r from-amber-500 to-emerald-500 dark:from-amber-400 dark:to-emerald-400 h-full rounded-full transition-all duration-500"
                  style={{ width: `${report.energyAdherenceRate ?? 0}%` }}
                />
              </div>
            </div>

            <div className="bg-white dark:bg-[#131729] border border-slate-200 dark:border-white/10 p-4 rounded-2xl space-y-2 shadow-xs dark:shadow-none">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                  <Brain className="w-4 h-4 text-purple-600 dark:text-purple-400 shrink-0" />
                  Best Focus Window
                </span>
                <span className="text-[11px] font-mono font-extrabold text-purple-700 dark:text-purple-300 shrink-0 whitespace-nowrap">
                  {report.bestWindowLabel}
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {report.bestWindowSummary}
              </p>
              <div className={`flex items-center gap-1 text-[10px] font-bold ${report.bestWindowConfirmed ? "text-emerald-700 dark:text-emerald-400" : "text-slate-500 dark:text-slate-400"}`}>
                {report.bestWindowConfirmed ? (
                  <>
                    <Check className="w-3 h-3 shrink-0" /> Measured from your completed sessions
                  </>
                ) : (
                  <>
                    <Info className="w-3 h-3 shrink-0" /> Waiting for at least 2 completed sessions
                  </>
                )}
              </div>
            </div>
          </div>

          {/* 3. ACTIVE GOALS COMPLETION BREAKDOWN */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
                <Target className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                Active Goals Habit Consistency
              </h4>
              {report.pausedCount > 0 && (
                <span className="text-[11px] text-amber-700 dark:text-amber-300 font-semibold">
                  {report.pausedCount} on hold excluded
                </span>
              )}
            </div>

            {report.goalStats.length === 0 ? (
              <div className="bg-white dark:bg-[#131729] border border-slate-200 dark:border-white/10 p-5 rounded-2xl text-center text-xs text-slate-500 dark:text-slate-400">
                No active goals right now. Add or resume goals in the Goals tab to track weekly consistency.
              </div>
            ) : (
              <div className="space-y-2">
                {report.goalStats.map(({ goal, goalDone, goalScheduled, goalMinutes, target, pct, isHit }) => (
                  <div
                    key={goal.id}
                    className="bg-white dark:bg-[#131729] border border-slate-200 dark:border-white/10 p-3.5 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs dark:shadow-none"
                  >
                    <div className="space-y-1.5 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: goal.color }} />
                        <h5 className="font-bold text-xs sm:text-sm text-slate-900 dark:text-white">{goal.name}</h5>
                        {isHit ? (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-500/30 flex items-center gap-1">
                            <Check className="w-2.5 h-2.5" /> Target Achieved
                          </span>
                        ) : (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-white/10 tabular-nums">
                            {goalDone} of {target} done{goalScheduled > goalDone ? ` · ${goalScheduled} scheduled` : ""}
                          </span>
                        )}
                      </div>
                      <div className="w-full bg-slate-200 dark:bg-slate-800 h-1.5 rounded-full overflow-hidden max-w-md">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${pct}%`,
                            backgroundColor: isHit ? "#10b981" : goal.color || "#6366f1"
                          }}
                        />
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <span className="text-xs font-mono font-bold text-slate-700 dark:text-slate-300 tabular-nums">
                        {goalMinutes} min logged
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 4. REAL ACTIONABLE SCHEDULE TWEAKS */}
          <div className="space-y-2.5 border-t border-slate-200 dark:border-white/10 pt-4">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
                Schedule Adjustments for Next 7 Days
              </h4>
              {remainingTweaks.length > 1 && onApplyScheduleAdjustment && (
                <button
                  type="button"
                  onClick={handleApplyAllTweaks}
                  className="text-xs font-bold text-indigo-600 hover:text-indigo-700 dark:text-indigo-400 dark:hover:text-indigo-300 transition flex items-center gap-1 cursor-pointer"
                >
                  <span>Apply All ({remainingTweaks.length})</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {report.tweaks.length === 0 ? (
              <div className="bg-white dark:bg-[#131729] border border-slate-200 dark:border-white/10 p-4 rounded-2xl text-xs text-slate-600 dark:text-slate-300 flex items-center gap-2">
                <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>Your upcoming schedule looks balanced — no automatic tweaks are needed right now.</span>
              </div>
            ) : (
              <div className="space-y-2.5">
                {report.tweaks.map(tweak => {
                  const isApplied = Boolean(appliedTweaks[tweak.id]);
                  return (
                    <div
                      key={tweak.id}
                      className="bg-white dark:bg-[#131729] border border-slate-200 dark:border-white/10 p-3.5 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:border-indigo-300 dark:hover:border-indigo-500/40 transition shadow-xs dark:shadow-none"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-xs sm:text-sm text-slate-900 dark:text-white">{tweak.title}</span>
                          <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-500/20 dark:text-indigo-300 dark:border-indigo-500/30">
                            {tweak.impact}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                          {tweak.desc}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleApplySingleTweak(tweak)}
                        disabled={isApplied || !onApplyScheduleAdjustment}
                        className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-75 disabled:cursor-default ${
                          isApplied
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-500/30"
                            : "keep-white bg-indigo-600 hover:bg-indigo-700 dark:hover:bg-indigo-500 !text-white shadow-md shadow-indigo-600/20"
                        }`}
                      >
                        {isApplied ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                            <span>Applied</span>
                          </>
                        ) : (
                          <span className="keep-white !text-white">Apply Tweak</span>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Modal Footer */}
        <div className="p-4 sm:p-5 border-t border-slate-200 dark:border-white/10 bg-white dark:bg-[#131729] flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0 relative z-10">
          <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
            Live metrics calculated directly from your saved calendar sessions.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="keep-white w-full sm:w-auto px-5 py-2.5 bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 !text-white font-bold rounded-xl text-xs shadow-lg shadow-indigo-600/30 transition cursor-pointer"
          >
            <span className="keep-white !text-white">Done & Continue Planning</span>
          </button>
        </div>
      </div>
    </div>
  );
}
