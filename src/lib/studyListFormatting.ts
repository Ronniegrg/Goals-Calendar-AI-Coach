export type ListKind = "unordered" | "ordered";

const UNORDERED_LINE_RE = /^(\s*)([-*•])\s+(.*)$/;
const UNORDERED_EMPTY_RE = /^(\s*)([-*•])\s*$/;
const ORDERED_LINE_RE = /^(\s*)(\d+)([.)])\s+(.*)$/;
const ORDERED_EMPTY_RE = /^(\s*)(\d+)([.)])\s*$/;

export interface ParsedLineMeta {
  raw: string;
  indent: string;
  kind: ListKind | null;
  orderNumber: number | null;
  delimiter: string;
  body: string;
  isEmptyMarker: boolean;
}

export function inspectListLine(line: string): ParsedLineMeta {
  const unorderedMatch = line.match(UNORDERED_LINE_RE);
  if (unorderedMatch) {
    return {
      raw: line,
      indent: unorderedMatch[1],
      kind: "unordered",
      orderNumber: null,
      delimiter: unorderedMatch[2],
      body: unorderedMatch[3],
      isEmptyMarker: unorderedMatch[3].trim().length === 0
    };
  }

  const unorderedEmpty = line.match(UNORDERED_EMPTY_RE);
  if (unorderedEmpty) {
    return {
      raw: line,
      indent: unorderedEmpty[1],
      kind: "unordered",
      orderNumber: null,
      delimiter: unorderedEmpty[2],
      body: "",
      isEmptyMarker: true
    };
  }

  const orderedMatch = line.match(ORDERED_LINE_RE);
  if (orderedMatch) {
    return {
      raw: line,
      indent: orderedMatch[1],
      kind: "ordered",
      orderNumber: Number(orderedMatch[2]),
      delimiter: orderedMatch[3],
      body: orderedMatch[4],
      isEmptyMarker: orderedMatch[4].trim().length === 0
    };
  }

  const orderedEmpty = line.match(ORDERED_EMPTY_RE);
  if (orderedEmpty) {
    return {
      raw: line,
      indent: orderedEmpty[1],
      kind: "ordered",
      orderNumber: Number(orderedEmpty[2]),
      delimiter: orderedEmpty[3],
      body: "",
      isEmptyMarker: true
    };
  }

  const leadingSpaces = (line.match(/^(\s*)/) || ["", ""])[1];
  return {
    raw: line,
    indent: leadingSpaces,
    kind: null,
    orderNumber: null,
    delimiter: "",
    body: line.slice(leadingSpaces.length),
    isEmptyMarker: false
  };
}

function getLineSpanIndices(text: string, selectionStart: number, selectionEnd: number) {
  const safeStart = Math.max(0, Math.min(selectionStart, text.length));
  const safeEnd = Math.max(safeStart, Math.min(selectionEnd, text.length));

  const lineStartOffset = text.lastIndexOf("\n", Math.max(0, safeStart - 1)) + 1;
  // If selection ends cleanly at index 0 of next line and is a non-empty range, exclude that trailing empty line edge
  const adjustedEnd =
    safeEnd > safeStart && text[safeEnd - 1] === "\n" ? safeEnd - 1 : safeEnd;
  const nextNewline = text.indexOf("\n", adjustedEnd);
  const lineEndOffset = nextNewline === -1 ? text.length : nextNewline;

  const before = text.slice(0, lineStartOffset);
  const block = text.slice(lineStartOffset, lineEndOffset);
  const after = text.slice(lineEndOffset);

  return {
    lineStartOffset,
    lineEndOffset,
    before,
    block,
    after,
    lines: block.split("\n")
  };
}

export function detectActiveListType(
  text: string,
  selectionStart: number,
  selectionEnd: number
): ListKind | null {
  const { lines } = getLineSpanIndices(text, selectionStart, selectionEnd);
  if (lines.length === 0) return null;
  const metas = lines.map(inspectListLine);
  const nonEmptyMetas = metas.filter((m, idx) => idx === 0 || m.raw.trim().length > 0);
  if (nonEmptyMetas.length === 0) return null;
  const firstKind = nonEmptyMetas[0].kind;
  if (!firstKind) return null;
  return nonEmptyMetas.every(m => m.kind === firstKind) ? firstKind : null;
}

