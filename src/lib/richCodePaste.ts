import React from "react";

export interface RichInlineStyle {
  color?: string;
  backgroundColor?: string;
  fontWeight?: "normal" | "bold" | "600" | "700";
  fontStyle?: "normal" | "italic";
  textDecoration?: "underline" | "line-through";
  fontFamily?: "monospace";
  whiteSpace?: "pre" | "pre-wrap";
}

export type SafeRichNode =
  | { kind: "text"; text: string }
  | {
      kind: "el";
      tag: string;
      style?: RichInlineStyle;
      href?: string;
      isCodeBlock?: boolean;
      isInlineCode?: boolean;
      children: SafeRichNode[];
    };

export interface RichPasteSegment {
  plainMatch: string;
  sanitizedInnerHtml: string;
}

export type RichRenderPlanItem =
  | { kind: "plain"; text: string }
  | { kind: "rich"; nodes: SafeRichNode[]; isCodeBlock: boolean; fallbackText: string };

const MAX_RICH_HTML_BYTES = 175_000;

const BLOCKED_TAGS = new Set([
  "script",
  "style",
  "noscript",
  "iframe",
  "frame",
  "frameset",
  "object",
  "embed",
  "applet",
  "svg",
  "math",
  "link",
  "meta",
  "base",
  "form",
  "input",
  "textarea",
  "select",
  "option",
  "button",
  "canvas",
  "video",
  "audio",
  "source",
  "track",
  "template",
  "head",
  "title"
]);

const ALLOWED_TAGS = new Set([
  "div",
  "p",
  "pre",
  "code",
  "kbd",
  "samp",
  "tt",
  "span",
  "br",
  "strong",
  "b",
  "em",
  "i",
  "u",
  "s",
  "del",
  "ins",
  "mark",
  "ul",
  "ol",
  "li",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "blockquote",
  "table",
  "thead",
  "tbody",
  "tr",
  "th",
  "td",
  "a",
  "font"
]);

const BLOCK_LEVEL_TAGS = new Set([
  "div",
  "p",
  "pre",
  "ul",
  "ol",
  "li",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "blockquote",
  "table",
  "thead",
  "tbody",
  "tr"
]);

const CODE_TAG_NAMES = new Set(["pre", "code", "kbd", "samp", "tt"]);

const NAMED_CSS_COLORS = new Set([
  "aliceblue", "antiquewhite", "aqua", "aquamarine", "azure", "beige", "bisque", "black",
  "blanchedalmond", "blue", "blueviolet", "brown", "burlywood", "cadetblue", "chartreuse",
  "chocolate", "coral", "cornflowerblue", "cornsilk", "crimson", "cyan", "darkblue", "darkcyan",
  "darkgoldenrod", "darkgray", "darkgrey", "darkgreen", "darkkhaki", "darkmagenta",
  "darkolivegreen", "darkorange", "darkorchid", "darkred", "darksalmon", "darkseagreen",
  "darkslateblue", "darkslategray", "darkslategrey", "darkturquoise", "darkviolet", "deeppink",
  "deepskyblue", "dimgray", "dimgrey", "dodgerblue", "firebrick", "floralwhite", "forestgreen",
  "fuchsia", "gainsboro", "ghostwhite", "gold", "goldenrod", "gray", "grey", "green",
  "greenyellow", "honeydew", "hotpink", "indianred", "indigo", "ivory", "khaki", "lavender",
  "lavenderblush", "lawngreen", "lemonchiffon", "lightblue", "lightcoral", "lightcyan",
  "lightgoldenrodyellow", "lightgray", "lightgrey", "lightgreen", "lightpink", "lightsalmon",
  "lightseagreen", "lightskyblue", "lightslategray", "lightslategrey", "lightsteelblue",
  "lightyellow", "lime", "limegreen", "linen", "magenta", "maroon", "mediumaquamarine",
  "mediumblue", "mediumorchid", "mediumpurple", "mediumseagreen", "mediumslateblue",
  "mediumspringgreen", "mediumturquoise", "mediumvioletred", "midnightblue", "mintcream",
  "mistyrose", "moccasin", "navajowhite", "navy", "oldlace", "olive", "olivedrab", "orange",
  "orangered", "orchid", "palegoldenrod", "palegreen", "paleturquoise", "palevioletred",
  "papayawhip", "peachpuff", "peru", "pink", "plum", "powderblue", "purple", "rebeccapurple",
  "red", "rosybrown", "royalblue", "saddlebrown", "salmon", "sandybrown", "seagreen",
  "seashell", "sienna", "silver", "skyblue", "slateblue", "slategray", "slategrey", "snow",
  "springgreen", "steelblue", "tan", "teal", "thistle", "tomato", "turquoise", "violet",
  "wheat", "white", "whitesmoke", "yellow", "yellowgreen"
]);

interface ParsedRgb {
  r: number;
  g: number;
  b: number;
  a: number;
  canonical: string;
}

