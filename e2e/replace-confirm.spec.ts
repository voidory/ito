import { expect, test, type Page } from "@playwright/test";

/**
 * LIVE-5 (owner decision B3) in real Chromium, with the real import path.
 * `sample-multicol.pdf` shares enough text with `sample-3page.pdf` to pass the
 * identity engine's fuzzy tier, so importing it used to replace the 3-page
 * paper silently (seen during STAB: the row went from 3 pages to 1). Now the
 * app asks; Keep both keeps both, Replace replaces.
 */

async function boot(page: Page): Promise<void> {
  await page.goto("/");
  await expect(page.getByTestId("app-status")).toHaveAttribute("data-state", "ready", {
    timeout: 15_000,
  });
  await expect(page.getByTestId("library-empty")).toBeVisible();
}

async function importFirst(page: Page): Promise<void> {
  const chooser = page.waitForEvent("filechooser");
  await page.getByTestId("empty-import-pdf").click();
  await (await chooser).setFiles("src/test/fixtures/sample-3page.pdf");
  await expect(page.getByTestId("library-item")).toHaveCount(1, { timeout: 20_000 });
}

async function importSecond(page: Page): Promise<void> {
  await page.setInputFiles('[data-testid="import-pdf-input"]', "src/test/fixtures/sample-multicol.pdf");
}

test("Keep both: the second paper is added and the first keeps its pages", async ({ page }) => {
  await boot(page);
  await importFirst(page);
  const firstRow = page.getByTestId("library-item").first();
  const squash = (t: string): string => t.replace(/\s+/g, "");
  const firstText = squash(await firstRow.innerText());
  await importSecond(page);

  const dialog = page.getByTestId("replace-confirm-dialog");
  await expect(dialog).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("replace-confirm-existing")).toHaveText("sample-3page");
  await page.getByTestId("replace-confirm-keep-both").click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByTestId("library-item")).toHaveCount(2, { timeout: 20_000 });
  // The first paper's row (title, page count) is unchanged.
  const stillFirst = page.getByTestId("library-item").filter({ hasText: "sample-3page" });
  await expect.poll(async () => squash(await stillFirst.innerText())).toBe(firstText);
});

test("Replace: the existing paper takes the new file", async ({ page }) => {
  await boot(page);
  await importFirst(page);
  await importSecond(page);
  await expect(page.getByTestId("replace-confirm-dialog")).toBeVisible({ timeout: 20_000 });
  await page.getByTestId("replace-confirm-replace").click();
  await expect(page.getByTestId("replace-confirm-dialog")).toHaveCount(0);
  await expect(page.getByTestId("library-item")).toHaveCount(1);
});

test("Escape means Keep both", async ({ page }) => {
  await boot(page);
  await importFirst(page);
  await importSecond(page);
  await expect(page.getByTestId("replace-confirm-dialog")).toBeVisible({ timeout: 20_000 });
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("library-item")).toHaveCount(2, { timeout: 20_000 });
});
