import type { ParsedQuestionDraft, SmartPasteNoteType } from "../components/SmartQuestionPastePanel";

const OPTION_LINE_RE = /^\s*(?:[-*•]\s*)?(?:(\[(?:x|X|✓|✔|\s)\])\s*)?([A-Fa-f1-6])[\).:\]]\s+(.+)$/;
const ANSWER_LINE_RE = /^\s*(?:correct\s+)?(?:answers?|ans|solution|key)\s*[:\-=]\s*(.+)$/i;
const EXPLANATION_LINE_RE = /^\s*(?:explanation|rationale|why|note|reason)\s*[:\-=]\s*(.+)$/i;
const CORRECT_MARKER_RE = /\s*(?:\((?:correct|answer|right)\)|\[(?:correct|x|✓|✔)\]|[✓✔✅]|\*+)\s*$/i;
const QA_Q_PREFIX_RE = /^\s*(?:q(?:uestion)?\s*\d*)\s*[:.)\-]\s*(.+)$/i;
// Deliberately exclude "A)" and "A." so multiple-choice option "A) DNS" is never mistaken for an Answer line.
const QA_A_PREFIX_RE = /^\s*(?:(?:answer|ans)\s*[:.)\-]|a\s*[:=\-])\s*(.+)$/i;
const TF_WORDS_RE = /^(true|false|t|f)$/i;
const TF_OPTION_LINE_RE = /^\s*(?:[A-Ba-b1-2][\).:\]]\s*)?(true|false)\s*$/i;
const NON_DEFINITION_LEAD_RE = /^(?:what|which|who|where|when|why|how|explain|describe|compare|contrast|list|choose|select|identify|name|give|state|true|false|determine|suppose|consider|scenario|question|answer|ans|statement|explanation|note|tip|example|warning|http|https|you\s+are|a\s+user|an?\s+admin(?:istrator)?|a\s+technician|a\s+network)\b/i;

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

function countLabeledOptionLines(lines: string[]): number {
  return lines.filter((l) => OPTION_LINE_RE.test(l)).length;
}

function hasTrueFalseOptionPair(lines: string[]): boolean {
  let hasTrue = false;
  let hasFalse = false;
  for (const line of lines) {
    const m = line.match(TF_OPTION_LINE_RE);
    if (!m) continue;
    if (/^true$/i.test(m[1])) hasTrue = true;
    if (/^false$/i.test(m[1])) hasFalse = true;
  }
  return hasTrue && hasFalse;
}

/**
 * Attempts to parse cleanly formatted quiz questions, Q&A cards, True/False
 * statements, or Term: Definition pairs locally in the browser with 0 AI calls.
 * Always checks Quiz formats before Q&A/Definition so options are never misclassified.
 * Returns null whenever text is ambiguous or lacks an explicit answer so Gemini handles it.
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

  const labeledOptionCount = countLabeledOptionLines(rawLines);
  const hasTfPair = hasTrueFalseOptionPair(rawLines);

  // 1) Quiz check FIRST: True / False with explicit answer line
  if (preferredType === "auto" || preferredType === "true_false") {
    const { bodyLines, explanation } = extractExplanation(rawLines);
    const ansIdx = bodyLines.findIndex((l) => ANSWER_LINE_RE.test(l));
    if (ansIdx >= 1) {
      const ansMatch = bodyLines[ansIdx].match(ANSWER_LINE_RE);
      const ansToken = (ansMatch?.[1] || "").trim().replace(/[.!]+$/, "");
      if (TF_WORDS_RE.test(ansToken)) {
        const stemLines = bodyLines
          .slice(0, ansIdx)
          .filter((l) => !TF_OPTION_LINE_RE.test(l));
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

  // 2) Quiz check: Labeled MCQ / Multi-Select with explicit answer marker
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
        const line = candidateLines[i];
        const m = line.match(OPTION_LINE_RE);
        if (!m) {
          // Ignore common trailing UI noise lines (e.g. "Correct!", "Submit", "Next")
          if (/^(?:correct!?|wrong!?|incorrect!?|submit|next|skip|show answer)$/i.test(line)) {
            continue;
          }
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

        // Has clear quiz choices but no explicit answer — let Gemini solve it as a Quiz, never fall through to Q&A/Definition
        return null;
      }
    }
  }

  // In Auto mode, never let Q&A or Definition steal text that clearly looks like a quiz
  if (preferredType === "auto" && (labeledOptionCount >= 2 || hasTfPair)) {
    return null;
  }

  // 3) Explicit Q&A (Q: ... / A: ... or Question? / Answer: ...)
  if (preferredType === "auto" || preferredType === "qa") {
    const qMatch = rawLines[0].match(QA_Q_PREFIX_RE);
    const endsWithQuestionMark = /\?\s*$/.test(rawLines[0]);
    const aLineIdx = rawLines.findIndex((l, idx) => idx > 0 && QA_A_PREFIX_RE.test(l));

    if (aLineIdx >= 1 && (qMatch || endsWithQuestionMark) && labeledOptionCount < 2) {
      const questionStemLines = [qMatch ? qMatch[1] : rawLines[0], ...rawLines.slice(1, aLineIdx)];
      const question = questionStemLines.join(" ").trim();
      const afterAnswerLines = rawLines.slice(aLineIdx);
      const { bodyLines, explanation } = extractExplanation(afterAnswerLines);
      const firstAnsMatch = bodyLines[0]?.match(QA_A_PREFIX_RE);
      const answer = [firstAnsMatch ? firstAnsMatch[1] : bodyLines[0], ...bodyLines.slice(1)]
        .filter(Boolean)
        .join("\n")
        .trim();

      if (question && answer) {
        const isTfAnswer = TF_WORDS_RE.test(answer.replace(/[.!]+$/, ""));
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

  // 4) Strict Term: Definition (only unambiguous single-term definitions; ambiguous text goes to Gemini)
  if (preferredType === "auto" || preferredType === "definition") {
    const looksLikeQuestion = /\?/.test(rawLines[0]) || QA_Q_PREFIX_RE.test(rawLines[0]);
    const hasAnswerLine = rawLines.some((l) => ANSWER_LINE_RE.test(l));
    const hasBullets = rawLines.some((l) => /^\s*(?:[-*•]|\d+[.)])\s+/.test(l));
    if (!looksLikeQuestion && !hasAnswerLine && !hasBullets && labeledOptionCount < 2 && rawLines.length <= 2) {
      const joined = rawLines.join(" ");
      if (!/^https?:\/\//i.test(joined)) {
        const sepMatch = joined.match(/^([^:\n—–\-]{2,60}?)\s*(?::|—|–|\s-\s)\s*(.{6,})$/);
        if (sepMatch) {
          const term = sepMatch[1].trim().replace(/^\*+|\*+$/g, "");
          const definition = sepMatch[2].trim();
          const wordCount = term.split(/\s+/).filter(Boolean).length;
          const isReservedOrQuestionLead = NON_DEFINITION_LEAD_RE.test(term);
          const isTfOnly = TF_WORDS_RE.test(definition.replace(/[.!]+$/, ""));
          const maxWords = preferredType === "definition" ? 8 : 5;
          if (wordCount >= 1 && wordCount <= maxWords && !isReservedOrQuestionLead && !isTfOnly && !/^\d+$/.test(term)) {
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
