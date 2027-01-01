export enum GoalType {
  WORKOUT = "workout",
  STUDY = "study",
  JOB_SEARCH = "job_search",
  SIDE_PROJECT = "side_project",
  ROUTINE = "routine",
  PERSONAL = "personal"
}

export enum TimePreference {
  ANY = "any",
  EARLY_MORNING = "early_morning", // 05:00 - 08:00
  MORNING = "morning", // 08:00 - 12:00
  AFTERNOON = "afternoon", // 12:00 - 17:00
  EVENING = "evening", // 17:00 - 21:00
  NIGHT = "night", // 21:00 - 02:00
  CUSTOM = "custom" // Custom hours (e.g. 14:00 - 16:30)
}

export type GoalPriority = "critical" | "important" | "normal";

export type GoalSchedulingMode = "static" | "dynamic";

export interface DynamicTimingStrategy {
  weekdayStartHour: number;       // 0..23.75
  weekdayEndHour: number;         // 0..24
  weekdayPreferredHour: number;   // e.g. 19.0
  weekendStartHour: number;       // 0..23.75
  weekendEndHour: number;         // 0..24
  weekendPreferredHour: number;   // e.g. 10.0
  rationale?: string;
}

export interface DynamicAdjustmentEntry {
  date: string;                   // ISO timestamp
  previousTarget: number;
  newTarget: number;
  priorityAtChange: GoalPriority;
  reason: string;
  triggerSignal: string;          // "consistency_drop" | "high_mastery" | "quiz_dip" | "priority_protection" | "manual_reeval" | "initial_approval"
}

export type EnergyLevel = "deep_focus" | "moderate" | "light_recharge";

export interface EnergyZone {
  id: string;
  name: string;
  startHour: number; // Decimal hours, e.g. 8.5 = 08:30
  endHour: number;   // Decimal hours, e.g. 12.0 = 12:00
  level: EnergyLevel;
  description?: string;
}

export type Chronotype = "early_bird" | "steady" | "night_owl" | "custom";

export interface UserEnergyProfile {
  chronotype: Chronotype;
  zones: EnergyZone[];
  slumpProtection: boolean; // avoid placing deep_focus tasks during low energy slump hours
  autoBufferMinutes: number; // buffer between back-to-back heavy sessions
  maxDailyDeepFocusHours: number; // cognitive load ceiling (e.g. 4.0 hours)
}

export type GoalStepType = "study" | "review" | "self_test";

export interface SubTask {
  id: string;
  title: string;
  completed: boolean;
  enabled?: boolean;
  durationMinutes?: number;
  stepType?: GoalStepType;
  assignedLinkNoteId?: string;
  assignedLinkUrl?: string;
  assignedLinkTitle?: string;
  lastTestScore?: number;
  carryoverNote?: string;
  carryoverNoteDate?: string;
}

export interface SessionSubStep {
  id: string;
  title: string;
  durationMinutes: number;
  description?: string;
  completed?: boolean;
  enabled?: boolean;
  stepType?: GoalStepType;
  assignedLinkNoteId?: string;
  assignedLinkUrl?: string;
  assignedLinkTitle?: string;
  lastTestScore?: number;
  carryoverNote?: string;
  carryoverNoteDate?: string;
}

export interface Goal {
  id: string;
  name: string;
  type: GoalType;
  category: string; // e.g. "Legs", "React", "Calculus", "Cardio"
  weeklyTarget: number; // times per week
  durationMinutes: number;
  timePreference: TimePreference;
  customTimeStart?: string; // e.g. "14:00"
  customTimeEnd?: string;   // e.g. "16:30"
  completedCount: number;
  color: string;
  createdAt: string;
  subtasks?: SubTask[];
  subSteps?: SessionSubStep[];
  icon?: string;
  lastSessionNote?: string;
  lastSessionNoteDate?: string;
  description?: string;
  priority?: GoalPriority;
  energyLevel?: EnergyLevel; // deep_focus | moderate | light_recharge
  schedulingMode?: GoalSchedulingMode;
  dynamicTimingStrategy?: DynamicTimingStrategy;
  dynamicReason?: string;
  lastDynamicAdjustedAt?: string;
  dynamicAdjustments?: DynamicAdjustmentEntry[];
  isPaused?: boolean;
  pauseReason?: string;
  pauseUntil?: string;
  pausedAt?: string;
  resourceLink?: string; // Direct link to course portal, GitHub, Notion, etc.
  resourceLabel?: string; // e.g. "Course Portal", "Lab Console", "GitHub Repo"
  targetTotalHours?: number; // Total curriculum hours for completion forecaster
  targetCompletionDate?: string; // Target certification or finish date
  targetExamDate?: string; // e.g. "2026-11-20"
  targetExamTitle?: string; // e.g. "CompTIA Security+ Exam"
  chapters?: { id: string; title: string; completed: boolean }[];
  enableKnowledgeHub?: boolean; // Toggle option when goal is created or edited
  knowledgeHub?: GoalKnowledgeHub; // Stored study notes, tests, and flashcards
}

