# LIVE: make ito a usable application

Handoff brief for an autonomous agent team. Repository `voidory/ito`. Written 31 December 2026. It follows the stabilisation brief (`docs/plan/STAB-handoff.md`, PR #20) and borrows what worked in the owner's other projects (Y2S1, Y2S2). **Do not start until the owner has confirmed section 2.**

## 0. Outcome

One pull request after PR #20 that turns ito from a tested codebase into an application the owner uses every week:

1. ito is live on GitHub Pages and updates on every merge to `main`;
2. the backup file is the sync, and the app prompts for a backup before data is at risk;
3. features that cannot work in a browser today (Koofr sync, phone mode, the capture queue) are hidden under a Labs switch;
4. importing a PDF can no longer silently overwrite a different paper;
5. one smoke test runs the core loop on a production build and gates every merge.

The core loop is: **import a paper → highlight → write a page that quotes it → find the page again → back up.** Anything outside it waits until the owner has used the loop for two weeks (section 8).

## 1. Facts the team can rely on (checked 31 December)

- `main` is at `9b91ce3` (15 Nov). PR #20 (`m22-stabilise-baseline`, head `e972a8e`) is open. CI on its head: `unit` green, `e2e` 114 passed and 2 failed, `benchmark` red. The stabilisation agent has been waiting since 2 December on one owner decision (assumption B1).
- GitHub's default branch is still `m0-m1-reader-concept-network`. GitHub Pages is enabled, but no workflow builds the app. What Pages serves now is unverified.
- ito has never been deployed. The browser cannot reach Koofr: on 8 November its WebDAV endpoint answered the CORS preflight with `401` and no `Access-Control-Allow-*` headers (`docs/spikes/koofr-access.md`). All sync code has run only against an in-memory fake.
- Since PR #19, a normal build does not install `window.__ito`; the e2e build opts in with `VITE_ITO_TEST_API=1`.
- Backups exist: `Workbench.exportBackup` (`src/app/workbench.ts`), opened from Settings → Backup… (`open-backup-export`). Restore is Settings → Restore… (`open-restore-input`). A failed save shows the R12 banner (`saveError` in the Workbench snapshot, rendered in `App.tsx`).
- STAB-5 (in PR #20) asks the browser for persistent storage on import, and the backup dialog shows whether it was granted (`storage-persistence-status`).
- **Silent overwrite.** `Workbench.reconcileOrAttachSource` runs `matchExistingSource` (`src/pdf/fingerprint.ts`) against every PDF source. On any match it writes the new bytes over the existing source's asset (`writeAsset(existing.assetId, …)`). The `textbook` tier needs only a 35% overlap of two small text sketches (16 sampled 5-word shingles plus 8 sentence hashes) and no filename agreement. So a different paper with shared boilerplate replaces the old one, and the old PDF bytes are lost. This was seen during STAB: importing `sample-multicol.pdf` turned the `sample-3page` row from 3 pages into 1.
- The Settings menu (`SettingsMenu` in `src/app/App.tsx`) holds Configure Sync…, Publish, Refresh, Backup…, Restore… and Mobile (`toggle-mobile-mode`). The header has the `SyncBanner` (its badge reads "Stale" at every boot, finding F6) and a Captures view tab (`viewMode === "captures"`).
- The repository holds 35 benchmark PDFs under `src/science/research/latex/`, all typeset by one harness. They share a page template, which makes them a good adversarial set for the identity matcher.

## 2. Owner confirmations required before work starts

| ID | Assumption | Needed by |
|---|---|---|
| B1 | In PR #20, a hub's "Open" menu item keeps docking the connecting page beside the map. `e2e/m21-ui-ux.spec.ts:161` changes to the same checks as `context-menu.spec.ts`. | LIVE-0 |
| B2 | Where ito runs (decision D2): a static web app on GitHub Pages at `voidory.github.io/ito`. Data stays in the browser, and the backup file is the sync (save it into a Koofr-synced folder by hand). Koofr publish/refresh, phone mode and the capture queue go under Labs, off by default. Their code stays. | LIVE-1, 3, 4 |
| B3 | A fuzzy PDF match (`textbook` or `revised-draft` tier) asks before replacing. Exact-bytes and same-DOI/ISBN matches stay automatic. | LIVE-5 |
| B4 | The live site is public, with the sample papers (DEC-12). The repository is already public, and no user data leaves the browser. | LIVE-1 |

## 3. Rules for this PR

1. **LIVE-0 first.** Then branch `m23-make-usable` from `main` once PR #20 is merged, and open the pull request into `main`. Messages are prefixed `[LIVE-n]`.
2. **Test first.** Each change starts with a test that fails before it, named in the commit message.
3. **CI is the oracle.** Report a package as done only when the PR head's CI is green (`unit`, `e2e`, `benchmark` and the new smoke job). The sandbox's Chromium may differ from CI's; local passes are not proof.
4. Never use `force: true`, `test.fixme`, `test.skip`, `test.only`, longer timeouts or added retries to get a test to pass.
5. **Parking rule.** When a product question comes up that this brief does not answer: keep the existing behaviour, add one line to `docs/plan/parking-lot.md` (question, options, what you did), and carry on. Stop only for the triggers in section 7.
6. Do not change `SCHEMA_VERSION`, the storage record format or the synced data shape. Device-local state goes in `localStorage` behind a small typed store with defaults and try/catch (usability plan, Appendix B.3.2).
7. Do not touch `src/science/`, `src/pdf/tex*`, `mathLayout.ts` or `pageMathModel.ts`. Do not delete or change the Koofr, phone or capture code: LIVE-4 only hides its entry points.
8. Keep every `data-testid`. Add no new inline `style={{}}` except computed positions, and no new runtime dependency.
9. Update `docs/ARCHITECTURE.md` in the same commit when a change meets its maintenance contract.
10. In a sandbox, run e2e with `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` set (Claude cloud: `/opt/pw-browsers/chromium`).

## 4. Work packages

### LIVE-0 Finish and land PR #20

**Owner of the work:** the lead, on `m22-stabilise-baseline`.

**Do**
1. `playwright.benchmark.config.ts`: build with `VITE_ITO_TEST_API=1`, as `playwright.config.ts` does. The benchmark fails today because `window.__ito` is undefined.
2. B1: in `e2e/m21-ui-ux.spec.ts:161`, replace the `view-files` assertion with the `context-menu.spec.ts` checks (`nodes-page-dock` visible, its `data-page-id` equal to the relationship's explanatory page).
3. STAB-4: CI's Chromium still fetched `/x` and `/remote.png` from a snapshot. Before building `srcdoc`, parse the snapshot with `DOMParser` and remove or neutralise everything that loads a resource: `src`, `srcset`, `poster`, `<link>`, `url()` in style attributes and `<style>`, and `iframe`/`object`/`embed`. Also rewrite every `<a>` so it cannot navigate the frame. Keep the sandbox and the meta CSP as extra layers. `snapshot-sandbox.spec.ts` must pass unchanged.
4. Record all three in the plan's deviation and review logs.

**Accept:** CI on the PR #20 head shows `unit`, `e2e` and `benchmark` all green. Ask the owner to merge it with a merge commit.

### LIVE-1 Deploy to GitHub Pages

**Files (Agent A):** `vite.config.ts`, new `.github/workflows/pages.yml`, `README.md` (live link).

**Do**
1. Make the build work under a project path. Read the base from `ITO_BASE` (default `/`) and set `ITO_BASE=/ito/` in the Pages workflow. Check that the pdf.js worker, the fixtures (imported with `?url`) and every asset load under `/ito/`. Leave the `pdf-anchor-spike` entry out of the Pages build.
2. Add `pages.yml`, modelled on Y2S2's: on push to `main` and manual dispatch; least-privilege permissions (`contents: read`, `pages: write`, `id-token: write`); one deployment at a time; `npm ci`, then `npm run build` with `ITO_BASE=/ito/`; upload `dist/`; deploy with `actions/deploy-pages`. Build without `VITE_ITO_TEST_API`, so the test API never ships.
3. Owner action (section 8): Settings → Pages → Source: GitHub Actions.

**Accept:** a Pages build of the PR's head succeeds as an artifact in CI. A production build served under `/ito/` passes LIVE-2's smoke test.

### LIVE-2 Smoke test the core loop

**Files (Agent A):** new `e2e/smoke.spec.ts`, a new `smoke` job in `.github/workflows/ci.yml`, a Playwright config entry that builds with `ITO_BASE=/ito/` and no test API.

**Do:** drive the production build through the UI only (no `window.__ito`, which must be undefined):
1. Load `/ito/`, import `sample-12page-figure.pdf` through `import-pdf-input`, and open it.
2. Pick the Highlight tool and drag over a line; the highlight exists.
3. Create a new subject from that highlight through its menu, and type a sentence in the page.
4. Reload: the paper, the highlight and the page with its quote are still there.
5. Search for a word from the sentence: the page is found and opens.
6. Download a backup through Settings → Backup…. In a fresh browser context, restore it through Restore…; sources, annotations and pages match the counts before.
7. At 1024×768 and 1440×900, no horizontal page overflow on the Library, the Reader and the page view. No console errors during the run.

**Accept:** the spec fails before LIVE-1 (base path) and passes after it. The `smoke` job is green on the PR. Make it one of the checks to require (owner action).

### LIVE-3 Backups as the sync

**Files (Agent B):** new `src/app/backupReminder.ts` with its unit test, `src/app/App.tsx` (prompt and banner wiring), `src/app/BackupExportModal.tsx` (records the backup).

**Do**
1. A device-local store (`localStorage`, key `ito.backup.v1`) of `lastBackupAt` and `revisionsAtLastBackup` (the length of the brain's `revisions` then). Downloading a backup, or restoring one, updates it.
2. The rule, as in Y2S2: prompt when 20 or more revisions have been made since the last backup, or when any change is older than 3 days without a backup. Show it at a calm moment (opening the Library, or closing a paper), never mid-typing, and at most once a day after "Later".
3. The prompt says how much is unsaved and offers **Download backup** (opens the existing dialog) and **Later**.
4. The R12 save-error banner gains a **Download a backup now** button.
5. If storage is not persistent (STAB-5's state), the backup dialog line already says so; the prompt repeats it.

**Accept:** unit tests cover the rule (thresholds, 3-day clock, "Later" snooze, restore counts as a backup). An e2e test makes 20 changes, sees the prompt, downloads, and the prompt is gone.

### LIVE-4 Labs switch

**Files (Agent B, after LIVE-3):** new `src/app/labs.ts` with its unit test, `src/app/App.tsx` (menu, header, view tabs), `e2e/helpers.ts` (a helper to turn Labs on).

**Do**
1. `labs.ts`: a typed device-local flag (`localStorage` key `ito.labs.v1`, default off).
2. Settings gets a **Labs features** toggle that says what it adds ("Koofr sync, phone reading mode, capture queue — experimental").
3. With Labs off: hide Configure Sync…, Publish and Refresh, the `SyncBanner` (and with it the misleading "Stale" badge, F6), the Mobile item and the Captures tab. With Labs on, everything behaves as today.
4. Specs that drive those features (`koofr-mobile-sync`, `mobile-captures` and any other) turn Labs on through the helper before loading. That is a setup change; their assertions stay the same.

**Accept:** unit test for the flag. An e2e test checks that the controls are absent by default and present with Labs on. The full browser suite stays green.

### LIVE-5 Ask before replacing a paper

**Files (Agent C):** `src/app/workbench.ts` (`reconcileOrAttachSource` and its callers in the import paths), `src/app/Library.tsx` (import handlers and a confirmation dialog), `scripts/gen-fixtures.mjs` (a fixture pair), new tests.

**Do**
1. Test first. Generate two different PDFs that share a page of boilerplate (same header, same licence paragraph, different body) and exceed the `textbook` threshold. Import the first, then the second. Today the second silently replaces the first, and the first's stored bytes change (compare the asset's sha256).
2. Split matching from acting. `reconcileOrAttachSource` (or a new pure step before it) returns the decision with its tier and reason. `exact-bytes` and `canonical-id` keep today's behaviour. For `textbook` and `revised-draft` it returns a pending match without writing anything.
3. The import UI shows: "This looks like a new version of *\<title\>* (\<reason in plain words\>)." with **Replace** (today's behaviour: the stored PDF is replaced, annotations re-anchored) and **Keep both** (import as a new paper). A folder import shows one dialog listing every pending match.
4. Keep both leaves the existing source and its bytes untouched.

**Accept:** the fixture test passes: Keep both gives two sources and the first asset's sha256 is unchanged; Replace gives today's result. The existing identity tests (`workbench.rehydrate.test.ts`, the M12 tests) pass unchanged, except where they drive a fuzzy tier through the UI. There they confirm Replace explicitly, which is a setup change; note it in the deviation log.

### LIVE-6 Identity matcher dry run

**Files (Agent C):** new `scripts/dev/identity-dryrun.ts`, a short report at `docs/plan/identity-dryrun.md`.

**Do**
1. A script that takes a folder of PDFs, extracts page text with pdf.js in Node (the legacy build, as `texExtraction.corpus.test.ts` does), computes each file's signature as the import path does, and runs `matchExistingSource` on every pair.
2. It prints each pair that any tier would match, with tier, Jaccard and shared count, plus totals.
3. Run it on the 35 benchmark PDFs and the fixtures, and record the result in the report. Name every pair that would match but is a different document.
4. Do not change the thresholds. The report proposes, and the owner decides (parking rule). The owner will also run it on their own papers folder.

**Accept:** the script runs with `npx vite-node scripts/dev/identity-dryrun.ts <folder>`, and the report exists with real numbers.

### LIVE-7 Records

**Files (lead):** `README.md`, `CLAUDE.md`, `docs/ARCHITECTURE.md`, `docs/plan/usability-plan.md`, new `docs/plan/parking-lot.md`.

**Do**
- `README.md`: what ito is in three lines, the live link, how to back up and restore, and that Labs features are experimental.
- `CLAUDE.md`: keep it short (aim under 80 lines). Add a dated **Decisions** list (D2 resolved by B2; B1, B3, B4) and the parking rule. Point to `ARCHITECTURE.md` and the plan for everything else.
- `docs/ARCHITECTURE.md`: the Pages deployment and base path, the backup reminder store, the Labs flag, and the import confirmation step.
- Usability plan: tracker and deviation log (F6 hidden under Labs; D2 resolved; RU-0.2 and RU-3.3 already done).

## 5. Team and file ownership

| Role | Owns | Notes |
|---|---|---|
| Lead | LIVE-0, LIVE-7, the PR | Merges packages in numeric order, runs the final gates, writes the PR body |
| Agent A | LIVE-1, LIVE-2 | Build config, workflows, smoke spec |
| Agent B | LIVE-3, then LIVE-4 | The only agent that edits `App.tsx` |
| Agent C | LIVE-5, LIVE-6 | The only agent that edits `workbench.ts` and `Library.tsx` |
| Reviewer | Read-only until the final gate | Checks each package against its acceptance list and section 3, and looks at the deployed build's screenshots |

No two agents share a file. If one needs another's file, it asks the lead.

## 6. Gates

Per package: `npm run typecheck`, the package's Vitest files, the package's specs.

Final, on the PR branch, then confirmed in CI:

```
npm run typecheck
npx vitest run
npx playwright test
npm run build
ITO_BASE=/ito/ npm run build      # the Pages build
git diff origin/main...HEAD -- e2e | grep -nE '^\+.*(force: true|test\.(fixme|skip|only))'   # prints nothing
```

The PR body has one section per LIVE item (what changed, the test that failed and now passes, the evidence), restates B1 to B4, and links the Pages preview artifact.

## 7. Stop and report

Stop the package, push it as it is, and write the finding in the PR description if:
- a change would need the data model, `SCHEMA_VERSION` or the storage format;
- an existing test assertion must change beyond what this brief lists;
- the pdf.js worker or another asset cannot load under `/ito/` without a change to `src/pdf/`;
- LIVE-6 finds that the benchmark PDFs or fixtures produce false matches in the `canonical-id` or `exact-bytes` tiers (those stay automatic, so that would be a correctness bug);
- a package takes more than twice its estimate.

## 8. Owner actions (not for agents)

1. Before work starts: confirm B1 to B4. Change GitHub's default branch to `main`.
2. When LIVE-1 lands: Settings → Pages → Source: **GitHub Actions**.
3. After merge: make `unit`, `e2e` and `smoke` required checks on `main`.
4. Run LIVE-6's script on your own papers folder and read the report.
5. **Use ito for two weeks** on real papers. Add every friction point to `docs/plan/parking-lot.md` as one line. The next PR is chosen from that list together with the usability plan (find across the document, reading position, popovers), not from the old milestone spec.
6. Delete the merged and duplicate branches listed in `STAB-handoff.md` §8.3.

## 9. Out of scope

Koofr transport (a relay or a desktop wrapper), phone layout, tabs and the back stack, the map redesign (do it later as prototype rounds first, as Y2S2 did its layouts), schema v3, multi-window compare-and-swap, LaTeX and chemistry work, and dependency upgrades.

## Effort

LIVE-0 half a day; LIVE-1 half a day; LIVE-2 half a day to a day; LIVE-3 half a day; LIVE-4 half a day; LIVE-5 about a day; LIVE-6 half a day; LIVE-7 two hours. About 4 agent-days in total, roughly 1.5 days with three agents in parallel. Rough and unmeasured.