export function toggleLineListFormat(
  text: string,
  selectionStart: number,
  selectionEnd: number,
  targetKind: ListKind
): { nextText: string; nextSelectionStart: number; nextSelectionEnd: number } {
  const { lineStartOffset, before, after, lines } = getLineSpanIndices(
    text,
    selectionStart,
    selectionEnd
  );

  const metas = lines.map(inspectListLine);
  const relevantMetas = metas.filter(m => m.raw.trim().length > 0);
  const allAlreadyTarget =
    (relevantMetas.length > 0 ? relevantMetas : metas).every(m => m.kind === targetKind);

  let nextNumber = 1;
  if (targetKind === "ordered" && !allAlreadyTarget) {
    // Check preceding line at same indent to continue numbering seamlessly
    const precedingChunk = before.endsWith("\n") ? before.slice(0, -1) : before;
    if (precedingChunk.length > 0) {
      const prevLineStart = precedingChunk.lastIndexOf("\n") + 1;
      const prevLine = precedingChunk.slice(prevLineStart);
      const prevMeta = inspectListLine(prevLine);
      if (
        prevMeta.kind === "ordered" &&
        prevMeta.orderNumber !== null &&
        prevMeta.indent === metas[0].indent
      ) {
        nextNumber = prevMeta.orderNumber + 1;
      }
    }
  }

  let runningNum = nextNumber;
  const updatedLines = metas.map((meta, idx) => {
    if (lines.length > 1 && meta.raw.trim().length === 0) {
      return meta.raw;
    }

    if (allAlreadyTarget) {
      return `${meta.indent}${meta.body}`;
    }

    const prefix =
      targetKind === "unordered" ? "- " : `${runningNum++}. `;
    return `${meta.indent}${prefix}${meta.body}`;
  });

  const nextBlock = updatedLines.join("\n");
  const nextText = `${before}${nextBlock}${after}`;

  if (selectionStart === selectionEnd) {
    // Keep cursor nicely inside the single toggled line
    const firstOldLen = lines[0]?.length ?? 0;
    const firstNewLen = updatedLines[0]?.length ?? 0;
    const delta = firstNewLen - firstOldLen;
    const pos = Math.max(lineStartOffset, selectionStart + delta);
    return {
      nextText,
      nextSelectionStart: pos,
      nextSelectionEnd: pos
    };
  }

  return {
    nextText,
    nextSelectionStart: lineStartOffset,
    nextSelectionEnd: lineStartOffset + nextBlock.length
  };
}

export function shiftListLinesIndent(
  text: string,
  selectionStart: number,
  selectionEnd: number,
  direction: "indent" | "outdent"
): { nextText: string; nextSelectionStart: number; nextSelectionEnd: number } {
  const { lineStartOffset, before, after, lines } = getLineSpanIndices(
    text,
    selectionStart,
    selectionEnd
  );

  let firstDelta = 0;
  let totalDelta = 0;

  const updatedLines = lines.map((line, idx) => {
    let nextLine = line;
    if (direction === "indent") {
      if (line.trim().length > 0 || lines.length === 1) {
        nextLine = `  ${line}`;
      }
    } else {
      if (line.startsWith("  ")) {
        nextLine = line.slice(2);
      } else if (line.startsWith("\t") || line.startsWith(" ")) {
        nextLine = line.slice(1);
      }
    }
    const d = nextLine.length - line.length;
    if (idx === 0) firstDelta = d;
    totalDelta += d;
    return nextLine;
  });

  const nextBlock = updatedLines.join("\n");
  const nextText = `${before}${nextBlock}${after}`;

  if (selectionStart === selectionEnd) {
    const nextPos = Math.max(lineStartOffset, selectionStart + firstDelta);
    return { nextText, nextSelectionStart: nextPos, nextSelectionEnd: nextPos };
  }

  return {
    nextText,
    nextSelectionStart: Math.max(lineStartOffset, selectionStart + firstDelta),
    nextSelectionEnd: Math.max(lineStartOffset, selectionEnd + totalDelta)
  };
}

