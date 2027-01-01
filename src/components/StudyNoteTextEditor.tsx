import React, { useEffect, useRef, useState } from "react";
import {
  Baseline,
  Bold,
  Code,
  Edit3,
  Eraser,
  Eye,
  FileCode2,
  Heading2,
  Highlighter,
  IndentDecrease,
  IndentIncrease,
  Italic,
  List,
  ListOrdered,
  Loader2,
  Palette,
  Quote,
  RotateCcw,
  Sparkles,
  Strikethrough,
  Underline,
  Check,
  X
} from "lucide-react";
import {
  ActiveBlockKind,
  applyTextColor,
  detectActiveLineBlockType,
  detectActiveListType,
  getListContinuationOnEnter,
  InlineStyleMarker,
  ListKind,
  parseStudyTextBlocks,
  removeTextColor,
  shiftListLinesIndent,
  STUDY_TEXT_COLOR_MAP,
  STUDY_TEXT_COLORS,
  StudyTextColorKey,
  StudyTextListBlock,
  toggleCodeFenceBlock,
  toggleHeadingLineFormat,
  toggleInlineMarker,
  toggleLineListFormat,
  toggleQuoteLineFormat
} from "../lib/studyListFormatting";
import {
  buildRichSegmentsRenderPlan,
  extractRichPasteFromClipboard,
  hasRichSegments,
  mergeRichSegmentsHtml,
  pruneRichSegmentsHtml,
  RichCodeNodesView
} from "../lib/richCodePaste";

interface InlineSpanProps {
  text: string;
}

function renderInlineMarkdownNodes(text: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  let i = 0;
  let plainStart = 0;
  let tokenIdx = 0;

  const flushPlain = (end: number) => {
    if (end > plainStart) {
      nodes.push(
        <React.Fragment key={`${keyPrefix}_t_${tokenIdx++}`}>
          {text.slice(plainStart, end)}
        </React.Fragment>
      );
    }
  };

  while (i < text.length) {
    const ch = text[i];

    // Inline code (`...`) - literal, no inner markdown parsing
    if (ch === "`") {
      const close = text.indexOf("`", i + 1);
      if (close > i + 1) {
        flushPlain(i);
        nodes.push(
          <code
            key={`${keyPrefix}_c_${tokenIdx++}`}
            className="px-1 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 text-[11px] font-mono text-violet-800 dark:text-violet-200"
          >
            {text.slice(i + 1, close)}
          </code>
        );
        i = close + 1;
        plainStart = i;
        continue;
      }
    }

    // Inline text color ({color:name}...{/color}) - mapped to safe Tailwind classes (no raw HTML or inline styles)
    if (ch === "{" && text.startsWith("{color:", i)) {
      const tagEnd = text.indexOf("}", i + 7);
      if (tagEnd > i + 7) {
        const colorKey = text.slice(i + 7, tagEnd);
        const colorOption = STUDY_TEXT_COLOR_MAP[colorKey];
        if (colorOption) {
          const closeIdx = text.indexOf("{/color}", tagEnd + 1);
          if (closeIdx > tagEnd + 1) {
            flushPlain(i);
            const inner = text.slice(tagEnd + 1, closeIdx);
            const childKey = `${keyPrefix}_clr_${tokenIdx++}`;
            nodes.push(
              <span key={childKey} className={colorOption.textClass}>
                {renderInlineMarkdownNodes(inner, childKey)}
              </span>
            );
            i = closeIdx + "{/color}".length;
            plainStart = i;
            continue;
          }
        }
      }
    }

    // Two-character markers: **bold**, __underline__, ~~strikethrough~~, ==highlight==
    const two = text.slice(i, i + 2);
    if (two === "**" || two === "__" || two === "~~" || two === "==") {
      const close = text.indexOf(two, i + 2);
      if (close > i + 2) {
        const inner = text.slice(i + 2, close);
        // Avoid accidental snake_case matches like foo__bar__baz when surrounded by word chars
        const validBoundary =
          two !== "__" ||
          (!/[a-zA-Z0-9]/.test(text[i - 1] || "") &&
            !/[a-zA-Z0-9]/.test(text[close + 2] || ""));
        if (validBoundary && inner.trim().length > 0) {
          flushPlain(i);
          const childKey = `${keyPrefix}_d_${tokenIdx++}`;
          const children = renderInlineMarkdownNodes(inner, childKey);
          if (two === "**") {
            nodes.push(
              <strong key={childKey} className="font-semibold text-slate-900 dark:text-white">
                {children}
              </strong>
            );
          } else if (two === "__") {
            nodes.push(
              <u key={childKey} className="underline decoration-violet-500/80 underline-offset-2">
                {children}
              </u>
            );
          } else if (two === "~~") {
            nodes.push(
              <s key={childKey} className="line-through opacity-75">
                {children}
              </s>
            );
          } else {
            nodes.push(
              <mark
                key={childKey}
                className="px-1 py-0.5 rounded bg-amber-200/85 text-slate-900 dark:bg-amber-400/25 dark:text-amber-100"
              >
                {children}
              </mark>
            );
          }
          i = close + 2;
          plainStart = i;
          continue;
        }
      }
    }

    // Single *italic* (skip whitespace right after opening * or right before closing *, and avoid **)
    if (ch === "*" && text[i + 1] !== "*" && !/\s/.test(text[i + 1] || "")) {
      let close = -1;
      for (let j = i + 1; j < text.length; j++) {
        if (text[j] === "*" && text[j + 1] === "*") {
          // Skip inner **bold** marker pair
          const boldClose = text.indexOf("**", j + 2);
          if (boldClose !== -1) {
            j = boldClose + 1;
            continue;
          }
        }
        if (text[j] === "*" && !/\s/.test(text[j - 1] || "") && text[j + 1] !== "*") {
          close = j;
          break;
        }
      }
      if (close > i + 1) {
        flushPlain(i);
        const childKey = `${keyPrefix}_em_${tokenIdx++}`;
        nodes.push(
          <em key={childKey} className="italic">
            {renderInlineMarkdownNodes(text.slice(i + 1, close), childKey)}
          </em>
        );
        i = close + 1;
        plainStart = i;
        continue;
      }
    }

    i++;
  }

  flushPlain(text.length);
  return nodes;
}

