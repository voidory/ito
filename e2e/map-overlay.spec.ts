import { test, expect, type Locator, type Page } from "@playwright/test";

/**
 * STAB-2 — the map's selection action panels and keyboard hit targets are real
 * HTML laid out over the SVG, not elements stranded inside `<svg>` (where they
 * are created in the SVG namespace: no layout, no button semantics).
 *
 * Geometry is asserted with real bounding boxes in real Chromium:
 *  - the selected hub / node action panel has a non-zero size,
 *  - it lies inside the `nodes-canvas` SVG box,
 *  - it does not cover the selected element (getBoundingClientRect of the hub
 *    path / node group), so the element stays clickable while selected,
 *  - its nearest edge is within 40 CSS px of that element's box,
 * after selection, after one background pan and after one zoom step, at a wide
 * (1280x800) and a tall (800x1000) viewport. The SVG uses
 * preserveAspectRatio="xMidYMid meet", so it letterboxes differently in each.
 */

// The map's ambient animation makes nodes "not stable" for Playwright's
// actionability checks; reduced motion switches it (and the camera glide) off.
test.use({ reducedMotion: "reduce" });

/**
 * Max gap (CSS px) between the selected element's box and the panel. Owner
 * decision 2026-12-02 (PR #20): measured from the element's box, not its
 * centre, because the panel must sit beside a selected connection rather than
 * on top of it, and a connection can be far larger than 80 px.
 */
const NEAR_PX = 40;

async function bootToNodesView(page: Page): Promise<void> {
  await page.goto("/");
  await expect(page.getByTestId("app-status")).toHaveAttribute("data-state", "ready", {
    timeout: 15_000,
  });
  await page.waitForFunction(() => !!window.__ito);
  await page.evaluate(() => window.__ito.setNodesView(true));
  await expect(page.getByTestId("nodes-canvas")).toBeVisible({ timeout: 15_000 });
}

/** Two subject pages joined by one relationship: two nodes and a lens hub. */
async function seedPair(page: Page): Promise<{ a: string; b: string; rel: string }> {
  return page.evaluate(async () => {
    const a = await window.__ito.createSubject("Alpha");
    const b = await window.__ito.createSubject("Beta");
    const rel = await window.__ito.createRelationship([a, b], "relates", "Alpha to Beta");
    return { a, b, rel };
  });
}

type Rect = { x: number; y: number; width: number; height: number };

async function rectOf(target: Locator): Promise<Rect> {
  return target.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { x: r.left, y: r.top, width: r.width, height: r.height };
  });
}

/** Gap between two rectangles (0 when they touch or overlap). */
function gapBetween(a: Rect, b: Rect): number {
  const dx = Math.max(b.x - (a.x + a.width), 0, a.x - (b.x + b.width));
  const dy = Math.max(b.y - (a.y + a.height), 0, a.y - (b.y + b.height));
  return Math.hypot(dx, dy);
}

/** Area shared by two rectangles. */
function overlapArea(a: Rect, b: Rect): number {
  const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return Math.max(0, w) * Math.max(0, h);
}

async function expectPanelAnchored(
  page: Page,
  panel: Locator,
  anchor: Locator,
  when: string,
): Promise<void> {
  await expect(panel, `${when}: panel rendered`).toHaveCount(1);
  const box = await panel.boundingBox();
  const canvas = await page.getByTestId("nodes-canvas").boundingBox();
  if (!canvas) throw new Error("nodes-canvas has no bounding box");
  expect(box, `${when}: panel has a layout box`).not.toBeNull();
  const b = box!;
  expect(b.width, `${when}: panel width`).toBeGreaterThan(0);
  expect(b.height, `${when}: panel height`).toBeGreaterThan(0);

  // Inside the canvas (half a pixel of rounding slack).
  expect(b.x, `${when}: panel left inside canvas`).toBeGreaterThanOrEqual(canvas.x - 0.5);
  expect(b.y, `${when}: panel top inside canvas`).toBeGreaterThanOrEqual(canvas.y - 0.5);
  expect(b.x + b.width, `${when}: panel right inside canvas`).toBeLessThanOrEqual(
    canvas.x + canvas.width + 0.5,
  );
  expect(b.y + b.height, `${when}: panel bottom inside canvas`).toBeLessThanOrEqual(
    canvas.y + canvas.height + 0.5,
  );

  // Beside what is selected, wherever it is on screen, and not on top of it
  // (one pixel of rounding slack each way).
  const a = await rectOf(anchor);
  const shrunk = { x: a.x + 1, y: a.y + 1, width: a.width - 2, height: a.height - 2 };
  expect(overlapArea(shrunk, b), `${when}: panel does not cover the selected element`).toBe(0);
  expect(gapBetween(a, b), `${when}: panel near selected element`).toBeLessThanOrEqual(NEAR_PX);
}