export type SrsRating = "again" | "hard" | "good" | "easy";

export interface StudyArtifactNote {
  id: string;
  title: string;
  category: "concept" | "cheat_sheet" | "code_snippet" | "summary" | "formula" | "table" | "qa" | "fill_in_blank" | "multiple_choice" | "multiple_select" | "true_false" | "definition" | "abbreviation" | "quick_note" | "ai_organized" | "reading_passage" | "url";
  content: string; // Markdown or formatted text
  richContentHtml?: string; // Sanitized HTML segments preserving pasted code syntax colors & formatting
  tableHeaders?: string[];
  tableRows?: string[][];
  question?: string;
  answer?: string;
  explanation?: string;
  options?: string[];
  correctOptionIndex?: number;
  correctOptionIndices?: number[];
  term?: string;
  definition?: string;
  url?: string;
  urlNotes?: string;
  linkSubtype?: "video_resource" | "website_reading";
  isReadingAssignment?: boolean;
  sourceFileName?: string;
  screenshots?: string[];
  requiresLogin?: boolean;
  urlAccessNote?: string;
  readingProgressNote?: string;
  readingProgressUpdatedAt?: string;
  reviewCompleted?: boolean;
  lastStudiedAt?: string;
  studyCount?: number;
  nextReviewAt?: string;
  srsIntervalDays?: number;
  srsEaseFactor?: number;
  srsReps?: number;
  srsLapses?: number;
  srsLastRating?: SrsRating;
  chapterId?: string;
  chapterTitle?: string;
  keyTerms?: string[];
  createdAt: string;
  updatedAt: string;
}

export interface KnowledgeQuestion {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  correctIndices?: number[];
  isMultipleSelect?: boolean;
  explanation: string;
  userSelectedIndex?: number;
  userSelectedIndices?: number[];
  difficulty?: "easy" | "medium" | "hard";
  sourceType?: "note" | "ai";
  sourceLabel?: string;
  wrongCount?: number;
  lastWrongAt?: string;
  lastCorrect?: boolean;
}

export interface KnowledgeTestArtifact {
  id: string;
  title: string;
  chapterTitle?: string;
  sourceUrl?: string;
  sourceFileName?: string;
  generationMode?: "hybrid" | "notes_only" | "ai_only";
  createdAt: string;
  questions: KnowledgeQuestion[];
  completedAt?: string;
  lastScore?: number; // e.g. 80 (%)
  lastScoreFraction?: string; // e.g. "4/5"
  attemptsCount?: number;
}

export interface ReadingRecommendationItem {
  id: string;
  title: string;
  sourceName?: string;
  type: "article" | "documentation" | "video" | "book_chapter" | "study_guide";
  topicFocus: string;
  whyItHelps: string;
  keyTakeaways: string[];
  searchQuery: string;
  url?: string;
  estimatedReadMinutes?: number;
  relatedQuestion?: string;
}

export interface FlashcardItem {
  id: string;
  front: string; // Term or question
  back: string; // Definition or answer
  chapterTitle?: string;
  mastered: boolean;
  lastReviewedAt?: string;
  nextReviewAt?: string;
  srsIntervalDays?: number;
  srsEaseFactor?: number;
  srsReps?: number;
  srsLapses?: number;
  srsLastRating?: SrsRating;
}

export interface GoalKnowledgeHub {
  notes: StudyArtifactNote[];
  tests: KnowledgeTestArtifact[];
  flashcards: FlashcardItem[];
  lastTestedAt?: string;
  overallMasteryScore?: number; // 0 - 100%
}

