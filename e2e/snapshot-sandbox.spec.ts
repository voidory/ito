import http from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test, type Page, type Request } from "@playwright/test";

/**
 * STAB-4 (A4, D11) — a website snapshot renders in a sandboxed, network-free
 * frame. Every assertion reads the LIVE DOM, the LIVE window, or the LIVE
 * network log in real Chromium; nothing is mocked.
 *
 * The payload `<img/onerror=… src=x>` passes both regex cleaners (the `/` in
 * front of `onerror` is not the whitespace they look for), so the regex
 * cleaners alone cannot stop it. The frame must:
 *  - run no script from the snapshot (empty `sandbox`);
 *  - still show the snapshot's text;
 *  - fetch nothing: `src=x` resolves against the app's own URL, so "no request
 *    leaves the app's host" alone would not catch it. The honest check is that
 *    the relative `x` is never fetched at all AND no other host is contacted;
 *  - fill the reader pane and scroll itself.
 *
 * Playwright's request events do not report requests made by the sandboxed
 * srcdoc frame (verified: with the CSP removed, the frame fetched an image that
 * page.on("request") never saw). So the network test counts hits on a real
 * HTTP server on another host (127.0.0.1, not the app's localhost), and points
 * the snapshot's relative `x` at it with a <base href>.
 */

const SNAPSHOT = '<p>Saved article</p><img/onerror="window.__snapshotScript=1" src=x>';
const PAYLOAD_IMG = '<img/onerror="window.__snapshotScript=1" src=x>';

async function boot(page: Page): Promise<void> {
  await page.goto("/");
  await expect(page.getByTestId("app-status")).toHaveAttribute("data-state", "ready", {
    timeout: 15_000,
  });
  await expect(page.getByTestId("library")).toBeVisible();
  await page.waitForFunction(() => !!window.__ito);
}

/**
 * Import `html` as a website source and check the stored bytes still carry the
 * script payload, i.e. the import-time cleaner did not remove it. Returns the
 * new source id.
 */
async function importSnapshot(page: Page, html: string): Promise<string> {
  const { sourceId, stored } = await page.evaluate(async (snapshotHtml) => {
    const snapshot = Array.from(new TextEncoder().encode(snapshotHtml));
    const result = await window.__ito.importWebsiteSource({
      url: "https://example.com/saved-article",
      snapshot,
      title: "Saved Article",
    });
    const bytes = await window.__ito.readSourceBytes(result.sourceId);
    return {
      sourceId: result.sourceId,
      stored: bytes ? new TextDecoder().decode(new Uint8Array(bytes)) : null,
    };
  }, html);
  // The payload survives the import-time cleaner (sanitizeSnapshotBytes).
  expect(stored).toContain(PAYLOAD_IMG);
  return sourceId;
}

/** Open a source from its Library row and wait for its pane to be ready. */
async function openFromLibrary(page: Page, sourceId: string): Promise<void> {
  const row = page.locator(`[data-testid="library-item"][data-source-id="${sourceId}"]`);
  await row.getByTestId("library-open").click();
  await expect(page.getByTestId("reader")).toBeVisible();
  await expect(
    page.locator(`[data-testid="source-pane"][data-source-id="${sourceId}"]`),
  ).toHaveAttribute("data-ready", "true");
}

test("a website snapshot runs no script from the saved page", async ({ page }) => {
  await boot(page);
  const sourceId = await importSnapshot(page, SNAPSHOT);
  await openFromLibrary(page, sourceId);
  await expect(page.getByTestId("website-snapshot")).toBeAttached();
  // Give a failing image load time to fire its onerror handler.
  await page.waitForTimeout(500);
  const ran = await page.evaluate(
    () => (window as unknown as { __snapshotScript?: unknown }).__snapshotScript,
  );
  expect(ran).toBeUndefined();
  // Nor inside the snapshot's own frame.
  const frameHandle = await page.getByTestId("website-snapshot").elementHandle();
  const frame = await frameHandle!.contentFrame();
  expect(frame).not.toBeNull();
  const ranInFrame = await frame!.evaluate(
    () => (window as unknown as { __snapshotScript?: unknown }).__snapshotScript,
  );
  expect(ranInFrame).toBeUndefined();
});