function clampChannel(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function hslToRgb(h: number, sPct: number, lPct: number): { r: number; g: number; b: number } {
  const s = Math.max(0, Math.min(1, sPct / 100));
  const l = Math.max(0, Math.min(1, lPct / 100));
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const hh = (((h % 360) + 360) % 360) / 60;
  const x = c * (1 - Math.abs((hh % 2) - 1));
  let r1 = 0;
  let g1 = 0;
  let b1 = 0;
  if (hh >= 0 && hh < 1) {
    r1 = c; g1 = x;
  } else if (hh < 2) {
    r1 = x; g1 = c;
  } else if (hh < 3) {
    g1 = c; b1 = x;
  } else if (hh < 4) {
    g1 = x; b1 = c;
  } else if (hh < 5) {
    r1 = x; b1 = c;
  } else {
    r1 = c; b1 = x;
  }
  const m = l - c / 2;
  return {
    r: clampChannel((r1 + m) * 255),
    g: clampChannel((g1 + m) * 255),
    b: clampChannel((b1 + m) * 255)
  };
}

export function parseSafeCssColor(raw: string | null | undefined): ParsedRgb | null {
  if (!raw) return null;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed || trimmed === "transparent" || trimmed === "none" || trimmed === "inherit" || trimmed === "initial" || trimmed === "unset" || trimmed === "currentcolor") {
    return null;
  }
  if (trimmed.includes("url(") || trimmed.includes("var(") || trimmed.includes("expression(")) {
    return null;
  }

  // #RGB / #RGBA / #RRGGBB / #RRGGBBAA
  const hexMatch = /^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(trimmed);
  if (hexMatch) {
    const hex = hexMatch[1];
    let r = 0;
    let g = 0;
    let b = 0;
    let a = 1;
    if (hex.length === 3 || hex.length === 4) {
      r = parseInt(hex[0] + hex[0], 16);
      g = parseInt(hex[1] + hex[1], 16);
      b = parseInt(hex[2] + hex[2], 16);
      if (hex.length === 4) a = parseInt(hex[3] + hex[3], 16) / 255;
    } else {
      r = parseInt(hex.slice(0, 2), 16);
      g = parseInt(hex.slice(2, 4), 16);
      b = parseInt(hex.slice(4, 6), 16);
      if (hex.length === 8) a = parseInt(hex.slice(6, 8), 16) / 255;
    }
    if (a <= 0.01) return null;
    return { r, g, b, a, canonical: `#${hex}` };
  }

  // rgb(...) / rgba(...)
  const rgbMatch = /^rgba?\(\s*([0-9.]+%?)\s*[,\s]\s*([0-9.]+%?)\s*[,\s]\s*([0-9.]+%?)(?:\s*[,/]\s*([0-9.]+%?))?\s*\)$/i.exec(trimmed);
  if (rgbMatch) {
    const parseCh = (token: string) =>
      token.endsWith("%") ? clampChannel((parseFloat(token) / 100) * 255) : clampChannel(parseFloat(token));
    const r = parseCh(rgbMatch[1]);
    const g = parseCh(rgbMatch[2]);
    const b = parseCh(rgbMatch[3]);
    let a = 1;
    if (rgbMatch[4] !== undefined) {
      a = rgbMatch[4].endsWith("%") ? parseFloat(rgbMatch[4]) / 100 : parseFloat(rgbMatch[4]);
      if (!Number.isFinite(a)) a = 1;
      a = Math.max(0, Math.min(1, a));
    }
    if (a <= 0.01) return null;
    const canonical =
      a < 0.999 ? `rgba(${r}, ${g}, ${b}, ${Number(a.toFixed(3))})` : `rgb(${r}, ${g}, ${b})`;
    return { r, g, b, a, canonical };
  }

  // hsl(...) / hsla(...)
  const hslMatch = /^hsla?\(\s*(-?[0-9.]+)(?:deg)?\s*[,\s]\s*([0-9.]+)%\s*[,\s]\s*([0-9.]+)%(?:\s*[,/]\s*([0-9.]+%?))?\s*\)$/i.exec(trimmed);
  if (hslMatch) {
    const h = parseFloat(hslMatch[1]);
    const s = parseFloat(hslMatch[2]);
    const l = parseFloat(hslMatch[3]);
    let a = 1;
    if (hslMatch[4] !== undefined) {
      a = hslMatch[4].endsWith("%") ? parseFloat(hslMatch[4]) / 100 : parseFloat(hslMatch[4]);
      if (!Number.isFinite(a)) a = 1;
      a = Math.max(0, Math.min(1, a));
    }
    if (a <= 0.01) return null;
    const { r, g, b } = hslToRgb(h, s, l);
    const canonical =
      a < 0.999 ? `rgba(${r}, ${g}, ${b}, ${Number(a.toFixed(3))})` : `rgb(${r}, ${g}, ${b})`;
    return { r, g, b, a, canonical };
  }

  if (NAMED_CSS_COLORS.has(trimmed)) {
    const approxLumMap: Record<string, [number, number, number]> = {
      black: [0, 0, 0],
      white: [255, 255, 255],
      red: [255, 0, 0],
      green: [0, 128, 0],
      blue: [0, 0, 255],
      navy: [0, 0, 128],
      gray: [128, 128, 128],
      grey: [128, 128, 128],
      silver: [192, 192, 192],
      yellow: [255, 255, 0],
      cyan: [0, 255, 255],
      aqua: [0, 255, 255],
      magenta: [255, 0, 255]
    };
    const [r, g, b] = approxLumMap[trimmed] || [120, 130, 145];
    return { r, g, b, a: 1, canonical: trimmed };
  }

  return null;
}

