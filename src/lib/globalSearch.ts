import { FlashcardItem, Goal, KnowledgeTestArtifact, StudyArtifactNote } from "../types";
import { hasRichSegments } from "./richCodePaste";

export type GlobalSearchFilterKind = "all" | "goal" | "note" | "code" | "flashcard" | "test";
export type GlobalSearchResultKind = Exclude<GlobalSearchFilterKind, "all">;

export interface GlobalSearchItem {
  id: string;
  kind: GlobalSearchResultKind;
  goalId: string;
  goalName: string;
  goalCategory: string;
  goalColor: string;
  title: string;
  snippet: string;
  categoryLabel: string;
  metaParts: string[];
  score: number;
  updatedMs: number;
  noteId?: string;
  testId?: string;
  flashcardId?: string;
  hasRichCode?: boolean;
  richContentHtml?: string;
  preserveCodeWhitespace?: boolean;
  rawPreviewText?: string;
}

const CATEGORY_LABELS: Record<StudyArtifactNote["category"], string> = {
  concept: "Concept",
  cheat_sheet: "Cheat Sheet",
  code_snippet: "Code Snippet",
  summary: "Summary",
  formula: "Formula",
  table: "Table",
  qa: "Q&A",
  fill_in_blank: "Fill-in-Blank",
  multiple_choice: "Multiple Choice",
  multiple_select: "Multiple Select",
  true_false: "True / False",
  definition: "Definition",
  abbreviation: "Abbreviation",
  quick_note: "Quick Note",
  ai_organized: "AI Organizer",
  reading_passage: "Reading Passage",
  url: "Link"
};

function parseTimestampMs(iso?: string): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

