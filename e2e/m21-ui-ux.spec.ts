import { test, expect } from "@playwright/test";

// Nodes/hubs idle-bob (CSS) in the canvas; reduced motion freezes them so
// Playwright can click the <g> graph-node / graph-hub elements (otherwise the
// clickable element is "not stable"). The app honours this via
// @media (prefers-reduced-motion) in network.css.
//
// Node clicks target the visible dot, as a user does (and as
// concept-network.spec.ts does). The centre of the whole graph-node <g> lies
// over its invisible, pointer-events:none label, i.e. on the bare <svg>
// (STAB, owner decision 2026-12-02, option b).
const nodeDot = (node: import("@playwright/test").Locator) => node.locator(".graph-node-dot");
test.use({ reducedMotion: "reduce" });

test.describe("M21 UI/UX priorities", () => {
  test("starts genuinely empty, supports explicit sample loading, and keeps empty state after deleting the final document", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByTestId("library-empty")).toBeVisible();
    await expect(page.getByTestId("load-sample-workspace")).toBeVisible();

    await page.getByTestId("load-sample-workspace").click();
    await expect(page.getByTestId("library-table")).toBeVisible();
    await expect(page.getByTestId("library-item")).toHaveCount(3);

    // Delete every document one at a time. Drive each deletion deterministically
    // (open the confirm bar, confirm, then wait for the row count to drop) so a
    // mid-redraw re-render can't detach the next `delete-source` locator.
    for (let remaining = await page.getByTestId("library-item").count(); remaining > 0; remaining--) {
      await page.getByTestId("delete-source").first().click();
      await expect(page.getByTestId("delete-confirm")).toBeVisible();
      await page.getByTestId("delete-confirm-yes").click();
      await expect(page.getByTestId("library-item")).toHaveCount(remaining - 1);
    }

    await expect(page.getByTestId("library-empty")).toBeVisible();
    await page.reload();
    await expect(page.getByTestId("library-empty")).toBeVisible();
    await expect(page.getByTestId("library-item")).toHaveCount(0);
  });

  test("preserves the existing PDF import path from the empty state", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByTestId("library-empty")).toBeVisible();

    const chooser = page.waitForEvent("filechooser");
    // The hidden input is the existing import control; trigger it directly so
    // the test verifies the same Workbench import path as the visible button.
    await page.getByTestId("empty-import-pdf").click();
    const fileChooser = await chooser;
    await fileChooser.setFiles("src/test/fixtures/sample-3page.pdf");

    await expect(page.getByTestId("library-item")).toHaveCount(1);
    await expect(page.getByTestId("library-empty")).toHaveCount(0);
  });

  test("keeps first-use orientation dismissible and persistent", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByTestId("research-orientation")).toBeVisible();

    await page.getByTestId("orientation-dismiss").click();
    await expect(page.getByTestId("research-orientation")).toHaveCount(0);

    await page.reload();
    await expect(page.getByTestId("research-orientation")).toHaveCount(0);
  });

  test("selects nodes, exposes direct DOM actions, supports double-click, background deselection, and Escape", async ({ page }) => {
    await page.goto("/");

    page.on("dialog", async (dialog) => {
      await dialog.accept(dialog.defaultValue() || "Test Subject");
    });

    await page.getByTestId("subjects-launcher-toggle").click();
    await page.getByTestId("create-standalone-subject").click();
    await page.getByTestId("subjects-launcher-toggle").click();
    await page.getByTestId("create-standalone-subject").click();

    await page.getByTestId("view-nodes").click();
    const nodes = page.getByTestId("graph-node");
    await expect(nodes).toHaveCount(2);

    await nodeDot(nodes.first()).click();
    await expect(page.getByTestId("selected-node-actions")).toBeVisible();
    await expect(page.getByTestId("selected-node-open-page")).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(page.getByTestId("selected-node-actions")).toHaveCount(0);

    await nodeDot(nodes.first()).click();
    await page.getByTestId("selected-node-open-page").dblclick();
    await expect(page.getByTestId("view-files")).toHaveAttribute("aria-selected", "true");

    await page.getByTestId("view-nodes").click();
    await nodeDot(nodes.first()).dblclick();
    await expect(page.getByTestId("view-files")).toHaveAttribute("aria-selected", "true");

    await page.getByTestId("view-nodes").click();
    await nodeDot(nodes.first()).click();
    await expect(page.getByTestId("selected-node-actions")).toBeVisible();
    const canvas = page.getByTestId("nodes-canvas");
    const box = await canvas.boundingBox();
    if (!box) throw new Error("Nodes canvas has no bounding box");
    await page.mouse.click(box.x + 8, box.y + 8);
    await expect(page.getByTestId("selected-node-actions")).toHaveCount(0);
  });

  test("routes node context-menu Open page through the shared command", async ({ page }) => {
    await page.goto("/");

    page.on("dialog", async (dialog) => {
      await dialog.accept(dialog.defaultValue() || "Context Node");
    });

    await page.getByTestId("subjects-launcher-toggle").click();
    await page.getByTestId("create-standalone-subject").click();

    await page.getByTestId("view-nodes").click();
    const node = page.getByTestId("graph-node").first();
    await expect(node).toBeVisible();
    await nodeDot(node).click({ button: "right" });

    await expect(page.getByTestId("ctx-node-open")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("app-context-menu")).toHaveCount(0);

    await nodeDot(node).click({ button: "right" });
    await page.getByTestId("ctx-node-open").click();
    await expect(page.getByTestId("view-files")).toHaveAttribute("aria-selected", "true");
  });

  test("applies the same selection/action model to hubs", async ({ page }) => {
    await page.goto("/");

    page.on("dialog", async (dialog) => {
      await dialog.accept(dialog.defaultValue() || "Hub Node");
    });

    await page.getByTestId("subjects-launcher-toggle").click();
    await page.getByTestId("create-standalone-subject").click();
    await page.getByTestId("subjects-launcher-toggle").click();
    await page.getByTestId("create-standalone-subject").click();

    await page.getByTestId("view-nodes").click();
    const nodes = page.getByTestId("graph-node");
    await expect(nodes).toHaveCount(2);

    await page.getByTestId("nodes-connect-mode-btn").click();
    await nodeDot(nodes.nth(0)).click();
    await nodeDot(nodes.nth(1)).click();
    await page.getByTestId("nodes-create-hub-btn").click();

    const hub = page.getByTestId("graph-hub").first();
    await expect(hub).toBeVisible();
    await hub.click();
    await expect(page.getByTestId("selected-hub-actions")).toBeVisible();

    await hub.click({ button: "right" });
    await expect(page.getByTestId("ctx-hub-open")).toBeVisible();
    const relId = await hub.getAttribute("data-relationship-id");
    expect(relId).toBeTruthy();
    await page.getByTestId("ctx-hub-open").click();
    // Owner decision B1 (31 Dec 2026): a hub's "Open" keeps docking its
    // Connecting Page beside the map, as context-menu.spec.ts and
    // concept-network.spec.ts already require; it does not switch to Files.
    await expect(page.getByTestId("nodes-page-dock")).toBeVisible();
    const explanatory = await page.evaluate(
      (id) => window.__ito.relationshipExplanatoryPageId(id),
      relId!,
    );
    expect(explanatory).toBeTruthy();
    await expect(page.getByTestId("nodes-page-dock")).toHaveAttribute("data-page-id", explanatory!);
  });
});
