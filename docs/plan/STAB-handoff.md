# STAB: stabilise the baseline

Handoff brief for an autonomous agent team. Repository `voidory/ito`. Written 1 December 2026 from the repository review of 29 November. **Do not start until the owner has confirmed section 2.**

## 0. Outcome

One pull request into `main` that:

1. brings in PR #19 and the 16 November planning documents;
2. fixes the concept-map regression PR #19 introduced;
3. closes the script-injection path through website snapshots;
4. stops a node drag from silently removing category membership;
5. asks the browser to keep Ito's data, and shows whether it agreed;
6. lets Playwright use whatever Chromium a sandbox provides.

When it merges, `main` runs browser tests in CI with zero failures, no longer ships the test API in production builds, and its plan documents match the code.

## 1. Facts the team can rely on (verified 29 November)

- `main` at `9b91ce3`: typecheck clean; Vitest 118 files, 1,024 tests pass; Playwright 100 of 100 pass; build passes. CI runs no browser tests.
- PR #19 (`m21-ui-ux-priorities` at `b9115ae`, 32 commits, open) adds `.github/workflows/ci.yml` (typecheck, Vitest, build, Playwright). It gates `window.__ito` behind `VITE_ITO_TEST_API=1`, removes auto-seeded sample papers, and makes the Workbench an observable store. It also persists the sync settings and adds `docs/ARCHITECTURE.md`. Its CI is red because 6 browser tests fail.
- The planning branch `claude/determined-fermi-k0syld` at `d3672c4` is `main` plus PR #19 (merge commit `1c7cbcf`) plus `docs/plan/` and `CLAUDE.md`. On it: Vitest 120 files, 1,040 tests pass; Playwright 100 pass, 6 fail.
- **The 6 failures are a real regression, not flakiness.** The failing tests are `e2e/concept-network.spec.ts` at lines 200, 300 and 383, and `e2e/m21-ui-ux.spec.ts` at lines 61, 102 and 126. PR #19 renders `.nodes-accessible-controls` and both `.nodes-selection-actions` panels as HTML inside `<svg>` in `src/app/NodesCanvas.tsx` (`<svg>` near line 1106, `</svg>` near line 1641). Children of an SVG element are created in the SVG namespace, so these elements get no layout (measured 0×0) and no button semantics. Selecting a hub does work: its `hub-group` gets `data-selected="true"`.
- **A drag can drop membership.** At the end of a node drag, `NodesCanvas` calls `wb.syncNodeBasinMembership(pageId, pos)`. That function tests each category's `resolveBasin(cat.basin, index, n)`, which is the stored basin or a default ellipse. A category with members and no stored basin is drawn as a hull around its members (the `memberPts.length > 0 && cat.basin == null` branch of `buildScene` in `src/network/scene.ts`). So the tested shape and the drawn shape differ. In probes, a 2 px nudge removed 2 of 4, 6 of 6, 6 of 9 and 6 of 12 members from their only category.
- **Snapshots can run script.** Website snapshots are cleaned by regex (`sanitizeSnapshotBytes` in `src/app/workbench.ts`; `sanitizeSnapshotHtml` in `src/app/reader/overlayShared.ts`). They are then injected with `dangerouslySetInnerHTML` in `src/app/reader/SourcePane.tsx` (`data-testid="website-snapshot"`). The payload `<img/onerror=…>` passes both cleaners.
- **Snapshot text cannot be highlighted today.** `SourcePane`'s `onMouseUp` only anchors a selection inside a rendered PDF page. Moving snapshots into a frame therefore removes no working feature.
- Nothing calls `navigator.storage.persist()`. The brain and the PDFs exist only in IndexedDB.
- Playwright 1.65 is pinned and expects Chromium build 1254. Cloud sandboxes may ship a different build (Claude cloud sandboxes: `/opt/pw-browsers/chromium`). Never run `npx playwright install` where the download host is blocked.

## 2. Owner confirmations required before work starts