const InlineFormattedText: React.FC<InlineSpanProps> = ({ text }) => {
  // Safely render **bold**, *italic*, __underline__, ~~strikethrough~~, ==highlight==, and `inline code` using React nodes only (no raw HTML)
  return <>{renderInlineMarkdownNodes(text, "in")}</>;
};

const StudyTextListNode: React.FC<{ block: StudyTextListBlock; depth?: number }> = ({
  block,
  depth = 0
}) => {
  const ListTag = block.ordered ? "ol" : "ul";
  const listStyleClass = block.ordered
    ? depth % 2 === 0
      ? "list-decimal"
      : "list-[lower-alpha]"
    : depth % 2 === 0
    ? "list-disc"
    : "list-[circle]";

  return (
    <ListTag
      start={block.ordered ? block.start : undefined}
      className={`${listStyleClass} pl-5 space-y-1 text-slate-800 dark:text-slate-200 ${
        depth > 0 ? "mt-1" : ""
      }`}
    >
      {block.items.map((item, idx) => (
        <li key={idx} className="leading-relaxed marker:text-violet-600 dark:marker:text-violet-400">
          {item.text ? <InlineFormattedText text={item.text} /> : <span className="opacity-40">—</span>}
          {item.children.map((childBlock, cIdx) => (
            <StudyTextListNode key={cIdx} block={childBlock} depth={depth + 1} />
          ))}
        </li>
      ))}
    </ListTag>
  );
};

const PlainStudyBlocks: React.FC<{ text: string }> = ({ text }) => {
  const blocks = React.useMemo(() => parseStudyTextBlocks(text), [text]);
  if (blocks.length === 0) return null;

  return (
    <>
      {blocks.map((block, bIdx) => {
        if (block.type === "heading") {
          const headingSizeClass =
            block.level === 1
              ? "text-sm font-bold"
              : block.level === 2
              ? "text-[13px] font-bold"
              : "text-xs font-bold uppercase tracking-wide text-slate-700 dark:text-slate-200";
          return (
            <h5
              key={bIdx}
              className={`${headingSizeClass} text-slate-900 dark:text-white pt-1`}
            >
              <InlineFormattedText text={block.text} />
            </h5>
          );
        }
        if (block.type === "quote") {
          return (
            <blockquote
              key={bIdx}
              className="border-l-2 border-violet-400 dark:border-violet-500 pl-2.5 py-0.5 text-slate-600 dark:text-slate-300 italic whitespace-pre-line bg-violet-50/40 dark:bg-violet-950/20 rounded-r"
            >
              {block.lines.map((line, lIdx) => (
                <React.Fragment key={lIdx}>
                  {lIdx > 0 && "\n"}
                  <InlineFormattedText text={line} />
                </React.Fragment>
              ))}
            </blockquote>
          );
        }
        if (block.type === "code") {
          return (
            <div
              key={bIdx}
              className="rounded-md border border-slate-200 dark:border-slate-700/70 bg-slate-100/90 dark:bg-slate-950/90 overflow-hidden"
            >
              {block.language && (
                <div className="px-2.5 py-0.5 text-[10px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                  {block.language}
                </div>
              )}
              <pre className="px-2.5 py-2 text-[11px] font-mono text-slate-800 dark:text-slate-100 whitespace-pre-wrap overflow-x-auto leading-relaxed">
                <code>{block.code}</code>
              </pre>
            </div>
          );
        }
        if (block.type === "list") {
          return <StudyTextListNode key={bIdx} block={block} />;
        }
        return (
          <p
            key={bIdx}
            className="whitespace-pre-line text-slate-800 dark:text-slate-200 leading-relaxed"
          >
            {block.lines.map((line, lIdx) => (
              <React.Fragment key={lIdx}>
                {lIdx > 0 && "\n"}
                <InlineFormattedText text={line} />
              </React.Fragment>
            ))}
          </p>
        );
      })}
    </>
  );
};

