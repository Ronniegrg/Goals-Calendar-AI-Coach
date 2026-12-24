import React, { useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileJson,
  Upload,
  X
} from "lucide-react";
import type {
  AppNotification,
  AvailabilityWindow,
  CalendarEvent,
  CoachMessage,
  DailyBurnoutLimits,
  Goal,
  UserEnergyProfile
} from "../types";

export interface FullWorkspaceBackup {
  version: number;
  exportedAt: string;
  userEmail?: string;
  goals: Goal[];
  events: CalendarEvent[];
  availability?: AvailabilityWindow[];
  energyProfile?: UserEnergyProfile;
  burnoutLimits?: DailyBurnoutLimits;
  notifications?: AppNotification[];
  coachMessages?: CoachMessage[];
  customTemplates?: any[];
}

interface BackupRestoreCardProps {
  goals: Goal[];
  events: CalendarEvent[];
  availability: AvailabilityWindow[];
  energyProfile: UserEnergyProfile;
  burnoutLimits?: DailyBurnoutLimits;
  notifications?: AppNotification[];
  coachMessages?: CoachMessage[];
  userEmail?: string;
  onRestoreBackup: (backup: FullWorkspaceBackup) => void;
  onNotify?: (title: string, message: string, type: any) => void;
}

function validateBackupPayload(raw: unknown): { ok: true; backup: FullWorkspaceBackup } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object") {
    return { ok: false, error: "File does not contain a valid JSON object." };
  }
  const obj = raw as Record<string, any>;
  if (!Array.isArray(obj.goals) || !Array.isArray(obj.events)) {
    return { ok: false, error: "Backup file is missing required 'goals' or 'events' arrays." };
  }
  const validGoals = obj.goals.every(
    (g: any) => g && typeof g === "object" && typeof g.id === "string" && typeof g.name === "string"
  );
  if (!validGoals) {
    return { ok: false, error: "One or more goals in this file are malformed." };
  }
  const validEvents = obj.events.every(
    (ev: any) => ev && typeof ev === "object" && typeof ev.id === "string" && typeof ev.start === "string"
  );
  if (!validEvents) {
    return { ok: false, error: "One or more calendar events in this file are malformed." };
  }

  return {
    ok: true,
    backup: {
      version: typeof obj.version === "number" ? obj.version : 1,
      exportedAt: typeof obj.exportedAt === "string" ? obj.exportedAt : new Date().toISOString(),
      userEmail: typeof obj.userEmail === "string" ? obj.userEmail : undefined,
      goals: obj.goals,
      events: obj.events,
      availability: Array.isArray(obj.availability) ? obj.availability : undefined,
      energyProfile: obj.energyProfile && typeof obj.energyProfile === "object" ? obj.energyProfile : undefined,
      burnoutLimits: obj.burnoutLimits && typeof obj.burnoutLimits === "object" ? obj.burnoutLimits : undefined,
      notifications: Array.isArray(obj.notifications) ? obj.notifications : undefined,
      coachMessages: Array.isArray(obj.coachMessages) ? obj.coachMessages : undefined,
      customTemplates: Array.isArray(obj.customTemplates) ? obj.customTemplates : undefined
    }
  };
}

function countKnowledgeHubItems(goals: Goal[]): { notes: number; flashcards: number; tests: number } {
  let notes = 0;
  let flashcards = 0;
  let tests = 0;
  for (const g of goals) {
    notes += g.knowledgeHub?.notes?.length || 0;
    flashcards += g.knowledgeHub?.flashcards?.length || 0;
    tests += g.knowledgeHub?.tests?.length || 0;
  }
  return { notes, flashcards, tests };
}

