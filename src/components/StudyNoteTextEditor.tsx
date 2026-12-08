import React, { useEffect, useRef, useState } from "react";
import { Eye, Edit3, IndentDecrease, IndentIncrease, List, ListOrdered, Palette, X } from "lucide-react";
import {
  detectActiveListType,
  getListContinuationOnEnter,
  ListKind,
  parseStudyTextBlocks,
  shiftListLinesIndent,
  StudyTextListBlock,
  toggleLineListFormat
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

const InlineFormattedText: React.FC<InlineSpanProps> = ({ text }) => {
  // Safely render **bold** and `inline code` spans using React nodes only (no raw HTML)
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return (
    <>
      {parts.map((part, idx) => {
        if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
          return (
            <strong key={idx} className="font-semibold text-slate-900 dark:text-white">
              {part.slice(2, -2)}
            </strong>
          );
        }
        if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
          return (
            <code
              key={idx}
              className="px-1 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 text-[11px] font-mono text-violet-800 dark:text-violet-200"
            >
              {part.slice(1, -1)}
            </code>
          );
        }
        return <React.Fragment key={idx}>{part}</React.Fragment>;
      })}
    </>
  );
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
          return (
            <h5
              key={bIdx}
              className="text-xs sm:text-[13px] font-bold text-slate-900 dark:text-white pt-1"
            >
              <InlineFormattedText text={block.text} />
            </h5>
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
  className = ""
}) => {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const latestRichHtmlRef = useRef<string | undefined>(richHtml);
  const [activeListType, setActiveListType] = useState<ListKind | null>(null);
  const [showPreview, setShowPreview] = useState(false);

  useEffect(() => {
    latestRichHtmlRef.current = richHtml;
  }, [richHtml]);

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

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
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

      <div className={`rounded-lg border overflow-hidden focus-within:border-violet-500 transition-colors ${borderClasses}`}>
        {/* List Formatting Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-1.5 px-2 py-1.5 bg-slate-50/90 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800/80">
          <div className="flex items-center gap-1 flex-wrap">
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleToggleList("unordered")}
              title="Toggle bulleted (unordered) list on current or selected lines"
              className={`px-2 py-1 rounded text-[11px] font-medium inline-flex items-center gap-1 transition-colors cursor-pointer ${
                activeListType === "unordered" && !showPreview
                  ? "bg-violet-600 text-white shadow-xs"
                  : "bg-white hover:bg-violet-50 text-slate-700 border border-slate-200 dark:bg-slate-900 dark:hover:bg-violet-950/60 dark:text-slate-200 dark:border-slate-700/70"
              }`}
            >
              <List className="w-3.5 h-3.5 shrink-0" />
              <span>{compact ? "Bullets" : "Bulleted List"}</span>
            </button>

            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleToggleList("ordered")}
              title="Toggle numbered (ordered) list on current or selected lines"
              className={`px-2 py-1 rounded text-[11px] font-medium inline-flex items-center gap-1 transition-colors cursor-pointer ${
                activeListType === "ordered" && !showPreview
                  ? "bg-violet-600 text-white shadow-xs"
                  : "bg-white hover:bg-violet-50 text-slate-700 border border-slate-200 dark:bg-slate-900 dark:hover:bg-violet-950/60 dark:text-slate-200 dark:border-slate-700/70"
              }`}
            >
              <ListOrdered className="w-3.5 h-3.5 shrink-0" />
              <span>{compact ? "Numbered" : "Numbered List"}</span>
            </button>

            <div className="h-4 w-px bg-slate-200 dark:bg-slate-800 mx-0.5 hidden sm:block" />

            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleIndent("indent")}
              title="Indent line / create sub-list item (Tab)"
              className="p-1 rounded bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 dark:bg-slate-900 dark:hover:bg-slate-800 dark:text-slate-300 dark:border-slate-700/70 cursor-pointer"
            >
              <IndentIncrease className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleIndent("outdent")}
              title="Outdent line / sub-list item (Shift+Tab)"
              className="p-1 rounded bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 dark:bg-slate-900 dark:hover:bg-slate-800 dark:text-slate-300 dark:border-slate-700/70 cursor-pointer"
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

            <button
              type="button"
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

        {showPreview ? (
          <div className={`px-3 py-2.5 overflow-y-auto custom-scrollbar ${compact ? "min-h-[96px] max-h-48" : "min-h-[120px] max-h-60"}`}>
            <FormattedStudyText
              text={value}
              richContent={richHtml}
              emptyPlaceholder="Nothing written yet — switch to Edit to type or paste code/notes."
            />
          </div>
        ) : (
          <textarea
            ref={textareaRef}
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
            className="w-full px-3 py-2 bg-transparent text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none font-mono text-xs resize-y custom-scrollbar"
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