export interface CalendarEvent {
  id: string;
  title: string;
  type: "workout" | "study" | "job_search" | "side_project" | "routine" | "personal" | "external";
  start: string; // ISO string
  end: string; // ISO string
  goalId?: string; // if tied to a goal
  completed: boolean;
  completedAt?: string; // ISO timestamp when session was actually completed
  notes?: string;
  completionNote?: string;
  keyTakeaway?: string; // 30-sec post-session reflection note
  confidenceRating?: "mastered" | "good" | "needs_review";
  icon?: string;
  energyLevel?: EnergyLevel;
  subSteps?: SessionSubStep[];
  subtasks?: SubTask[];
  activeChapterId?: string;
  activeChapterTitle?: string;
  isBufferCatchUp?: boolean;
  isShielded?: boolean;
}

export interface LearningLogEntry {
  id: string;
  eventId: string;
  goalId?: string;
  goalName: string;
  goalColor?: string;
  date: string;
  durationMinutes: number;
  takeaway: string;
  confidenceRating?: "mastered" | "good" | "needs_review";
}

export interface AvailabilityWindow {
  dayOfWeek: number; // 0 (Sunday) to 6 (Saturday)
  startTime: string; // "HH:MM"
  endTime: string; // "HH:MM"
  active: boolean;
}

export interface AppNotification {
  id: string;
  title: string;
  message: string;
  timestamp: string;
  read: boolean;
  type: "upcoming" | "warning" | "motivation" | "success" | "sync";
}

export interface CoachMessage {
  id: string;
  sender: "user" | "coach";
  text: string;
  timestamp: string;
}

export interface CoachChatSession {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  persona?: "mentor" | "drill" | "data";
  messages: CoachMessage[];
}

export interface CustomSessionTemplate {
  id: string;
  name: string;
  icon?: string;
  description?: string;
  steps: {
    id?: string;
    title: string;
    durationMinutes: number;
    description?: string;
    stepType?: GoalStepType;
  }[];
  createdAt: number;
  updatedAt?: number;
}

export interface GoalRecommendation {
  id: string;
  name: string;
  type: GoalType;
  category: string;
  recommendationType: "study_block" | "routine";
  weeklyTarget: number;
  durationMinutes: number;
  timePreference: TimePreference;
  priority: GoalPriority;
  energyLevel: EnergyLevel;
  color: string;
  icon?: string;
  badge: string;
  patternInsight: string;
  energyProfileMatch: string;
  expectedOutcome: string;
  subSteps?: SessionSubStep[];
  confidenceScore: number;
  suggestedScheduleDays?: number[]; // 0=Sun, 1=Mon, ..., 6=Sat
}

export interface RecommendationEngineResponse {
  recommendations: GoalRecommendation[];
  patternSummary: {
    completionRate: number;
    completedCount: number;
    totalTarget: number;
    cognitiveLoadDailyAvgHours: number;
    cognitiveLoadCeilingHours: number;
    chronotype: string;
    chronotypeName: string;
    peakEnergyWindow: string;
    slumpWindow: string;
    strengths: string[];
    gaps: string[];
  };
  aiGenerated: boolean;
}

export interface SyncData {
  goals: Goal[];
  events: CalendarEvent[];
  availability: AvailabilityWindow[];
  notifications: AppNotification[];
  coachMessages: CoachMessage[];
  coachChatSessions?: CoachChatSession[];
  activeCoachChatId?: string;
  userEmail: string;
  lastSyncedAt?: string;
  coachPersona?: "mentor" | "drill" | "data";
  customTemplates?: CustomSessionTemplate[];
  userEnergyProfile?: UserEnergyProfile;
  aiCoachExclusiveGoals?: boolean;
}

export interface ScheduleDiffItem {
  id: string;
  type: "added" | "moved" | "deleted" | "retained";
  title: string;
  goalId?: string;
  goalName?: string;
  oldStart?: string;
  oldEnd?: string;
  newStart?: string;
  newEnd?: string;
  reason?: string;
  energyBadge?: string;
}

