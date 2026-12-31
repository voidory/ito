import { expect, test, type Page } from "@playwright/test";

/**
 * TOC-4 (owner decisions C1-C3): links ON the contents page, in real Chromium on
 * `sample-contents.pdf`: printed page 1 is PDF page 4; the contents page (PDF
 * page 2) has a wrong number (Methods), a heading no page carries (Appendix)
 * and a number past the end (Acknowledgements).
 */

async function openFixture(page: Page): Promise<void> {
  await page.goto("/");
  await expect(page.getByTestId("app-status")).toHaveAttribute("data-state", "ready", { timeout: 15_000 });
  const chooser = page.waitForEvent("filechooser");
  await page.getByTestId("empty-import-pdf").click();
  await (await chooser).setFiles("src/test/fixtures/sample-contents.pdf");
  await expect(page.getByTestId("library-item")).toHaveCount(1, { timeout: 20_000 });
  await page.getByTestId("library-open").first().click();
  await expect(page.locator(".textLayer span").first()).toBeVisible({ timeout: 20_000 });
  // All eight page shells exist, so page jumps have somewhere to go.
  await expect(page.locator(".pdf-page")).toHaveCount(8);
}

const stage = (page: Page, n: number) => page.locator(`.pdf-page-stage[data-page-index="${n - 1}"]`);

/** Distance in CSS pixels from the top of the reading pane to the top of PDF page n. */
async function pageTopOffset(page: Page, n: number): Promise<number> {
  const pane = await page.getByTestId("pane-scroll").first().boundingBox();
  const target = await page.locator(`[data-page-index="${n - 1}"]`).first().boundingBox();
  return Math.abs(target!.y - pane!.y);
}


test("the contents page itself carries clickable links over its lines", async ({ page }) => {
  await openFixture(page);
  const links = stage(page, 2).getByTestId("contents-page-link");
  await expect(links).toHaveCount(6, { timeout: 20_000 });

  // Each link box sits over its own text line, inside the page.
  const box = await stage(page, 2).boundingBox();
  const spans = stage(page, 2).locator(".textLayer span");
  const methodsSpan = spans.filter({ hasText: "2 Methods" }).first();
  const spanBox = await methodsSpan.boundingBox();
  const methodsLink = stage(page, 2).locator('[data-testid="contents-page-link"][data-title="2 Methods"]');
  const linkBox = await methodsLink.first().boundingBox();
  expect(linkBox!.y).toBeGreaterThanOrEqual(box!.y);
  expect(linkBox!.y + linkBox!.height).toBeLessThanOrEqual(box!.y + box!.height);
  expect(Math.abs(linkBox!.y + linkBox!.height / 2 - (spanBox!.y + spanBox!.height / 2))).toBeLessThan(6);
  await expect(methodsLink.first()).toHaveAttribute("title", /Found it on PDF page 7/);

  await methodsLink.first().click();
  await expect.poll(() => pageTopOffset(page, 7)).toBeLessThan(4);

  const broken = stage(page, 2).locator('[data-testid="contents-page-link"][data-status="broken"]');
  await expect(broken).toHaveCount(1);
  await expect(broken).toHaveAttribute("aria-disabled", "true");
});

test("selecting text on a page and choosing Link to page makes a new checked link", async ({ page }) => {
  await openFixture(page);
  await page.getByTestId("page-input").fill("2");
  await page.getByTestId("page-input").press("Enter");
  // Page 2's links are drawn once its layers are built; then select on it.
  await expect(stage(page, 2).getByTestId("contents-page-link")).toHaveCount(6, { timeout: 20_000 });
  await expect.poll(() => pageTopOffset(page, 2)).toBeLessThan(4);
  const heading = stage(page, 2).locator(".textLayer span").filter({ hasText: /^Contents$/ }).first();
  const b = await heading.boundingBox();
  await page.mouse.move(b!.x + 1, b!.y + b!.height / 2);
  await page.mouse.down();
  await page.mouse.move(b!.x + b!.width - 1, b!.y + b!.height / 2, { steps: 5 });
  await page.mouse.up();

  await page.getByTestId("selection-link-page").click();
  await page.getByTestId("selection-link-page-input").fill("8");
  await page.getByTestId("selection-link-page-confirm").click();

  const made = stage(page, 2).locator('[data-testid="contents-page-link"][data-title="Contents"]');
  await expect(made).toHaveCount(1);
  await expect(made).toHaveAttribute("data-status", "manual");
  await expect(made).toHaveAttribute("title", /You linked this to page 8/);
  await made.click();
  await expect.poll(() => pageTopOffset(page, 8)).toBeLessThan(4);

  await page.getByTestId("toggle-left-sidebar").click();
  await page.getByTestId("left-tab-contents").click();
  await expect(page.getByTestId("contents-entry")).toHaveCount(7);
});