export function getListContinuationOnEnter(
  text: string,
  selectionStart: number,
  selectionEnd: number
): { handled: boolean; nextText: string; nextCursorPos: number } | null {
  if (selectionStart !== selectionEnd) return null;

  const lineStart = text.lastIndexOf("\n", Math.max(0, selectionStart - 1)) + 1;
  const lineEndRaw = text.indexOf("\n", selectionStart);
  const lineEnd = lineEndRaw === -1 ? text.length : lineEndRaw;
  const currentLine = text.slice(lineStart, lineEnd);
  const meta = inspectListLine(currentLine);

  if (!meta.kind) return null;

  // Ensure cursor is past the marker prefix, or handle naturally
  const markerLen =
    meta.indent.length +
    (meta.kind === "unordered"
      ? meta.delimiter.length + 1
      : `${meta.orderNumber}${meta.delimiter} `.length);

  if (selectionStart < lineStart + Math.min(markerLen, currentLine.length)) {
    return null;
  }

  if (meta.isEmptyMarker) {
    // Exit the list cleanly by removing the empty marker on this line
    const nextText = `${text.slice(0, lineStart)}${meta.indent}${text.slice(lineEnd)}`;
    const nextPos = lineStart + meta.indent.length;
    return { handled: true, nextText, nextCursorPos: nextPos };
  }

  const nextMarker =
    meta.kind === "unordered"
      ? `${meta.indent}${meta.delimiter} `
      : `${meta.indent}${(meta.orderNumber || 1) + 1}${meta.delimiter} `;

  const beforeCursor = text.slice(0, selectionStart);
  const afterCursor = text.slice(selectionStart);
  const nextText = `${beforeCursor}\n${nextMarker}${afterCursor}`;
  const nextCursorPos = selectionStart + 1 + nextMarker.length;

  return { handled: true, nextText, nextCursorPos };
}

export interface StudyTextListItem {
  text: string;
  children: StudyTextListBlock[];
}

export interface StudyTextListBlock {
  type: "list";
  ordered: boolean;
  start: number;
  items: StudyTextListItem[];
}

export interface StudyTextParagraphBlock {
  type: "paragraph";
  lines: string[];
}

export interface StudyTextHeadingBlock {
  type: "heading";
  level: number;
  text: string;
}

export interface StudyTextQuoteBlock {
  type: "quote";
  lines: string[];
}

export interface StudyTextCodeBlock {
  type: "code";
  language: string;
  code: string;
}

export type StudyTextBlock =
  | StudyTextListBlock
  | StudyTextParagraphBlock
  | StudyTextHeadingBlock
  | StudyTextQuoteBlock
  | StudyTextCodeBlock;

const HEADING_LINE_RE = /^(#{1,6})\s+(.+)$/;
const QUOTE_LINE_RE = /^\s*>\s?(.*)$/;
const CODE_FENCE_RE = /^\s*```([^\s`]*)\s*$/;