function collapseWhitespace(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function getNotePrimaryBody(note: StudyArtifactNote): string {
  const tableText =
    note.category === "table"
      ? [
          ...(note.tableHeaders || []),
          ...((note.tableRows || []).flat())
        ]
          .filter(Boolean)
          .join(" | ")
      : "";

  const parts = [
    note.definition,
    note.answer,
    note.content,
    note.urlNotes,
    note.question,
    note.explanation,
    tableText,
    ...(note.options || [])
  ].filter((v): v is string => typeof v === "string" && v.trim().length > 0);

  return parts.join(" · ");
}

function isCodeNote(note: StudyArtifactNote): boolean {
  if (note.category === "code_snippet") return true;
  if (note.richContentHtml && hasRichSegments(note.richContentHtml)) return true;
  if (typeof note.content === "string" && note.content.includes("```")) return true;
  return false;
}

function extractMatchSnippet(text: string, tokens: string[], fallbackMaxLen = 145): string {
  const clean = collapseWhitespace(text);
  if (!clean) return "";
  if (tokens.length === 0) {
    return clean.length > fallbackMaxLen ? clean.slice(0, fallbackMaxLen - 1).trimEnd() + "…" : clean;
  }

  const lower = clean.toLowerCase();
  let earliestIdx = -1;
  for (const token of tokens) {
    const idx = lower.indexOf(token);
    if (idx !== -1 && (earliestIdx === -1 || idx < earliestIdx)) {
      earliestIdx = idx;
    }
  }

  if (earliestIdx === -1) {
    return clean.length > fallbackMaxLen ? clean.slice(0, fallbackMaxLen - 1).trimEnd() + "…" : clean;
  }

  const contextBefore = 36;
  const maxLen = 150;
  const start = Math.max(0, earliestIdx - contextBefore);
  const end = Math.min(clean.length, start + maxLen);
  const prefix = start > 0 ? "…" : "";
  const suffix = end < clean.length ? "…" : "";
  return prefix + clean.slice(start, end).trim() + suffix;
}

function scoreTextMatch(
  queryLower: string,
  tokens: string[],
  title: string,
  secondaryFields: string[]
): number {
  if (!queryLower) return 1;

  const titleLower = title.toLowerCase();
  const secondaryCombined = secondaryFields.join(" ").toLowerCase();
  const allCombined = `${titleLower} ${secondaryCombined}`;

  let score = 0;

  if (titleLower === queryLower) score += 160;
  else if (titleLower.startsWith(queryLower)) score += 110;
  else if (titleLower.includes(queryLower)) score += 80;
  else if (secondaryCombined.includes(queryLower)) score += 45;

  let matchedTokenCount = 0;
  for (const token of tokens) {
    if (titleLower.includes(token)) {
      score += 34;
      matchedTokenCount++;
    } else if (allCombined.includes(token)) {
      score += 18;
      matchedTokenCount++;
    }
  }

  if (matchedTokenCount === 0) return 0;
  if (matchedTokenCount === tokens.length && tokens.length > 1) {
    score += 30;
  } else if (tokens.length > 1 && matchedTokenCount < tokens.length) {
    // Require all tokens if query has multiple words unless exact phrase hit
    if (score < 45) return 0;
  }

  return score;
}

function formatShortDate(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function searchAcrossWorkspace(
  goals: Goal[],
  query: string,
  filterKind: GlobalSearchFilterKind = "all"
): {
  results: GlobalSearchItem[];
  counts: Record<GlobalSearchFilterKind, number>;
} {
  const trimmed = query.trim().toLowerCase();
  const tokens = trimmed.split(/\s+/).filter(Boolean);
  const candidates: GlobalSearchItem[] = [];

  for (const goal of goals) {
    const goalUpdatedMs = parseTimestampMs(goal.lastSessionNoteDate || goal.createdAt);

    // 1. Goal entry
    const chapterTitles = (goal.chapters || []).map(c => c.title).join(" ");
    const stepNotes = (goal.subSteps || goal.subtasks || [])
      .map(s => `${s.title} ${s.carryoverNote || ""}`)
      .join(" ");
    const goalSecondary = [
      goal.category,
      goal.description || "",
      goal.targetExamTitle || "",
      goal.lastSessionNote || "",
      chapterTitles,
      stepNotes
    ];
    const goalScore = scoreTextMatch(trimmed, tokens, goal.name, goalSecondary);
    if (goalScore > 0) {
      const snippetSource =
        goal.lastSessionNote ||
        goal.description ||
        (goal.targetExamTitle ? `Target: ${goal.targetExamTitle}` : "") ||
        `${goal.weeklyTarget}x / week · ${goal.durationMinutes}m sessions`;

      const notesCount = goal.knowledgeHub?.notes.length || 0;
      const cardsCount = goal.knowledgeHub?.flashcards.length || 0;
      const metaParts = [goal.category || goal.type, `${goal.weeklyTarget}x/wk`, `${goal.durationMinutes}m`];
      if (notesCount > 0) metaParts.push(`${notesCount} notes`);
      if (cardsCount > 0) metaParts.push(`${cardsCount} cards`);

      candidates.push({
        id: `goal:${goal.id}`,
        kind: "goal",
        goalId: goal.id,
        goalName: goal.name,
        goalCategory: goal.category || goal.type,
        goalColor: goal.color || "#6366f1",
        title: goal.name,
        snippet: extractMatchSnippet(snippetSource, tokens),
        categoryLabel: "Goal",
        metaParts,
        score: goalScore + (trimmed ? 8 : 20), // Slight boost so goals surface crisply
        updatedMs: goalUpdatedMs
      });
    }

    const hub = goal.knowledgeHub;
    if (!hub) continue;

    // 2. Study Notes (and Code Snippets)
    for (const note of hub.notes || []) {
      const noteTitle = note.title || note.term || note.question || "Untitled Note";
      const body = getNotePrimaryBody(note);
      const secondary = [
        body,
        note.term || "",
        note.chapterTitle || "",
        note.url || "",
        note.urlNotes || "",
        note.readingProgressNote || "",
        note.sourceFileName || "",
        ...(note.keyTerms || []),
        goal.name
      ];
      const matchScore = scoreTextMatch(trimmed, tokens, noteTitle, secondary);
      if (matchScore <= 0) continue;

      const noteIsCode = isCodeNote(note);
      const kind: GlobalSearchResultKind = noteIsCode ? "code" : "note";
      const catLabel = CATEGORY_LABELS[note.category] || "Note";
      const dateStr = formatShortDate(note.updatedAt || note.createdAt);
      const metaParts = [goal.name, noteIsCode && note.category !== "code_snippet" ? `${catLabel} · Code` : catLabel];
      if (note.chapterTitle) metaParts.push(note.chapterTitle);
      if (dateStr) metaParts.push(dateStr);

      candidates.push({
        id: `note:${goal.id}:${note.id}`,
        kind,
        goalId: goal.id,
        goalName: goal.name,
        goalCategory: goal.category || goal.type,
        goalColor: goal.color || "#6366f1",
        title: noteTitle,
        snippet: extractMatchSnippet(body || note.url || noteTitle, tokens),
        categoryLabel: noteIsCode ? "Code" : catLabel,
        metaParts,
        score: matchScore,
        updatedMs: parseTimestampMs(note.updatedAt || note.createdAt),
        noteId: note.id,
        hasRichCode: Boolean(note.richContentHtml && hasRichSegments(note.richContentHtml)),
        richContentHtml: note.richContentHtml,
        preserveCodeWhitespace: note.category === "code_snippet" || noteIsCode,
        rawPreviewText: note.definition || note.answer || note.urlNotes || note.content
      });
    }

    // 3. Flashcards
    for (const card of hub.flashcards || []) {
      const matchScore = scoreTextMatch(trimmed, tokens, card.front, [
        card.back,
        card.chapterTitle || "",
        goal.name
      ]);
      if (matchScore <= 0) continue;

      const metaParts = [goal.name, card.mastered ? "Mastered" : "Active Recall"];
      if (card.chapterTitle) metaParts.push(card.chapterTitle);

      candidates.push({
        id: `flashcard:${goal.id}:${card.id}`,
        kind: "flashcard",
        goalId: goal.id,
        goalName: goal.name,
        goalCategory: goal.category || goal.type,
        goalColor: goal.color || "#6366f1",
        title: card.front,
        snippet: extractMatchSnippet(card.back, tokens),
        categoryLabel: "Flashcard",
        metaParts,
        score: matchScore,
        updatedMs: parseTimestampMs(card.lastReviewedAt || card.nextReviewAt),
        flashcardId: card.id
      });
    }

    // 4. Diagnostic Tests
    for (const test of hub.tests || []) {
      const questionBank = (test.questions || [])
        .map(q => `${q.question} ${q.explanation || ""}`)
        .join(" ");
      const matchScore = scoreTextMatch(trimmed, tokens, test.title, [
        test.chapterTitle || "",
        test.sourceFileName || "",
        questionBank,
        goal.name
      ]);
      if (matchScore <= 0) continue;

      const firstMatchingQ =
        tokens.length > 0
          ? test.questions.find(q =>
              tokens.some(t => `${q.question} ${q.explanation || ""}`.toLowerCase().includes(t))
            )?.question
          : test.questions[0]?.question;

      const metaParts = [goal.name, `${test.questions.length} Qs`];
      if (test.lastScore !== undefined) metaParts.push(`Last: ${test.lastScore}%`);
      if (test.chapterTitle) metaParts.push(test.chapterTitle);

      candidates.push({
        id: `test:${goal.id}:${test.id}`,
        kind: "test",
        goalId: goal.id,
        goalName: goal.name,
        goalCategory: goal.category || goal.type,
        goalColor: goal.color || "#6366f1",
        title: test.title,
        snippet: extractMatchSnippet(firstMatchingQ || `${test.questions.length} diagnostic questions`, tokens),
        categoryLabel: "Test",
        metaParts,
        score: matchScore,
        updatedMs: parseTimestampMs(test.completedAt || test.createdAt),
        testId: test.id
      });
    }
  }

  candidates.sort((a, b) => {
    if (trimmed) {
      if (b.score !== a.score) return b.score - a.score;
    }
    if (b.updatedMs !== a.updatedMs) return b.updatedMs - a.updatedMs;
    return b.score - a.score;
  });

  const counts: Record<GlobalSearchFilterKind, number> = {
    all: candidates.length,
    goal: 0,
    note: 0,
    code: 0,
    flashcard: 0,
    test: 0
  };
  for (const item of candidates) {
    counts[item.kind]++;
  }

  const filtered =
    filterKind === "all" ? candidates : candidates.filter(item => item.kind === filterKind);

  return {
    results: filtered.slice(0, 48),
    counts
  };
}
