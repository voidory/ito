# ito — Core Architecture Reference

> **Living document.** This is the canonical map of how ito is built. It is meant
> to be *read before* and *updated with* every change that touches the shape of
> the system.
>
> **Maintenance contract (update on every merge):** if your change alters any of
> the following, update the relevant section in the SAME PR:
> - a module's responsibility or a new top-level `src/` area;
> - the data contract (`src/model/types.ts`) or `SCHEMA_VERSION`;
> - the `StorageAdapter` interface or a storage back-end;
> - the Workbench ↔ React state/re-render contract;
> - how persistence, sync, or the test API are wired;
> - a cross-cutting invariant or a "gotcha" future work should know.
>
> Keep it concise and current — a stale architecture doc is worse than none.
> Last reviewed: 2026-12-01 (STAB PR: snapshot sandbox, storage persistence,
> map membership rule).

---

## 1. What ito is

A browser single-page app: a research PDF reader with source-local annotation,
deliberate "subject" pages, and a concept network. There is **no server** — the
app runs entirely in the browser and persists to **IndexedDB**. A remote sync
target (WebDAV/Koofr) is optional and user-configured.

Stack: **React 18 + TypeScript + Vite**. PDF rendering via **pdf.js**
(`pdfjs-dist`); rich text via **ProseMirror**; 3D concept view via **three.js**;
zip/backup via **fflate**; IndexedDB via **idb**. Tests: **Vitest** (unit/jsdom)
+ **Playwright** (real-browser e2e).

## 2. The golden rule: strict data/app separation

The app NEVER talks to a persistence mechanism directly. Everything goes through
two layers:

```
React components (src/app/*.tsx)
        │  read snapshot / call methods
        ▼
   Workbench  (src/app/workbench.ts)         ← headless domain + state owner
        │  StorageAdapter interface
        ▼
 StorageAdapter impls (src/storage/*)         ← IndexedDB (default), WebDAV (remote)
```

Pure domain logic (`src/model`, `src/network`, `src/editor`, `src/pdf`) is
DOM-free and independently testable. Keep it that way: new persistence or I/O
belongs behind an adapter, not inline in a component.

## 3. Directory map (`src/`)

| Dir | Responsibility |
| --- | --- |
| `model/` | The durable data contract: `types.ts` (BrainData + records), `ids.ts` (branded ids), `migrate.ts` (+ `SCHEMA_VERSION`), `annotationIndex.ts` (derived O(1) indexes), `citation.ts`, `relationship.ts`, `brain.ts`. Pure, DOM-free. |
| `storage/` | `StorageAdapter.ts` (the interface), `IndexedDbStorageAdapter.ts` (default, local), `KoofrStorageAdapter.ts` (WebDAV remote), `syncConfigStore.ts` (persisted sync endpoint), `backup.ts`/`staging.ts`/`zotero.ts` (import/export), `pdfAnalysisStore.ts`, `hash.ts`. |
| `app/` | React shell + the **Workbench** (`workbench.ts`) and its React binding (`useWorkbench.ts`). Views: `App.tsx`, `Library.tsx`, `Reader.tsx` (+ `reader/*`), `NodesCanvas.tsx`, `ThreeScene.tsx`, `SubjectEditor.tsx`, `SyncBanner.tsx`, etc. Shared UI kit in `app/ui/`. Theme tokens in `app/theme.css`. |
| `editor/` | ProseMirror schema/compose/serialize for subject-page prose + evidence. Pure. |
| `network/` | Concept-network geometry: `scene`, `layout`, `hub`, `basin`, `blend`, `hitTest`, `palette`. Pure; the canvas renders from these. |
| `pdf/` | pdf.js lifecycle, `anchor`/`fingerprint`/`glyphMap`/`highlight` (portable anchoring), `ingestPipeline`, `analysisCache`, DEV-only `instrumentation`. |
| `science/` | Scientific recognition (equations/molecules) layered over the reader. |
| `test/` | Test-only helpers incl. `InMemoryStorageAdapter`. |

## 4. The Workbench (state core)

`src/app/workbench.ts` (~5.8k LOC) is a single headless class that owns ALL
app state: the durable `BrainData` plus transient session/view state (open
sources, open subject page, view mode, category scope, workspace layout, sync
status, save errors). Every mutation is a method on it.

**Two kinds of state:**
- **Durable** (`this.data: BrainData`) — persisted. Mutations replace arrays
  immutably (`this.data = { ...this.data, annotations }`) and funnel through
  `persist()`.
