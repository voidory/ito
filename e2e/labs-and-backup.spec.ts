import { expect, test, type Page } from "@playwright/test";

/**
 * LIVE-3 and LIVE-4 in real Chromium.
 *  - Labs features (Koofr sync, phone mode, captures) are hidden by default and
 *    appear when Labs is turned on in Settings; the choice survives a reload.
 *  - The backup reminder appears in the Library once 20 changes are unsaved,
 *    opens the backup dialog, and goes away once a backup file is saved.
 */

async function boot(page: Page): Promise<void> {
  await page.goto("/");
  await expect(page.getByTestId("app-status")).toHaveAttribute("data-state", "ready", {
    timeout: 15_000,
  });
  await page.waitForFunction(() => !!window.__ito);
}

async function openSettings(page: Page): Promise<void> {
  await page.getByTestId("settings-menu-btn").click();
  await expect(page.getByTestId("settings-menu-list")).toBeVisible();
}

test("Labs features are hidden by default and shown when Labs is on", async ({ page }) => {
  await boot(page);
  await expect(page.getByTestId("view-captures")).toHaveCount(0);
  await expect(page.getByTestId("sync-publication-status")).toHaveCount(0);
  await openSettings(page);
  await expect(page.getByTestId("open-backup-export")).toBeVisible();
  await expect(page.getByTestId("settings-configure-sync")).toHaveCount(0);
  await expect(page.getByTestId("toggle-mobile-mode")).toHaveCount(0);

  await page.getByTestId("toggle-labs").click();
  await expect(page.getByTestId("view-captures")).toBeVisible();
  await expect(page.getByTestId("sync-publication-status")).toBeVisible();
  await openSettings(page);
  await expect(page.getByTestId("settings-configure-sync")).toBeVisible();
  await expect(page.getByTestId("toggle-mobile-mode")).toBeVisible();
  await page.keyboard.press("Escape");

  // The choice is device-local and survives a reload.
  await boot(page);
  await expect(page.getByTestId("view-captures")).toBeVisible();
});

test("the backup reminder appears after 20 changes and clears after a backup", async ({ page }) => {
  await boot(page);
  await expect(page.getByTestId("backup-reminder")).toHaveCount(0);

  // 20 changes: each new page records a revision.
  await page.evaluate(async () => {
    for (let i = 0; i < 20; i++) await window.__ito.createSubject(`Note ${i + 1}`);
  });
  // The reminder shows in the Library (re-render after the changes).
  await boot(page);
  const reminder = page.getByTestId("backup-reminder");
  await expect(reminder).toBeVisible();
  await expect(reminder).toContainText("20 changes are only in this browser");

  await page.getByTestId("backup-reminder-download").click();
  await expect(page.getByTestId("backup-export-modal")).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByTestId("backup-export-run").click();
  expect((await download).suggestedFilename()).toMatch(/^ito-backup-/);
  await page.getByTestId("backup-export-close").click();
  await expect(reminder).toHaveCount(0);

  // "Later" snoozes it: one more round of changes, then Later hides it.
  await page.evaluate(async () => {
    for (let i = 0; i < 20; i++) await window.__ito.createSubject(`More ${i + 1}`);
  });
  await boot(page);
  await expect(page.getByTestId("backup-reminder")).toBeVisible();
  await page.getByTestId("backup-reminder-later").click();
  await expect(page.getByTestId("backup-reminder")).toHaveCount(0);
  await boot(page);
  await expect(page.getByTestId("backup-reminder")).toHaveCount(0);
});
