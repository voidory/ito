# Working in this repo

ito is a local-first research reader: import a paper, highlight it, write pages
that quote it, find them again, back up. It runs as a static site on GitHub
Pages (`voidory.github.io/ito`); data stays in the browser and the backup file
is the sync. `docs/ARCHITECTURE.md` describes the code; read it before changing
module responsibilities, and update it in the same commit when its maintenance
contract applies. The Workbench is an observable store; do not add `bump()`
plumbing in new code.

## Decisions (owner)

- 2026-12-01 STAB A1–A4: PR #19 lands through PR #20; map exception for STAB-2/3
  only; drag membership changes only for categories drawn from their basin
  (interim; D3 open); website snapshots render sandboxed with no network.
- 2026-12-31 B1: a hub's "Open" docks its Connecting Page beside the map.
- 2026-12-31 B2 (resolves D2): static site on GitHub Pages; the backup file is
  the sync; Koofr sync, phone mode and the capture queue sit behind the Labs
  switch (Settings), off by default.
- 2026-12-31 B3: a fuzzy PDF identity match asks Replace or Keep both; exact
  bytes and the same DOI/ISBN stay automatic.
- 2026-12-31 B4: the live site is public, with the sample papers.
- 2026-12-31 C1–C3 (contents links, TOC-1 to TOC-4): ito detects a paper's
  contents page, checks each entry against the page it names and says why when
  it does not match; the person can fix or add links by hand. A wrong number
  follows the page where the heading was found. Hand-made links are stored on
  the Source (optional `contentsLinks`, no `SCHEMA_VERSION` change) and backed up.
- Still in force: RD-19 (the map is not redesigned or restyled outside an item
  that says so); LaTeX and chemistry work (`src/science/`, `src/pdf/tex*`) is
  paused unless asked.

## Parking rule

When a product question comes up that the brief or plan does not answer: keep
the existing behaviour, add one line to `docs/plan/parking-lot.md` (question,
options, what you did), and carry on. Stop and ask only when a change would
need the data model, `SCHEMA_VERSION`, the storage format, or an existing test
assertion.

## How work is done

- Plans and briefs: `docs/plan/` (usability plan, `STAB-handoff.md`,
  `LIVE-handoff.md`). Work by item ID, one commit per item, prefixed with the ID.
  Record any deviation in the usability plan's deviation log in the same commit.
- Test first: each change starts with a test that fails before it.
- Never use `force: true`, `test.fixme`, `test.skip`, `test.only`, longer
  timeouts or added retries to get a test green. Fix it or report it.
- UI changes need at least one Playwright assertion on real geometry; jsdom
  cannot see layout.
- CI is the oracle: report work as done only when the PR head's CI is green
  (`unit`, `e2e`, `smoke`, `benchmark`).
- Keep `data-testid`s; no new inline `style={{}}` beyond computed positions; no
  new runtime dependencies without the owner.
- Device-local state (Labs, backup reminder, sync config) lives in
  `localStorage` behind typed stores with try/catch, never in the synced brain.

## Environment notes

- Cloud sandbox: do not run `npx playwright install`. Export
  `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium` before running
  Playwright; every config then launches it with `--no-sandbox`.
- Checks: `npm run typecheck`, `npx vitest run`, `npx playwright test`,
  `npm run test:smoke` (the Pages build under `/ito/`, UI only),
  `npm run build:pages`.
- Identity matcher dry run on a folder of PDFs:
  `npx vite-node scripts/dev/identity-dryrun.ts <folder>`.