function relativeLuminance(rgb: { r: number; g: number; b: number }): number {
  return (0.2126 * rgb.r + 0.7152 * rgb.g + 0.0722 * rgb.b) / 255;
}

function isNeutralBlackOrWhite(rgb: ParsedRgb): boolean {
  const spread = Math.max(rgb.r, rgb.g, rgb.b) - Math.min(rgb.r, rgb.g, rgb.b);
  if (spread > 24) return false;
  return rgb.r < 62 || rgb.r > 205;
}

function isMonospaceFont(fontFamily: string | null | undefined): boolean {
  if (!fontFamily) return false;
  return /mono|consolas|courier|fira|jetbrains|menlo|monaco|cascadia|source\s*code|hack|inconsolata|dejavu|ubuntu\s*mono|roboto\s*mono|sf\s*mono|andale/i.test(
    fontFamily
  );
}

function isSafeExternalHref(raw: string | null | undefined): string | undefined {
  if (!raw) return undefined;
  try {
    const u = new URL(raw.trim());
    if (u.protocol === "https:" || u.protocol === "http:") {
      return u.toString();
    }
  } catch {
    // Reject relative/invalid/javascript URLs
  }
  return undefined;
}

function parseStyleDeclarations(styleAttr: string | null): Map<string, string> {
  const map = new Map<string, string>();
  if (!styleAttr) return map;
  const parts = styleAttr.split(";");
  for (const part of parts) {
    const colonIdx = part.indexOf(":");
    if (colonIdx === -1) continue;
    const key = part.slice(0, colonIdx).trim().toLowerCase();
    const val = part.slice(colonIdx + 1).trim();
    if (key && val) {
      map.set(key, val);
    }
  }
  return map;
}

function findNearestAncestorBgColor(el: Element | null): ParsedRgb | null {
  let cur: Element | null = el?.parentElement || null;
  while (cur && cur.tagName.toLowerCase() !== "body" && cur.tagName.toLowerCase() !== "html") {
    const styles = parseStyleDeclarations(cur.getAttribute("style"));
    const bgRaw = styles.get("background-color") || styles.get("background");
    if (bgRaw) {
      // Extract simple color token from background shorthand if needed
      const token = bgRaw.split(/\s+(?![^(]*\))/)[0];
      const parsed = parseSafeCssColor(token);
      if (parsed) return parsed;
    }
    cur = cur.parentElement;
  }
  return null;
}

function extractBackgroundColorFromStyles(styles: Map<string, string>): ParsedRgb | null {
  const bgColorRaw = styles.get("background-color");
  if (bgColorRaw) {
    const parsed = parseSafeCssColor(bgColorRaw);
    if (parsed) return parsed;
  }
  const bgRaw = styles.get("background");
  if (bgRaw) {
    const firstToken = bgRaw.split(/\s+(?![^(]*\))/)[0];
    const parsed = parseSafeCssColor(firstToken);
    if (parsed) return parsed;
  }
  return null;
}

function shouldSkipDomElement(el: Element): boolean {
  const tag = el.tagName.toLowerCase();
  if (BLOCKED_TAGS.has(tag)) return true;
  if (el.getAttribute("aria-hidden") === "true") return true;
  const styles = parseStyleDeclarations(el.getAttribute("style"));
  const display = (styles.get("display") || "").toLowerCase();
  const visibility = (styles.get("visibility") || "").toLowerCase();
  const userSelect = (styles.get("user-select") || styles.get("-webkit-user-select") || "").toLowerCase();
  if (display === "none" || visibility === "hidden" || userSelect === "none") {
    return true;
  }
  return false;
}

function collectTokenLuminances(nodes: SafeRichNode[], out: number[]): void {
  for (const node of nodes) {
    if (node.kind !== "el") continue;
    if (node.style?.color) {
      const parsed = parseSafeCssColor(node.style.color);
      if (parsed) {
        out.push(relativeLuminance(parsed));
      }
    }
    if (node.children.length > 0) {
      collectTokenLuminances(node.children, out);
    }
  }
}

function hasAnyVisibleText(nodes: SafeRichNode[]): boolean {
  for (const n of nodes) {
    if (n.kind === "text") {
      if (n.text.replace(/\s+/g, "").length > 0) return true;
    } else {
      if (n.tag === "br" || hasAnyVisibleText(n.children)) return true;
    }
  }
  return false;
}

