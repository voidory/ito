/**
 * LIVE-3 (owner decision B2): the backup file is the sync, so the app reminds
 * you to save one before data is at risk. Rule borrowed from Y2S2: remind once
 * 20 or more changes (revisions) are unsaved, or when any change has waited 3
 * days without a backup. "Later" snoozes for a day.
 *
 * Device-local state in localStorage (never the synced brain), behind
 * try/catch. Pure functions; App.tsx decides when to ask.
 */

import type { FlagStorage } from "./labs";

export const BACKUP_KEY = "ito.backup.v1";
export const CHANGE_THRESHOLD = 20;
export const AGE_THRESHOLD_MS = 3 * 24 * 60 * 60 * 1000;
export const SNOOZE_MS = 24 * 60 * 60 * 1000;

export interface BackupState {
  /** When a backup was last saved or restored (ms since epoch), or null. */
  readonly lastBackupAt: number | null;
  /** How many revisions the brain had at that moment. */
  readonly revisionsAtLastBackup: number;
  /** When the first change after the last backup was seen, or null. */
  readonly firstUnsavedAt: number | null;
  /** "Later" pressed until this time. */
  readonly snoozedUntil: number | null;
}

export const EMPTY_STATE: BackupState = {
  lastBackupAt: null,
  revisionsAtLastBackup: 0,
  firstUnsavedAt: null,
  snoozedUntil: null,
};

function defaultStorage(): FlagStorage | null {
  try {
    return typeof localStorage !== "undefined" ? localStorage : null;
  } catch {
    return null;
  }
}

export function loadBackupState(storage: FlagStorage | null = defaultStorage()): BackupState {
  if (!storage) return EMPTY_STATE;
  try {
    const raw = storage.getItem(BACKUP_KEY);
    if (!raw) return EMPTY_STATE;
    const parsed = JSON.parse(raw) as Partial<BackupState>;
    return {
      lastBackupAt: typeof parsed.lastBackupAt === "number" ? parsed.lastBackupAt : null,
      revisionsAtLastBackup:
        typeof parsed.revisionsAtLastBackup === "number" ? parsed.revisionsAtLastBackup : 0,
      firstUnsavedAt: typeof parsed.firstUnsavedAt === "number" ? parsed.firstUnsavedAt : null,
      snoozedUntil: typeof parsed.snoozedUntil === "number" ? parsed.snoozedUntil : null,
    };
  } catch {
    return EMPTY_STATE;
  }
}

export function saveBackupState(
  state: BackupState,
  storage: FlagStorage | null = defaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(BACKUP_KEY, JSON.stringify(state));
  } catch {
    // A refused write only costs the reminder's memory; the R12 banner covers
    // the case where the brain itself cannot be saved.
  }
}

/** A backup was saved or restored now: nothing is unsaved. */
export function recordBackup(revisionCount: number, now: number): BackupState {
  return {
    lastBackupAt: now,
    revisionsAtLastBackup: revisionCount,
    firstUnsavedAt: null,
    snoozedUntil: null,
  };
}

/**
 * Note the current revision count. Starts the 3-day clock at the first change
 * after a backup. A count lower than at the last backup (a different brain was
 * restored, or history was trimmed) resets the baseline.
 */
export function observe(state: BackupState, revisionCount: number, now: number): BackupState {
  if (revisionCount < state.revisionsAtLastBackup) {
    return { ...state, revisionsAtLastBackup: revisionCount, firstUnsavedAt: null };
  }
  if (revisionCount > state.revisionsAtLastBackup && state.firstUnsavedAt == null) {
    return { ...state, firstUnsavedAt: now };
  }
  return state;
}

export function unsavedChanges(state: BackupState, revisionCount: number): number {
  return Math.max(0, revisionCount - state.revisionsAtLastBackup);
}

/** Whether to show the reminder now. */
export function shouldRemind(state: BackupState, revisionCount: number, now: number): boolean {
  const unsaved = unsavedChanges(state, revisionCount);
  if (unsaved === 0) return false;
  if (state.snoozedUntil != null && now < state.snoozedUntil) return false;
  if (unsaved >= CHANGE_THRESHOLD) return true;
  return state.firstUnsavedAt != null && now - state.firstUnsavedAt >= AGE_THRESHOLD_MS;
}

export function snooze(state: BackupState, now: number): BackupState {
  return { ...state, snoozedUntil: now + SNOOZE_MS };
}
