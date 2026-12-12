import React from "react";
import { Keyboard, X } from "lucide-react";

interface ShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function ShortcutsModal({ isOpen, onClose }: ShortcutsModalProps) {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-white dark:bg-[#111422] border border-slate-200 dark:border-white/10 rounded-2xl p-5 sm:p-6 shadow-2xl relative space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-white/10">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-indigo-500/20 text-indigo-400 flex items-center justify-center shrink-0">
              <Keyboard className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-extrabold text-sm sm:text-base text-slate-900 dark:text-white">Keyboard Shortcuts</h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Control your study schedule like a pro</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-white transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-2 text-xs">
          <div className="flex items-center justify-between p-2 rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-100 dark:border-white/5">
            <span className="font-medium text-slate-700 dark:text-slate-300">Quick Search Goals, Notes &amp; Code</span>
            <kbd className="px-2.5 py-1 bg-white dark:bg-black/50 border border-slate-300 dark:border-white/20 rounded-md font-mono font-bold text-slate-800 dark:text-slate-200 shadow-2xs tabular-nums">⌘K / Ctrl+K</kbd>
          </div>

          <div className="flex items-center justify-between p-2 rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-100 dark:border-white/5">
            <span className="font-medium text-slate-700 dark:text-slate-300">Start / Pause Study Timer</span>
            <kbd className="px-2.5 py-1 bg-white dark:bg-black/50 border border-slate-300 dark:border-white/20 rounded-md font-mono font-bold text-slate-800 dark:text-slate-200 shadow-2xs">Space</kbd>
          </div>

          <div className="flex items-center justify-between p-2 rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-100 dark:border-white/5">
            <span className="font-medium text-slate-700 dark:text-slate-300">Jump Schedule to Today</span>
            <kbd className="px-2.5 py-1 bg-white dark:bg-black/50 border border-slate-300 dark:border-white/20 rounded-md font-mono font-bold text-slate-800 dark:text-slate-200 shadow-2xs">T</kbd>
          </div>

          <div className="flex items-center justify-between p-2 rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-100 dark:border-white/5">
            <span className="font-medium text-slate-700 dark:text-slate-300">Open AI Routine Coach Chat</span>
            <kbd className="px-2.5 py-1 bg-white dark:bg-black/50 border border-slate-300 dark:border-white/20 rounded-md font-mono font-bold text-slate-800 dark:text-slate-200 shadow-2xs">C</kbd>
          </div>

          <div className="flex items-center justify-between p-2 rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-100 dark:border-white/5">
            <span className="font-medium text-slate-700 dark:text-slate-300">Toggle HUD Compact Mode</span>
            <kbd className="px-2.5 py-1 bg-white dark:bg-black/50 border border-slate-300 dark:border-white/20 rounded-md font-mono font-bold text-slate-800 dark:text-slate-200 shadow-2xs">H</kbd>
          </div>

          <div className="flex items-center justify-between p-2 rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-100 dark:border-white/5">
            <span className="font-medium text-slate-700 dark:text-slate-300">Switch Views / Tabs</span>
            <div className="flex items-center gap-1">
              <kbd className="px-2 py-0.5 bg-white dark:bg-black/50 border border-slate-300 dark:border-white/20 rounded font-mono font-bold text-slate-800 dark:text-slate-200 shadow-2xs">1</kbd>
              <span className="text-slate-400">–</span>
              <kbd className="px-2 py-0.5 bg-white dark:bg-black/50 border border-slate-300 dark:border-white/20 rounded font-mono font-bold text-slate-800 dark:text-slate-200 shadow-2xs">6</kbd>
            </div>
          </div>

          <div className="flex items-center justify-between p-2 rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-100 dark:border-white/5">
            <span className="font-medium text-slate-700 dark:text-slate-300">Open Shortcuts Cheatsheet</span>
            <kbd className="px-2.5 py-1 bg-white dark:bg-black/50 border border-slate-300 dark:border-white/20 rounded-md font-mono font-bold text-slate-800 dark:text-slate-200 shadow-2xs">?</kbd>
          </div>

          <div className="flex items-center justify-between p-2 rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-100 dark:border-white/5">
            <span className="font-medium text-slate-700 dark:text-slate-300">Close Open Modal</span>
            <kbd className="px-2.5 py-1 bg-white dark:bg-black/50 border border-slate-300 dark:border-white/20 rounded-md font-mono font-bold text-slate-800 dark:text-slate-200 shadow-2xs">Esc</kbd>
          </div>
        </div>

        <div className="pt-2 text-center">
          <button
            type="button"
            onClick={onClose}
            className="w-full py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl font-bold transition cursor-pointer text-xs shadow-md shadow-indigo-950/30"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