function walkAndSanitizeDomNode(
  domNode: Node,
  ctx: {
    inCode: boolean;
    inPre: boolean;
    hasActiveBg: boolean;
    rootWrapperBgApplied?: boolean;
  },
  stats: {
    hasCodeTagsOrStyles: boolean;
    distinctNonNeutralColors: Set<string>;
    distinctAllColors: Set<string>;
  }
): SafeRichNode[] {
  if (domNode.nodeType === Node.TEXT_NODE) {
    const rawText = domNode.textContent || "";
    if (!rawText) return [];
    const normalized = rawText.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    if (!ctx.inPre && !ctx.inCode) {
      // Collapse pure formatting indentation newlines between block elements
      if (/^[\n\t ]+$/.test(normalized) && normalized.includes("\n")) {
        const parentTag = domNode.parentElement?.tagName.toLowerCase() || "";
        if (parentTag === "body" || BLOCK_LEVEL_TAGS.has(parentTag)) {
          return [];
        }
      }
    }
    return [{
      kind: "text",
      text: ctx.inCode || ctx.inPre ? normalized.replace(/\u00A0/g, " ") : normalized
    }];
  }

  if (domNode.nodeType !== Node.ELEMENT_NODE) {
    return [];
  }

  const el = domNode as Element;
  if (shouldSkipDomElement(el)) return [];

  const rawTag = el.tagName.toLowerCase();
  if (rawTag === "br") {
    return [{ kind: "el", tag: "br", children: [] }];
  }

  const styles = parseStyleDeclarations(el.getAttribute("style"));
  const fontAttrColor = rawTag === "font" ? el.getAttribute("color") : null;
  const fontFamily = styles.get("font-family") || "";
  const whiteSpaceRaw = (styles.get("white-space") || "").toLowerCase();
  const isMono = isMonospaceFont(fontFamily) || rawTag === "font" && el.getAttribute("face")?.toLowerCase().includes("mono");
  const isPre = rawTag === "pre" || whiteSpaceRaw === "pre" || whiteSpaceRaw === "pre-wrap" || whiteSpaceRaw === "break-spaces";
  const isCodeEl = CODE_TAG_NAMES.has(rawTag) || isMono || isPre;

  if (isCodeEl) {
    stats.hasCodeTagsOrStyles = true;
  }

  const nextInCode = ctx.inCode || isCodeEl;
  const nextInPre = ctx.inPre || isPre;

  const parsedBg = extractBackgroundColorFromStyles(styles);
  const ancestorBg = !ctx.hasActiveBg && !parsedBg && isCodeEl ? findNearestAncestorBgColor(el) : null;
  const effectiveBg = parsedBg || ancestorBg;
  const nextHasActiveBg = ctx.hasActiveBg || Boolean(effectiveBg);

  let parsedColor = parseSafeCssColor(styles.get("color") || fontAttrColor);
  if (parsedColor) {
    stats.distinctAllColors.add(parsedColor.canonical);
    if (!isNeutralBlackOrWhite(parsedColor)) {
      stats.distinctNonNeutralColors.add(parsedColor.canonical);
    }
  }
  if (effectiveBg) {
    stats.distinctAllColors.add(`bg:${effectiveBg.canonical}`);
    if (!isNeutralBlackOrWhite(effectiveBg)) {
      stats.distinctNonNeutralColors.add(`bg:${effectiveBg.canonical}`);
    }
  }

  const childNodes: SafeRichNode[] = [];
  for (let i = 0; i < el.childNodes.length; i += 1) {
    const sanitizedChildren = walkAndSanitizeDomNode(
      el.childNodes[i],
      {
        inCode: nextInCode,
        inPre: nextInPre,
        hasActiveBg: nextHasActiveBg
      },
      stats
    );
    childNodes.push(...sanitizedChildren);
  }

  if (childNodes.length === 0 && rawTag !== "br") {
    return [];
  }

  // Unwrap unknown/container tags (keep children)
  if (!ALLOWED_TAGS.has(rawTag)) {
    return childNodes;
  }

  // Normalize <font> -> <span>, <tt>/<kbd>/<samp> -> <code>, <b> -> <strong>, <i> -> <em>
  let tag = rawTag;
  if (tag === "font") tag = "span";
  if (tag === "tt" || tag === "kbd" || tag === "samp") tag = "code";
  if (tag === "b") tag = "strong";
  if (tag === "i") tag = "em";

  const outStyle: RichInlineStyle = {};
  if (effectiveBg) {
    outStyle.backgroundColor = effectiveBg.canonical;
  }

  if (parsedColor) {
    // Keep EVERY color inside code blocks/inline code/colored backgrounds;
    // for unboxed regular prose, drop plain default black/white so Light/Dark theme text adapts naturally.
    if (nextInCode || nextHasActiveBg || !isNeutralBlackOrWhite(parsedColor)) {
      outStyle.color = parsedColor.canonical;
    }
  }

  const fw = (styles.get("font-weight") || "").toLowerCase();
  if (fw === "bold" || fw === "bolder" || fw === "700" || fw === "800" || fw === "900") {
    outStyle.fontWeight = "bold";
  } else if (fw === "600") {
    outStyle.fontWeight = "600";
  }

  const fs = (styles.get("font-style") || "").toLowerCase();
  if (fs === "italic") {
    outStyle.fontStyle = "italic";
  }

  const td = (styles.get("text-decoration") || styles.get("text-decoration-line") || "").toLowerCase();
  if (td.includes("underline")) {
    outStyle.textDecoration = "underline";
  } else if (td.includes("line-through")) {
    outStyle.textDecoration = "line-through";
  }

  if (isMono || CODE_TAG_NAMES.has(tag)) {
    outStyle.fontFamily = "monospace";
  }

  const isMultiLineCodeContainer =
    tag === "pre" ||
    (isPre && (tag === "div" || tag === "code") && !ctx.inPre);

  if (isMultiLineCodeContainer) {
    outStyle.whiteSpace = "pre";
    outStyle.fontFamily = "monospace";

    // Ensure contrast when copied code had colored tokens without a container background
    if (!nextHasActiveBg) {
      const lums: number[] = [];
      if (outStyle.color) {
        const c = parseSafeCssColor(outStyle.color);
        if (c) lums.push(relativeLuminance(c));
      }
      collectTokenLuminances(childNodes, lums);
      if (lums.length > 0) {
        const avgLum = lums.reduce((a, b) => a + b, 0) / lums.length;
        if (avgLum > 0.54) {
          outStyle.backgroundColor = "#0f172a";
          if (!outStyle.color) outStyle.color = "#e2e8f0";
        } else if (avgLum < 0.36) {
          outStyle.backgroundColor = "#f8fafc";
          if (!outStyle.color) outStyle.color = "#0f172a";
        }
      }
    }
  }

  const href = tag === "a" ? isSafeExternalHref(el.getAttribute("href")) : undefined;
  const hasStyle = Object.keys(outStyle).length > 0;

  // Merge redundant nested spans that have no style
  if (tag === "span" && !hasStyle) {
    return childNodes;
  }

  const isInlineCode = tag === "code" && !isMultiLineCodeContainer;

  return [
    {
      kind: "el",
      tag,
      style: hasStyle ? outStyle : undefined,
      href,
      isCodeBlock: isMultiLineCodeContainer || undefined,
      isInlineCode: isInlineCode || undefined,
      children: childNodes
    }
  ];
}

