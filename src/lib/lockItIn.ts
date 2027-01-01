import { StudyArtifactNote } from "../types";
import { checkFillInBlankGuess } from "./fillInBlank";
import { resolveNoteTableData } from "./tableNote";

export type LockItInDirection = "forward" | "reverse" | "both";
export type LockItInMode = "type" | "choices" | "self_check";

export interface LockItInCard {
  id: string;
  direction: "forward" | "reverse";
  promptLabel: string;
  prompt: string;
  answerLabel: string;
  answer: string;
  /** Optional extra acceptable typed answers (e.g. abbreviation or full text without parens) */
  acceptableAnswers?: string[];
  /** Multiple choice options (shuffled when built) */
  options?: string[];
  correctOptionIndex?: number;
  correctOptionIndices?: number[];
  isMultipleSelect?: boolean;
  /** Context shown after answering (explanation, extra table columns, etc.) */
  extraContext?: string;
  /** If true, prompt is a fill-in-the-blank sentence */
  isFillInBlank?: boolean;
  /** If true, answer is long prose best graded by self-check */
  preferSelfCheck?: boolean;
}

export interface LockItInBuildOptions {
  direction?: LockItInDirection;
  allNotes?: StudyArtifactNote[];
  /** For table notes: column index shown as prompt (defaults to 0) */
  promptCol?: number;
  /** For table notes: column index user must recall (defaults to 1) */
  answerCol?: number;
}

export interface LockItInDeckMeta {
  supportsReverse: boolean;
  forwardLabel: string;
  reverseLabel: string;
  tableHeaders?: string[];
  isReversibleTable: boolean;
  supportsChoices: boolean;
  defaultMode: LockItInMode;
  extractedCount: number;
  isGeneralFallback: boolean;
}

function shuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function dedupeStrings(values: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of values) {
    const v = String(raw || "").trim();
    if (!v) continue;
    const key = v.toLowerCase().replace(/\s+/g, " ");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(v);
  }
  return out;
}

function pickDistractors(correct: string, pool: string[], count = 3): string[] {
  const correctKey = correct.trim().toLowerCase().replace(/\s+/g, " ");
  const filtered = dedupeStrings(pool).filter((item) => {
    const k = item.toLowerCase().replace(/\s+/g, " ");
    return k !== correctKey && item.length <= 140;
  });
  return shuffle(filtered).slice(0, count);
}

function buildChoiceSet(
  correct: string,
  pool: string[]
): { options: string[]; correctIndex: number } | null {
  const distractors = pickDistractors(correct, pool, 3);
  if (distractors.length < 1) return null;
  const options = shuffle([correct.trim(), ...distractors]);
  return {
    options,
    correctIndex: options.findIndex((o) => o === correct.trim())
  };
}

/**
 * Extracts concise `Term: Meaning` / `Protocol - Port` / `SSH = 22` pairs from general text notes
 * so bullet lists and cheat sheets can be drilled instantly without waiting for AI.
 */
export function extractPairsFromText(text: string): Array<{ key: string; value: string }> {
  if (!text) return [];
  const lines = text.split(/\r?\n/);
  const pairs: Array<{ key: string; value: string }> = [];
  const seen = new Set<string>();

  for (const rawLine of lines) {
    const cleaned = rawLine
      .replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "")
      .replace(/\*\*/g, "")
      .replace(/__/g, "")
      .replace(/`/g, "")
      .trim();

    if (!cleaned || cleaned.length < 4 || cleaned.length > 220) continue;
    if (/^#{1,6}\s/.test(cleaned) || /^https?:\/\//i.test(cleaned)) continue;

    // Match "Key: Value", "Key — Value", "Key – Value", "Key = Value", "Key - Value"
    const match = cleaned.match(/^([^:=\-–—]{1,55}?)\s*(?:[:=]|—|–|\s-\s)\s*(.{1,150})$/);
    if (!match) continue;

    const key = match[1].trim();
    const value = match[2].trim();
    if (!key || !value) continue;
    // Skip URLs or metadata-like headings (keep HTTP/HTTPS protocol entries like "HTTP: 80/TCP")
    if (/^(note|example|tip|source|link|url|explanation)$/i.test(key)) continue;
    if (/^https?$/i.test(key) && /^\/\//.test(value)) continue;

    const dedupeKey = `${key.toLowerCase()}::${value.toLowerCase()}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    pairs.push({ key, value });
  }

  return pairs.slice(0, 24);
}