function parseListRecursive(
  lines: string[],
  startIndex: number,
  baseIndent: number
): { block: StudyTextListBlock; nextIndex: number } {
  const firstMeta = inspectListLine(lines[startIndex]);
  const ordered = firstMeta.kind === "ordered";
  const start = ordered && firstMeta.orderNumber ? firstMeta.orderNumber : 1;
  const items: StudyTextListItem[] = [];
  let i = startIndex;

  while (i < lines.length) {
    const line = lines[i];
    if (line.trim().length === 0) {
      // Check if list continues at same or deeper indent after a blank line
      const lookahead = lines[i + 1];
      if (lookahead !== undefined) {
        const nextMeta = inspectListLine(lookahead);
        if (nextMeta.kind && nextMeta.indent.length >= baseIndent) {
          i++;
          continue;
        }
      }
      break;
    }

    const meta = inspectListLine(line);
    if (!meta.kind) break;

    const indentLen = meta.indent.length;
    if (indentLen < baseIndent) {
      break;
    }

    if (indentLen > baseIndent) {
      // Nested sublist attached to the previous item if one exists
      if (items.length > 0) {
        const nested = parseListRecursive(lines, i, indentLen);
        items[items.length - 1].children.push(nested.block);
        i = nested.nextIndex;
        continue;
      }
      // No parent item yet — flatten to current base indent
    }

    if ((meta.kind === "ordered") !== ordered && indentLen === baseIndent) {
      break;
    }

    items.push({
      text: meta.body,
      children: []
    });
    i++;
  }

  return {
    block: { type: "list", ordered, start, items },
    nextIndex: i
  };
}

export function parseStudyTextBlocks(text: string): StudyTextBlock[] {
  if (!text || !text.trim()) return [];
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const blocks: StudyTextBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (line.trim().length === 0) {
      i++;
      continue;
    }

    const fenceMatch = line.match(CODE_FENCE_RE);
    if (fenceMatch) {
      const language = fenceMatch[1] || "";
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !CODE_FENCE_RE.test(lines[i])) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) {
        // Consume closing fence
        i++;
      }
      blocks.push({
        type: "code",
        language,
        code: codeLines.join("\n")
      });
      continue;
    }

    const headingMatch = line.trim().match(HEADING_LINE_RE);
    if (headingMatch) {
      blocks.push({
        type: "heading",
        level: headingMatch[1].length,
        text: headingMatch[2].trim()
      });
      i++;
      continue;
    }

    if (QUOTE_LINE_RE.test(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length) {
        const qMatch = lines[i].match(QUOTE_LINE_RE);
        if (!qMatch) break;
        quoteLines.push(qMatch[1]);
        i++;
      }
      blocks.push({
        type: "quote",
        lines: quoteLines
      });
      continue;
    }

    const meta = inspectListLine(line);
    if (meta.kind) {
      const { block, nextIndex } = parseListRecursive(lines, i, meta.indent.length);
      blocks.push(block);
      i = nextIndex;
      continue;
    }

    const paraLines: string[] = [];
    while (i < lines.length) {
      const cur = lines[i];
      if (cur.trim().length === 0) break;
      if (CODE_FENCE_RE.test(cur)) break;
      if (cur.trim().match(HEADING_LINE_RE)) break;
      if (QUOTE_LINE_RE.test(cur)) break;
      if (inspectListLine(cur).kind) break;
      paraLines.push(cur);
      i++;
    }
    if (paraLines.length > 0) {
      blocks.push({ type: "paragraph", lines: paraLines });
    }
  }

  return blocks;
}

export type InlineStyleMarker = "**" | "*" | "__" | "~~" | "==" | "`";
export type ActiveBlockKind = "heading" | "quote" | "code" | null;

function isExactMarkerAround(
  text: string,
  pos: number,
  marker: InlineStyleMarker,
  side: "left" | "right"
): boolean {
  const mLen = marker.length;
  if (side === "left") {
    if (pos < mLen) return false;
    if (text.slice(pos - mLen, pos) !== marker) return false;
    // Avoid confusing a single * with part of **
    if (marker === "*" && pos >= 2 && text[pos - 2] === "*") return false;
    return true;
  }
  if (pos + mLen > text.length) return false;
  if (text.slice(pos, pos + mLen) !== marker) return false;
  if (marker === "*" && pos + 1 < text.length && text[pos + 1] === "*") return false;
  return true;
}

