import type { ParsedQuestionDraft, SmartPasteNoteType } from "../components/SmartQuestionPastePanel";

const OPTION_LINE_RE = /^\s*(?:[-*•]\s*)?(?:(\[(?:x|X|✓|✔|\s)\])\s*)?([A-Fa-f1-6])[\).:\]]\s+(.+)$/;
const ANSWER_LINE_RE = /^\s*(?:correct\s+)?(?:answers?|ans|solution|key)\s*[:\-=]\s*(.+)$/i;
const EXPLANATION_LINE_RE = /^\s*(?:explanation|rationale|why|note|reason)\s*[:\-=]\s*(.+)$/i;
const CORRECT_MARKER_RE = /\s*(?:\((?:correct|answer|right)\)|\[(?:correct|x|✓|✔)\]|[✓✔✅]|\*+)\s*$/i;
const QA_Q_PREFIX_RE = /^\s*(?:q(?:uestion)?\s*\d*)\s*[:.)\-]\s*(.+)$/i;
const QA_A_PREFIX_RE = /^\s*(?:a(?:nswer)?|ans)\s*[:.)\-]\s*(.+)$/i;
const TF_WORDS_RE = /^(true|false|t|f)$/i;

function normalizeLetterToIndex(token: string): number {
  const cleaned = token.trim().toUpperCase();
  if (/^[A-F]$/.test(cleaned)) {
    return cleaned.charCodeAt(0) - 65;
  }
  if (/^[1-6]$/.test(cleaned)) {
    return Number(cleaned) - 1;
  }
  return -1;
}

function parseAnswerIndices(rawAnswer: string, options: string[]): number[] {
  const trimmed = rawAnswer.trim();
  if (!trimmed) return [];

  // Match letter lists like "B", "A, C", "A and D", "B) DNS"
  const leadLetters = trimmed.match(/^(?:option\s*)?([A-Fa-f1-6](?:\s*(?:,|\/|&|\band\b|\+)\s*(?:option\s*)?[A-Fa-f1-6])*)\s*(?:[\).:\-]|$)/i);
  if (leadLetters) {
    const tokens = leadLetters[1].match(/[A-Fa-f1-6]/g) || [];
    const indices = Array.from(
      new Set(
        tokens
          .map(normalizeLetterToIndex)
          .filter((idx) => idx >= 0 && idx < options.length)
      )
    ).sort((a, b) => a - b);
    if (indices.length > 0) return indices;
  }

  // Exact or substring match against option text
  const lower = trimmed.toLowerCase();
  const exactIdx = options.findIndex((opt) => opt.trim().toLowerCase() === lower);
  if (exactIdx >= 0) return [exactIdx];

  const matchIndices: number[] = [];
  options.forEach((opt, idx) => {
    const normOpt = opt.trim().toLowerCase();
    if (normOpt.length >= 3 && lower.includes(normOpt)) {
      matchIndices.push(idx);
    }
  });
  return matchIndices;
}

function extractExplanation(lines: string[]): { bodyLines: string[]; explanation: string } {
  const explIdx = lines.findIndex((line) => EXPLANATION_LINE_RE.test(line));
  if (explIdx === -1) return { bodyLines: lines, explanation: "" };
  const match = lines[explIdx].match(EXPLANATION_LINE_RE);
  const explanationParts = [match ? match[1].trim() : ""];
  for (let i = explIdx + 1; i < lines.length; i++) {
    if (ANSWER_LINE_RE.test(lines[i])) break;
    explanationParts.push(lines[i].trim());
  }
  const rest = lines.filter((_, idx) => idx < explIdx);
  return {
    bodyLines: rest,
    explanation: explanationParts.filter(Boolean).join(" ").trim()
  };
}

/**
 * Attempts to parse cleanly formatted quiz questions, Q&A cards, True/False
 * statements, or Term: Definition pairs locally in the browser with 0 AI calls.
 * Returns null whenever the text is ambiguous or lacks an explicit answer so
 * the caller can fall back to Gemini.
 */
