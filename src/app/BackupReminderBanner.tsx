import { useEffect, useState } from "react";
import {
  loadBackupState,
  observe,
  saveBackupState,
  shouldRemind,
  snooze,
  unsavedChanges,
  type BackupState,
} from "./backupReminder";
import { persistentStorageState, type PersistenceState } from "../storage/persistence";

/**
 * LIVE-3: a quiet strip in the Library (never over a paper or a page being
 * written) that asks for a backup once 20 changes are unsaved or a change has
 * waited 3 days. "Download backup" opens the existing backup dialog; "Later"
 * snoozes it for a day.
 */
export function BackupReminderBanner({
  revisionCount,
  onBackup,
  now = Date.now,
}: {
  revisionCount: number;
  onBackup: () => void;
  now?: () => number;
}): JSX.Element | null {
  // The stored state is the source of truth: the backup dialog and a restore
  // record backups there, so read it on every render (a small localStorage
  // read) instead of keeping a copy that can go stale.
  const [, setTick] = useState(0);
  const [persistence, setPersistence] = useState<PersistenceState | null>(null);
  const state: BackupState = loadBackupState();

  // Track the revision count (starts the 3-day clock at the first change).
  useEffect(() => {
    const stored = loadBackupState();
    const next = observe(stored, revisionCount, now());
    if (next !== stored) {
      saveBackupState(next);
      setTick((t) => t + 1);
    }
  }, [revisionCount, now]);

  // Only ask the browser about storage when the strip actually shows.
  const remind = shouldRemind(state, revisionCount, now());
  useEffect(() => {
    if (!remind) return;
    let live = true;
    void persistentStorageState().then((s) => {
      if (live) setPersistence(s);
    });
    return () => {
      live = false;
    };
  }, [remind]);

  if (!remind) return null;
  const unsaved = unsavedChanges(state, revisionCount);
  const since =
    state.lastBackupAt == null
      ? "You have not saved a backup of Ito yet."
      : `Your last backup was ${new Date(state.lastBackupAt).toLocaleDateString()}.`;

  return (
    <div data-testid="backup-reminder" role="status" className="ito-backup-reminder">
      <span>
        {since} {unsaved} {unsaved === 1 ? "change is" : "changes are"} only in this browser.
        {persistence === "best-effort" &&
          " Your browser may clear its data when space runs low."}
      </span>
      <button data-testid="backup-reminder-download" onClick={onBackup}>
        Download backup
      </button>
      <button
        data-testid="backup-reminder-later"
        onClick={() => {
          saveBackupState(snooze(state, now()));
          setTick((t) => t + 1);
        }}
      >
        Later
      </button>
    </div>
  );
}
