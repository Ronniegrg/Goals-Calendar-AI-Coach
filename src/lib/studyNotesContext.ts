import { GoalKnowledgeHub, KnowledgeQuestion, StudyArtifactNote } from "../types";

export type TestSourceMode = "hybrid" | "notes_only" | "ai_only";

export function normalizeIndicesList(indices: unknown, optionCount: number): number[] {
  if (!Array.isArray(indices) || optionCount <= 0) return [];
  const valid = new Set<number>();
  for (const raw of indices) {
    const num = Number(raw);
    if (Number.isInteger(num) && num >= 0 && num < optionCount) {
      valid.add(num);
    }
  }
  return Array.from(valid).sort((a, b) => a - b);
}

export function isMultiSelectQuestion(
  q: Pick<KnowledgeQuestion, "isMultipleSelect" | "correctIndices">
): boolean {
  return Boolean(
    q.isMultipleSelect ||
      (Array.isArray(q.correctIndices) && q.correctIndices.length > 1)
  );
}

export function getQuestionCorrectIndices(
  q: Pick<KnowledgeQuestion, "isMultipleSelect" | "correctIndices" | "correctIndex" | "options">
): number[] {
  const optLen = Array.isArray(q.options) ? q.options.length : 0;
  if (isMultiSelectQuestion(q)) {
    const normalized = normalizeIndicesList(q.correctIndices, optLen);
    if (normalized.length > 0) return normalized;
  }
  if (typeof q.correctIndex === "number" && q.correctIndex >= 0 && (optLen === 0 || q.correctIndex < optLen)) {
    return [q.correctIndex];
  }
  return optLen > 0 ? [0] : [];
}

export function isQuestionAnswerCorrect(
  q: Pick<KnowledgeQuestion, "isMultipleSelect" | "correctIndices" | "correctIndex" | "options">,
  singleChoice?: number,
  multiChoices?: number[]
): boolean {
  if (isMultiSelectQuestion(q)) {
    const expected = getQuestionCorrectIndices(q);
    const chosen = normalizeIndicesList(multiChoices, q.options.length);
    if (expected.length === 0 || chosen.length !== expected.length) return false;
    return expected.every((val, idx) => chosen[idx] === val);
  }
  return singleChoice !== undefined && singleChoice === q.correctIndex;
}

export function formatQuestionCorrectAnswerText(
  q: Pick<KnowledgeQuestion, "isMultipleSelect" | "correctIndices" | "correctIndex" | "options">
): string {
  const indices = getQuestionCorrectIndices(q);
  return indices.map(i => q.options[i]).filter(Boolean).join(", ");
}

export function formatQuestionUserAnswerText(
  q: Pick<KnowledgeQuestion, "isMultipleSelect" | "correctIndices" | "options">,
  singleChoice?: number,
  multiChoices?: number[]
): string {
  if (isMultiSelectQuestion(q)) {
    const chosen = normalizeIndicesList(multiChoices, q.options.length);
    return chosen.map(i => q.options[i]).filter(Boolean).join(", ");
  }
  return singleChoice !== undefined ? (q.options[singleChoice] || "") : "";
}