function escapeHtmlText(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function escapeHtmlAttr(str: string): string {
  return escapeHtmlText(str).replace(/"/g, "&quot;");
}

function serializeStyleAttr(style?: RichInlineStyle): string {
  if (!style) return "";
  const decls: string[] = [];
  if (style.color) decls.push(`color:${style.color}`);
  if (style.backgroundColor) decls.push(`background-color:${style.backgroundColor}`);
  if (style.fontWeight) decls.push(`font-weight:${style.fontWeight}`);
  if (style.fontStyle) decls.push(`font-style:${style.fontStyle}`);
  if (style.textDecoration) decls.push(`text-decoration:${style.textDecoration}`);
  if (style.fontFamily) decls.push(`font-family:${style.fontFamily}`);
  if (style.whiteSpace) decls.push(`white-space:${style.whiteSpace}`);
  return decls.join(";");
}

function serializeRichNodesToHtml(nodes: SafeRichNode[]): string {
  return nodes
    .map((node) => {
      if (node.kind === "text") {
        return escapeHtmlText(node.text);
      }
      if (node.tag === "br") {
        return "<br />";
      }
      const attrs: string[] = [];
      const styleStr = serializeStyleAttr(node.style);
      if (styleStr) attrs.push(`style="${escapeHtmlAttr(styleStr)}"`);
      if (node.href) attrs.push(`href="${escapeHtmlAttr(node.href)}"`);
      if (node.isCodeBlock) attrs.push(`data-code-block="1"`);
      if (node.isInlineCode) attrs.push(`data-inline-code="1"`);
      const attrSuffix = attrs.length > 0 ? ` ${attrs.join(" ")}` : "";
      return `<${node.tag}${attrSuffix}>${serializeRichNodesToHtml(node.children)}</${node.tag}>`;
    })
    .join("");
}

function extractPlainTextFromNodes(nodes: SafeRichNode[]): string {
  let out = "";
  for (let i = 0; i < nodes.length; i += 1) {
    const node = nodes[i];
    if (node.kind === "text") {
      out += node.text;
    } else if (node.tag === "br") {
      out += "\n";
    } else {
      const inner = extractPlainTextFromNodes(node.children);
      out += inner;
      if (BLOCK_LEVEL_TAGS.has(node.tag) && i < nodes.length - 1 && !out.endsWith("\n")) {
        out += "\n";
      }
    }
  }
  return out;
}

/**
 * Inspects clipboard paste data synchronously and extracts a strictly sanitized
 * rich segment ONLY when the pasted HTML actually contains code blocks/formatting
 * or explicit syntax/highlight colors.
 */
export function extractRichPasteFromClipboard(
  e: ClipboardEvent | React.ClipboardEvent
): { plainText: string; segment: RichPasteSegment | null } | null {
  const clipboard = e.clipboardData;
  if (!clipboard || typeof DOMParser === "undefined") return null;

  const rawPlain = clipboard.getData("text/plain") || "";
  const rawHtml = clipboard.getData("text/html") || "";
  const normalizedPlain = rawPlain.replace(/\r\n/g, "\n").replace(/\r/g, "\n");

  if (!rawHtml || !rawHtml.trim()) {
    return normalizedPlain ? { plainText: normalizedPlain, segment: null } : null;
  }

  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(rawHtml, "text/html");
    const stats = {
      hasCodeTagsOrStyles: false,
      distinctNonNeutralColors: new Set<string>(),
      distinctAllColors: new Set<string>()
    };

    const sanitizedNodes: SafeRichNode[] = [];
    for (let i = 0; i < doc.body.childNodes.length; i += 1) {
      sanitizedNodes.push(
        ...walkAndSanitizeDomNode(
          doc.body.childNodes[i],
          { inCode: false, inPre: false, hasActiveBg: false },
          stats
        )
      );
    }

    if (!hasAnyVisibleText(sanitizedNodes)) {
      return normalizedPlain ? { plainText: normalizedPlain, segment: null } : null;
    }

    // Preserve rich formatting if HTML contains code constructs OR syntax/highlight colors
    const hasMeaningfulRichStyling =
      stats.hasCodeTagsOrStyles ||
      stats.distinctNonNeutralColors.size > 0 ||
      stats.distinctAllColors.size >= 2;

    if (!hasMeaningfulRichStyling) {
      return normalizedPlain ? { plainText: normalizedPlain, segment: null } : null;
    }

    // If pasted HTML had colored tokens in a single-line or multi-line snippet without an outer <pre>/<div> container,
    // and we know it's code or multi-colored tokens, ensure whitespace/contrast stay crisp.
    const serialized = serializeRichNodesToHtml(sanitizedNodes);
    const derivedPlain = extractPlainTextFromNodes(sanitizedNodes).trim();
    const plainMatch = normalizedPlain.trim().length > 0 ? normalizedPlain : derivedPlain;

    if (!plainMatch.trim() || !serialized) {
      return normalizedPlain ? { plainText: normalizedPlain, segment: null } : null;
    }

    return {
      plainText: plainMatch,
      segment: {
        plainMatch,
        sanitizedInnerHtml: serialized
      }
    };
  } catch {
    return normalizedPlain ? { plainText: normalizedPlain, segment: null } : null;
  }
}

export function parseRichSegmentsFromHtml(
  richHtml: string | undefined
): Array<{ plainMatch: string; nodes: SafeRichNode[]; hasCodeBlock: boolean }> {
  if (!richHtml || !richHtml.trim() || typeof DOMParser === "undefined") return [];
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(richHtml, "text/html");
    const segmentEls = Array.from(doc.body.querySelectorAll("[data-rich-segment]"));
    const stats = {
      hasCodeTagsOrStyles: false,
      distinctNonNeutralColors: new Set<string>(),
      distinctAllColors: new Set<string>()
    };

    const parseChildrenSafely = (container: Element): SafeRichNode[] => {
      const out: SafeRichNode[] = [];
      for (let i = 0; i < container.childNodes.length; i += 1) {
        out.push(
          ...walkAndSanitizeDomNode(
            container.childNodes[i],
            { inCode: false, inPre: false, hasActiveBg: false },
            stats
          )
        );
      }
      return out;
    };

    const nodeHasCodeBlock = (nodes: SafeRichNode[]): boolean =>
      nodes.some(
        (n) =>
          n.kind === "el" &&
          (Boolean(n.isCodeBlock) || n.tag === "pre" || n.style?.whiteSpace === "pre" || nodeHasCodeBlock(n.children))
      );

    if (segmentEls.length > 0) {
      return segmentEls
        .map((el) => {
          const encodedMatch = el.getAttribute("data-match") || "";
          let plainMatch = "";
          try {
            plainMatch = decodeURIComponent(encodedMatch);
          } catch {
            plainMatch = encodedMatch;
          }
          const nodes = parseChildrenSafely(el);
          return {
            plainMatch,
            nodes,
            hasCodeBlock: nodeHasCodeBlock(nodes)
          };
        })
        .filter((seg) => seg.nodes.length > 0);
    }

    const fallbackNodes = parseChildrenSafely(doc.body);
    if (fallbackNodes.length === 0) return [];
    return [
      {
        plainMatch: extractPlainTextFromNodes(fallbackNodes),
        nodes: fallbackNodes,
        hasCodeBlock: nodeHasCodeBlock(fallbackNodes)
      }
    ];
  } catch {
    return [];
  }
}