/**
 * Returns metadata about how a note can be drilled in Lock It In.
 */
export function getLockItInMeta(note: StudyArtifactNote): LockItInDeckMeta {
  const tableData = note.category === "table" ? resolveNoteTableData(note) : null;
  if (tableData && tableData.headers.length >= 2 && tableData.rows.some((r) => r.some((c) => c.trim()))) {
    const h0 = tableData.headers[0]?.trim() || "Column 1";
    const h1 = tableData.headers[1]?.trim() || "Column 2";
    return {
      supportsReverse: true,
      forwardLabel: `${h0} → ${h1}`,
      reverseLabel: `${h1} → ${h0}`,
      tableHeaders: tableData.headers,
      isReversibleTable: true,
      supportsChoices: tableData.rows.filter((r) => r.some((c) => c.trim())).length >= 2,
      defaultMode: "type",
      extractedCount: tableData.rows.filter((r) => r.some((c) => c.trim())).length,
      isGeneralFallback: false
    };
  }

  if (note.category === "abbreviation") {
    return {
      supportsReverse: true,
      forwardLabel: "Abbrev. → Full Form",
      reverseLabel: "Full Form → Abbrev.",
      isReversibleTable: false,
      supportsChoices: true,
      defaultMode: "type",
      extractedCount: 1,
      isGeneralFallback: false
    };
  }

  if (note.category === "definition" || (!note.question && note.term && note.definition)) {
    const defText = (note.definition || note.content || "").trim();
    return {
      supportsReverse: true,
      forwardLabel: "Term → Definition",
      reverseLabel: "Definition → Term",
      isReversibleTable: false,
      supportsChoices: true,
      defaultMode: defText.length > 130 ? "self_check" : "type",
      extractedCount: 1,
      isGeneralFallback: false
    };
  }

  if (note.category === "multiple_choice" || note.category === "multiple_select" || note.category === "true_false") {
    return {
      supportsReverse: false,
      forwardLabel: "Question → Answer",
      reverseLabel: "",
      isReversibleTable: false,
      supportsChoices: true,
      defaultMode: "choices",
      extractedCount: 1,
      isGeneralFallback: false
    };
  }

  if (note.category === "fill_in_blank" || note.category === "qa") {
    const ans = (note.answer || note.content || "").trim();
    return {
      supportsReverse: false,
      forwardLabel: "Question → Answer",
      reverseLabel: "",
      isReversibleTable: false,
      supportsChoices: false,
      defaultMode: note.category === "qa" && ans.length > 120 ? "self_check" : "type",
      extractedCount: 1,
      isGeneralFallback: false
    };
  }

  const pairs = extractPairsFromText(note.urlNotes || note.content || "");
  if (pairs.length >= 1) {
    return {
      supportsReverse: true,
      forwardLabel: "Item → Detail",
      reverseLabel: "Detail → Item",
      isReversibleTable: false,
      supportsChoices: pairs.length >= 2,
      defaultMode: "type",
      extractedCount: pairs.length,
      isGeneralFallback: false
    };
  }

  return {
    supportsReverse: false,
    forwardLabel: "Recall from Memory",
    reverseLabel: "",
    isReversibleTable: false,
    supportsChoices: false,
    defaultMode: "self_check",
    extractedCount: 1,
    isGeneralFallback: true
  };
}

/**
 * Builds an instant, zero-AI Lock It In deck for a single note.
 */