export function formatStudyMaterialForPrompt(
  notes: StudyArtifactNote[],
  maxNotes = 24
): string {
  if (!Array.isArray(notes) || notes.length === 0) return "";
  return notes
    .slice(0, maxNotes)
    .map((n, idx) => {
      if (n.category === "multiple_select") {
        const opts = Array.isArray(n.options) ? n.options : [];
        const choicesText = opts
          .map((opt, optIdx) => `${String.fromCharCode(65 + optIdx)}) ${opt}`)
          .join(" | ");
        const correctIdxs = normalizeIndicesList(n.correctOptionIndices, opts.length);
        const correctSummary =
          correctIdxs.length > 0
            ? correctIdxs.map(i => `${String.fromCharCode(65 + i)}) ${opts[i]}`).join("; ")
            : n.answer || n.content;
        return `${idx + 1}. [Multiple Select - Select All That Apply] Q: ${n.question || n.title}${
          choicesText ? ` | Choices: ${choicesText}` : ""
        } | Correct Answers: ${correctSummary}${
          n.explanation ? ` | Explanation: ${n.explanation}` : ""
        }`;
      }
      if (n.category === "multiple_choice") {
        const choicesText = (n.options || [])
          .map((opt, optIdx) => `${String.fromCharCode(65 + optIdx)}) ${opt}`)
          .join(" | ");
        return `${idx + 1}. [Multiple Choice] Q: ${n.question || n.title}${
          choicesText ? ` | Choices: ${choicesText}` : ""
        } | Correct: ${n.answer || n.content}${
          n.explanation ? ` | Explanation: ${n.explanation}` : ""
        }`;
      }
      if (n.category === "true_false") {
        return `${idx + 1}. [True/False] Statement: ${n.question || n.title} | Answer: ${
          n.answer || n.content
        }${n.explanation ? ` | Explanation: ${n.explanation}` : ""}`;
      }
      if (n.category === "fill_in_blank") {
        return `${idx + 1}. [Fill-in-the-Blank] Prompt: ${
          n.question || n.title
        } | Missing Answer: ${n.answer || n.content}${
          n.explanation ? ` | Explanation: ${n.explanation}` : ""
        }`;
      }
      if (n.category === "qa") {
        return `${idx + 1}. [Q&A] Q: ${n.question || n.title} | A: ${
          n.answer || n.content
        }${n.explanation ? ` | Explanation: ${n.explanation}` : ""}`;
      }
      if (n.category === "definition") {
        return `${idx + 1}. [Definition] ${n.term || n.title}: ${
          n.definition || n.content
        }`;
      }
      if (n.category === "abbreviation") {
        return `${idx + 1}. [Abbreviation] ${n.term || n.title}: ${
          n.definition || n.content
        }`;
      }
      if (n.category === "quick_note") {
        return `${idx + 1}. [Quick Note] ${(n.content || n.title || "").slice(0, 450)}`;
      }
      if (n.category === "ai_organized") {
        return `${idx + 1}. [AI Organizer: ${n.title}] ${(n.content || "").slice(0, 1200)}`;
      }
      if (n.category === "table") {
        const headers = Array.isArray(n.tableHeaders) && n.tableHeaders.length > 0 ? n.tableHeaders : [];
        const rows = Array.isArray(n.tableRows) ? n.tableRows : [];
        if (headers.length > 0) {
          const rowsSummary = rows
            .slice(0, 12)
            .map((r) => headers.map((h, i) => `${h}: ${r[i] || ""}`).join(", "))
            .join(" ; ");
          return `${idx + 1}. [Table] ${n.title}: Columns (${headers.join(" | ")})${
            rowsSummary ? ` | Rows: ${rowsSummary}` : ""
          }`.slice(0, 650);
        }
        return `${idx + 1}. [Table] ${n.title}: ${(n.content || "").slice(0, 550)}`;
      }
      if (n.category === "reading_passage") {
        return `${idx + 1}. [Reading Passage: ${n.title}] ${(n.content || "").slice(0, 1200)}`;
      }
      if (n.category === "url") {
        const urlNotesText = (n.urlNotes || "").trim();
        const contentText = (n.content || "").trim();
        const combined =
          urlNotesText && contentText && urlNotesText !== contentText
            ? `${urlNotesText} | ${contentText}`
            : urlNotesText || contentText;
        return `${idx + 1}. [Resource: ${n.title}] ${combined}`.slice(0, 450);
      }
      return `${idx + 1}. [${n.category}] ${n.title}: ${(n.content || "").slice(
        0,
        450
      )}`;
    })
    .join("\n");
}

export function resolveNoteCorrectIndices(note: StudyArtifactNote, options: string[]): number[] {
  const fromArray = normalizeIndicesList(note.correctOptionIndices, options.length);
  if (fromArray.length > 0) return fromArray;
  if (
    typeof note.correctOptionIndex === "number" &&
    note.correctOptionIndex >= 0 &&
    note.correctOptionIndex < options.length
  ) {
    return [note.correctOptionIndex];
  }
  const ansLower = (note.answer || "").trim().toLowerCase();
  if (!ansLower) return [];
  const tokens = ansLower
    .split(/[,;\n]+/)
    .map(t => t.replace(/^[a-z]\)\s*/i, "").trim())
    .filter(Boolean);
  const matched: number[] = [];
  options.forEach((opt, idx) => {
    const optLower = opt.trim().toLowerCase();
    if (optLower === ansLower || tokens.includes(optLower)) {
      matched.push(idx);
    }
  });
  return matched;
}