function serializeSegments(segments: RichPasteSegment[]): string | undefined {
  if (segments.length === 0) return undefined;
  const wrapped = segments.map(
    (seg) =>
      `<div data-rich-segment="1" data-match="${escapeHtmlAttr(encodeURIComponent(seg.plainMatch))}">${seg.sanitizedInnerHtml}</div>`
  );
  let combined = wrapped.join("");
  // Keep payload comfortably inside Firestore StudyNoteRecord limits
  if (combined.length > MAX_RICH_HTML_BYTES) {
    const trimmed = [...segments];
    while (trimmed.length > 1 && combined.length > MAX_RICH_HTML_BYTES) {
      trimmed.shift();
      combined = trimmed
        .map(
          (seg) =>
            `<div data-rich-segment="1" data-match="${escapeHtmlAttr(encodeURIComponent(seg.plainMatch))}">${seg.sanitizedInnerHtml}</div>`
        )
        .join("");
    }
    if (combined.length > MAX_RICH_HTML_BYTES) {
      return undefined;
    }
  }
  return combined;
}

export function extractSerializedSegments(richHtml: string | undefined): RichPasteSegment[] {
  if (!richHtml || !richHtml.trim() || typeof DOMParser === "undefined") return [];
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(richHtml, "text/html");
    const segmentEls = Array.from(doc.body.querySelectorAll("[data-rich-segment]"));
    const stats = {
      hasCodeTagsOrStyles: false,
      distinctNonNeutralColors: new Set<string>(),
      distinctAllColors: new Set<string>()
    };

    return segmentEls
      .map((el) => {
        const encoded = el.getAttribute("data-match") || "";
        let plainMatch = "";
        try {
          plainMatch = decodeURIComponent(encoded);
        } catch {
          plainMatch = encoded;
        }
        const safeNodes: SafeRichNode[] = [];
        for (let i = 0; i < el.childNodes.length; i += 1) {
          safeNodes.push(
            ...walkAndSanitizeDomNode(
              el.childNodes[i],
              { inCode: false, inPre: false, hasActiveBg: false },
              stats
            )
          );
        }
        return {
          plainMatch,
          sanitizedInnerHtml: serializeRichNodesToHtml(safeNodes)
        };
      })
      .filter((s) => s.plainMatch.length > 0 && s.sanitizedInnerHtml.length > 0);
  } catch {
    return [];
  }
}

