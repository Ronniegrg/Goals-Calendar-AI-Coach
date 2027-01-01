import type { StudyArtifactNote } from "../types";

export type NoteTypePickerValue =
  | StudyArtifactNote["category"]
  | "video_upload"
  | "reading_url";

export interface NoteTypePickerOption {
  id: NoteTypePickerValue;
  label: string;
  description: string;
  keywords: string;
  group: "Quick Tabs" | "More Note Types" | "Sources & Media";
  /** Focus Timer quick tab number (1-7) bound to Alt+1 .. Alt+7 */
  quickKey?: "1" | "2" | "3" | "4" | "5" | "6" | "7";
}

export const QUICK_TAB_CATEGORIES: ReadonlyArray<{
  id: NoteTypePickerValue;
  label: string;
  key: "1" | "2" | "3" | "4" | "5" | "6" | "7";
}> = [
  { id: "quick_note", label: "Quick", key: "1" },
  { id: "concept", label: "Note", key: "2" },
  { id: "qa", label: "Q&A", key: "3" },
  { id: "definition", label: "Definition", key: "4" },
  { id: "abbreviation", label: "Abbrev.", key: "5" },
  { id: "multiple_choice", label: "Quiz Q", key: "6" },
  { id: "video_upload", label: "Import", key: "7" }
];

export const NOTE_TYPE_PICKER_OPTIONS: ReadonlyArray<NoteTypePickerOption> = [
  {
    id: "quick_note",
    label: "Quick Note (Single Field)",
    description: "Short note, port, tip, or reminder with auto-title",
    keywords: "quick short tip reminder fast note single field",
    group: "Quick Tabs",
    quickKey: "1"
  },
  {
    id: "concept",
    label: "Concept Breakdown",
    description: "Title + detailed explanation or study notes",
    keywords: "note concept breakdown general explanation guide",
    group: "Quick Tabs",
    quickKey: "2"
  },
  {
    id: "qa",
    label: "Question & Answer",
    description: "Prompt question paired with answer & optional notes",
    keywords: "qa question answer flashcard recall prompt",
    group: "Quick Tabs",
    quickKey: "3"
  },
  {
    id: "definition",
    label: "Definition",
    description: "Term paired with its concise definition",
    keywords: "definition term glossary vocab meaning",
    group: "Quick Tabs",
    quickKey: "4"
  },
  {
    id: "abbreviation",
    label: "Abbreviation / Acronym",
    description: "Short acronym paired with its full expansion",
    keywords: "abbreviation acronym short form expansion abbrev",
    group: "Quick Tabs",
    quickKey: "5"
  },
  {
    id: "multiple_choice",
    label: "Multiple Choice Question",
    description: "Single-answer quiz question with choices A–D",
    keywords: "mcq multiple choice quiz question exam test",
    group: "Quick Tabs",
    quickKey: "6"
  },
  {
    id: "video_upload",
    label: "Upload Video / Text",
    description: "Import a transcript, document, image, or video",
    keywords: "import upload video transcript file pdf image",
    group: "Quick Tabs",
    quickKey: "7"
  },
  {
    id: "fill_in_blank",
    label: "Fill in the Blank",
    description: "Cloze sentence using ___ (Alt+B to insert blank)",
    keywords: "fill blank cloze fib ___ missing word",
    group: "More Note Types"
  },
  {
    id: "multiple_select",
    label: "Multiple Select (Check All)",
    description: "Quiz question with two or more correct choices",
    keywords: "multiple select checkbox check all apply quiz",
    group: "More Note Types"
  },
  {
    id: "true_false",
    label: "True / False Question",
    description: "Statement graded as True or False",
    keywords: "true false tf boolean quiz statement",
    group: "More Note Types"
  },
  {
    id: "table",
    label: "Table",
    description: "Structured rows and columns (e.g. ports, OSI layers)",
    keywords: "table grid rows columns ports comparison chart",
    group: "More Note Types"
  },
  {
    id: "cheat_sheet",
    label: "Cheat Sheet / Reference",
    description: "Quick-scan summary of commands, rules, or facts",
    keywords: "cheat sheet reference commands facts guide",
    group: "More Note Types"
  },
  {
    id: "code_snippet",
    label: "Code Snippet / Command",
    description: "Syntax-colored code, CLI commands, or scripts",
    keywords: "code snippet command cli bash python sql terminal",
    group: "More Note Types"
  },
  {
    id: "summary",
    label: "Chapter Summary",
    description: "High-level recap of a chapter, module, or lecture",
    keywords: "summary recap chapter overview lecture",
    group: "More Note Types"
  },
  {
    id: "formula",
    label: "Formula / Algorithm",
    description: "Equations, complexity notes, or step-by-step logic",
    keywords: "formula algorithm equation math calculation steps",
    group: "More Note Types"
  },
  {
    id: "ai_organized",
    label: "AI Organizer (Clean Up Text)",
    description: "Reorganize messy pasted text into headings, bullets & key terms",
    keywords: "ai organizer clean up readable structure format headings summary",
    group: "More Note Types"
  },
  {
    id: "reading_passage",
    label: "Reading Passage",
    description: "Book or article text & page images for study queue",
    keywords: "reading passage book article pdf page text",
    group: "Sources & Media"
  },
  {
    id: "url",
    label: "Video / Resource URL",
    description: "Save a lecture video, doc, or external resource link",
    keywords: "url link video youtube resource bookmark",
    group: "Sources & Media"
  },
  {
    id: "reading_url",
    label: "Website Reading Link",
    description: "Regular article URL added to your reading reminders",
    keywords: "reading url website article link web",
    group: "Sources & Media"
  }
];

