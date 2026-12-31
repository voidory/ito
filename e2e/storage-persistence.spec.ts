import { expect, test, type Page } from "@playwright/test";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * STAB-5: Ito asks the browser to keep its data when the user imports, never
 * at startup, and the backup dialog says whether the browser agreed.
 *
 * The state shown is NOT asserted: Chromium grants or declines persistent
 * storage by its own heuristics. The spec only requires that the status line
 * exists. It counts calls to the StorageManager methods (wrapped before the app
 * loads, delegating to the real ones) to prove that nothing asks at startup and
 * that two imports ask at most once.
 */
const FIXTURES = resolve(dirname(fileURLToPath(import.meta.url)), "../src/test/fixtures");

type Counts = { persist: number; persisted: number };

async function countStorageCalls(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as { __storageCalls: Counts };
    w.__storageCalls = { persist: 0, persisted: 0 };
    const proto = (globalThis as unknown as { StorageManager?: { prototype: StorageManager } })
      .StorageManager?.prototype;
    if (!proto) return;
    const persist = proto.persist;
    const persisted = proto.persisted;
    proto.persist = function (this: StorageManager) {
      w.__storageCalls.persist += 1;
      return persist.call(this);
    };
    proto.persisted = function (this: StorageManager) {
      w.__storageCalls.persisted += 1;
      return persisted.call(this);
    };
  });
}

function storageCalls(page: Page): Promise<Counts> {
  return page.evaluate(() => (window as unknown as { __storageCalls: Counts }).__storageCalls);
}

test("importing asks for persistent storage once, and the backup dialog shows the outcome", async ({
  page,
}) => {
  await countStorageCalls(page);
  await page.goto("/");
  await expect(page.getByTestId("app-status")).toHaveAttribute("data-state", "ready", {
    timeout: 15_000,
  });

  // Startup must not ask: Firefox would show a permission prompt.
  expect(await storageCalls(page)).toEqual({ persist: 0, persisted: 0 });

  // A real import path: the Library's PDF file input.
  await page.getByTestId("import-pdf-input").setInputFiles(resolve(FIXTURES, "sample-3page.pdf"));
  await expect(page.getByTestId("library-item").filter({ hasText: "sample-3page" })).toBeVisible({
    timeout: 15_000,
  });
  // The import consulted the storage manager (persisted(), then persist() only
  // if storage was not yet persistent).
  await expect.poll(async () => (await storageCalls(page)).persisted).toBe(1);

  // A second import in the same session does not ask again. (sample-math, not
  // sample-multicol: the identity engine reconciles multicol with 3page.)
  await page
    .getByTestId("import-pdf-input")
    .setInputFiles(resolve(FIXTURES, "sample-math.pdf"));
  await expect(page.getByTestId("library-item").filter({ hasText: "sample-math" })).toBeVisible({
    timeout: 15_000,
  });
  const afterImports = await storageCalls(page);
  expect(afterImports.persisted).toBe(1);
  expect(afterImports.persist).toBeLessThanOrEqual(1);

  // The backup dialog states the outcome on one line.
  await page.getByTestId("settings-menu-btn").click();
  await page.getByTestId("open-backup-export").click();
  const modal = page.getByTestId("backup-export-modal");
  await expect(modal).toBeVisible();
  const status = modal.getByTestId("storage-persistence-status");
  await expect(status).toBeVisible();
  await expect(status).toHaveCount(1);
  await expect(status).not.toBeEmpty();
  // Opening the dialog only reads the state; it never asks.
  expect((await storageCalls(page)).persist).toBe(afterImports.persist);
});