test("a website snapshot's text is visible inside the snapshot frame", async ({ page }) => {
  await boot(page);
  const sourceId = await importSnapshot(page, SNAPSHOT);
  await openFromLibrary(page, sourceId);
  const frame = page.frameLocator('[data-testid="website-snapshot"]');
  await expect(frame.getByText("Saved article")).toBeVisible();
});

test("rendering a website snapshot requests nothing: not x, not a remote image", async ({
  page,
}) => {
  // A real server on another host counts every request that reaches it.
  const hits: string[] = [];
  const server = http.createServer((req, res) => {
    hits.push(req.url ?? "");
    res.statusCode = 404;
    res.end();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const other = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    await boot(page);
    const appHost = new URL(page.url()).host;
    expect(new URL(other).host).not.toBe(appHost);
    // The required payload, with its relative `x` resolved against the counting
    // server, plus a remote image: under A4 remote images stop loading.
    const sourceId = await importSnapshot(
      page,
      `<base href="${other}/">${SNAPSHOT}<img src="${other}/remote.png" alt="remote">`,
    );

    const requests: Request[] = [];
    page.on("request", (req) => requests.push(req));

    await openFromLibrary(page, sourceId);
    await expect(page.getByTestId("website-snapshot")).toBeAttached();
    // Give the snapshot's images time to be requested, if anything would be.
    await page.waitForTimeout(500);

    // Neither `x` nor the remote image reached the other host: nothing did.
    expect(hits).toEqual([]);
    // And nothing the page's own request log shows left the app's host.
    const offHost = requests
      .map((r) => r.url())
      .filter((u) => /^https?:/.test(u) && new URL(u).host !== appHost);
    expect(offHost).toEqual([]);
    // The snapshot did render (so "nothing requested" is not "nothing shown").
    await expect(
      page.frameLocator('[data-testid="website-snapshot"]').getByText("Saved article"),
    ).toBeVisible();
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("the snapshot frame fills the reader pane and scrolls itself", async ({ page }) => {
  await boot(page);
  const long = Array.from({ length: 200 }, (_, i) => `<p>Paragraph ${i + 1}</p>`).join("");
  const sourceId = await importSnapshot(page, `${SNAPSHOT}${long}`);
  await openFromLibrary(page, sourceId);

  const frameEl = page.getByTestId("website-snapshot");
  await expect(
    page.frameLocator('[data-testid="website-snapshot"]').getByText("Saved article"),
  ).toBeVisible();
  const scroll = page.locator(`[data-testid="pane-scroll"][data-source-id="${sourceId}"]`);

  const frameBox = (await frameEl.boundingBox())!;
  const scrollBox = (await scroll.boundingBox())!;
  const pad = await scroll.evaluate((el) => {
    const cs = getComputedStyle(el);
    return {
      x: parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight),
      y: parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom),
    };
  });
  // The frame takes the pane's whole content box (2 px tolerance for rounding).
  expect(frameBox.width).toBeGreaterThanOrEqual(scrollBox.width - pad.x - 2);
  expect(frameBox.height).toBeGreaterThanOrEqual(scrollBox.height - pad.y - 2);
  expect(frameBox.height).toBeLessThanOrEqual(scrollBox.height + 1);

  // The pane itself does not scroll; the long snapshot scrolls inside the frame.
  const paneOverflow = await scroll.evaluate((el) => el.scrollHeight - el.clientHeight);
  expect(paneOverflow).toBeLessThanOrEqual(1);
  const inner = await frameEl.contentFrame().locator("html").evaluate((el) => ({
    scrollHeight: el.scrollHeight,
    clientHeight: el.clientHeight,
  }));
  expect(inner.scrollHeight).toBeGreaterThan(inner.clientHeight);
});
