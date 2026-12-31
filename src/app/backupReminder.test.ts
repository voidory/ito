import { describe, expect, it } from "vitest";
import {
  AGE_THRESHOLD_MS,
  EMPTY_STATE,
  SNOOZE_MS,
  loadBackupState,
  observe,
  recordBackup,
  saveBackupState,
  shouldRemind,
  snooze,
  unsavedChanges,
} from "./backupReminder";
import { isLabsEnabled, setLabsEnabled, type FlagStorage } from "./labs";

function memory(): FlagStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
  };
}

const T0 = Date.UTC(2026, 11, 31, 9, 0, 0);

describe("backup reminder (LIVE-3)", () => {
  it("does not remind with nothing unsaved", () => {
    expect(shouldRemind(EMPTY_STATE, 0, T0)).toBe(false);
  });

  it("reminds at 20 unsaved changes, not at 19", () => {
    expect(shouldRemind(EMPTY_STATE, 19, T0)).toBe(false);
    expect(shouldRemind(EMPTY_STATE, 20, T0)).toBe(true);
  });

  it("reminds when a change has waited 3 days without a backup", () => {
    const seen = observe(EMPTY_STATE, 2, T0);
    expect(seen.firstUnsavedAt).toBe(T0);
    expect(shouldRemind(seen, 2, T0 + AGE_THRESHOLD_MS - 1)).toBe(false);
    expect(shouldRemind(seen, 2, T0 + AGE_THRESHOLD_MS)).toBe(true);
  });

  it("the 3-day clock starts at the first change after a backup, not later ones", () => {
    let s = observe(recordBackup(5, T0), 6, T0 + 1000);
    s = observe(s, 9, T0 + 50_000);
    expect(s.firstUnsavedAt).toBe(T0 + 1000);
  });

  it("'Later' snoozes for a day, then the reminder returns", () => {
    const s = snooze(EMPTY_STATE, T0);
    expect(shouldRemind(s, 25, T0 + SNOOZE_MS - 1)).toBe(false);
    expect(shouldRemind(s, 25, T0 + SNOOZE_MS)).toBe(true);
  });

  it("a backup (saved or restored) clears what is unsaved and the snooze", () => {
    const s = recordBackup(40, T0);
    expect(unsavedChanges(s, 40)).toBe(0);
    expect(shouldRemind(s, 40, T0 + 10 * AGE_THRESHOLD_MS)).toBe(false);
    expect(s.snoozedUntil).toBeNull();
  });

  it("a smaller revision count (another brain restored) resets the baseline", () => {
    const s = observe(recordBackup(40, T0), 12, T0 + 1);
    expect(unsavedChanges(s, 12)).toBe(0);
  });

  it("round-trips through storage and survives garbage", () => {
    const store = memory();
    saveBackupState(recordBackup(7, T0), store);
    expect(loadBackupState(store)).toEqual(recordBackup(7, T0));
    store.data.set("ito.backup.v1", "{not json");
    expect(loadBackupState(store)).toEqual(EMPTY_STATE);
    expect(loadBackupState(null)).toEqual(EMPTY_STATE);
  });
});

describe("Labs flag (LIVE-4)", () => {
  it("is off by default and when storage is missing", () => {
    expect(isLabsEnabled(memory())).toBe(false);
    expect(isLabsEnabled(null)).toBe(false);
  });

  it("persists on and off", () => {
    const store = memory();
    expect(setLabsEnabled(true, store)).toBe(true);
    expect(isLabsEnabled(store)).toBe(true);
    setLabsEnabled(false, store);
    expect(isLabsEnabled(store)).toBe(false);
  });

  it("reports a refused write and never throws", () => {
    const refusing: FlagStorage = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("quota");
      },
    };
    expect(setLabsEnabled(true, refusing)).toBe(false);
    expect(isLabsEnabled(refusing)).toBe(false);
  });
});
