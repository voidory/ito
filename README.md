# ito

A research reader that keeps every idea tied to its source: import a paper,
highlight it, write pages that quote it, and find those pages again from the
passage, the search box or the concept map.

**Use it:** <https://voidory.github.io/ito/> (runs in your browser; nothing
you import leaves it).

> **Back up.** Your papers and notes live only in this browser. Settings →
> Backup… → Export saves an `ito-backup-….ito.zip` file; keep it outside the
> browser (for example in your Koofr or cloud folder). Settings → Restore…
> brings it back, on this or another computer. Ito reminds you after 20
> unsaved changes or 3 days.
>
> **Labs** (Settings → Labs features) turns on experimental parts that do not
> work in a plain browser yet: Koofr sync, phone reading mode and the capture
> queue.

How it is built: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md). What is
planned: [`docs/plan/README.md`](docs/plan/README.md).

## Requirements

- Node 22 (see `.nvmrc`)

## Setup

```bash
npm install
npx playwright install chromium   # first run only, for e2e
```

## Scripts

| Command                 | What it does                                        |
| ----------------------- | --------------------------------------------------- |
| `npm run dev`           | Start the Vite dev server.                          |
| `npm run build`         | Type-check (`tsc --noEmit`) then `vite build`.      |
| `npm run typecheck`     | `tsc --noEmit` only.                                |
| `npm run test`          | Run Vitest (unit/integration) once.                 |
| `npm run test:watch`    | Run Vitest in watch mode.                           |
| `npm run test:e2e`      | Run Playwright (chromium) real-browser tests.       |
| `npm run test:smoke`    | The core loop on the Pages build (UI only).         |
| `npm run build:pages`   | Build for GitHub Pages (base `/ito/`).              |
| `npm run gen-fixtures`  | Regenerate the PDF test fixtures (see below).        |

## Test fixtures

Real PDFs with a selectable text layer live under `src/test/fixtures/` and are
generated reproducibly by `scripts/gen-fixtures.mjs` (pdf-lib):

- `sample-3page.pdf` — 3+ pages of ordinary selectable text.
- `sample-multicol.pdf` — a two-column layout.
- `sample-rotated.pdf` — rotated pages (90/180/270).

Regenerate with:

```bash
npm run gen-fixtures
```

The generated PDFs are committed for test stability.

## Layout

- `src/model/` — section-20 data contract types + durable ids.
- `src/storage/` — `StorageAdapter` interface + `IndexedDbStorageAdapter` (local) + `KoofrStorageAdapter` (remote WebDAV).
- `src/app/` — app shell, the headless `Workbench` state core, and the React views.
- `src/test/` — Vitest tests + fixtures.
- `e2e/` — Playwright real-browser tests.
- `scripts/` — fixture generation.
- `docs/` — decisions (ADRs), plan, backlog, requirement→test map.

**New to the codebase? Read `docs/ARCHITECTURE.md`** — the living core-architecture
reference (data/app separation, the Workbench observable store, storage adapters,
sync, the test-API gate). Keep it updated on every structural change.
