/**
 * STAB-5: jsdom render coverage for the backup dialog's storage-persistence
 * line. Mounts the REAL BackupExportModal against a REAL Workbench (in-memory
 * storage) with a mocked `navigator.storage`, and checks the exact text for
 * each state, that unsupported shows nothing, and that the dialog only reads
 * the state and never asks for persistence.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { InMemoryStorageAdapter } from "../test/InMemoryStorageAdapter";
import { Workbench } from "./workbench";
import { BackupExportModal } from "./BackupExportModal";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLElement | null = null;
let root: Root | null = null;

afterEach(() => {
  if (root) act(() => root!.unmount());
  container?.remove();
  root = null;
  container = null;
  delete (navigator as unknown as { storage?: unknown }).storage;
});

function setStorage(storage: unknown): void {
  Object.defineProperty(navigator, "storage", { configurable: true, get: () => storage });
}

async function mount(): Promise<HTMLElement> {
  const wb = await Workbench.open(new InMemoryStorageAdapter());
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root!.render(createElement(BackupExportModal, { wb, onClose: () => undefined }));
  });
  return container;
}

const status = (el: HTMLElement): Element | null =>
  el.querySelector('[data-testid="storage-persistence-status"]');

describe("BackupExportModal: storage persistence status (STAB-5)", () => {
  it("says the browser keeps the data when storage is persistent", async () => {
    const persist = vi.fn(async () => true);
    setStorage({ persisted: async () => true, persist });
    const el = await mount();
    expect(status(el)?.textContent).toBe("Your browser keeps Ito's data until you clear it.");
    expect(persist).not.toHaveBeenCalled();
  });

  it("warns and asks for backups when storage is best-effort", async () => {
    const persist = vi.fn(async () => true);
    setStorage({ persisted: async () => false, persist });
    const el = await mount();
    expect(status(el)?.textContent).toBe(
      "Your browser may clear Ito's data when space runs low. Keep backups.",
    );
    expect(persist).not.toHaveBeenCalled();
  });

  it("shows nothing when the Storage API is unsupported", async () => {
    setStorage(undefined);
    const el = await mount();
    expect(el.querySelector('[data-testid="backup-export-modal"]')).not.toBeNull();
    expect(status(el)).toBeNull();
  });

  it("shows nothing when persisted() fails", async () => {
    setStorage({ persisted: async () => Promise.reject(new Error("x")) });
    const el = await mount();
    expect(status(el)).toBeNull();
  });
});