export function toggleInlineMarker(
  text: string,
  selectionStart: number,
  selectionEnd: number,
  marker: InlineStyleMarker,
  placeholder: string
): { nextText: string; nextSelectionStart: number; nextSelectionEnd: number } {
  const safeStart = Math.max(0, Math.min(selectionStart, text.length));
  const safeEnd = Math.max(safeStart, Math.min(selectionEnd, text.length));
  const mLen = marker.length;
  const selected = text.slice(safeStart, safeEnd);

  // Case 1: markers sit directly outside the selection -> unwrap
  if (
    safeStart >= mLen &&
    safeEnd + mLen <= text.length &&
    isExactMarkerAround(text, safeStart, marker, "left") &&
    isExactMarkerAround(text, safeEnd, marker, "right")
  ) {
    const nextText =
      text.slice(0, safeStart - mLen) + selected + text.slice(safeEnd + mLen);
    return {
      nextText,
      nextSelectionStart: safeStart - mLen,
      nextSelectionEnd: safeEnd - mLen
    };
  }

  // Case 2: selection itself starts & ends with the markers -> unwrap
  if (selected.length >= mLen * 2 && selected.startsWith(marker) && selected.endsWith(marker)) {
    const isSingleStarWrappingDouble =
      marker === "*" &&
      selected.startsWith("**") &&
      selected.endsWith("**") &&
      !(selected.startsWith("***") && selected.endsWith("***"));
    if (!isSingleStarWrappingDouble) {
      const inner = selected.slice(mLen, selected.length - mLen);
      const nextText = text.slice(0, safeStart) + inner + text.slice(safeEnd);
      return {
        nextText,
        nextSelectionStart: safeStart,
        nextSelectionEnd: safeStart + inner.length
      };
    }
  }

  // Case 3: collapsed cursor -> insert marker + placeholder + marker and select placeholder
  if (safeStart === safeEnd) {
    const inserted = `${marker}${placeholder}${marker}`;
    const nextText = text.slice(0, safeStart) + inserted + text.slice(safeEnd);
    return {
      nextText,
      nextSelectionStart: safeStart + mLen,
      nextSelectionEnd: safeStart + mLen + placeholder.length
    };
  }

  // Case 4: wrap selected text
  const nextText =
    text.slice(0, safeStart) + marker + selected + marker + text.slice(safeEnd);
  return {
    nextText,
    nextSelectionStart: safeStart + mLen,
    nextSelectionEnd: safeEnd + mLen
  };
}