export function extractDirectQuestionsFromNotes(
  notes: StudyArtifactNote[]
): KnowledgeQuestion[] {
  if (!Array.isArray(notes) || notes.length === 0) return [];

  const extracted: KnowledgeQuestion[] = [];
  notes.forEach((note, idx) => {
    if (note.category === "multiple_select") {
      const options = Array.isArray(note.options)
        ? note.options.map(o => String(o).trim()).filter(Boolean)
        : [];
      const qText = (note.question || note.title || "").trim();
      if (!qText || options.length < 2) return;
      const resolvedIndices = resolveNoteCorrectIndices(note, options);
      const correctIndices = resolvedIndices.length > 0 ? resolvedIndices : [0];
      const correctLabels = correctIndices
        .map(i => `${String.fromCharCode(65 + i)}) ${options[i]}`)
        .join(", ");

      extracted.push({
        id: `note_q_${note.id}_${idx}`,
        question: qText,
        options,
        correctIndex: correctIndices[0],
        correctIndices,
        isMultipleSelect: true,
        explanation:
          note.explanation?.trim() ||
          `From your saved Multiple Select note: Correct answers are ${correctLabels}.`,
        difficulty: "medium",
        sourceType: "note",
        sourceLabel: "From Your Note · Multiple Select"
      });
    } else if (note.category === "multiple_choice") {
      const options = Array.isArray(note.options)
        ? note.options.map(o => String(o).trim()).filter(Boolean)
        : [];
      const qText = (note.question || note.title || "").trim();
      if (!qText || options.length < 2) return;
      const correctIdx =
        typeof note.correctOptionIndex === "number" &&
        note.correctOptionIndex >= 0 &&
        note.correctOptionIndex < options.length
          ? note.correctOptionIndex
          : Math.max(
              0,
              options.findIndex(
                o =>
                  o.toLowerCase() === (note.answer || "").trim().toLowerCase()
              )
            );

      extracted.push({
        id: `note_q_${note.id}_${idx}`,
        question: qText,
        options,
        correctIndex: correctIdx,
        explanation:
          note.explanation?.trim() ||
          `From your saved Multiple Choice note: Correct answer is "${options[correctIdx]}".`,
        difficulty: "medium",
        sourceType: "note",
        sourceLabel: "From Your Note · Multiple Choice"
      });
    } else if (note.category === "true_false") {
      const qText = (note.question || note.title || "").trim();
      if (!qText) return;
      const correctIdx =
        typeof note.correctOptionIndex === "number" &&
        (note.correctOptionIndex === 0 || note.correctOptionIndex === 1)
          ? note.correctOptionIndex
          : (note.answer || "").trim().toLowerCase() === "false"
          ? 1
          : 0;

      extracted.push({
        id: `note_q_${note.id}_${idx}`,
        question: `True or False: ${qText}`,
        options: ["True", "False"],
        correctIndex: correctIdx,
        explanation:
          note.explanation?.trim() ||
          `From your saved True / False note: This statement is ${
            correctIdx === 0 ? "True" : "False"
          }.`,
        difficulty: "easy",
        sourceType: "note",
        sourceLabel: "From Your Note · True / False"
      });
    }
  });

  // Shuffle so repeated test generation picks varied subsets of saved note questions
  for (let i = extracted.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [extracted[i], extracted[j]] = [extracted[j], extracted[i]];
  }
  return extracted;
}

