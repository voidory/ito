/**
 * STAB-5: unit coverage for the storage-persistence wrapper. `navigator.storage`
 * is replaced per test with a hand-rolled mock so every state is reachable:
 * "persistent", "best-effort" and "unsupported", plus thrown and rejected
 * errors, which must map to a state and never reject.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  persistentStorageState,
  requestPersistentStorage,
  requestPersistentStorageOncePerSession,
  resetPersistentStorageSessionForTests,
} from "./persistence";

type StorageMock = {
  persisted?: () => Promise<boolean>;
  persist?: () => Promise<boolean>;
};

function setStorage(storage: StorageMock | undefined): void {
  Object.defineProperty(navigator, "storage", {
    configurable: true,
    get: () => storage,
  });
}

function setStorageGetterThrows(): void {
  Object.defineProperty(navigator, "storage", {
    configurable: true,
    get: () => {
      throw new Error("SecurityError");
    },
  });
}

function mockStorage(opts: {
  persisted: boolean | Error | "throw-sync";
  persist?: boolean | Error | "throw-sync";
}): { persisted: ReturnType<typeof vi.fn>; persist: ReturnType<typeof vi.fn> } {
  const behave = (v: boolean | Error | "throw-sync" | undefined) => (): Promise<boolean> => {
    if (v === "throw-sync") throw new Error("sync failure");
    if (v instanceof Error) return Promise.reject(v);
    return Promise.resolve(Boolean(v));
  };
  const persisted = vi.fn(behave(opts.persisted));
  const persist = vi.fn(behave(opts.persist));
  setStorage({ persisted, persist });
  return { persisted, persist };
}

beforeEach(() => {
  resetPersistentStorageSessionForTests();
});

afterEach(() => {
  // Drop the own-property mock so jsdom's navigator goes back to its default.
  delete (navigator as unknown as { storage?: unknown }).storage;
  resetPersistentStorageSessionForTests();
});

describe("persistentStorageState", () => {
  it('is "persistent" when persisted() resolves true', async () => {
    mockStorage({ persisted: true });
    await expect(persistentStorageState()).resolves.toBe("persistent");
  });

  it('is "best-effort" when persisted() resolves false', async () => {
    mockStorage({ persisted: false });
    await expect(persistentStorageState()).resolves.toBe("best-effort");
  });

  it('is "unsupported" when navigator.storage is missing', async () => {
    setStorage(undefined);
    await expect(persistentStorageState()).resolves.toBe("unsupported");
  });

  it('is "unsupported" when navigator.storage has no persisted()', async () => {
    setStorage({});
    await expect(persistentStorageState()).resolves.toBe("unsupported");
  });

  it('maps a rejected persisted() to "unsupported" without rejecting', async () => {
    mockStorage({ persisted: new Error("InvalidStateError") });
    await expect(persistentStorageState()).resolves.toBe("unsupported");
  });

  it('maps a synchronously throwing persisted() to "unsupported"', async () => {
    mockStorage({ persisted: "throw-sync" });
    await expect(persistentStorageState()).resolves.toBe("unsupported");
  });

  it('maps a throwing navigator.storage getter to "unsupported"', async () => {
    setStorageGetterThrows();
    await expect(persistentStorageState()).resolves.toBe("unsupported");
  });

  it("never calls persist()", async () => {
    const m = mockStorage({ persisted: false, persist: true });
    await persistentStorageState();
    expect(m.persist).not.toHaveBeenCalled();
  });
});

describe("requestPersistentStorage", () => {
  it('is "persistent" without calling persist() when storage is already persistent', async () => {
    const m = mockStorage({ persisted: true, persist: true });
    await expect(requestPersistentStorage()).resolves.toBe("persistent");
    expect(m.persist).not.toHaveBeenCalled();
  });

  it('is "persistent" when the browser grants persist()', async () => {
    const m = mockStorage({ persisted: false, persist: true });
    await expect(requestPersistentStorage()).resolves.toBe("persistent");
    expect(m.persist).toHaveBeenCalledTimes(1);
  });

  it('is "best-effort" when the browser declines persist()', async () => {
    const m = mockStorage({ persisted: false, persist: false });
    await expect(requestPersistentStorage()).resolves.toBe("best-effort");
    expect(m.persist).toHaveBeenCalledTimes(1);
  });

  it('is "unsupported" when navigator.storage is missing', async () => {
    setStorage(undefined);
    await expect(requestPersistentStorage()).resolves.toBe("unsupported");
  });

  it('is "unsupported" when navigator.storage has neither method', async () => {
    setStorage({});
    await expect(requestPersistentStorage()).resolves.toBe("unsupported");
  });

  it('maps a throwing navigator.storage getter to "unsupported"', async () => {
    setStorageGetterThrows();
    await expect(requestPersistentStorage()).resolves.toBe("unsupported");
  });

  it("still asks with persist() when persisted() rejects", async () => {
    const m = mockStorage({ persisted: new Error("boom"), persist: true });
    await expect(requestPersistentStorage()).resolves.toBe("persistent");
    expect(m.persist).toHaveBeenCalledTimes(1);
  });

  it('falls back to the current state ("best-effort") when persist() rejects', async () => {
    mockStorage({ persisted: false, persist: new Error("NotAllowedError") });
    await expect(requestPersistentStorage()).resolves.toBe("best-effort");
  });

  it('falls back to the current state when persist() throws synchronously', async () => {
    mockStorage({ persisted: false, persist: "throw-sync" });
    await expect(requestPersistentStorage()).resolves.toBe("best-effort");
  });

  it('is "unsupported" when both persisted() and persist() fail, without rejecting', async () => {
    mockStorage({ persisted: new Error("a"), persist: new Error("b") });
    await expect(requestPersistentStorage()).resolves.toBe("unsupported");
  });
});

describe("requestPersistentStorageOncePerSession", () => {
  it("asks the browser at most once per session", async () => {
    const m = mockStorage({ persisted: false, persist: false });
    await expect(requestPersistentStorageOncePerSession()).resolves.toBe("best-effort");
    await expect(requestPersistentStorageOncePerSession()).resolves.toBe("best-effort");
    await requestPersistentStorageOncePerSession();
    expect(m.persist).toHaveBeenCalledTimes(1);
  });

  it("concurrent calls share one request", async () => {
    const m = mockStorage({ persisted: false, persist: true });
    const [a, b] = await Promise.all([
      requestPersistentStorageOncePerSession(),
      requestPersistentStorageOncePerSession(),
    ]);
    expect(a).toBe("persistent");
    expect(b).toBe("persistent");
    expect(m.persisted).toHaveBeenCalledTimes(1);
    expect(m.persist).toHaveBeenCalledTimes(1);
  });

  it("does not call persist() when storage is already persistent", async () => {
    const m = mockStorage({ persisted: true, persist: true });
    await expect(requestPersistentStorageOncePerSession()).resolves.toBe("persistent");
    expect(m.persist).not.toHaveBeenCalled();
  });

  it("does not ask again after a failed request in the same session", async () => {
    const m = mockStorage({ persisted: false, persist: new Error("x") });
    await expect(requestPersistentStorageOncePerSession()).resolves.toBe("best-effort");
    await requestPersistentStorageOncePerSession();
    expect(m.persist).toHaveBeenCalledTimes(1);
  });

  it("calls persisted() before its first await, inside the caller's turn", () => {
    const m = mockStorage({ persisted: false, persist: true });
    void requestPersistentStorageOncePerSession();
    expect(m.persisted).toHaveBeenCalledTimes(1);
  });
});