- **Transient** (view/session fields) — never persisted; changed by synchronous
  setters (`setViewMode`, `openSource`, `setCategoryScope`, …).

### 4.1 Observable store ↔ React (the re-render contract) — IMPORTANT

The Workbench is an **observable store**. Do not reintroduce manual re-render
plumbing.

- `subscribe(listener)` / `snapshot()` are bound arrow-properties. `snapshot()`
  returns a **cached, reference-stable** `WorkbenchState`; it is rebuilt only
  after `notify()` invalidates the cache. (Reference stability is REQUIRED by
  `useSyncExternalStore` — returning a fresh object each call loops forever.)
- `notify()` invalidates the cache and fires subscribers. **Every state change
  must reach `notify()`:**
  - durable mutations do so via `persist()` (which notifies immediately after the
    in-memory change AND again once the async write settles, for `saveError` /
    revision);
  - transient setters call `this.notify()` directly;
  - any path that swaps `this.data` WITHOUT `persist()` (e.g.
    `commitStagedImport`, `refreshFromRemote` success) must call `notify()` AFTER
    the swap.
- `useWorkbench()` (`src/app/useWorkbench.ts`) binds via
  `useSyncExternalStore(wb.subscribe, wb.snapshot)`. It also returns `bump()` — a
  backward-compatible `() => wb.notify()` shim kept so the many existing
  `bump()` call sites keep working. It is NOT the source of truth anymore; new
  code should rely on the store, not on remembering to call `bump()`.

> **Gotcha:** when you add a method that changes what `snapshot()` would return,
> make sure it notifies (directly, or via `persist()`). Regression-guard it in
> `workbench.observable.test.ts`.

### 4.2 Persistence & save ordering

`persist()` serializes every write through a single promise chain
(`saveQueue`) so rapid mutations apply in call order; `persistNow()` re-reads
the latest `this.data` at execution time so concurrent edits compose instead of
racing. On write failure the in-memory draft is retained and a `saveError` is
recorded (surfaced by the save-error banner with Retry). A fresh workbench is
opened ONCE per page load and shared (module singleton in `useWorkbench.ts`) to
survive React StrictMode's double-effect without persisting two empty brains.

## 5. Storage & the adapter boundary

`StorageAdapter` (`src/storage/StorageAdapter.ts`) is the pluggable persistence
interface: `readBrain`/`writeBrain`, `readAsset`/`writeAsset`/`deleteAsset`,
`listBrains`, migration registration.

- **`IndexedDbStorageAdapter`** (default, local): pure IndexedDB via `idb`
  (stores: `payloads`, `pointers`, `assets`). Implements safe publication even
  locally — write to a STAGED key, read-back-verify, then advance the published
  pointer LAST, so a crash never leaves a brain on a partial payload. GCs
  superseded staged payloads. *(Formerly misnamed `LocalFileStorageAdapter` —
  it has never touched OPFS/the filesystem.)*
- **`KoofrStorageAdapter`** (remote): a real WebDAV client (PUT/GET/PROPFIND/
  MKCOL, Basic auth from runtime-supplied creds, injectable `fetchImpl`). It is
  NOT a full StorageAdapter; it is the remote delivery target the PC publishes
  to and a phone refreshes from (`snapshots/rev-<n>.json`, `assets/`, `captures/`,
  `current-revision.json` pointer written LAST). `publishToRemote` /
  `refreshFromRemote` live on the Workbench and swap `this.data` only after
  integrity + staging validation (local copy retained on any failure).
- If `indexedDB` is absent, startup throws an honest error — there is **no**
  in-memory fallback adapter in the shipped app (`InMemoryStorageAdapter` is
  test-only).
- **Persistent storage (STAB-5).** The brain and the PDFs live only in
  IndexedDB, which the browser may evict under storage pressure.
  `src/storage/persistence.ts` wraps `navigator.storage.persist()`/`persisted()`
  (never rejects; `"persistent" | "best-effort" | "unsupported"`). The Library's
  PDF and folder import handlers ask once per page session, inside the user's
  action; **never ask at startup** (Firefox shows a permission prompt). The
  backup dialog only reads the state (`storage-persistence-status`). Imports
  from the Reader header or a shell-level drop do not ask yet.

## 6. The data contract

`src/model/types.ts` defines `BrainData` (sources, pages, annotations,
evidence instances, relationships, categories, captures, presentation, …) and
`BrainManifest`. Ids are **branded** (`SourceId`, `PageId`, `AnnotationId`, …)
so they don't mix. `SCHEMA_VERSION` (currently **2**) lives in
`src/model/index.ts`; schema changes require a migration step in
`src/model/migrate.ts` (the SAME registry the adapter uses on read). Derived
views (e.g. annotation indexes) are memoized off array identity, never a second
source of truth.