export function detectActiveLineBlockType(
  text: string,
  selectionStart: number,
  selectionEnd: number
): ActiveBlockKind {
  const { lines } = getLineSpanIndices(text, selectionStart, selectionEnd);
  const nonEmpty = lines.filter((l, idx) => idx === 0 || l.trim().length > 0);
  if (nonEmpty.length === 0) return null;
  if (nonEmpty.every((l) => HEADING_LINE_RE.test(l.trim()) || /^#{1,6}\s*$/.test(l.trim()))) {
    return "heading";
  }
  if (nonEmpty.every((l) => QUOTE_LINE_RE.test(l))) {
    return "quote";
  }
  return null;
}

export function toggleHeadingLineFormat(
  text: string,
  selectionStart: number,
  selectionEnd: number
): { nextText: string; nextSelectionStart: number; nextSelectionEnd: number } {
  const { lineStartOffset, before, after, lines } = getLineSpanIndices(
    text,
    selectionStart,
    selectionEnd
  );

  const relevant = lines.filter((l) => l.trim().length > 0);
  const allHeading = (relevant.length > 0 ? relevant : lines).every((l) =>
    /^#{1,6}\s/.test(l.trimStart())
  );

  const updatedLines = lines.map((line) => {
    if (lines.length > 1 && line.trim().length === 0) return line;
    const indent = (line.match(/^(\s*)/) || ["", ""])[1];
    const body = line.slice(indent.length);
    const stripped = body.replace(/^#{1,6}\s+/, "");
    return allHeading ? `${indent}${stripped}` : `${indent}## ${stripped}`;
  });

  const nextBlock = updatedLines.join("\n");
  const nextText = `${before}${nextBlock}${after}`;

  if (selectionStart === selectionEnd) {
    const delta = (updatedLines[0]?.length ?? 0) - (lines[0]?.length ?? 0);
    const pos = Math.max(lineStartOffset, selectionStart + delta);
    return { nextText, nextSelectionStart: pos, nextSelectionEnd: pos };
  }

  return {
    nextText,
    nextSelectionStart: lineStartOffset,
    nextSelectionEnd: lineStartOffset + nextBlock.length
  };
}

export function toggleQuoteLineFormat(
  text: string,
  selectionStart: number,
  selectionEnd: number
): { nextText: string; nextSelectionStart: number; nextSelectionEnd: number } {
  const { lineStartOffset, before, after, lines } = getLineSpanIndices(
    text,
    selectionStart,
    selectionEnd
  );

  const relevant = lines.filter((l) => l.trim().length > 0);
  const allQuoted = (relevant.length > 0 ? relevant : lines).every((l) =>
    QUOTE_LINE_RE.test(l)
  );

  const updatedLines = lines.map((line) => {
    if (lines.length > 1 && line.trim().length === 0) return line;
    if (allQuoted) {
      return line.replace(/^(\s*)>\s?/, "$1");
    }
    return `> ${line}`;
  });

  const nextBlock = updatedLines.join("\n");
  const nextText = `${before}${nextBlock}${after}`;

  if (selectionStart === selectionEnd) {
    const delta = (updatedLines[0]?.length ?? 0) - (lines[0]?.length ?? 0);
    const pos = Math.max(lineStartOffset, selectionStart + delta);
    return { nextText, nextSelectionStart: pos, nextSelectionEnd: pos };
  }

  return {
    nextText,
    nextSelectionStart: lineStartOffset,
    nextSelectionEnd: lineStartOffset + nextBlock.length
  };
}

export function toggleCodeFenceBlock(
  text: string,
  selectionStart: number,
  selectionEnd: number
): { nextText: string; nextSelectionStart: number; nextSelectionEnd: number } {
  const safeStart = Math.max(0, Math.min(selectionStart, text.length));
  const safeEnd = Math.max(safeStart, Math.min(selectionEnd, text.length));
  const selected = text.slice(safeStart, safeEnd);

  // Unwrap if selection itself is a fenced code block
  const fencedMatch = selected.match(/^```[^\n]*\n([\s\S]*?)\n```$/);
  if (fencedMatch) {
    const inner = fencedMatch[1];
    const nextText = text.slice(0, safeStart) + inner + text.slice(safeEnd);
    return {
      nextText,
      nextSelectionStart: safeStart,
      nextSelectionEnd: safeStart + inner.length
    };
  }

  const { lineStartOffset, before, after, lines } = getLineSpanIndices(
    text,
    safeStart,
    safeEnd
  );

  if (
    lines.length >= 2 &&
    CODE_FENCE_RE.test(lines[0]) &&
    CODE_FENCE_RE.test(lines[lines.length - 1])
  ) {
    const inner = lines.slice(1, -1).join("\n");
    const nextText = `${before}${inner}${after}`;
    return {
      nextText,
      nextSelectionStart: lineStartOffset,
      nextSelectionEnd: lineStartOffset + inner.length
    };
  }

  const body = safeStart === safeEnd ? "code here" : selected;
  const needsLeadingNewline = safeStart > 0 && text[safeStart - 1] !== "\n";
  const needsTrailingNewline = safeEnd < text.length && text[safeEnd] !== "\n";
  const prefix = `${needsLeadingNewline ? "\n" : ""}\`\`\`\n`;
  const suffix = `\n\`\`\`${needsTrailingNewline ? "\n" : ""}`;
  const nextText = text.slice(0, safeStart) + prefix + body + suffix + text.slice(safeEnd);
  return {
    nextText,
    nextSelectionStart: safeStart + prefix.length,
    nextSelectionEnd: safeStart + prefix.length + body.length
  };
}

export type StudyTextColorKey =
  | "red"
  | "orange"
  | "amber"
  | "green"
  | "teal"
  | "blue"
  | "purple"
  | "pink"
  | "gray";

export interface StudyTextColorOption {
  key: StudyTextColorKey;
  label: string;
  swatchClass: string;
  textClass: string;
  barClass: string;
}

export const STUDY_TEXT_COLORS: StudyTextColorOption[] = [
  {
    key: "red",
    label: "Red",
    swatchClass: "bg-rose-500",
    textClass: "text-rose-600 dark:text-rose-400",
    barClass: "bg-rose-500"
  },
  {
    key: "orange",
    label: "Orange",
    swatchClass: "bg-orange-500",
    textClass: "text-orange-600 dark:text-orange-400",
    barClass: "bg-orange-500"
  },
  {
    key: "amber",
    label: "Amber",
    swatchClass: "bg-amber-500",
    textClass: "text-amber-600 dark:text-amber-400",
    barClass: "bg-amber-500"
  },
  {
    key: "green",
    label: "Green",
    swatchClass: "bg-emerald-500",
    textClass: "text-emerald-600 dark:text-emerald-400",
    barClass: "bg-emerald-500"
  },
  {
    key: "teal",
    label: "Teal",
    swatchClass: "bg-cyan-500",
    textClass: "text-cyan-600 dark:text-cyan-400",
    barClass: "bg-cyan-500"
  },
  {
    key: "blue",
    label: "Blue",
    swatchClass: "bg-blue-500",
    textClass: "text-blue-600 dark:text-blue-400",
    barClass: "bg-blue-500"
  },
  {
    key: "purple",
    label: "Purple",
    swatchClass: "bg-violet-500",
    textClass: "text-violet-600 dark:text-violet-400",
    barClass: "bg-violet-500"
  },
  {
    key: "pink",
    label: "Pink",
    swatchClass: "bg-pink-500",
    textClass: "text-pink-600 dark:text-pink-400",
    barClass: "bg-pink-500"
  },
  {
    key: "gray",
    label: "Gray",
    swatchClass: "bg-slate-400",
    textClass: "text-slate-500 dark:text-slate-400",
    barClass: "bg-slate-400"
  }
];

export const STUDY_TEXT_COLOR_MAP: Record<string, StudyTextColorOption> =
  Object.fromEntries(STUDY_TEXT_COLORS.map((c) => [c.key, c]));

const COLOR_OPEN_TAG_RE = /\{color:([a-z]+)\}$/;
const COLOR_CLOSE_TAG = "{/color}";
const COLOR_WRAPPED_SELECTION_RE = /^\{color:([a-z]+)\}([\s\S]*)\{\/color\}$/;

export function applyTextColor(
  text: string,
  selectionStart: number,
  selectionEnd: number,
  colorKey: StudyTextColorKey,
  placeholder = "colored text"
): { nextText: string; nextSelectionStart: number; nextSelectionEnd: number } {
  const safeStart = Math.max(0, Math.min(selectionStart, text.length));
  const safeEnd = Math.max(safeStart, Math.min(selectionEnd, text.length));
  const selected = text.slice(safeStart, safeEnd);
  const openTag = `{color:${colorKey}}`;

  // Case 1: color tags wrap just outside the selection -> replace color (or unwrap if same)
  const beforeSlice = text.slice(0, safeStart);
  const openMatch = beforeSlice.match(COLOR_OPEN_TAG_RE);
  if (
    openMatch &&
    STUDY_TEXT_COLOR_MAP[openMatch[1]] &&
    text.slice(safeEnd, safeEnd + COLOR_CLOSE_TAG.length) === COLOR_CLOSE_TAG
  ) {
    const oldOpenLen = openMatch[0].length;
    const tagStart = safeStart - oldOpenLen;
    if (openMatch[1] === colorKey) {
      // Toggle off when picking the same color again
      const nextText =
        text.slice(0, tagStart) + selected + text.slice(safeEnd + COLOR_CLOSE_TAG.length);
      return {
        nextText,
        nextSelectionStart: tagStart,
        nextSelectionEnd: tagStart + selected.length
      };
    }
    const nextText =
      text.slice(0, tagStart) +
      openTag +
      selected +
      COLOR_CLOSE_TAG +
      text.slice(safeEnd + COLOR_CLOSE_TAG.length);
    return {
      nextText,
      nextSelectionStart: tagStart + openTag.length,
      nextSelectionEnd: tagStart + openTag.length + selected.length
    };
  }

  // Case 2: selection itself includes the color tags -> replace color (or unwrap if same)
  const wrappedMatch = selected.match(COLOR_WRAPPED_SELECTION_RE);
  if (wrappedMatch && STUDY_TEXT_COLOR_MAP[wrappedMatch[1]]) {
    const inner = wrappedMatch[2];
    if (wrappedMatch[1] === colorKey) {
      const nextText = text.slice(0, safeStart) + inner + text.slice(safeEnd);
      return {
        nextText,
        nextSelectionStart: safeStart,
        nextSelectionEnd: safeStart + inner.length
      };
    }
    const nextText =
      text.slice(0, safeStart) + openTag + inner + COLOR_CLOSE_TAG + text.slice(safeEnd);
    return {
      nextText,
      nextSelectionStart: safeStart + openTag.length,
      nextSelectionEnd: safeStart + openTag.length + inner.length
    };
  }

  // Case 3: collapsed cursor -> insert tagged placeholder
  if (safeStart === safeEnd) {
    const inserted = `${openTag}${placeholder}${COLOR_CLOSE_TAG}`;
    const nextText = text.slice(0, safeStart) + inserted + text.slice(safeEnd);
    return {
      nextText,
      nextSelectionStart: safeStart + openTag.length,
      nextSelectionEnd: safeStart + openTag.length + placeholder.length
    };
  }

  // Case 4: wrap selected text
  const nextText =
    text.slice(0, safeStart) + openTag + selected + COLOR_CLOSE_TAG + text.slice(safeEnd);
  return {
    nextText,
    nextSelectionStart: safeStart + openTag.length,
    nextSelectionEnd: safeStart + openTag.length + selected.length
  };
}

export function removeTextColor(
  text: string,
  selectionStart: number,
  selectionEnd: number
): { nextText: string; nextSelectionStart: number; nextSelectionEnd: number } {
  const safeStart = Math.max(0, Math.min(selectionStart, text.length));
  const safeEnd = Math.max(safeStart, Math.min(selectionEnd, text.length));
  const selected = text.slice(safeStart, safeEnd);

  const beforeSlice = text.slice(0, safeStart);
  const openMatch = beforeSlice.match(COLOR_OPEN_TAG_RE);
  if (
    openMatch &&
    STUDY_TEXT_COLOR_MAP[openMatch[1]] &&
    text.slice(safeEnd, safeEnd + COLOR_CLOSE_TAG.length) === COLOR_CLOSE_TAG
  ) {
    const tagStart = safeStart - openMatch[0].length;
    const nextText =
      text.slice(0, tagStart) + selected + text.slice(safeEnd + COLOR_CLOSE_TAG.length);
    return {
      nextText,
      nextSelectionStart: tagStart,
      nextSelectionEnd: tagStart + selected.length
    };
  }

  const wrappedMatch = selected.match(COLOR_WRAPPED_SELECTION_RE);
  if (wrappedMatch && STUDY_TEXT_COLOR_MAP[wrappedMatch[1]]) {
    const inner = wrappedMatch[2];
    const nextText = text.slice(0, safeStart) + inner + text.slice(safeEnd);
    return {
      nextText,
      nextSelectionStart: safeStart,
      nextSelectionEnd: safeStart + inner.length
    };
  }

  // Strip any color tags contained inside selection
  const cleaned = selected
    .replace(/\{color:[a-z]+\}/g, "")
    .replace(/\{\/color\}/g, "");
  if (cleaned !== selected) {
    const nextText = text.slice(0, safeStart) + cleaned + text.slice(safeEnd);
    return {
      nextText,
      nextSelectionStart: safeStart,
      nextSelectionEnd: safeStart + cleaned.length
    };
  }

  return {
    nextText: text,
    nextSelectionStart: safeStart,
    nextSelectionEnd: safeEnd
  };
}