No work package may start while one of its assumptions is unconfirmed.

| ID | Assumption | Needed by |
|---|---|---|
| A1 | This PR brings PR #19 and the planning documents into `main` through the planning branch. PR #19 is then closed as merged here. | all |
| A2 | Exception to decision RD-19 ("the map is not touched"): STAB-2 and STAB-3 may change `NodesCanvas.tsx`, `network.css` and the two membership functions in `workbench.ts`, only as specified below. No visual redesign. | STAB-2, STAB-3 |
| A3 | Interim membership rule: a drag can change a category's members only when that category is drawn from its basin. The long-term model (review decision D3) stays open. | STAB-3 |
| A4 | Website snapshots render in a sandbox with no scripts and no network access, so remote images in saved pages stop loading. This matches D11: the live URL is never fetched. | STAB-4 |

## 3. Rules for this PR

1. Branch `m22-stabilise-baseline` from `origin/claude/determined-fermi-k0syld` (`d3672c4`), with a pull request into `main`. The owner merges it with a merge commit, not a squash, so PR #19's commits keep their hashes.
2. Each work package lands as one commit, or a short series, with messages prefixed `[STAB-n]`.
3. **Test first.** Each fix starts with a test that fails on the branch tip. Its commit message names the test, then the fix makes it pass.
4. **Never** use `force: true`, `test.fixme`, `test.skip`, `test.only`, longer timeouts or added retries to get a test to pass. If a test cannot pass honestly, stop and report (section 7).
5. A UI fix needs at least one Playwright assertion on real geometry, using bounding boxes. jsdom tests cannot see layout.
6. Keep every `data-testid`. Add no new inline `style={{}}` except computed positions. Add no runtime dependency. Do not change `SCHEMA_VERSION`, the storage adapters' record format or the synced data shape.
7. Do not touch the LaTeX and chemistry code, which is paused: `src/science/`, `src/pdf/tex*`, `src/pdf/mathLayout.ts`, `src/pdf/pageMathModel.ts`. Do not touch the Koofr sync code either.
8. Follow `CLAUDE.md` and §0 of `docs/plan/usability-plan.md` (the fidelity contract), except where this brief grants an exception. Record every exception in the plan's deviation log; STAB-6 collects them.
9. Run e2e with `export PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=<your Chromium>` once STAB-1 has landed. If your sandbox has no usable Chromium, the PR's CI is the browser-test oracle: push, then read the CI log.

## 4. Work packages

STAB-1 comes first, because the others need it to run browser tests. STAB-2 to STAB-5 are independent: each runs on its own branch cut from the STAB-1 commit, and the lead merges them in numeric order. STAB-6 comes last.

### STAB-1 Playwright uses a provided browser (plan item RU-0.2)

**Files:** `playwright.config.ts`, `playwright.benchmark.config.ts`, `CLAUDE.md` (environment notes).

**Do**

- When `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` is set, add `launchOptions: { executablePath, args: ["--no-sandbox"] }` to `use` in both configs. In the benchmark config, keep `ITO_CHROMIUM_PATH` working as an alias.
- When the variable is unset, nothing changes. GitHub CI installs its own browser.

**Accept**

- `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium npx playwright test e2e/ready.spec.ts` passes in a Claude cloud sandbox.
- With the variable unset, `npx playwright test --list` lists the same 106 tests as before.

**Effort:** under an hour.

### STAB-2 Draw the map's action panels and keyboard targets as real HTML

This fixes PR #19's six failures.

**Files (exclusive):** `src/app/NodesCanvas.tsx`, `src/app/network.css`, `e2e/concept-network.spec.ts`, `e2e/m21-ui-ux.spec.ts`, new `e2e/map-overlay.spec.ts`.

**Do**

