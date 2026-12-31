/**
 * LIVE-4 (owner decision B2): features that cannot work in a browser today
 * (Koofr sync, phone reading mode, the capture queue) sit behind a device-local
 * "Labs" switch, off by default. Their code is unchanged; only their entry
 * points are hidden.
 *
 * Device-local, small and per-device, so it lives in localStorage behind
 * try/catch (usability plan, Appendix B.3.2), never in the synced brain.
 */

export const LABS_KEY = "ito.labs.v1";

/** The localStorage-like surface this module needs; injectable for tests. */
export interface FlagStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function defaultStorage(): FlagStorage | null {
  try {
    return typeof localStorage !== "undefined" ? localStorage : null;
  } catch {
    return null;
  }
}

export function isLabsEnabled(storage: FlagStorage | null = defaultStorage()): boolean {
  if (!storage) return false;
  try {
    return storage.getItem(LABS_KEY) === "on";
  } catch {
    return false;
  }
}

/** Persist the flag. Returns false when the browser refused the write. */
export function setLabsEnabled(
  on: boolean,
  storage: FlagStorage | null = defaultStorage(),
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(LABS_KEY, on ? "on" : "off");
    return true;
  } catch {
    return false;
  }
}