export const FormattedStudyText: React.FC<{
  text: string;
  richContent?: string;
  preserveCodeWhitespace?: boolean;
  className?: string;
  emptyPlaceholder?: string;
}> = ({ text, richContent, preserveCodeWhitespace = false, className = "", emptyPlaceholder }) => {
  const plan = React.useMemo(
    () => buildRichSegmentsRenderPlan(text, richContent),
    [text, richContent]
  );

  const hasNonEmptyOutput = React.useMemo(() => {
    if (plan.length === 0) return false;
    return plan.some((item) =>
      item.kind === "rich" ? item.nodes.length > 0 : item.text.trim().length > 0
    );
  }, [plan]);

  if (!hasNonEmptyOutput) {
    return emptyPlaceholder ? (
      <p className={`text-xs italic text-slate-400 dark:text-slate-500 ${className}`}>
        {emptyPlaceholder}
      </p>
    ) : null;
  }

  return (
    <div className={`space-y-2 text-xs leading-relaxed ${className}`}>
      {plan.map((item, idx) => {
        if (item.kind === "rich") {
          return (
            <RichCodeNodesView
              key={`rich_${idx}`}
              nodes={item.nodes}
              isCodeBlock={item.isCodeBlock || preserveCodeWhitespace}
            />
          );
        }

        if (!item.text.trim()) return null;

        if (preserveCodeWhitespace) {
          return (
            <pre
              key={`plain_code_${idx}`}
              className="text-xs font-mono text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed overflow-x-auto"
            >
              {item.text}
            </pre>
          );
        }

        return <PlainStudyBlocks key={`plain_${idx}`} text={item.text} />;
      })}
    </div>
  );
};

interface StudyNoteTextEditorProps {
  value: string;
  onChange: (nextValue: string) => void;
  richHtml?: string;
  onRichHtmlChange?: (nextRichHtml: string | undefined) => void;
  placeholder?: string;
  rows?: number;
  required?: boolean;
  label?: string;
  compact?: boolean;
  darkSurface?: boolean;
  className?: string;
  externalTextareaRef?: React.RefObject<HTMLTextAreaElement | null>;
  enableAiOrganize?: boolean;
  aiOrganizeContext?: {
    title?: string;
    goalTitle?: string;
    goalCategory?: string;
    noteType?: string;
  };
  onAiOrganizeApply?: (result: {
    title?: string;
    organizedContent: string;
    keyTerms?: string[];
  }) => void;
}