1. Test first, in `e2e/map-overlay.spec.ts`. Use `test.use({ reducedMotion: "reduce" })`, because idle animation makes nodes "not stable" for Playwright.
   - Select a hub, then a node. The panel (`selected-hub-actions`, `selected-node-actions`) must have width and height above 0 and lie inside `nodes-canvas`. Its nearest edge must be within 40 CSS px of the selected element's on-screen centre, measured with `getBoundingClientRect` on the hub path or node group.
   - Repeat after one pan and one zoom step, at a 1280×800 and an 800×1000 viewport. The SVG letterboxes, so both shapes matter.
   - Keyboard: Tab reaches a button named "Select node \<title\>", and Enter selects that node (`data-selected="true"` on its `graph-node`).
   - All of these fail on the branch tip.
2. Move `.nodes-accessible-controls` and both `.nodes-selection-actions` blocks out of `<svg>…</svg>`. Render them as siblings of the `<svg>` inside `nodes-canvas-shell`, and give the shell `position: relative`. Take a screenshot before and after to check that the creation bar and the zoom controls have not moved.
3. Position each panel from the SVG's real screen transform. The SVG uses `preserveAspectRatio="xMidYMid meet"`, so `selectionActionStyle`'s viewBox percentages are only right when the canvas and the viewBox have the same aspect ratio. Use `svg.getScreenCTM()`, or the equivalent meet scale and offsets, to turn the scene point into shell pixels. Update it on pan, zoom and resize.
4. In `e2e/concept-network.spec.ts`, replace the three `scrollIntoViewIfNeeded()` + `click({ force: true })` pairs that PR #19 added with a plain `click()`. Keep `test.use({ reducedMotion: "reduce" })` in `e2e/m21-ui-ux.spec.ts`, which is legitimate.

**Accept**

- The six previously failing tests pass with no other assertion changes. The new spec passes. The full browser suite has 0 failures.
- Node, hub and category rendering, the layout, the hit-testing and the click routing are unchanged. Put a screenshot pair (hub selected, before and after) in the PR body.

**Effort:** half a day to a day.

### STAB-3 A drag never removes membership the user cannot see

**Files (exclusive):**
- `src/app/workbench.ts`, only `syncNodeBasinMembership` and `placeNodeInSubjects`;
- one shared helper in `src/network/basin.ts`, plus its use in `src/network/scene.ts`;
- `src/app/testApi.ts` and `e2e/ito-globals.d.ts`, for the `placeNodeInSubjects` return type only;
- new `src/app/workbench.basinMembership.test.ts`.

**Do**

1. Test first. Open a real Workbench with `InMemoryStorageAdapter`. Create 2 to 4 categories with 2 or 3 member pages each, and no stored basin. Compute positions with `buildScene` from `src/network/scene.ts`, call `syncNodeBasinMembership(pageId, { x: x + 2, y: y + 2 })` for every member, and assert that membership is unchanged. This fails today.
2. Add one pure helper that `scene.ts` and the Workbench both use. A category is **drawn from its basin** when it has a stored `basin`, or when none of its members is visible. This is the exact inverse of the hull branch in `buildScene`.
3. `syncNodeBasinMembership` adds or removes membership only for categories drawn from their basin, and leaves all other categories as they are.
4. In `placeNodeInSubjects`, if the computed point is not inside every target basin, move nothing, change nothing and return `null`. Test it with two basins that do not overlap.

**Accept**

- The new tests pass. `src/app/m13SpatialOntology.test.ts` passes unchanged: categories with explicit basins, and an empty category's default basin, still gain and lose members.
- A comment at the helper names review decision D3 as the open question.

**Effort:** two to four hours.

### STAB-4 Website snapshots render in a sandbox

**Files (exclusive):** `src/app/reader/SourcePane.tsx` (the website block and its comment), `src/app/reader/overlayShared.ts` (comment only), `src/app/editor.css` (the reader's stylesheet, for the frame's size), new `e2e/snapshot-sandbox.spec.ts`.

**Do**

