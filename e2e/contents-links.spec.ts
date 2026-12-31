import { expect, test, type Page } from "@playwright/test";

/**
 * TOC-3 / TOC-4 (owner decisions C1-C3) in real Chromium on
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


/** Distance in CSS pixels from the top of the reading pane to the top of PDF page n. */
async function pageTopOffset(page: Page, n: number): Promise<number> {
  const pane = await page.getByTestId("pane-scroll").first().boundingBox();
  const target = await page.locator(`[data-page-index="${n - 1}"]`).first().boundingBox();
  return Math.abs(target!.y - pane!.y);
}

async function openContentsTab(page: Page): Promise<void> {
  if (!(await page.getByTestId("reader-left-sidebar").isVisible())) {
    await page.getByTestId("toggle-left-sidebar").click();
  }
  await page.getByTestId("left-tab-contents").click();
  await expect(page.getByTestId("contents-entry")).toHaveCount(6, { timeout: 20_000 });
}

const entry = (page: Page, title: string) =>
  page.getByTestId("contents-entry").filter({ has: page.getByTestId("contents-entry-go").filter({ hasText: title }) });

test("the sidebar lists the contents, each checked, and jumps to the right page", async ({ page }) => {
  await openFixture(page);
  await openContentsTab(page);

  const statuses = await page.getByTestId("contents-entry").evaluateAll((els) =>
    els.map((el) => [el.getAttribute("data-status"), el.getAttribute("data-target")]),
  );
  expect(statuses).toEqual([
    ["verified", "3"],
    ["verified", "4"],
    ["corrected", "7"],
    ["verified", "8"],
    ["unverified", "7"],
    ["broken", ""],
  ]);
  await expect(entry(page, "2 Methods").getByTestId("contents-entry-reason")).toContainText(
    "Printed page 3 should be PDF page 6, but the heading isn't there. Found it on PDF page 7.",
  );
  await expect(entry(page, "Acknowledgements").getByTestId("contents-entry-go")).toBeDisabled();

  await entry(page, "1 Introduction").getByTestId("contents-entry-go").click();
  await expect.poll(() => pageTopOffset(page, 4)).toBeLessThan(4);
  await entry(page, "2 Methods").getByTestId("contents-entry-go").click();
  await expect.poll(() => pageTopOffset(page, 7)).toBeLessThan(4);
});

test("a link set by hand in the sidebar wins, is checked, survives a reload, and can be undone", async ({ page }) => {
  await openFixture(page);
  await page.getByTestId("page-input").fill("5");
  await page.getByTestId("page-input").press("Enter");
  await expect(page.getByTestId("page-input")).toHaveAttribute("placeholder", "5");
  await openContentsTab(page);

  const methods = entry(page, "2 Methods");
  await methods.getByTestId("contents-entry-link-here").click();
  await expect(methods).toHaveAttribute("data-status", "manual");
  await expect(methods).toHaveAttribute("data-target", "5");
  await expect(methods.getByTestId("contents-entry-reason")).toContainText(
    "You linked this to page 5. The heading isn't in that page's text (it is on PDF page 7).",
  );

  await page.reload();
  await expect(page.getByTestId("app-status")).toHaveAttribute("data-state", "ready", { timeout: 15_000 });
  if (!(await page.getByTestId("reader").isVisible())) await page.getByTestId("library-open").first().click();
  await openContentsTab(page);
  await expect(entry(page, "2 Methods")).toHaveAttribute("data-status", "manual");

  await entry(page, "2 Methods").getByTestId("contents-entry-reset").click();
  await expect(entry(page, "2 Methods")).toHaveAttribute("data-status", "corrected");
});