export const StudyNoteTextEditor: React.FC<StudyNoteTextEditorProps> = ({
  value,
  onChange,
  richHtml,
  onRichHtmlChange,
  placeholder = "Write notes, bulleted lists (- item), or numbered steps (1. item)...",
  rows = 5,
  required = false,
  label,
  compact = false,
  darkSurface = false,
  className = "",
  externalTextareaRef,
  enableAiOrganize = false,
  aiOrganizeContext,
  onAiOrganizeApply
}) => {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const colorMenuRef = useRef<HTMLDivElement>(null);
  const latestRichHtmlRef = useRef<string | undefined>(richHtml);
  const [activeListType, setActiveListType] = useState<ListKind | null>(null);
  const [activeBlockType, setActiveBlockType] = useState<ActiveBlockKind>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [colorMenuOpen, setColorMenuOpen] = useState(false);
  const [lastTextColor, setLastTextColor] = useState<StudyTextColorKey>("red");
  const [isOrganizing, setIsOrganizing] = useState(false);
  const [organizeError, setOrganizeError] = useState<string | null>(null);
  const [organizeSnapshot, setOrganizeSnapshot] = useState<{
    originalText: string;
    originalRichHtml?: string;
    organizedText: string;
    viewingOriginal: boolean;
  } | null>(null);

  useEffect(() => {
    latestRichHtmlRef.current = richHtml;
  }, [richHtml]);

  useEffect(() => {
    if (!colorMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (colorMenuRef.current && !colorMenuRef.current.contains(e.target as Node)) {
        setColorMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setColorMenuOpen(false);
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEsc);
    };
  }, [colorMenuOpen]);

  const hasSavedRichColors = React.useMemo(() => hasRichSegments(richHtml), [richHtml]);

  const handleTextUpdate = (nextText: string) => {
    const currentRich = latestRichHtmlRef.current;
    if (currentRich && onRichHtmlChange) {
      const pruned = pruneRichSegmentsHtml(currentRich, nextText);
      if (pruned !== currentRich) {
        latestRichHtmlRef.current = pruned;
        onRichHtmlChange(pruned);
      }
    }
    onChange(nextText);
  };

  const syncSelectionState = () => {
    const el = textareaRef.current;
    if (!el) return;
    setActiveListType(detectActiveListType(value, el.selectionStart, el.selectionEnd));
    setActiveBlockType(detectActiveLineBlockType(value, el.selectionStart, el.selectionEnd));
  };

  const applySelectionResult = (
    nextText: string,
    nextStart: number,
    nextEnd: number
  ) => {
    handleTextUpdate(nextText);
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(nextStart, nextEnd);
      setActiveListType(detectActiveListType(nextText, nextStart, nextEnd));
      setActiveBlockType(detectActiveLineBlockType(nextText, nextStart, nextEnd));
    });
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    if (!onRichHtmlChange) return;
    const extracted = extractRichPasteFromClipboard(e);
    if (!extracted?.segment) return;

    const el = e.currentTarget;
    const selStart = el.selectionStart ?? value.length;
    const selEnd = el.selectionEnd ?? value.length;
    const rawPlain = e.clipboardData?.getData("text/plain") || "";
    const nextPlain = value.slice(0, selStart) + extracted.plainText + value.slice(selEnd);
    const merged = mergeRichSegmentsHtml(latestRichHtmlRef.current, extracted.segment, nextPlain);
    latestRichHtmlRef.current = merged;
    onRichHtmlChange(merged);

    if (!rawPlain.trim() && extracted.plainText) {
      e.preventDefault();
      const nextCursor = selStart + extracted.plainText.length;
      applySelectionResult(nextPlain, nextCursor, nextCursor);
    }
  };

  const handleToggleList = (kind: ListKind) => {
    const el = textareaRef.current;
    const selStart = el ? el.selectionStart : value.length;
    const selEnd = el ? el.selectionEnd : value.length;
    const { nextText, nextSelectionStart, nextSelectionEnd } = toggleLineListFormat(
      value,
      selStart,
      selEnd,
      kind
    );
    if (showPreview) setShowPreview(false);
    applySelectionResult(nextText, nextSelectionStart, nextSelectionEnd);
  };

  const handleIndent = (direction: "indent" | "outdent") => {
    const el = textareaRef.current;
    const selStart = el ? el.selectionStart : value.length;
    const selEnd = el ? el.selectionEnd : value.length;
    const { nextText, nextSelectionStart, nextSelectionEnd } = shiftListLinesIndent(
      value,
      selStart,
      selEnd,
      direction
    );
    if (showPreview) setShowPreview(false);
    applySelectionResult(nextText, nextSelectionStart, nextSelectionEnd);
  };

  const handleToggleInlineStyle = (marker: InlineStyleMarker, stylePlaceholder: string) => {
    const el = textareaRef.current;
    const selStart = el ? el.selectionStart : value.length;
    const selEnd = el ? el.selectionEnd : value.length;
    const { nextText, nextSelectionStart, nextSelectionEnd } = toggleInlineMarker(
      value,
      selStart,
      selEnd,
      marker,
      stylePlaceholder
    );
    if (showPreview) setShowPreview(false);
    applySelectionResult(nextText, nextSelectionStart, nextSelectionEnd);
  };

  const handleToggleHeading = () => {
    const el = textareaRef.current;
    const selStart = el ? el.selectionStart : value.length;
    const selEnd = el ? el.selectionEnd : value.length;
    const { nextText, nextSelectionStart, nextSelectionEnd } = toggleHeadingLineFormat(
      value,
      selStart,
      selEnd
    );
    if (showPreview) setShowPreview(false);
    applySelectionResult(nextText, nextSelectionStart, nextSelectionEnd);
  };

  const handleToggleQuote = () => {
    const el = textareaRef.current;
    const selStart = el ? el.selectionStart : value.length;
    const selEnd = el ? el.selectionEnd : value.length;
    const { nextText, nextSelectionStart, nextSelectionEnd } = toggleQuoteLineFormat(
      value,
      selStart,
      selEnd
    );
    if (showPreview) setShowPreview(false);
    applySelectionResult(nextText, nextSelectionStart, nextSelectionEnd);
  };

  const handleToggleCodeBlock = () => {
    const el = textareaRef.current;
    const selStart = el ? el.selectionStart : value.length;
    const selEnd = el ? el.selectionEnd : value.length;
    const { nextText, nextSelectionStart, nextSelectionEnd } = toggleCodeFenceBlock(
      value,
      selStart,
      selEnd
    );
    if (showPreview) setShowPreview(false);
    applySelectionResult(nextText, nextSelectionStart, nextSelectionEnd);
  };

  const handleApplyTextColor = (colorKey: StudyTextColorKey) => {
    const el = textareaRef.current;
    const selStart = el ? el.selectionStart : value.length;
    const selEnd = el ? el.selectionEnd : value.length;
    const { nextText, nextSelectionStart, nextSelectionEnd } = applyTextColor(
      value,
      selStart,
      selEnd,
      colorKey
    );
    setLastTextColor(colorKey);
    setColorMenuOpen(false);
    if (showPreview) setShowPreview(false);
    applySelectionResult(nextText, nextSelectionStart, nextSelectionEnd);
  };

  const handleClearTextColor = () => {
    const el = textareaRef.current;
    const selStart = el ? el.selectionStart : value.length;
    const selEnd = el ? el.selectionEnd : value.length;
    const { nextText, nextSelectionStart, nextSelectionEnd } = removeTextColor(
      value,
      selStart,
      selEnd
    );
    setColorMenuOpen(false);
    if (showPreview) setShowPreview(false);
    applySelectionResult(nextText, nextSelectionStart, nextSelectionEnd);
  };

  const handleClearField = () => {
    const currentRich = latestRichHtmlRef.current;
    if (currentRich && onRichHtmlChange) {
      latestRichHtmlRef.current = undefined;
      onRichHtmlChange(undefined);
    }
    if (showPreview) setShowPreview(false);
    applySelectionResult("", 0, 0);
  };

  const handleOrganizeWithAi = async () => {
    const sourceText = value.trim();
    if (isOrganizing || sourceText.length < 15) {
      if (sourceText.length < 15) {
        setOrganizeError("Paste at least a sentence or two before organizing.");
        setTimeout(() => setOrganizeError(null), 4000);
      }
      return;
    }
    setIsOrganizing(true);
    setOrganizeError(null);
    const prevText = value;
    const prevRichHtml = latestRichHtmlRef.current;

    try {
      const res = await fetch("/api/coach/organize-note", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: sourceText,
          title: aiOrganizeContext?.title || "",
          goalTitle: aiOrganizeContext?.goalTitle || "",
          goalCategory: aiOrganizeContext?.goalCategory || "",
          noteType: aiOrganizeContext?.noteType || ""
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || typeof data?.organizedContent !== "string" || !data.organizedContent.trim()) {
        setOrganizeError(data?.error || "Could not organize this text right now.");
        setTimeout(() => setOrganizeError(null), 6000);
        return;
      }
      const organizedText = data.organizedContent.trim();
      setOrganizeSnapshot({
        originalText: prevText,
        originalRichHtml: prevRichHtml,
        organizedText,
        viewingOriginal: false
      });
      onChange(organizedText);
      if (onRichHtmlChange) {
        latestRichHtmlRef.current = undefined;
        onRichHtmlChange(undefined);
      }
      onAiOrganizeApply?.({
        title: typeof data.title === "string" ? data.title.trim() : undefined,
        organizedContent: organizedText,
        keyTerms: Array.isArray(data.keyTerms) ? data.keyTerms : undefined
      });
      setShowPreview(true);
    } catch {
      setOrganizeError("Network error while organizing text. Please try again.");
      setTimeout(() => setOrganizeError(null), 5000);
    } finally {
      setIsOrganizing(false);
    }
  };

  const handleToggleOriginalOrganized = () => {
    if (!organizeSnapshot) return;
    if (organizeSnapshot.viewingOriginal) {
      onChange(organizeSnapshot.organizedText);
      if (onRichHtmlChange) {
        latestRichHtmlRef.current = undefined;
        onRichHtmlChange(undefined);
      }
      setOrganizeSnapshot({ ...organizeSnapshot, viewingOriginal: false });
      setShowPreview(true);
    } else {
      onChange(organizeSnapshot.originalText);
      if (onRichHtmlChange) {
        latestRichHtmlRef.current = organizeSnapshot.originalRichHtml;
        onRichHtmlChange(organizeSnapshot.originalRichHtml);
      }
      setOrganizeSnapshot({ ...organizeSnapshot, viewingOriginal: true });
      setShowPreview(false);
    }
  };

  const handleKeepOriginal = () => {
    if (!organizeSnapshot) return;
    onChange(organizeSnapshot.originalText);
    if (onRichHtmlChange) {
      latestRichHtmlRef.current = organizeSnapshot.originalRichHtml;
      onRichHtmlChange(organizeSnapshot.originalRichHtml);
    }
    setOrganizeSnapshot(null);
    setShowPreview(false);
    requestAnimationFrame(() => textareaRef.current?.focus());
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (
      e.altKey &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.shiftKey &&
      (e.code === "KeyX" || e.key.toLowerCase() === "x")
    ) {
      e.preventDefault();
      e.stopPropagation();
      handleClearField();
      return;
    }

    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey) {
      const key = e.key.toLowerCase();
      if (key === "b") {
        e.preventDefault();
        handleToggleInlineStyle("**", "bold text");
        return;
      }
      if (key === "i") {
        e.preventDefault();
        handleToggleInlineStyle("*", "italic text");
        return;
      }
      if (key === "u") {
        e.preventDefault();
        handleToggleInlineStyle("__", "underlined text");
        return;
      }
    }

    if (e.key === "Enter" && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const el = e.currentTarget;
      const result = getListContinuationOnEnter(value, el.selectionStart, el.selectionEnd);
      if (result && result.handled) {
        e.preventDefault();
        applySelectionResult(result.nextText, result.nextCursorPos, result.nextCursorPos);
      }
      return;
    }

    if (e.key === "Tab" && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const el = e.currentTarget;
      const currentKind = detectActiveListType(value, el.selectionStart, el.selectionEnd);
      if (currentKind) {
        e.preventDefault();
        handleIndent(e.shiftKey ? "outdent" : "indent");
      }
    }
  };

  const borderClasses = darkSurface
    ? "border-slate-200 dark:border-white/12 bg-white dark:bg-[#0b0e18]"
    : "border-slate-300 dark:border-slate-700/60 bg-white dark:bg-slate-900/80";

  return (
    <div className={`space-y-1.5 ${className}`}>
      {label && (
        <label className="text-xs font-medium text-slate-700 dark:text-slate-300 block">
          {label}
        </label>
      )}

      <div className={`rounded-lg border focus-within:border-violet-500 transition-colors ${borderClasses}`}>
        {/* Text & List Formatting Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-1.5 px-2 py-1.5 rounded-t-lg bg-slate-50/90 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800/80">
          <div className="flex items-center gap-1 flex-wrap">
            {/* Inline text styles */}
            <button
              type="button"
              tabIndex={-1}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleToggleInlineStyle("**", "bold text")}
              title="Bold (Ctrl+B)"
              aria-label="Bold"
              className="p-1.5 rounded bg-white hover:bg-violet-50 text-slate-700 border border-slate-200 dark:bg-slate-900 dark:hover:bg-violet-950/60 dark:text-slate-200 dark:border-slate-700/70 transition-colors cursor-pointer"
            >
              <Bold className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleToggleInlineStyle("*", "italic text")}
              title="Italic (Ctrl+I)"
              aria-label="Italic"
              className="p-1.5 rounded bg-white hover:bg-violet-50 text-slate-700 border border-slate-200 dark:bg-slate-900 dark:hover:bg-violet-950/60 dark:text-slate-200 dark:border-slate-700/70 transition-colors cursor-pointer"
            >
              <Italic className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleToggleInlineStyle("__", "underlined text")}
              title="Underline (Ctrl+U)"
              aria-label="Underline"
              className="p-1.5 rounded bg-white hover:bg-violet-50 text-slate-700 border border-slate-200 dark:bg-slate-900 dark:hover:bg-violet-950/60 dark:text-slate-200 dark:border-slate-700/70 transition-colors cursor-pointer"
            >
              <Underline className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleToggleInlineStyle("~~", "strikethrough")}
              title="Strikethrough"
              aria-label="Strikethrough"
              className="p-1.5 rounded bg-white hover:bg-violet-50 text-slate-700 border border-slate-200 dark:bg-slate-900 dark:hover:bg-violet-950/60 dark:text-slate-200 dark:border-slate-700/70 transition-colors cursor-pointer"
            >
              <Strikethrough className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleToggleInlineStyle("==", "highlighted")}
              title="Highlight"
              aria-label="Highlight"
              className="p-1.5 rounded bg-white hover:bg-amber-50 text-slate-700 border border-slate-200 dark:bg-slate-900 dark:hover:bg-amber-950/40 dark:text-slate-200 dark:border-slate-700/70 transition-colors cursor-pointer"
            >
              <Highlighter className="w-3.5 h-3.5" />
            </button>
            <div ref={colorMenuRef} className="relative">
              <button
                type="button"
                tabIndex={-1}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setColorMenuOpen((prev) => !prev)}
                title="Text color"
                aria-label="Text color"
                aria-expanded={colorMenuOpen}
                className={`relative p-1.5 rounded border transition-colors cursor-pointer ${
                  colorMenuOpen
                    ? "bg-violet-50 border-violet-400 text-violet-700 dark:bg-violet-950/70 dark:border-violet-500 dark:text-violet-200"
                    : "bg-white hover:bg-violet-50 text-slate-700 border-slate-200 dark:bg-slate-900 dark:hover:bg-violet-950/60 dark:text-slate-200 dark:border-slate-700/70"
                }`}
              >
                <Baseline className="w-3.5 h-3.5" />
                <span
                  className={`absolute left-1.5 right-1.5 bottom-0.5 h-[2px] rounded-full ${
                    STUDY_TEXT_COLOR_MAP[lastTextColor]?.barClass || "bg-rose-500"
                  }`}
                />
              </button>

              {colorMenuOpen && (
                <div className="absolute left-0 top-full mt-1.5 z-40 w-44 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg p-2 space-y-2">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 px-0.5">
                    Text Color
                  </div>
                  <div className="grid grid-cols-5 gap-1.5">
                    {STUDY_TEXT_COLORS.map((colorOpt) => (
                      <button
                        key={colorOpt.key}
                        type="button"
                        tabIndex={-1}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => handleApplyTextColor(colorOpt.key)}
                        title={colorOpt.label}
                        aria-label={`Color text ${colorOpt.label}`}
                        className={`w-6 h-6 rounded-md ${colorOpt.swatchClass} hover:scale-110 transition-transform cursor-pointer ring-offset-1 dark:ring-offset-slate-900 ${
                          lastTextColor === colorOpt.key ? "ring-2 ring-slate-900 dark:ring-white" : "ring-1 ring-black/10"
                        }`}
                      />
                    ))}
                    <button
                      type="button"
                      tabIndex={-1}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={handleClearTextColor}
                      title="Remove text color"
                      aria-label="Remove text color"
                      className="w-6 h-6 rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-300 inline-flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <button
                    type="button"
                    tabIndex={-1}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={handleClearTextColor}
                    className="w-full py-1 px-2 rounded text-[11px] font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-300 dark:hover:text-white dark:hover:bg-slate-800 transition-colors cursor-pointer text-left"
                  >
                    Reset to default color
                  </button>
                </div>
              )}
            </div>
            <button
              type="button"
              tabIndex={-1}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleToggleInlineStyle("`", "code")}
              title="Inline code"
              aria-label="Inline code"
              className="p-1.5 rounded bg-white hover:bg-violet-50 text-slate-700 border border-slate-200 dark:bg-slate-900 dark:hover:bg-violet-950/60 dark:text-slate-200 dark:border-slate-700/70 transition-colors cursor-pointer"
            >
              <Code className="w-3.5 h-3.5" />
            </button>

            <div className="h-4 w-px bg-slate-200 dark:bg-slate-800 mx-0.5" />

            {/* Block styles */}
            <button
              type="button"
              tabIndex={-1}
              onMouseDown={(e) => e.preventDefault()}
              onClick={handleToggleHeading}
              title="Heading (## Heading)"
              aria-label="Heading"
              className={`p-1.5 rounded transition-colors cursor-pointer ${
                activeBlockType === "heading" && !showPreview
                  ? "bg-violet-600 text-white shadow-xs"
                  : "bg-white hover:bg-violet-50 text-slate-700 border border-slate-200 dark:bg-slate-900 dark:hover:bg-violet-950/60 dark:text-slate-200 dark:border-slate-700/70"
              }`}
            >
              <Heading2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              onMouseDown={(e) => e.preventDefault()}
              onClick={handleToggleQuote}
              title="Quote (> Quote)"
              aria-label="Quote"
              className={`p-1.5 rounded transition-colors cursor-pointer ${
                activeBlockType === "quote" && !showPreview
                  ? "bg-violet-600 text-white shadow-xs"
                  : "bg-white hover:bg-violet-50 text-slate-700 border border-slate-200 dark:bg-slate-900 dark:hover:bg-violet-950/60 dark:text-slate-200 dark:border-slate-700/70"
              }`}
            >
              <Quote className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              onMouseDown={(e) => e.preventDefault()}
              onClick={handleToggleCodeBlock}
              title="Code block (```)"
              aria-label="Code block"
              className="p-1.5 rounded bg-white hover:bg-violet-50 text-slate-700 border border-slate-200 dark:bg-slate-900 dark:hover:bg-violet-950/60 dark:text-slate-200 dark:border-slate-700/70 transition-colors cursor-pointer"
            >
              <FileCode2 className="w-3.5 h-3.5" />
            </button>

            <div className="h-4 w-px bg-slate-200 dark:bg-slate-800 mx-0.5" />

            {/* Lists & indentation */}
            <button
              type="button"
              tabIndex={-1}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleToggleList("unordered")}
              title="Toggle bulleted (unordered) list on current or selected lines"
              aria-label="Bulleted list"
              className={`${compact ? "p-1.5" : "px-2 py-1"} rounded text-[11px] font-medium inline-flex items-center gap-1 transition-colors cursor-pointer ${
                activeListType === "unordered" && !showPreview
                  ? "bg-violet-600 text-white shadow-xs"
                  : "bg-white hover:bg-violet-50 text-slate-700 border border-slate-200 dark:bg-slate-900 dark:hover:bg-violet-950/60 dark:text-slate-200 dark:border-slate-700/70"
              }`}
            >
              <List className="w-3.5 h-3.5 shrink-0" />
              {!compact && <span>Bullets</span>}
            </button>

            <button
              type="button"
              tabIndex={-1}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleToggleList("ordered")}
              title="Toggle numbered (ordered) list on current or selected lines"
              aria-label="Numbered list"
              className={`${compact ? "p-1.5" : "px-2 py-1"} rounded text-[11px] font-medium inline-flex items-center gap-1 transition-colors cursor-pointer ${
                activeListType === "ordered" && !showPreview
                  ? "bg-violet-600 text-white shadow-xs"
                  : "bg-white hover:bg-violet-50 text-slate-700 border border-slate-200 dark:bg-slate-900 dark:hover:bg-violet-950/60 dark:text-slate-200 dark:border-slate-700/70"
              }`}
            >
              <ListOrdered className="w-3.5 h-3.5 shrink-0" />
              {!compact && <span>Numbered</span>}
            </button>

            <button
              type="button"
              tabIndex={-1}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleIndent("indent")}
              title="Indent line / create sub-list item (Tab)"
              aria-label="Indent"
              className="p-1.5 rounded bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 dark:bg-slate-900 dark:hover:bg-slate-800 dark:text-slate-300 dark:border-slate-700/70 cursor-pointer"
            >
              <IndentIncrease className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleIndent("outdent")}
              title="Outdent line / sub-list item (Shift+Tab)"
              aria-label="Outdent"
              className="p-1.5 rounded bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 dark:bg-slate-900 dark:hover:bg-slate-800 dark:text-slate-300 dark:border-slate-700/70 cursor-pointer"
            >
              <IndentDecrease className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            {hasSavedRichColors && onRichHtmlChange && (
              <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/12 border border-emerald-500/30 text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
                <Palette className="w-3 h-3 shrink-0" />
                <span>Colors saved</span>
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={() => {
                    latestRichHtmlRef.current = undefined;
                    onRichHtmlChange(undefined);
                  }}
                  title="Remove pasted colors and keep plain text"
                  className="ml-0.5 hover:text-rose-600 dark:hover:text-rose-300 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}

            {enableAiOrganize && (
              <button
                type="button"
                tabIndex={-1}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => void handleOrganizeWithAi()}
                disabled={isOrganizing || value.trim().length === 0}
                title="Reorganize pasted text into clean headings, bullets & key terms without losing details"
                className="px-2.5 py-1 rounded text-[11px] font-semibold inline-flex items-center gap-1 bg-violet-100 hover:bg-violet-200 text-violet-800 dark:bg-violet-500/20 dark:hover:bg-violet-500/30 dark:text-violet-200 border border-violet-300 dark:border-violet-400/35 disabled:opacity-45 transition-colors cursor-pointer disabled:cursor-default"
              >
                {isOrganizing ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <Sparkles className="w-3 h-3" />
                )}
                <span>{isOrganizing ? "Organizing..." : "Organize"}</span>
              </button>
            )}

            <button
              type="button"
              tabIndex={-1}
              onMouseDown={(e) => e.preventDefault()}
              onClick={handleClearField}
              disabled={value.length === 0 && !hasSavedRichColors}
              title="Clear this field (Alt+X / Option+X)"
              aria-label="Clear field"
              className="px-1.5 py-1 rounded text-[11px] font-medium inline-flex items-center gap-1 text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:text-slate-400 dark:hover:text-rose-300 dark:hover:bg-rose-950/30 disabled:opacity-35 disabled:hover:text-slate-500 disabled:hover:bg-transparent transition-colors cursor-pointer disabled:cursor-default"
            >
              <Eraser className="w-3 h-3" />
              <span>Clear</span>
            </button>

            <button
              type="button"
              tabIndex={-1}
              onClick={() => setShowPreview(prev => !prev)}
              className={`px-2 py-1 rounded text-[11px] font-medium inline-flex items-center gap-1 transition-colors cursor-pointer ${
                showPreview
                  ? "bg-indigo-600 text-white"
                  : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:text-white dark:hover:bg-slate-800"
              }`}
              title={showPreview ? "Return to editing text" : "Preview formatted text & preserved code colors"}
            >
              {showPreview ? <Edit3 className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
              <span>{showPreview ? "Edit" : "Preview"}</span>
            </button>
          </div>
        </div>

        {organizeError && (
          <div className="px-3 py-1.5 text-[11px] bg-rose-50 dark:bg-rose-950/40 border-b border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-200 flex items-center justify-between gap-2">
            <span>{organizeError}</span>
            <button
              type="button"
              onClick={() => setOrganizeError(null)}
              className="hover:opacity-80 cursor-pointer"
              aria-label="Dismiss error"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        )}

        {organizeSnapshot && (
          <div className="px-3 py-1.5 text-[11px] bg-violet-50/90 dark:bg-violet-950/35 border-b border-violet-200 dark:border-violet-500/30 text-violet-800 dark:text-violet-200 flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <Sparkles className="w-3 h-3 text-violet-600 dark:text-violet-300" />
              {organizeSnapshot.viewingOriginal
                ? "Viewing original text"
                : "Organized with AI — review before saving"}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                tabIndex={-1}
                onClick={handleToggleOriginalOrganized}
                className="px-2 py-0.5 rounded bg-white dark:bg-white/10 border border-violet-300/70 dark:border-violet-400/30 text-violet-700 dark:text-violet-200 hover:bg-violet-100 dark:hover:bg-white/15 font-semibold cursor-pointer"
              >
                {organizeSnapshot.viewingOriginal ? "Show Organized" : "Show Original"}
              </button>
              <button
                type="button"
                tabIndex={-1}
                onClick={handleKeepOriginal}
                className="px-2 py-0.5 rounded inline-flex items-center gap-1 text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-300 hover:bg-white/70 dark:hover:bg-white/10 font-medium cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Keep Original</span>
              </button>
              <button
                type="button"
                tabIndex={-1}
                onClick={() => setOrganizeSnapshot(null)}
                className="px-2 py-0.5 rounded inline-flex items-center gap-1 bg-violet-600 hover:bg-violet-500 text-white font-semibold cursor-pointer"
              >
                <Check className="w-3 h-3" />
                <span>Keep</span>
              </button>
            </div>
          </div>
        )}

        {showPreview ? (
          <div className={`px-3 py-2.5 rounded-b-lg overflow-y-auto custom-scrollbar ${compact ? "min-h-[96px] max-h-48" : "min-h-[120px] max-h-60"}`}>
            <FormattedStudyText
              text={value}
              richContent={richHtml}
              emptyPlaceholder="Nothing written yet — switch to Edit to type or paste code/notes."
            />
          </div>
        ) : (
          <textarea
            ref={(el) => {
              textareaRef.current = el;
              if (externalTextareaRef) {
                (externalTextareaRef as React.MutableRefObject<HTMLTextAreaElement | null>).current = el;
              }
            }}
            rows={rows}
            placeholder={placeholder}
            value={value}
            onChange={(e) => handleTextUpdate(e.target.value)}
            onPaste={handlePaste}
            onKeyDown={handleKeyDown}
            onClick={syncSelectionState}
            onKeyUp={syncSelectionState}
            onSelect={syncSelectionState}
            required={required && !showPreview}
            className="w-full px-3 py-2 rounded-b-lg bg-transparent text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none font-mono text-xs resize-y custom-scrollbar"
          />
        )}
      </div>

      {!showPreview && hasSavedRichColors && value.trim() && (
        <div className="rounded-lg border border-emerald-500/25 bg-slate-50/70 dark:bg-slate-900/40 p-2.5 space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
            <span className="inline-flex items-center gap-1">
              <Palette className="w-3 h-3" />
              <span>Preserved Code Colors Preview</span>
            </span>
          </div>
          <div className="max-h-44 overflow-y-auto custom-scrollbar">
            <FormattedStudyText text={value} richContent={richHtml} />
          </div>
        </div>
      )}
    </div>
  );
};