export function buildWeakDrillQuestions(
  hub: GoalKnowledgeHub
): {
  questions: KnowledgeQuestion[];
  missedTestsCount: number;
  hardNotesCount: number;
} {
  const deduped = new Map<string, KnowledgeQuestion>();
  let missedTestsCount = 0;
  let hardNotesCount = 0;

  const normalizeKey = (qText: string) =>
    qText.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

  // 1. Collect missed or repeatedly wrong questions from saved tests (latest attempts first)
  const tests = Array.isArray(hub.tests) ? hub.tests : [];
  for (const test of tests) {
    if (!Array.isArray(test.questions)) continue;
    for (const q of test.questions) {
      const answeredWrongLastRun =
        q.lastCorrect === false ||
        (typeof q.userSelectedIndex === "number" &&
          !isQuestionAnswerCorrect(q, q.userSelectedIndex, q.userSelectedIndices)) ||
        (Array.isArray(q.userSelectedIndices) &&
          q.userSelectedIndices.length > 0 &&
          !isQuestionAnswerCorrect(q, q.userSelectedIndex, q.userSelectedIndices));
      const hasUnresolvedWrongHistory = (q.wrongCount || 0) > 0 && q.lastCorrect !== true;

      if (!answeredWrongLastRun && !hasUnresolvedWrongHistory) continue;

      const key = normalizeKey(q.question || "");
      if (!key || deduped.has(key)) continue;

      missedTestsCount += 1;
      deduped.set(key, {
        ...q,
        id: `weak_test_${q.id}`,
        userSelectedIndex: undefined,
        userSelectedIndices: undefined,
        sourceLabel: q.sourceLabel || `Missed in ${test.title}`
      });
    }
  }

  // 2. Collect question notes rated "again" or "hard"
  const notes = Array.isArray(hub.notes) ? hub.notes : [];
  const hardRatingNotes = notes.filter(
    (n) => n.srsLastRating === "again" || n.srsLastRating === "hard"
  );
  const directHardQuestions = extractDirectQuestionsFromNotes(hardRatingNotes);
  for (const q of directHardQuestions) {
    const key = normalizeKey(q.question || "");
    if (!key || deduped.has(key)) continue;
    hardNotesCount += 1;
    deduped.set(key, {
      ...q,
      id: `weak_note_${q.id}`,
      sourceLabel: "Rated Again / Hard"
    });
  }

  // 3. Convert Again/Hard definition, Q&A notes, or Again/Hard flashcards using hub distractors
  const distractorPool: string[] = [];
  for (const n of notes) {
    const candidate = (n.definition || n.answer || "").trim();
    if (candidate && candidate.length <= 180) distractorPool.push(candidate);
  }
  for (const fc of hub.flashcards || []) {
    const back = (fc.back || "").trim();
    if (back && back.length <= 180) distractorPool.push(back);
  }

  const pickDistractors = (correctAnswer: string): string[] => {
    const lowerCorrect = correctAnswer.trim().toLowerCase();
    const candidates = Array.from(
      new Set(
        distractorPool.filter(
          (item) => item.trim().toLowerCase() !== lowerCorrect && item.trim().length > 2
        )
      )
    );
    for (let i = candidates.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
    }
    return candidates.slice(0, 3);
  };

  for (const n of hardRatingNotes) {
    if (
      n.category !== "definition" &&
      n.category !== "abbreviation" &&
      n.category !== "qa" &&
      n.category !== "fill_in_blank"
    ) {
      continue;
    }
    const promptText =
      n.category === "abbreviation"
        ? `What does the abbreviation "${(n.term || n.title || "").trim()}" stand for?`
        : n.category === "definition"
        ? `Which definition best matches "${(n.term || n.title || "").trim()}"?`
        : (n.question || n.title || "").trim();
    const correctAns = (
      n.category === "definition" || n.category === "abbreviation"
        ? n.definition || n.content
        : n.answer || n.content || ""
    ).trim();
    if (!promptText || !correctAns || correctAns.length > 200) continue;

    const distractors = pickDistractors(correctAns);
    if (distractors.length < 1) continue;

    const key = normalizeKey(promptText);
    if (!key || deduped.has(key)) continue;

    const options = [correctAns, ...distractors];
    // Deterministic-friendly shuffle
    for (let i = options.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [options[i], options[j]] = [options[j], options[i]];
    }
    const correctIndex = options.indexOf(correctAns);

    hardNotesCount += 1;
    deduped.set(key, {
      id: `weak_note_def_${n.id}`,
      question: promptText,
      options,
      correctIndex: Math.max(0, correctIndex),
      explanation: n.explanation?.trim() || `Correct answer: ${correctAns}`,
      difficulty: "medium",
      sourceType: "note",
      sourceLabel: `Rated ${n.srsLastRating === "again" ? "Again" : "Hard"}`
    });
  }

  for (const fc of hub.flashcards || []) {
    if (fc.srsLastRating !== "again" && fc.srsLastRating !== "hard") continue;
    const front = (fc.front || "").trim();
    const back = (fc.back || "").trim();
    if (!front || !back || back.length > 200) continue;
    const promptText = `Flashcard Recall: ${front}`;
    const key = normalizeKey(promptText);
    if (!key || deduped.has(key)) continue;

    const distractors = pickDistractors(back);
    if (distractors.length < 1) continue;

    const options = [back, ...distractors];
    for (let i = options.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [options[i], options[j]] = [options[j], options[i]];
    }
    const correctIndex = options.indexOf(back);

    hardNotesCount += 1;
    deduped.set(key, {
      id: `weak_fc_${fc.id}`,
      question: promptText,
      options,
      correctIndex: Math.max(0, correctIndex),
      explanation: `Flashcard answer: ${back}`,
      difficulty: "medium",
      sourceType: "note",
      sourceLabel: `Card Rated ${fc.srsLastRating === "again" ? "Again" : "Hard"}`
    });
  }

  return {
    questions: Array.from(deduped.values()),
    missedTestsCount,
    hardNotesCount
  };
}