export function pruneRichSegmentsHtml(
  richHtml: string | undefined,
  currentPlainText: string
): string | undefined {
  if (!richHtml || !currentPlainText || !currentPlainText.trim()) return undefined;
  const normalizedCurrent = currentPlainText.replace(/\r\n/g, "\n");
  const segments = extractSerializedSegments(richHtml);
  if (segments.length === 0) return undefined;

  const kept = segments.filter((seg) => {
    if (normalizedCurrent.includes(seg.plainMatch)) return true;
    const trimmedMatch = seg.plainMatch.trim();
    if (trimmedMatch && normalizedCurrent.includes(trimmedMatch)) return true;
    // Keep if at least one substantive line from the pasted snippet remains intact
    const nonEmptyLines = seg.plainMatch
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l.length >= 3);
    if (nonEmptyLines.length === 0) return false;
    return nonEmptyLines.some((line) => normalizedCurrent.includes(line));
  });

  return serializeSegments(kept);
}

export function mergeRichSegmentsHtml(
  existingRichHtml: string | undefined,
  newSegment: RichPasteSegment,
  nextPlainText: string
): string | undefined {
  const existing = extractSerializedSegments(existingRichHtml);
  const combined = [...existing, newSegment];
  const pruned = serializeSegments(combined);
  return pruneRichSegmentsHtml(pruned, nextPlainText) || serializeSegments([newSegment]);
}

export function hasRichSegments(richHtml: string | undefined): boolean {
  return parseRichSegmentsFromHtml(richHtml).length > 0;
}

/**
 * Splits a rendered text string into plain-text runs and matched rich-styled AST segments
 * so typed notes surrounding pasted code blocks stay cleanly formatted while pasted
 * code/text keeps its exact pasted colors.
 */
export function buildRichSegmentsRenderPlan(
  text: string,
  richHtml: string | undefined
): RichRenderPlanItem[] {
  const normalizedText = (text || "").replace(/\r\n/g, "\n");
  const segments = parseRichSegmentsFromHtml(richHtml);
  if (segments.length === 0) {
    return normalizedText ? [{ kind: "plain", text: normalizedText }] : [];
  }

  // If the entire note is essentially one rich segment (or plainMatch wasn't needed)
  if (
    segments.length === 1 &&
    (!segments[0].plainMatch.trim() || normalizedText.trim() === segments[0].plainMatch.trim())
  ) {
    return [
      {
        kind: "rich",
        nodes: segments[0].nodes,
        isCodeBlock: segments[0].hasCodeBlock,
        fallbackText: normalizedText
      }
    ];
  }

  const claimedRanges: Array<{
    start: number;
    end: number;
    nodes: SafeRichNode[];
    hasCodeBlock: boolean;
  }> = [];

  const overlapsClaimed = (start: number, end: number) =>
    claimedRanges.some((r) => start < r.end && end > r.start);

  const findNextUnclaimed = (needle: string): number => {
    if (!needle) return -1;
    let from = 0;
    while (from <= normalizedText.length - needle.length) {
      const idx = normalizedText.indexOf(needle, from);
      if (idx === -1) return -1;
      const end = idx + needle.length;
      if (!overlapsClaimed(idx, end)) return idx;
      from = idx + 1;
    }
    return -1;
  };

  for (const seg of segments) {
    const rawNeedle = seg.plainMatch;
    const trimmedNeedle = rawNeedle.trim();
    let idx = findNextUnclaimed(rawNeedle);
    let matchedLen = rawNeedle.length;

    if (idx === -1 && trimmedNeedle) {
      idx = findNextUnclaimed(trimmedNeedle);
      matchedLen = trimmedNeedle.length;
    }

    if (idx !== -1) {
      claimedRanges.push({
        start: idx,
        end: idx + matchedLen,
        nodes: seg.nodes,
        hasCodeBlock: seg.hasCodeBlock
      });
    }
  }

  claimedRanges.sort((a, b) => a.start - b.start);

  const plan: RichRenderPlanItem[] = [];
  let cursor = 0;
  for (const range of claimedRanges) {
    if (range.start > cursor) {
      plan.push({ kind: "plain", text: normalizedText.slice(cursor, range.start) });
    }
    plan.push({
      kind: "rich",
      nodes: range.nodes,
      isCodeBlock: range.hasCodeBlock,
      fallbackText: normalizedText.slice(range.start, range.end)
    });
    cursor = range.end;
  }

  if (cursor < normalizedText.length) {
    plan.push({ kind: "plain", text: normalizedText.slice(cursor) });
  }

  // If no substring matched directly (e.g. user slightly edited inside a pasted code block),
  // still preserve the rich colored code block if substantive lines match!
  const matchedAnyRich = plan.some((item) => item.kind === "rich");
  if (!matchedAnyRich && segments.length > 0) {
    const anyLineOverlap = segments.some((seg) =>
      seg.plainMatch
        .split("\n")
        .map((l) => l.trim())
        .filter((l) => l.length >= 3)
        .some((l) => normalizedText.includes(l))
    );
    if (anyLineOverlap) {
      return segments.map((seg) => ({
        kind: "rich" as const,
        nodes: seg.nodes,
        isCodeBlock: seg.hasCodeBlock,
        fallbackText: seg.plainMatch
      }));
    }
  }

  return plan;
}