export function buildLockItInDeck(
  note: StudyArtifactNote,
  opts: LockItInBuildOptions = {}
): LockItInCard[] {
  const direction: LockItInDirection = opts.direction || "forward";
  const allNotes = Array.isArray(opts.allNotes) ? opts.allNotes : [];
  const wantForward = direction === "forward" || direction === "both";
  const wantReverse = direction === "reverse" || direction === "both";

  const siblingTermPool = allNotes
    .filter((n) => n.id !== note.id && (n.term || n.title))
    .map((n) => (n.term || n.title || "").trim())
    .filter((s) => s.length >= 2 && s.length <= 64);

  const siblingDefPool = allNotes
    .filter((n) => n.id !== note.id && (n.definition || n.answer))
    .map((n) => (n.definition || n.answer || "").trim())
    .filter((s) => s.length >= 3 && s.length <= 140);

  // 1. TABLE (e.g. Protocols & Ports)
  const tableData = note.category === "table" ? resolveNoteTableData(note) : null;
  if (tableData && tableData.headers.length >= 2) {
    const colCount = tableData.headers.length;
    const pCol = Math.min(Math.max(0, opts.promptCol ?? 0), colCount - 1);
    let aCol = Math.min(Math.max(0, opts.answerCol ?? 1), colCount - 1);
    if (aCol === pCol) aCol = pCol === 0 ? 1 : 0;

    const validRows = tableData.rows.filter(
      (r) => String(r[pCol] || "").trim().length > 0 && String(r[aCol] || "").trim().length > 0
    );

    if (validRows.length > 0) {
      const pHeader = tableData.headers[pCol]?.trim() || `Column ${pCol + 1}`;
      const aHeader = tableData.headers[aCol]?.trim() || `Column ${aCol + 1}`;
      const pPool = validRows.map((r) => String(r[pCol] || "").trim());
      const aPool = validRows.map((r) => String(r[aCol] || "").trim());

      const cards: LockItInCard[] = [];
      validRows.forEach((row, rowIdx) => {
        const pVal = String(row[pCol] || "").trim();
        const aVal = String(row[aCol] || "").trim();
        const extraCols = tableData.headers
          .map((h, ci) =>
            ci !== pCol && ci !== aCol && String(row[ci] || "").trim()
              ? `${h || `Col ${ci + 1}`}: ${String(row[ci]).trim()}`
              : ""
          )
          .filter(Boolean)
          .join(" · ");

        if (wantForward) {
          const choices = buildChoiceSet(aVal, aPool);
          cards.push({
            id: `${note.id}_tbl_f_${rowIdx}_${pCol}_${aCol}`,
            direction: "forward",
            promptLabel: pHeader,
            prompt: pVal,
            answerLabel: aHeader,
            answer: aVal,
            options: choices?.options,
            correctOptionIndex: choices?.correctIndex,
            extraContext: extraCols || undefined
          });
        }

        if (wantReverse) {
          const choices = buildChoiceSet(pVal, pPool);
          cards.push({
            id: `${note.id}_tbl_r_${rowIdx}_${pCol}_${aCol}`,
            direction: "reverse",
            promptLabel: aHeader,
            prompt: aVal,
            answerLabel: pHeader,
            answer: pVal,
            options: choices?.options,
            correctOptionIndex: choices?.correctIndex,
            extraContext: extraCols || undefined
          });
        }
      });

      return shuffle(cards);
    }
  }

  // 2. ABBREVIATION / DEFINITION
  if (
    note.category === "abbreviation" ||
    note.category === "definition" ||
    (!note.question && note.term && note.definition)
  ) {
    const isAbbr = note.category === "abbreviation";
    const term = (note.term || note.title || "").trim();
    const def = (note.definition || note.content || "").trim();
    if (term && def) {
      const cards: LockItInCard[] = [];
      const siblingAbbrs = allNotes
        .filter((n) => n.id !== note.id && (isAbbr ? n.category === "abbreviation" : n.category === "definition") && n.term)
        .map((n) => (n.term || "").trim());
      const siblingMeanings = allNotes
        .filter((n) => n.id !== note.id && (isAbbr ? n.category === "abbreviation" : n.category === "definition") && n.definition)
        .map((n) => (n.definition || "").trim());

      const defPool = siblingMeanings.length >= 1 ? siblingMeanings : siblingDefPool;
      const termPool = siblingAbbrs.length >= 1 ? siblingAbbrs : siblingTermPool;

      if (wantForward) {
        const choices = buildChoiceSet(def, defPool);
        cards.push({
          id: `${note.id}_td_f`,
          direction: "forward",
          promptLabel: isAbbr ? "Abbreviation" : "Term / Concept",
          prompt: term,
          answerLabel: isAbbr ? "Full Form / Meaning" : "Definition",
          answer: def,
          options: choices?.options,
          correctOptionIndex: choices?.correctIndex,
          preferSelfCheck: !isAbbr && def.length > 130
        });
      }

      if (wantReverse) {
        const choices = buildChoiceSet(term, termPool);
        cards.push({
          id: `${note.id}_td_r`,
          direction: "reverse",
          promptLabel: isAbbr ? "Full Form / Meaning" : "Definition",
          prompt: def,
          answerLabel: isAbbr ? "Abbreviation" : "Term / Concept",
          answer: term,
          options: choices?.options,
          correctOptionIndex: choices?.correctIndex
        });
      }

      return cards;
    }
  }

  // 3. MULTIPLE CHOICE / MULTIPLE SELECT / TRUE-FALSE
  if (note.category === "multiple_choice" || note.category === "multiple_select") {
    const optsList = Array.isArray(note.options)
      ? note.options.map((o) => String(o || "").trim()).filter(Boolean)
      : [];
    const question = (note.question || note.title || "").trim();
    const isMulti = note.category === "multiple_select";
    const correctIndices = isMulti
      ? Array.isArray(note.correctOptionIndices) && note.correctOptionIndices.length > 0
        ? note.correctOptionIndices.filter((i) => i >= 0 && i < optsList.length)
        : [0]
      : [
          typeof note.correctOptionIndex === "number" &&
          note.correctOptionIndex >= 0 &&
          note.correctOptionIndex < optsList.length
            ? note.correctOptionIndex
            : 0
        ];
    const answerText = correctIndices.map((i) => optsList[i]).filter(Boolean).join(", ");
    if (question && optsList.length >= 2) {
      return [
        {
          id: `${note.id}_mcq`,
          direction: "forward",
          promptLabel: isMulti ? "Multiple Select" : "Multiple Choice",
          prompt: question,
          answerLabel: isMulti ? "Correct Answers" : "Correct Answer",
          answer: answerText || note.answer || "",
          options: optsList,
          correctOptionIndex: correctIndices[0],
          correctOptionIndices: isMulti ? correctIndices : undefined,
          isMultipleSelect: isMulti,
          extraContext: note.explanation?.trim() || undefined
        }
      ];
    }
  }

  if (note.category === "true_false") {
    const question = (note.question || note.title || "").trim();
    const isFalse =
      note.correctOptionIndex === 1 ||
      (note.answer || "").trim().toLowerCase() === "false";
    return [
      {
        id: `${note.id}_tf`,
        direction: "forward",
        promptLabel: "True or False",
        prompt: question,
        answerLabel: "Answer",
        answer: isFalse ? "False" : "True",
        options: ["True", "False"],
        correctOptionIndex: isFalse ? 1 : 0,
        extraContext: note.explanation?.trim() || undefined
      }
    ];
  }

  // 4. FILL-IN-THE-BLANK
  if (note.category === "fill_in_blank") {
    const prompt = (note.question || note.title || "").trim();
    const answer = (note.answer || note.content || "").trim();
    return [
      {
        id: `${note.id}_fib`,
        direction: "forward",
        promptLabel: "Fill in the Blank",
        prompt,
        answerLabel: "Missing Answer",
        answer,
        isFillInBlank: true,
        extraContext: note.explanation?.trim() || undefined
      }
    ];
  }

  // 5. Q&A
  if (note.category === "qa" || (note.question && note.answer)) {
    const prompt = (note.question || note.title || "").trim();
    const answer = (note.answer || note.content || "").trim();
    return [
      {
        id: `${note.id}_qa`,
        direction: "forward",
        promptLabel: "Question",
        prompt: prompt,
        answerLabel: "Answer",
        answer,
        preferSelfCheck: answer.length > 120,
        extraContext: note.explanation?.trim() || undefined
      }
    ];
  }

  // 6. GENERAL NOTE / CHEAT SHEET / FORMULA / SUMMARY / READING PASSAGE / URL
  const body = (note.urlNotes || note.content || "").trim();
  const pairs = extractPairsFromText(body);
  if (pairs.length > 0) {
    const keyPool = pairs.map((p) => p.key);
    const valPool = pairs.map((p) => p.value);
    const cards: LockItInCard[] = [];

    pairs.forEach((pair, idx) => {
      if (wantForward) {
        const choices = buildChoiceSet(pair.value, valPool);
        cards.push({
          id: `${note.id}_pair_f_${idx}`,
          direction: "forward",
          promptLabel: note.title || "Item",
          prompt: pair.key,
          answerLabel: "Detail / Value",
          answer: pair.value,
          options: choices?.options,
          correctOptionIndex: choices?.correctIndex,
          preferSelfCheck: pair.value.length > 130
        });
      }
      if (wantReverse) {
        const choices = buildChoiceSet(pair.key, keyPool);
        cards.push({
          id: `${note.id}_pair_r_${idx}`,
          direction: "reverse",
          promptLabel: "Detail / Value",
          prompt: pair.value,
          answerLabel: note.title || "Item",
          answer: pair.key,
          options: choices?.options,
          correctOptionIndex: choices?.correctIndex
        });
      }
    });

    return shuffle(cards);
  }

  // Fallback self-check card
  return [
    {
      id: `${note.id}_self`,
      direction: "forward",
      promptLabel: "Recall From Memory",
      prompt: note.title || "Explain the key points of this note",
      answerLabel: "Your Saved Note",
      answer: body || "Review your saved note content.",
      preferSelfCheck: true
    }
  ];
}