Optional, additive fields on a record need no migration and no version bump:
older data simply lacks them. Example: `Source.contentsLinks` (TOC-2) holds the
contents-page links the person set by hand. A backup carries a source only as
the light `BackupSourceMeta` (`src/storage/backup.ts`, `toSourceMeta`), so a new
source field that must survive a restore has to be added there too.

## 7. Sync configuration (P5)

The configured WebDAV endpoint persists in `localStorage` via
`src/storage/syncConfigStore.ts` (only the serializable `KoofrConfig` — never
the `fetchImpl`). `App` restores a real remote at boot; `SyncBanner` offers
Connect / Disconnect and clearly labels the in-memory **demo remote** as
ephemeral (never persisted). Boot does not auto-publish/refresh.

## 8. The test API (`window.__ito`) — production hygiene

`src/app/testApi.ts` exposes a large imperative API the Playwright suite drives.
It is **gated**: `App.tsx` installs it only when `testApiEnabled()` is true
(`import.meta.env.DEV` or `VITE_ITO_TEST_API=1`) and loads it via **dynamic
`import()`** so Vite code-splits it into a chunk a normal `npm run build` never
fetches. The e2e webServer builds with `VITE_ITO_TEST_API=1`. **Do not import
`testApi` statically from app code** — that would pull it back into the main
bundle.

### 8.1 Website snapshots are rendered in a sandbox (STAB-4)