export function tryParseLocally(
  rawText: string,
  preferredType: SmartPasteNoteType = "auto"
): ParsedQuestionDraft | null {
  const trimmed = rawText.trim();
  if (!trimmed || preferredType === "concept") return null;

  const rawLines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (rawLines.length === 0) return null;

  // 1) Try Q: ... / A: ... (explicit Q&A)
  if (preferredType === "auto" || preferredType === "qa") {
    const qMatch = rawLines[0].match(QA_Q_PREFIX_RE);
    const aLineIdx = rawLines.findIndex((l, idx) => idx > 0 && QA_A_PREFIX_RE.test(l));
    if (qMatch && aLineIdx >= 1) {
      const hasOptionsBetween = rawLines
        .slice(1, aLineIdx)
        .filter((l) => OPTION_LINE_RE.test(l)).length >= 2;
      if (!hasOptionsBetween) {
        const question = [qMatch[1], ...rawLines.slice(1, aLineIdx)].join(" ").trim();
        const afterAnswerLines = rawLines.slice(aLineIdx);
        const { bodyLines, explanation } = extractExplanation(afterAnswerLines);
        const firstAnsMatch = bodyLines[0]?.match(QA_A_PREFIX_RE);
        const answer = [firstAnsMatch ? firstAnsMatch[1] : bodyLines[0], ...bodyLines.slice(1)]
          .filter(Boolean)
          .join("\n")
          .trim();

        if (question && answer) {
          const isTfAnswer = TF_WORDS_RE.test(answer.replace(/[.!]+$/, ""));
          // If user chose Auto and answer is just True/False, let the True/False rule handle it
          if (preferredType === "qa" || !isTfAnswer) {
            return {
              questionType: "qa",
              question,
              answer,
              options: [],
              correctOptionIndex: 0,
              correctOptionIndices: [],
              trueFalseAnswer: "true",
              explanation,
              answerSource: "explicit_in_text",
              confidence: "high"
            };
          }
        }
      }
    }
  }

  // 2) Try True / False with explicit answer line
  if (preferredType === "auto" || preferredType === "true_false") {
    const { bodyLines, explanation } = extractExplanation(rawLines);
    const ansIdx = bodyLines.findIndex((l) => ANSWER_LINE_RE.test(l));
    if (ansIdx >= 1) {
      const ansMatch = bodyLines[ansIdx].match(ANSWER_LINE_RE);
      const ansToken = (ansMatch?.[1] || "").trim().replace(/[.!]+$/, "");
      if (TF_WORDS_RE.test(ansToken)) {
        const stemLines = bodyLines
          .slice(0, ansIdx)
          .filter((l) => !/^\s*(?:[A-Ba-b][\).]\s*)?(?:true|false)\s*$/i.test(l));
        const statement = stemLines
          .join(" ")
          .replace(/^\s*(?:statement|q(?:uestion)?\s*\d*)\s*[:.)\-]\s*/i, "")
          .trim();
        if (statement.length >= 6) {
          const isTrue = /^t/i.test(ansToken);
          return {
            questionType: "true_false",
            question: statement,
            options: ["True", "False"],
            correctOptionIndex: isTrue ? 0 : 1,
            correctOptionIndices: [isTrue ? 0 : 1],
            trueFalseAnswer: isTrue ? "true" : "false",
            explanation,
            answerSource: "explicit_in_text",
            confidence: "high"
          };
        }
      }
    }
  }

  // 3) Try labeled MCQ / Multi-Select with explicit answer marker
  if (
    preferredType === "auto" ||
    preferredType === "multiple_choice" ||
    preferredType === "multiple_select"
  ) {
    const { bodyLines, explanation } = extractExplanation(rawLines);
    const ansLineIdx = bodyLines.findIndex((l) => ANSWER_LINE_RE.test(l));
    const explicitAnswerRaw = ansLineIdx >= 0 ? (bodyLines[ansLineIdx].match(ANSWER_LINE_RE)?.[1] || "").trim() : "";
    const candidateLines = ansLineIdx >= 0 ? bodyLines.filter((_, i) => i !== ansLineIdx) : bodyLines;

    const firstOptIdx = candidateLines.findIndex((l) => OPTION_LINE_RE.test(l));
    if (firstOptIdx >= 1) {
      const stem = candidateLines
        .slice(0, firstOptIdx)
        .join(" ")
        .replace(/^\s*(?:q(?:uestion)?\s*\d*)\s*[:.)\-]\s*/i, "")
        .trim();

      const options: string[] = [];
      const inlineCorrectIndices: number[] = [];
      let allMatched = true;

      for (let i = firstOptIdx; i < candidateLines.length; i++) {
        const m = candidateLines[i].match(OPTION_LINE_RE);
        if (!m) {
          allMatched = false;
          break;
        }
        const checkboxToken = m[1] || "";
        let text = m[3].trim();
        let markedCorrect = /\[(x|X|✓|✔)\]/.test(checkboxToken);
        if (CORRECT_MARKER_RE.test(text)) {
          markedCorrect = true;
          text = text.replace(CORRECT_MARKER_RE, "").trim();
        }
        if (markedCorrect) {
          inlineCorrectIndices.push(options.length);
        }
        options.push(text);
      }

      if (allMatched && stem.length >= 4 && options.length >= 2 && options.length <= 6) {
        let correctIndices =
          inlineCorrectIndices.length > 0
            ? inlineCorrectIndices
            : explicitAnswerRaw
            ? parseAnswerIndices(explicitAnswerRaw, options)
            : [];

        if (correctIndices.length > 0) {
          const isSelectAllHint = /select\s+(?:all|two|three|multiple|\d+)|choose\s+(?:all|two|three|multiple|\d+)/i.test(stem);
          const resolvedType: ParsedQuestionDraft["questionType"] =
            preferredType === "multiple_select"
              ? "multiple_select"
              : preferredType === "multiple_choice"
              ? "multiple_choice"
              : correctIndices.length > 1 || isSelectAllHint
              ? "multiple_select"
              : "multiple_choice";

          if (resolvedType === "multiple_choice") {
            correctIndices = [correctIndices[0]];
          }

          return {
            questionType: resolvedType,
            question: stem,
            options,
            correctOptionIndex: correctIndices[0],
            correctOptionIndices: correctIndices,
            trueFalseAnswer: "true",
            explanation,
            answerSource: "explicit_in_text",
            confidence: "high"
          };
        }
      }
    }
  }

  // 4) Try Term: Definition (clean single-line or term + separator + definition)
  if (preferredType === "auto" || preferredType === "definition") {
    const looksLikeQuestion = /\?\s*$/.test(rawLines[0]) || QA_Q_PREFIX_RE.test(rawLines[0]);
    const hasMultipleOptions = rawLines.filter((l) => OPTION_LINE_RE.test(l)).length >= 2;
    if (!looksLikeQuestion && !hasMultipleOptions && rawLines.length <= 3) {
      const joined = rawLines.join(" ");
      // Skip URLs (e.g. https://...)
      if (!/^https?:\/\//i.test(joined)) {
        const sepMatch = joined.match(/^([^:\n—–\-]{2,80}?)\s*(?::|—|–|\s-\s)\s*(.{8,})$/);
        if (sepMatch) {
          const term = sepMatch[1].trim().replace(/^\*+|\*+$/g, "");
          const definition = sepMatch[2].trim();
          const lowerTerm = term.toLowerCase();
          // Skip common non-definition prefixes
          const reservedPrefixes = ["http", "https", "note", "q", "a", "question", "answer", "ans", "example", "tip", "warning", "statement", "explanation"];
          if (term.split(/\s+/).length <= 8 && !reservedPrefixes.includes(lowerTerm) && !/^\d+$/.test(term)) {
            return {
              questionType: "definition",
              question: term,
              term,
              definition,
              options: [],
              correctOptionIndex: 0,
              correctOptionIndices: [],
              trueFalseAnswer: "true",
              explanation: "",
              answerSource: "explicit_in_text",
              confidence: "high"
            };
          }
        }
      }
    }
  }

  return null;
}

/**
 * Extracts a retry delay in seconds from a 429 rate-limit error message,
 * falling back to 45 seconds if no explicit wait duration is provided.
 */
export function extractRetryAfterSeconds(message?: string, fallbackSeconds = 45): number {
  if (!message) return fallbackSeconds;
  const secMatch = message.match(/(\d+)\s*(?:s|sec|secs|second|seconds)\b/i);
  if (secMatch) {
    const parsed = Number(secMatch[1]);
    if (Number.isFinite(parsed) && parsed >= 5 && parsed <= 300) return parsed;
  }
  const minMatch = message.match(/(\d+)\s*(?:m|min|mins|minute|minutes)\b/i);
  if (minMatch) {
    const parsed = Number(minMatch[1]) * 60;
    if (Number.isFinite(parsed) && parsed >= 10 && parsed <= 300) return parsed;
  }
  return fallbackSeconds;
}