1. Test first, in `e2e/snapshot-sandbox.spec.ts`. Import a website with `window.__ito.importWebsiteSource`, using the snapshot `<p>Saved article</p><img/onerror="window.__snapshotScript=1" src=x>`, and open it from its Library row. After 500 ms, assert that `window.__snapshotScript` is undefined in the page. Assert that "Saved article" is visible inside the snapshot frame (`page.frameLocator('[data-testid="website-snapshot"]')`). Before relying on the payload, check that it survives the import-time cleaner. This fails today.
2. Render the snapshot as `<iframe data-testid="website-snapshot" sandbox="" referrerpolicy="no-referrer" srcdoc=…>`. The empty `sandbox` value allows no scripts, no same-origin access, no forms, no popups and no top-level navigation. Put `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:">` first in the document, so it loads nothing from the network. The frame fills the pane and scrolls itself.
3. Leave both regex cleaners unchanged: the import one shapes the stored bytes and `versionHash`. Comment them as cosmetic, not a security boundary. Correct the `SourcePane` comment that says snapshots render "with full selection/highlighting".
4. In the same spec, assert that rendering the snapshot requests nothing from any host other than the app's own.

**Accept:** the new spec passes, `e2e/zotero-website.spec.ts` passes, and no other spec changes.

**Effort:** about half a day.

### STAB-5 Ask the browser to keep Ito's data, and say whether it agreed

**Files (exclusive):** new `src/storage/persistence.ts` with a unit test, `src/app/Library.tsx` (import handlers only), `src/app/BackupExportModal.tsx`.

**Do**

1. In `persistence.ts`, write `requestPersistentStorage()` and `persistentStorageState()`. Both resolve to `"persistent" | "best-effort" | "unsupported"` and wrap `navigator.storage.persist()` and `persisted()` in try/catch.
2. At the start of the PDF and folder import handlers, inside the user's own action and before the import is awaited, call `requestPersistentStorage()` once per session unless storage is already persistent. Never call it at startup, because Firefox shows a permission prompt.
3. The backup dialog shows one line with `data-testid="storage-persistence-status"`:
   - "Your browser keeps Ito's data until you clear it." when storage is persistent;
   - "Your browser may clear Ito's data when space runs low. Keep backups." when it is best-effort;
   - nothing when the API is unsupported.

**Accept:** unit tests cover the three states with a mocked `navigator.storage`. An e2e step imports a fixture, opens the backup dialog and finds the status line. Do not assert which state appears; Chromium decides by its own heuristics.

**Not in scope:** backup reminders, the File System Access API, and anything that depends on where Ito runs (review decision D2).

**Effort:** two to three hours.

### STAB-6 Bring the records up to date

**Files:** `docs/plan/usability-plan.md`, `docs/plan/README.md`, `docs/plan/REVIEW-LOG.md`, `CLAUDE.md`, `docs/ARCHITECTURE.md`, `README.md`, and `docs/UI_AUDIT.md` if one of its items is affected.

**Do**