/** One background pan: drag bare canvas near its bottom-left corner. */
async function panOnce(page: Page): Promise<void> {
  const canvas = await page.getByTestId("nodes-canvas").boundingBox();
  if (!canvas) throw new Error("nodes-canvas has no bounding box");
  const x = canvas.x + 40;
  const y = canvas.y + canvas.height - 40;
  const before = await page.getByTestId("nodes-canvas").getAttribute("data-pan-x");
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 30, y - 20, { steps: 4 });
  await page.mouse.move(x + 70, y - 45, { steps: 4 });
  await page.mouse.up();
  await expect(page.getByTestId("nodes-canvas")).not.toHaveAttribute("data-pan-x", before ?? "");
}

/** One zoom step through the visible zoom control. */
async function zoomOnce(page: Page): Promise<void> {
  const canvas = page.getByTestId("nodes-canvas");
  const before = await canvas.getAttribute("data-zoom");
  await page.getByTestId("canvas-zoom-in").click();
  await expect(canvas).not.toHaveAttribute("data-zoom", before ?? "");
}

const VIEWPORTS = [
  { width: 1280, height: 800 },
  { width: 800, height: 1000 },
] as const;

for (const viewport of VIEWPORTS) {
  test.describe(`map overlay at ${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport });

    test("the selected hub's action panel is laid out next to the hub, through pan and zoom", async ({
      page,
    }) => {
      await bootToNodesView(page);
      const { rel } = await seedPair(page);
      const hubPath = page.locator(
        `[data-testid="graph-hub"][data-relationship-id="${rel}"]`,
      );
      await hubPath.click();
      await expect(page.getByTestId("hub-group")).toHaveAttribute("data-selected", "true");
      const panel = page.getByTestId("selected-hub-actions");

      await expectPanelAnchored(page, panel, hubPath, "after select");
      await panOnce(page);
      await expect(page.getByTestId("hub-group")).toHaveAttribute("data-selected", "true");
      await expectPanelAnchored(page, panel, hubPath, "after pan");
      await zoomOnce(page);
      await expectPanelAnchored(page, panel, hubPath, "after zoom");
    });

    test("the selected node's action panel is laid out next to the node, through pan and zoom", async ({
      page,
    }) => {
      await bootToNodesView(page);
      const { a } = await seedPair(page);
      const node = page.locator(`[data-testid="graph-node"][data-page-id="${a}"]`);
      await node.locator("circle").click();
      await expect(node).toHaveAttribute("data-selected", "true");
      const panel = page.getByTestId("selected-node-actions");

      await expectPanelAnchored(page, panel, node, "after select");
      await panOnce(page);
      await expect(node).toHaveAttribute("data-selected", "true");
      await expectPanelAnchored(page, panel, node, "after pan");
      await zoomOnce(page);
      await expectPanelAnchored(page, panel, node, "after zoom");
    });
  });
}

test("keyboard: Tab reaches a 'Select node <title>' button and Enter selects the node", async ({
  page,
}) => {
  await bootToNodesView(page);
  const { a } = await seedPair(page);
  await expect(page.getByTestId("graph-node")).toHaveCount(2);

  const name = "Select node Alpha";
  let reached = false;
  for (let i = 0; i < 120 && !reached; i += 1) {
    await page.keyboard.press("Tab");
    reached = await page.evaluate(
      (n) => document.activeElement?.getAttribute("aria-label") === n,
      name,
    );
  }
  expect(reached, `Tab reaches "${name}"`).toBe(true);
  await expect(page.getByRole("button", { name, exact: true })).toBeFocused();

  await page.keyboard.press("Enter");
  await expect(page.locator(`[data-testid="graph-node"][data-page-id="${a}"]`)).toHaveAttribute(
    "data-selected",
    "true",
  );
});