function toReactInlineStyle(style?: RichInlineStyle): React.CSSProperties | undefined {
  if (!style) return undefined;
  const out: React.CSSProperties = {};
  if (style.color) out.color = style.color;
  if (style.backgroundColor) out.backgroundColor = style.backgroundColor;
  if (style.fontWeight) out.fontWeight = style.fontWeight;
  if (style.fontStyle) out.fontStyle = style.fontStyle;
  if (style.textDecoration) out.textDecoration = style.textDecoration;
  if (style.fontFamily === "monospace") {
    out.fontFamily = 'var(--font-mono, "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace)';
  }
  if (style.whiteSpace) out.whiteSpace = style.whiteSpace;
  return out;
}

function renderSafeRichNode(node: SafeRichNode, key: React.Key): React.ReactNode {
  if (node.kind === "text") {
    return node.text;
  }

  const tag = ALLOWED_TAGS.has(node.tag) ? node.tag : "span";
  if (tag === "br") {
    return React.createElement("br", { key });
  }

  const reactStyle = toReactInlineStyle(node.style);
  const renderedChildren = node.children.map((child, idx) => renderSafeRichNode(child, idx));

  // Ensure empty VS Code line divs (e.g. <div><br/></div> or empty line) preserve line height
  if (tag === "div" && renderedChildren.length === 1 && node.children[0].kind === "el" && node.children[0].tag === "br") {
    return React.createElement("div", { key, style: reactStyle, className: "min-h-[1.35em]" }, renderedChildren);
  }

  if (tag === "a" && node.href) {
    return React.createElement(
      "a",
      {
        key,
        href: node.href,
        target: "_blank",
        rel: "noopener noreferrer",
        style: reactStyle,
        className: "underline underline-offset-2 hover:opacity-80"
      },
      renderedChildren
    );
  }

  let extraClassName: string | undefined;
  let mergedStyle: React.CSSProperties | undefined = reactStyle;

  if (node.isCodeBlock) {
    extraClassName =
      "rounded-lg border border-slate-300/60 dark:border-slate-700/60 px-3 py-2.5 overflow-x-auto text-xs leading-relaxed my-1 custom-scrollbar";
    mergedStyle = {
      fontFamily: 'var(--font-mono, "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace)',
      whiteSpace: "pre",
      ...reactStyle
    };
  } else if (node.isInlineCode) {
    extraClassName = "px-1 py-0.5 rounded text-[11px] font-mono";
    if (!mergedStyle?.backgroundColor) {
      mergedStyle = {
        ...mergedStyle,
        backgroundColor: "rgba(148, 163, 184, 0.16)"
      };
    }
  } else if (tag === "ul") {
    extraClassName = "list-disc pl-5 space-y-0.5 my-1";
  } else if (tag === "ol") {
    extraClassName = "list-decimal pl-5 space-y-0.5 my-1";
  } else if (tag === "blockquote") {
    extraClassName = "border-l-2 border-violet-500/60 pl-3 italic opacity-90 my-1";
  } else if (tag === "h1" || tag === "h2" || tag === "h3" || tag === "h4" || tag === "h5" || tag === "h6") {
    extraClassName = "font-bold mt-1.5 mb-0.5";
  } else if (tag === "table") {
    extraClassName = "w-full border-collapse text-xs my-1.5";
  } else if (tag === "th" || tag === "td") {
    extraClassName = "border border-slate-300/60 dark:border-slate-700/60 px-2 py-1 text-left";
  }

  return React.createElement(
    tag,
    {
      key,
      style: mergedStyle,
      className: extraClassName
    },
    renderedChildren
  );
}

export const RichCodeNodesView: React.FC<{
  nodes: SafeRichNode[];
  isCodeBlock?: boolean;
  className?: string;
}> = ({ nodes, isCodeBlock = false, className = "" }) => {
  // Check if outer container already supplies a code block wrapper
  const alreadyWrapped =
    nodes.length === 1 &&
    nodes[0].kind === "el" &&
    (Boolean(nodes[0].isCodeBlock) || nodes[0].tag === "pre" || nodes[0].style?.whiteSpace === "pre");

  if (!alreadyWrapped && isCodeBlock) {
    return React.createElement(
      "div",
      {
        className: `rounded-lg border border-slate-300/60 dark:border-slate-700/60 px-3 py-2.5 overflow-x-auto text-xs font-mono whitespace-pre leading-relaxed custom-scrollbar ${className}`
      },
      nodes.map((node, idx) => renderSafeRichNode(node, idx))
    );
  }

  return React.createElement(
    "div",
    {
      className: `text-xs leading-relaxed ${className}`
    },
    nodes.map((node, idx) => renderSafeRichNode(node, idx))
  );
};