export default function BackupRestoreCard({
  goals,
  events,
  availability,
  energyProfile,
  burnoutLimits,
  notifications = [],
  coachMessages = [],
  userEmail,
  onRestoreBackup,
  onNotify
}: BackupRestoreCardProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [pendingBackup, setPendingBackup] = useState<{
    fileName: string;
    backup: FullWorkspaceBackup;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const currentStats = countKnowledgeHubItems(goals);

  const handleDownloadBackup = () => {
    setErrorMsg(null);
    let customTemplates: any[] = [];
    try {
      const raw = localStorage.getItem("focus_timer_custom_templates_v2");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) customTemplates = parsed;
      }
    } catch {
      // ignore
    }

    const payload: FullWorkspaceBackup = {
      version: 2,
      exportedAt: new Date().toISOString(),
      userEmail,
      goals,
      events,
      availability,
      energyProfile,
      burnoutLimits,
      notifications,
      coachMessages,
      customTemplates
    };

    try {
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const stamp = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `goals-calendar-backup-${stamp}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setSuccessMsg(
        `Backup downloaded (${goals.length} goals, ${currentStats.notes} study notes, ${events.length} events).`
      );
      onNotify?.("Backup Downloaded", "Full JSON snapshot saved to your device.", "success");
    } catch {
      setErrorMsg("Could not generate backup file in this browser.");
    }
  };

  const handleFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (fileInputRef.current) fileInputRef.current.value = "";
    if (!file) return;

    setErrorMsg(null);
    setSuccessMsg(null);

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || ""));
        const check = validateBackupPayload(parsed);
        if (check.ok === false) {
          setPendingBackup(null);
          setErrorMsg(check.error);
          return;
        }
        setPendingBackup({ fileName: file.name, backup: check.backup });
      } catch {
        setPendingBackup(null);
        setErrorMsg("Could not parse JSON file. Make sure it is a valid exported backup.");
      }
    };
    reader.onerror = () => {
      setErrorMsg("Failed to read the selected file.");
    };
    reader.readAsText(file);
  };

  const handleConfirmRestore = () => {
    if (!pendingBackup) return;
    onRestoreBackup(pendingBackup.backup);
    const restoredStats = countKnowledgeHubItems(pendingBackup.backup.goals);
    setSuccessMsg(
      `Restored ${pendingBackup.backup.goals.length} goals, ${restoredStats.notes} study notes, and ${pendingBackup.backup.events.length} events.`
    );
    setPendingBackup(null);
    onNotify?.("Backup Restored", "Your workspace has been restored from the JSON backup.", "success");
  };

  const pendingStats = pendingBackup ? countKnowledgeHubItems(pendingBackup.backup.goals) : null;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* Export Card */}
        <div className="p-4 rounded-2xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 space-y-3">
          <div className="flex items-center gap-2">
            <Download className="w-4 h-4 text-indigo-500" />
            <h4 className="text-xs font-bold text-slate-900 dark:text-white">Download Backup (JSON)</h4>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
            Exports all goals, Study Hub notes, flashcards, tests, calendar events, availability, notifications, coach chats, and preferences into one portable file.
          </p>
          <p className="text-[10.5px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
            {goals.length} goals · {currentStats.notes} notes · {currentStats.flashcards} cards · {events.length} events
          </p>
          <button
            type="button"
            onClick={handleDownloadBackup}
            className="keep-white w-full py-2 bg-indigo-600 hover:bg-indigo-500 !text-white rounded-xl text-xs font-bold transition cursor-pointer flex items-center justify-center gap-1.5 shadow-sm active:scale-95"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download Backup (JSON)</span>
          </button>
        </div>

        {/* Restore Card */}
        <div className="p-4 rounded-2xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 space-y-3">
          <div className="flex items-center gap-2">
            <Upload className="w-4 h-4 text-emerald-500" />
            <h4 className="text-xs font-bold text-slate-900 dark:text-white">Restore Backup (JSON)</h4>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
            Select a previously downloaded JSON backup. You&apos;ll see a summary preview and confirm before replacing your current workspace.
          </p>
          <p className="text-[10.5px] font-mono text-slate-500 dark:text-slate-400">
            Validates structure before applying
          </p>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="w-full py-2 bg-white dark:bg-white/10 hover:bg-slate-100 dark:hover:bg-white/15 text-slate-800 dark:text-slate-200 border border-slate-300 dark:border-white/15 rounded-xl text-xs font-bold transition cursor-pointer flex items-center justify-center gap-1.5 shadow-2xs"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Select JSON Backup</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleFileSelected}
            className="hidden"
          />
        </div>
      </div>

      {/* Inline Restore Preview & Confirmation */}
      {pendingBackup && pendingStats && (
        <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/35 border border-amber-300 dark:border-amber-500/40 space-y-3 animate-fadeIn">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2 min-w-0">
              <FileJson className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="min-w-0 space-y-0.5">
                <p className="text-xs font-bold text-amber-950 dark:text-amber-100 truncate">
                  Ready to restore: {pendingBackup.fileName}
                </p>
                <p className="text-[11px] text-amber-800 dark:text-amber-200/90 tabular-nums">
                  {pendingBackup.backup.goals.length} goals · {pendingStats.notes} notes · {pendingStats.flashcards} flashcards · {pendingStats.tests} tests · {pendingBackup.backup.events.length} events
                  {pendingBackup.backup.notifications ? ` · ${pendingBackup.backup.notifications.length} alerts` : ""}
                  {pendingBackup.backup.coachMessages ? ` · ${pendingBackup.backup.coachMessages.length} coach messages` : ""}
                </p>
                <p className="text-[10.5px] text-amber-700 dark:text-amber-300/80">
                  Exported {new Date(pendingBackup.backup.exportedAt).toLocaleString()}. Applying replaces your current local data and queues a cloud sync.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setPendingBackup(null)}
              className="p-1 rounded-md text-amber-700 dark:text-amber-300 hover:bg-amber-200/50 dark:hover:bg-amber-500/20 cursor-pointer shrink-0"
              aria-label="Cancel restore"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setPendingBackup(null)}
              className="px-3 py-1.5 rounded-lg bg-white dark:bg-white/10 border border-amber-300 dark:border-white/15 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/15 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirmRestore}
              className="keep-white px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 !text-white text-xs font-bold cursor-pointer shadow-xs"
            >
              Confirm & Restore Backup
            </button>
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="px-3 py-2 rounded-xl bg-rose-500/12 border border-rose-500/35 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div className="px-3 py-2 rounded-xl bg-emerald-500/12 border border-emerald-500/35 text-emerald-800 dark:text-emerald-300 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}
    </div>
  );
}