export type ShortcutGroupId = "notes" | "editor" | "navigation" | "timer" | "drills";

export interface KeyboardShortcutEntry {
  keys: string[];
  description: string;
  context?: string;
}

export interface KeyboardShortcutGroup {
  id: ShortcutGroupId;
  title: string;
  subtitle: string;
  items: KeyboardShortcutEntry[];
}

export const KEYBOARD_SHORTCUT_GROUPS: ReadonlyArray<KeyboardShortcutGroup> = [
  {
    id: "notes",
    title: "Notes & Type Switching",
    subtitle: "Focus Timer live notes & Study Hub Add Note form",
    items: [
      { keys: ["Alt", "1"], description: "Switch to Quick Note & focus text box", context: "Focus Timer & Study Hub" },
      { keys: ["Alt", "2"], description: "Switch to Concept Breakdown (Note)", context: "Focus Timer & Study Hub" },
      { keys: ["Alt", "3"], description: "Switch to Question & Answer (Q&A)", context: "Focus Timer & Study Hub" },
      { keys: ["Alt", "4"], description: "Switch to Definition", context: "Focus Timer & Study Hub" },
      { keys: ["Alt", "5"], description: "Switch to Abbreviation / Acronym", context: "Focus Timer & Study Hub" },
      { keys: ["Alt", "6"], description: "Switch to Multiple Choice Question (Quiz Q)", context: "Focus Timer & Study Hub" },
      { keys: ["Alt", "7"], description: "Switch to Import / Upload Video or Text", context: "Focus Timer & Study Hub" },
      { keys: ["Alt", "T"], description: "Open searchable Note Type Picker (all 18 types)", context: "Focus Timer & Study Hub" },
      { keys: ["Ctrl", "Enter"], description: "Save the current note (Cmd+Enter on Mac)", context: "Focus Timer & Study Hub" },
      { keys: ["Alt", "B"], description: "Insert blank (___) in Fill-in-the-Blank prompt", context: "Fill in the Blank" },
      { keys: ["Alt", "X"], description: "Clear the currently focused field only", context: "Focus Timer & Study Hub" },
      { keys: ["Alt", "C"], description: "Clear all fields in the current note form", context: "Focus Timer & Study Hub" },
      { keys: ["Tab"], description: "Move forward between note inputs (Shift+Tab goes back)", context: "Focus Timer & Study Hub" }
    ]
  },
  {
    id: "editor",
    title: "Text Formatting & Tables",
    subtitle: "Inside rich study note editors & table grids",
    items: [
      { keys: ["Ctrl", "B"], description: "Toggle bold formatting (Cmd+B on Mac)", context: "Note Editor" },
      { keys: ["Ctrl", "I"], description: "Toggle italic formatting (Cmd+I on Mac)", context: "Note Editor" },
      { keys: ["Ctrl", "U"], description: "Toggle underline formatting (Cmd+U on Mac)", context: "Note Editor" },
      { keys: ["Enter"], description: "Continue bullet or numbered list item", context: "Note Editor" },
      { keys: ["Tab"], description: "Indent list item (Shift+Tab outdents)", context: "Note Editor (inside list)" },
      { keys: ["Enter"], description: "Move to a new row from the last column", context: "Table Editor" },
      { keys: ["Alt", "X"], description: "Clear the editor text & formatting", context: "Note Editor" }
    ]
  },
  {
    id: "navigation",
    title: "Global Navigation",
    subtitle: "Works anywhere outside text inputs",
    items: [
      { keys: ["Ctrl", "K"], description: "Open Global Quick Search (Cmd+K on Mac; works inside inputs)", context: "Anywhere" },
      { keys: ["1", "–", "6"], description: "Switch main views: Calendar, Goals, AI Schedule, Dashboard, Coach, Settings", context: "Outside inputs" },
      { keys: ["T"], description: "Jump Calendar schedule to Today", context: "Outside inputs" },
      { keys: ["C"], description: "Toggle AI Routine Coach chat drawer", context: "Outside inputs" },
      { keys: ["H"], description: "Toggle HUD compact mode", context: "Outside inputs" },
      { keys: ["?"], description: "Open quick Keyboard Shortcuts modal", context: "Outside inputs" },
      { keys: ["Esc"], description: "Close the active modal, picker, or chat drawer", context: "Anywhere" }
    ]
  },
  {
    id: "timer",
    title: "Focus Timer",
    subtitle: "Hands-free controls while studying",
    items: [
      { keys: ["Space"], description: "Start or pause the active focus timer", context: "Outside inputs" },
      { keys: ["M"], description: "Toggle ambient soundscape (brown noise / off)", context: "Outside inputs" },
      { keys: ["Esc"], description: "Close History or nested popups", context: "Focus Timer modals" }
    ]
  },
  {
    id: "drills",
    title: "Flashcards & Lock It In Drills",
    subtitle: "Fast keyboard-only active recall review",
    items: [
      { keys: ["Space"], description: "Flip the active flashcard", context: "Study Hub Flashcards" },
      { keys: ["1", "–", "4"], description: "Rate flashcard: Again, Hard, Good, or Easy", context: "When card is flipped" },
      { keys: ["1", "–", "4"], description: "Pick multiple-choice answer option", context: "Lock It In drill" },
      { keys: ["Enter"], description: "Advance to next card after checking answer", context: "Lock It In drill" },
      { keys: ["Esc"], description: "Close the Lock It In recall modal", context: "Lock It In drill" }
    ]
  }
];

/**
 * Matches Alt+1..Alt+7 using e.code (so macOS Option+digit special chars work) with e.key fallback.
 */
export function matchAltQuickTabKey(
  e: KeyboardEvent | React.KeyboardEvent
): NoteTypePickerValue | null {
  if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return null;
  const codeMatch = /^Digit([1-7])$/.exec(e.code || "");
  const digit = codeMatch ? codeMatch[1] : /^[1-7]$/.test(e.key) ? e.key : null;
  if (!digit) return null;
  const tab = QUICK_TAB_CATEGORIES.find((item) => item.key === digit);
  return tab ? tab.id : null;
}

/**
 * Matches Alt+T using e.code (so macOS Option+T works) with e.key fallback.
 */
export function matchAltNoteTypePickerKey(
  e: KeyboardEvent | React.KeyboardEvent
): boolean {
  if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return false;
  return e.code === "KeyT" || e.key.toLowerCase() === "t";
}