Saved website snapshots are untrusted HTML. `SourcePane` renders them in
`<iframe data-testid="website-snapshot" sandbox="" srcdoc=…>` whose document
starts with a CSP meta (`default-src 'none'; img-src data:; style-src
'unsafe-inline'; font-src data:`): no scripts, opaque origin, and no network
while rendering, so remote images in saved pages do not load (D11). Before the
HTML reaches the frame, `buildSnapshotSrcdoc` (`reader/snapshotFrame.ts`) strips
every resource reference (src, srcset, link, base, `url()` in CSS, embeds) and
makes links inert (their address is kept as a tooltip), because a browser can
issue requests before the meta CSP applies (seen in CI's Chromium, LIVE-0).
The regex cleaners (`sanitizeSnapshotBytes` in `workbench.ts`,
`sanitizeSnapshotHtml` in `reader/overlayShared.ts`) are cosmetic, **not** a
security boundary; the import-time one shapes the stored bytes and
`versionHash`. The reader's highlighting and anchoring do not reach snapshot
text (they never did: `onMouseUp` anchors only inside PDF pages). **Do not move snapshot HTML back into the main document.**

### 8.2 Device-local state, Labs, backups (LIVE-3/4)

Small per-device state lives in `localStorage` behind typed modules with
defaults and try/catch, never in the synced brain:

- `src/app/labs.ts` (`ito.labs.v1`): the Labs switch (Settings). Off by
  default, it hides Configure Sync / Publish / Refresh, the sync badge, the
  Mobile item and the Captures tab and menu entry. Their code is unchanged;
  specs that drive them call `enableLabs(page)` (`e2e/helpers.ts`).
- `src/app/backupReminder.ts` (`ito.backup.v1`): when a backup was last saved
  or restored and the revision count then. `BackupReminderBanner` shows in the
  Library once 20 changes are unsaved or a change has waited 3 days; Later
  snoozes a day. The backup file is the sync (owner decision B2), so Export
  downloads `ito-backup-YYYY-MM-DD[-partial].ito.zip` (`.ito.json` without
  PDFs) through `src/app/download.ts`.
- `src/storage/syncConfigStore.ts`: the WebDAV endpoint (section 7; a Labs
  feature).

### 8.3 Import identity: ask before replacing (LIVE-5)

Every PDF import funnels through `Workbench.reconcileOrAttachSource`, which runs
`matchExistingSource` (`src/pdf/fingerprint.ts`) against existing sources. On a
match it re-hydrates that source and **overwrites its stored PDF**. The fuzzy
tiers (`textbook`, `revised-draft`) can match a different paper
(`docs/plan/identity-dryrun.md`), so for them the Workbench calls the confirmer
the UI registers with `setReplaceConfirmer` (`ReplaceConfirmDialog`: Replace or
Keep both). With no confirmer the answer is Keep both. Exact bytes and the
same DOI/ISBN stay automatic. Tests that drive an intended re-hydration set
`wb.setReplaceConfirmer(async () => "replace")`.

### 8.4 Contents links: checked, not trusted (TOC-1 to TOC-4)

`src/pdf/contents.ts` (pure) finds contents pages in the first 20 pages, parses
`title .... 12` lines and resolves each to a PDF page: the PDF's page labels
when present, else the printed number plus the front-matter offset most
entries agree on. It then checks that the heading is in that page's text. Each
link has a status (`verified`, `corrected`, `unverified`, `broken`, `manual`)
and a plain-words reason. A wrong number follows the page where the heading was
found (owner C2). `reader/contentsLines.ts` reads text as lines with boxes
through pdf.js (first 20 pages; all pages, up to 1500, only when a contents page
or a hand-made link exists), cached per document. `reader/useContentsLinks.ts`
feeds both the sidebar Contents tab (`ContentsList`) and the links painted on
the contents page (`reader/contentsOverlay.ts`, redrawn with the highlight
overlays). Hand-made links live on `Source.contentsLinks` (section 6) and come
from the sidebar ("Link to page N") or a selection ("Link to page…").

## 9. Styling

Design tokens are CSS custom properties in `src/app/theme.css`
(`--ito-*`: palette, radii, shadows, motion, annotation colours, and semantic
status colours `--ito-danger/success/warning/info-*`). Prefer `var(--ito-*)`
over hardcoded hex in component styles. A strict motion gate disables all
transitions under `[data-suppress-motion="true"]` / reduced-motion.

## 10. Build, test, CI

- Scripts: `npm run dev`, `npm run build` (= `tsc --noEmit && vite build`),
  `npm run build:pages` (base `/ito/`, out `dist-pages/`, no test API),
  `npm run typecheck`, `npm test` (Vitest once), `npm run test:e2e` (Playwright),
  `npm run test:smoke` (the core loop on the Pages build, UI only).
- Deployment (LIVE-1): `vite.config.ts` reads the base from `ITO_BASE`
  (default `/`); `.github/workflows/pages.yml` builds `dist-pages/` and deploys
  it to `https://voidory.github.io/ito/` on every push to `main`. Assets
  imported with `?url` (pdf.js worker, sample PDFs) follow the base; avoid
  absolute `/...` URLs in app code.
- Tests: ~120 unit test files (`src/**/*.test.ts`, jsdom, nothing mocked — they
  drive the REAL Workbench + `InMemoryStorageAdapter`) and 21 Playwright e2e
  spec files (`e2e/*.spec.ts`, real Chromium against the production build).
  `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` points both Playwright configs at a
  provided Chromium (cloud sandboxes); unset, CI's pinned browser is used.
- CI (`.github/workflows/ci.yml`): a `unit` job (typecheck + full Vitest + build),
  an `e2e` job (Playwright chromium, test-API build) and a `smoke` job
  (`e2e/core-loop.pages.ts` on the Pages build: import, highlight, write a
  quoting page, reload, search, download a backup, restore it in a fresh
  browser). The LaTeX benchmark (`latex-benchmark.yml`) also runs on PRs. All
  must pass on PRs to `main`.

> **e2e gotcha:** the library starts EMPTY (no auto-seed). Specs that need
> documents must seed via `seedSampleLibrary(page)` in `e2e/helpers.ts` (clicks
> the "Load Sample Workspace" CTA; idempotent).

> **Map membership gotcha (STAB-3, interim rule A3).** A category is drawn
> either from its basin (a stored basin, or no visible member) or as a hull
> around its visible members (`buildScene` in `src/network/scene.ts`). Both
> `buildScene` and `Workbench.syncNodeBasinMembership` decide this through the
> one helper `isCategoryDrawnFromBasin` (`src/network/basin.ts`), so the drawn
> shape and the tested shape cannot drift. A node drag adds or removes
> membership **only** for categories drawn from their basin; hull-drawn
> categories are left alone. `placeNodeInSubjects` returns `null` and changes
> nothing when no point lies in every target basin. The long-term membership
> model is open (review decision D3); do not widen the rule before it is decided.

## 11. Known debt / in-flight

- **`workbench.ts` is a ~5.8k-line monolith** and several components are
  oversized (`App.tsx`, `NodesCanvas.tsx`, `Library.tsx`). Decomposition is the
  open audit item **P7** (see `docs/UI_AUDIT.md`) — intended as its own PR.
- Milestone tags (M1…M21) are baked into comments throughout; prune
  opportunistically during refactors.
- See `docs/UI_AUDIT.md` for the full audit and the P0–P8 status.
