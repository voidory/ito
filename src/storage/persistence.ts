/**
 * STAB-5: ask the browser to keep Ito's data, and report whether it agreed.
 *
 * The brain and the PDFs live only in IndexedDB. By default that storage is
 * "best-effort": the browser may evict it when space runs low. The Storage API
 * lets a page ask for "persistent" storage, which is only cleared by the user.
 *
 * Both functions resolve to a `PersistenceState` and never reject: a missing
 * API, a throwing getter or a rejected promise all map to a state.
 *
 * Call `requestPersistentStorage()` (or the once-per-session wrapper) only from
 * inside a user action such as an import, never at startup: Firefox shows a
 * permission prompt for `persist()`.
 */

export type PersistenceState = "persistent" | "best-effort" | "unsupported";

type StorageLike = {
  persisted?: () => Promise<boolean>;
  persist?: () => Promise<boolean>;
};

function storageManager(): StorageLike | undefined {
  try {
    if (typeof navigator === "undefined") return undefined;
    const storage = (navigator as { storage?: StorageLike }).storage;
    return storage ?? undefined;
  } catch {
    return undefined;
  }
}

/** Read the current state without asking for anything. */
export async function persistentStorageState(): Promise<PersistenceState> {
  const storage = storageManager();
  if (!storage || typeof storage.persisted !== "function") return "unsupported";
  try {
    return (await storage.persisted()) ? "persistent" : "best-effort";
  } catch {
    // The API exists but cannot answer: claim nothing.
    return "unsupported";
  }
}

/**
 * Ask for persistent storage unless it is already granted. `persisted()` is
 * called synchronously, before the first await, so the request starts inside
 * the caller's user action.
 */
export async function requestPersistentStorage(): Promise<PersistenceState> {
  const storage = storageManager();
  if (!storage) return "unsupported";
  if (typeof storage.persist !== "function") return persistentStorageState();
  if (typeof storage.persisted === "function") {
    try {
      if (await storage.persisted()) return "persistent";
    } catch {
      // Unknown: asking is harmless, persist() resolves true if already granted.
    }
  }
  try {
    return (await storage.persist()) ? "persistent" : "best-effort";
  } catch {
    // The request failed; report whatever the browser currently does.
    return persistentStorageState();
  }
}

let sessionRequest: Promise<PersistenceState> | null = null;

/**
 * `requestPersistentStorage()` at most once per page session (module
 * lifetime). Later calls return the first call's promise and ask nothing.
 * Callers fire it and do not await it, so it never delays their work.
 */
export function requestPersistentStorageOncePerSession(): Promise<PersistenceState> {
  if (!sessionRequest) sessionRequest = requestPersistentStorage();
  return sessionRequest;
}

/** Test seam: forget this session's request. */
export function resetPersistentStorageSessionForTests(): void {
  sessionRequest = null;
}