- In the usability plan:
  - Tracker: RU-0.2 done by STAB-1; RU-0.5 dropped, superseded by STAB-2.
  - Deviation log: one entry each for A1 to A4, and one correcting the baseline (the six failures were a PR #19 regression, with the root cause from section 1).
  - Update §1.1 to this PR's final numbers.
  - Register: DEC-1 resolved (fixed, then merged); EVAL-1 closed.
- In `CLAUDE.md`:
  - The browser variable now works.
  - Failing browser tests are fixed or reported, never quarantined.
  - The RD-19 exception granted to STAB-2 and STAB-3.
- In `docs/ARCHITECTURE.md`, as its maintenance contract requires: sandboxed snapshot rendering, the storage persistence request, and the membership rule.
- In `README.md`, replace "M0 scaffold" with one accurate status line and a link to `docs/ARCHITECTURE.md`.
- Do not rewrite or delete `docs/MASTER_SPEC_V4.md`, the milestone matrix or any other document. That waits for review decision D6.

**Effort:** one to two hours.

## 5. Team and file ownership

| Role | Owns | Duties |
|---|---|---|
| Lead (integrator) | STAB-1, STAB-6, the PR | Cuts the branch, records the baseline, merges packages in order, runs the final gates, writes the PR body |
| Agent A | STAB-2 | The files listed for STAB-2 only |
| Agent B | STAB-3 | The listed functions only |
| Agent C | STAB-4 | The files listed for STAB-4 only |
| Agent D | STAB-5 | The files listed for STAB-5 only |
| Reviewer | Read-only until the final gate | Checks each package against its acceptance list and section 3, searches the diff for forbidden patterns, reruns the full gates, looks at the screenshots |

No two implementers share a file. An agent that needs another agent's file stops and asks the lead.

**Baseline check before any change.** On the new branch the lead must see Vitest 120 files and 1,040 passed, and Playwright 100 passed and exactly the six listed failures. If the numbers differ, stop and report before going further.

## 6. Gates

For each package, before handing it to the lead:

```
npm run typecheck
npx vitest run <the package's test files>
npx playwright test <the package's specs>
```

Final, on the PR branch:

```
npm run typecheck
npx vitest run                      # 1,040 + new tests, 0 failed
npx playwright test                 # 106 + new tests, 0 failed, 0 flaky
npm run build
git diff origin/main...HEAD -- e2e | grep -nE '^\+.*(force: true|test\.(fixme|skip|only))'
                                    # must print nothing
```

On the PR itself, the `unit` and `e2e` jobs of the CI workflow and the LaTeX benchmark workflow must all be green.

The PR body has one section per STAB item, each giving what changed, the test that failed and now passes, and the evidence. It also restates A1 to A4 and includes the before and after map screenshots and the final gate numbers.

## 7. Stop and report

Do not improvise. Stop the package, push the branch as it is, and write what you found in the PR description if:

- after STAB-2, one of the six tests still fails for a reason other than the overlay;
- a fix needs a change to hit-testing, layout, node rendering, the data model, `SCHEMA_VERSION` or the storage format;
- an existing test assertion would have to change beyond what this brief lists;
- something turns out to depend on snapshot HTML living in the main document;
- a package takes more than twice its estimate.

## 8. Owner actions (not for agents)

1. Before work starts: confirm A1 to A4.
2. After merging: make the `unit` and `e2e` CI jobs required checks on `main`. Check that GitHub shows PR #19 as merged; GitHub usually does this when a PR's commits reach its base branch, and if not, close it with a link.
3. Delete branches that are merged or duplicated:
   - merged into `main`: `m2-concept-network`, `m4-m5-koofr-mobile-captures`, `m6-m7-history-zotero-polish`, `m9-reader-rework`, `m10-structural-unification`, `m11-reader-selection-popover-fixes`, `m12-pdf-identity-sync`, `m13-spatial-ontology-basins`, `m14-m16-overnight-overhaul`, `m17-scientific-reflow-and-cache`, `m18-scientific-recognition`, `m19-feat-005c-independent-validation`, `m20-node-interactions`;
   - duplicated or trivial: `claude/sharp-einstein-o4i7um`, `m17-playtest-science`, `m3-backup-recovery`, `m8-real-browser-ux-overhaul`;
   - contained once this PR merges: `m21-ui-ux-priorities`, `claude/determined-fermi-k0syld`.
   Keep `v2-m1`, `m21-optical-precision-highlights`, `fix-rotated-pdf-selection` and `m0-m1-reader-concept-network` until you have decided on them.
4. Next decisions: D2 (where Ito runs) and D3 (the map membership model). The next PR is compare-and-swap on save (architecture proposal Move 5a, with the corrections in its §11), so a second window cannot silently erase the first.

## 9. Out of scope

Multi-window compare-and-swap (next PR), usability plan Phases 1 to 3, tabs, the back stack, the map redesign, schema v3, LaTeX and chemistry work, Koofr sync and the phone, deleting documents, and dependency upgrades.