function cleanTypedValue(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[.!?]+$/g, "")
    .replace(/\s+/g, " ");
}

/**
 * Checks a typed answer against a Lock It In card.
 * Strict on factual numbers (e.g. port 80 !== port 443) while forgiving case, spaces,
 * and optional "port " prefix for numeric/port answers.
 */
export function checkLockItInTypedAnswer(guess: string, card: LockItInCard): boolean {
  const g = cleanTypedValue(guess);
  const expected = cleanTypedValue(card.answer);
  if (!g || !expected) return false;

  if (checkFillInBlankGuess(guess, card.answer)) return true;

  // Strip optional leading "port " when comparing port values (e.g. "port 443" vs "443")
  const gNoPort = g.replace(/^ports?\s+/, "").trim();
  const eNoPort = expected.replace(/^ports?\s+/, "").trim();
  if (gNoPort && gNoPort === eNoPort) return true;

  // Handle "443/tcp" or "53 (UDP/TCP)" → accept just "443" or "53" ONLY when exact port matches
  const leadingNumberMatch = eNoPort.match(/^(\d{1,5})(?:\s*[/(\s]+(?:tcp|udp)\b.*)?$/i);
  if (leadingNumberMatch && gNoPort === leadingNumberMatch[1]) {
    return true;
  }

  // Handle "Domain Name System — translates ..." → accept core term before dash/parenthesis
  const coreBeforeDash = expected.split(/\s+[—–-]\s+|\s*\(/)[0]?.trim();
  if (coreBeforeDash && coreBeforeDash.length >= 3 && g === coreBeforeDash) {
    return true;
  }

  // Handle extra acceptable answers
  if (Array.isArray(card.acceptableAnswers)) {
    for (const alt of card.acceptableAnswers) {
      if (cleanTypedValue(alt) === g || checkFillInBlankGuess(guess, alt)) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Generates a gentle non-spoiler hint for a card answer.
 */
export function buildLockItInHint(answer: string): string {
  const trimmed = String(answer || "").trim();
  if (!trimmed) return "";

  if (/^\d+$/.test(trimmed)) {
    return `${trimmed.length} digit${trimmed.length === 1 ? "" : "s"}, starts with "${trimmed[0]}"`;
  }

  const portMatch = trimmed.match(/^(\d{1,5})\s*[/(\s]/);
  if (portMatch) {
    return `Port has ${portMatch[1].length} digit${portMatch[1].length === 1 ? "" : "s"}, starts with "${portMatch[1][0]}"`;
  }

  const words = trimmed.split(/\s+/).filter(Boolean);
  if (words.length === 1) {
    const w = words[0];
    if (w.length <= 2) return `Starts with "${w[0]}" (${w.length} chars)`;
    return `${w[0]}${"•".repeat(Math.min(6, w.length - 1))} (${w.length} chars)`;
  }

  const masked = words
    .slice(0, 6)
    .map((w) => `${w[0]}${"•".repeat(Math.min(4, Math.max(1, w.length - 1)))}`)
    .join(" ");
  return `${words.length} words: ${masked}${words.length > 6 ? " …" : ""}`;
}
