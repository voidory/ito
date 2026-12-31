import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

/**
 * LIVE-2: the core loop on the build GitHub Pages serves (base /ito/, no test
 * API), driven through the UI only:
 *   import a paper -> highlight -> write a page that quotes it -> reload ->
 *   find the page -> download a backup -> restore it in a fresh browser.
 * Plus: no horizontal overflow at laptop widths, no uncaught errors, no failed
 * requests (other than a missing favicon).
 */

const PDF = "src/test/fixtures/sample-12page-figure.pdf";
const WORD = "zirconium";

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
  page.on("response", (res) => {
    if (res.status() >= 400 && !res.url().endsWith("/favicon.ico")) {
      errors.push(`HTTP ${res.status()} ${res.url()}`);
    }
  });
  page.on("requestfailed", (req) => {
    if (!req.url().endsWith("/favicon.ico")) errors.push(`failed ${req.url()}`);
  });
  return errors;
}

async function boot(page: Page): Promise<void> {
  await page.goto("");
  await expect(page.getByTestId("app-status")).toHaveAttribute("data-state", "ready", {
    timeout: 20_000,
  });
}

async function noSidewaysOverflow(page: Page, where: string): Promise<void> {
  for (const [width, height] of [
    [1024, 768],
    [1440, 900],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(250);
    const over = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(over, `${where} overflows sideways at ${width}px`).toBeLessThanOrEqual(0);
  }
  await page.setViewportSize({ width: 1280, height: 800 });
}

async function openPaper(page: Page): Promise<void> {
  await page.getByTestId("library-open").first().click();
  await expect(page.getByTestId("reader")).toBeVisible();
  await expect(page.locator(".textLayer span").first()).toBeVisible({ timeout: 20_000 });
}

/** Drag across the first wide text span on the page with the Highlight tool. */
async function highlightFirstLine(page: Page): Promise<void> {
  await page.getByTestId("tool-highlight").click();
  const span = page.locator(".textLayer span").filter({ hasText: /\w{4,}/ }).first();
  const box = (await span.boundingBox())!;
  await page.mouse.move(box.x + 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 2, box.y + box.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(page.locator(".ito-highlight").first()).toBeVisible();
  // Put the tool down again so later clicks do not draw.
  await page.keyboard.press("Escape");
}

async function openSettingsItem(page: Page, testId: string): Promise<void> {
  await page.getByTestId("settings-menu-btn").click();
  await page.getByTestId(testId).click();
}

async function findPage(page: Page): Promise<void> {
  const search = page.getByTestId("network-search-input");
  await search.fill(WORD);
  const hit = page.getByTestId("network-search-result").first();
  await expect(hit).toBeVisible();
  await hit.click();
  await expect(page.getByTestId("subject-editor")).toBeVisible();
  await expect(page.getByTestId("subject-editor")).toContainText(WORD);
}

test("the core loop works on the Pages build, through the UI only", async ({ page, browser }) => {
  const errors = watchErrors(page);
  await boot(page);
  expect(await page.evaluate(() => "__ito" in window)).toBe(false);
  await expect(page.getByTestId("library-empty")).toBeVisible();
  await noSidewaysOverflow(page, "the empty Library");

  // 1. Import a paper and open it.
  const chooser = page.waitForEvent("filechooser");
  await page.getByTestId("empty-import-pdf").click();
  await (await chooser).setFiles(PDF);
  await expect(page.getByTestId("library-item")).toHaveCount(1, { timeout: 20_000 });
  await noSidewaysOverflow(page, "the Library");
  await openPaper(page);
  await noSidewaysOverflow(page, "the Reader");

  // 2. Highlight a line.
  await highlightFirstLine(page);

  // 3. Write a page that quotes it.
  await page.getByTestId("toggle-highlights-tab").click();
  await page.getByTestId("row-actions").first().click();
  await page.getByTestId("menu-create-subject").click();
  await page.getByTestId("new-subject-title").fill("Smoke test page");
  await page.getByTestId("create-subject-confirm").click();
  const editor = page.getByTestId("subject-editor");
  await expect(editor).toBeVisible();
  await expect(editor.locator(".ito-evidence, [data-evidence-id]").first()).toBeVisible();
  const prose = editor.locator(".ProseMirror");
  await prose.click();
  await page.keyboard.press("Control+End");
  await page.keyboard.press("Enter");
  await page.keyboard.type(`A sentence about ${WORD} for the smoke test.`);
  await expect(editor).toContainText(WORD);
  await noSidewaysOverflow(page, "the page beside its paper");
  // Let the debounced save land before reloading.
  await page.waitForTimeout(2500);

  // 4. Reload: the paper, its highlight and the page are still there.
  await boot(page);
  await expect(page.getByTestId("library-item")).toHaveCount(1);
  await openPaper(page);
  await expect(page.locator(".ito-highlight").first()).toBeVisible();

  // 5. Find the page again through search.
  await findPage(page);

  // 6. Download a backup.
  await openSettingsItem(page, "open-backup-export");
  const download = page.waitForEvent("download");
  await page.getByTestId("backup-export-run").click();
  const file = await download;
  const path = await file.path();
  expect(readFileSync(path).byteLength).toBeGreaterThan(1000);
  expect(file.suggestedFilename()).toMatch(/^ito-backup-\d{4}-\d{2}-\d{2}.*\.ito\.(zip|json)$/);

  // 7. Restore it in a fresh browser profile: paper, highlight and page return.
  const fresh = await browser.newContext({ baseURL: "http://localhost:4174/ito/" });
  const other = await fresh.newPage();
  const otherErrors = watchErrors(other);
  await boot(other);
  await expect(other.getByTestId("library-empty")).toBeVisible();
  const restoreChooser = other.waitForEvent("filechooser");
  await openSettingsItem(other, "open-restore-input");
  await (await restoreChooser).setFiles(path);
  await other.getByTestId("import-staging-commit").click();
  await expect(other.getByTestId("library-item")).toHaveCount(1, { timeout: 20_000 });
  await openPaper(other);
  await expect(other.locator(".ito-highlight").first()).toBeVisible();
  await findPage(other);
  await fresh.close();

  expect(errors).toEqual([]);
  expect(otherErrors).toEqual([]);
});