export interface AIScheduleProposal {
  title: string;
  summary: string;
  reasoning: string[];
  proposedEvents: CalendarEvent[];
  diff: ScheduleDiffItem[];
  stats: {
    sessionsAdded: number;
    sessionsMoved: number;
    sessionsRemoved: number;
    totalHoursScheduled: number;
    energyScore?: number;
  };
  aiGenerated: boolean;
}

export type AutopilotMode = "full_autonomous" | "copilot_sentinel" | "manual";
export type AutopilotPacing = "gentle" | "balanced" | "aggressive";

export interface DailyBurnoutLimits {
  weekdayMaxHours: number; // e.g. 3.5
  weekendMaxHours: number; // e.g. 5.0
}

export interface AutopilotLogEntry {
  id: string;
  timestamp: string;
  actionType: "deconflict" | "rebalance_overdue" | "auto_plan_goal" | "energy_shift" | "sentinel_scan";
  title: string;
  description: string;
  badge: string;
  affectedCount: number;
}

export interface StreakBankRecord {
  id: string;
  timestamp: string;
  type: "freeze_used" | "weekend_catchup" | "token_earned" | "token_gifted";
  goalName?: string;
  dateStr: string; // e.g. "2026-09-28"
  description: string;
}

export interface StreakShieldBank {
  tokens: number;           // Current available Flex Tokens (0..maxTokens)
  maxTokens: number;        // Capacity (e.g. 4)
  totalRescued: number;     // Total saved streaks
  frozenDates: string[];    // "YYYY-MM-DD" dates protected by streak freeze
  lastEarnedWeek?: string;  // e.g. "2026-W39" to limit to 1-2 bonus tokens per week
  history: StreakBankRecord[];
}

export type SentinelSignalType = 
  | "goal_deficit" 
  | "slump_conflict" 
  | "burnout_risk" 
  | "streak_risk" 
  | "momentum_praise" 
  | "deep_work_window";

export type SentinelSeverity = "urgent" | "warning" | "insight" | "celebration";

export interface SentinelActionDirective {
  type: 
    | "auto_schedule" 
    | "shift_to_peak" 
    | "insert_buffer" 
    | "launch_timer" 
    | "streak_shield" 
    | "trigger_rest_day" 
    | "open_coach"
    | "view_schedule";
  label: string;
  tooltip?: string;
  goalId?: string;
  goalName?: string;
  eventId?: string;
  durationMinutes?: number;
  coachQuery?: string;
}

export interface SentinelSignal {
  id: string;
  type: SentinelSignalType;
  severity: SentinelSeverity;
  headline: string;
  message: string;
  subtext?: string;
  primaryAction: SentinelActionDirective;
  secondaryAction?: SentinelActionDirective;
  tag: string;
  icon?: string;
  timestamp: string;
  metric?: {
    label: string;
    value: string;
  };
}

export interface SentinelTelemetry {
  signals: SentinelSignal[];
  activeGoalHealth: {
    totalGoals: number;
    onPaceGoals: number;
    laggingGoals: number;
    weeklyProgressPercent: number;
  };
  cognitiveLoadToday: {
    scheduledHours: number;
    maxHours: number;
    densityPercent: number;
    burnoutLevel: "optimal" | "elevated" | "burnout_risk";
  };
  circadianStatus: {
    currentZoneName: string;
    level: "deep_focus" | "moderate" | "light_recharge";
    isSlumpNow: boolean;
    recommendation: string;
  };
  lastEvaluatedAt: string;
}

export type DigestAdjustmentActionType =
  | "reduce_frequency"
  | "prioritize_review"
  | "catch_up_day"
  | "shift_peak_window"
  | "cap_duration"
  | "add_buffers"
  | "general_rebalance";

export interface DigestAdjustmentParams {
  maxSessionsPerDay?: number;
  catchUpDayOfWeek?: number; // 0 (Sun) - 6 (Sat)
  peakStartHour?: number;
  peakEndHour?: number;
  maxDurationMinutes?: number;
  cutoffHour?: number;
  bufferMinutes?: number;
  targetGoalScope?: "all" | "study" | "light_routines" | "evening";
}

export interface DigestAdjustmentItem {
  id: string;
  text: string;
  actionType: DigestAdjustmentActionType;
  actionLabel?: string;
  impact?: string;
  params?: DigestAdjustmentParams;
}
