# Working in this repo

## Reader & app usability work is governed by a plan

Before changing the reader (`src/app/reader/`), shared UI primitives
(`src/app/ui/`), the app shell menus (`src/app/App.tsx`), find, the sync badge,
library seeding or reading-position persistence, read
`docs/plan/usability-plan.md` and follow it.

Rules (full text in section 0 of that file):

1. Implement items as specified, by ID (`RU-x.y`); one commit per item, message
   prefixed with the ID.
2. If reality differs from the plan, record it in the plan's Deviation log in the
   same commit. Do not diverge silently.
3. Locate code by symbol, not line number; check anything marked UNVERIFIED.
4. Tests first: turn the item's `test.fixme` in `e2e/reader-usability.spec.ts`
   into a real test.
5. Keep `data-testid`s; add no new inline `style={{}}`; do not touch
   `src/science/` or the synced data model unless the item says so.
6. Update the tracker table in the plan when an item is done.

`docs/ARCHITECTURE.md` (from PR #19) is the living architecture reference. Its
maintenance contract applies: if a change alters module responsibilities, the data
contract, `StorageAdapter`, the Workbench/React store contract, persistence/sync
wiring or adds a cross-cutting gotcha, update it in the same commit. The
Workbench is an observable store; do not reintroduce manual `bump()` plumbing
in new code.

LaTeX extraction (`src/science/`, `src/pdf/tex*`) is paused; do not work on it
unless asked.

## The map (RD-19) and the STAB exception

RD-19 still holds: the map/Nodes view is not touched while its redesign is
pending. The one exception (STAB, owner assumption A2, 2026-12-01): STAB-2 may
change `src/app/NodesCanvas.tsx` and `src/app/network.css`, and STAB-3 the two
membership functions in `src/app/workbench.ts` (`syncNodeBasinMembership`,
`placeNodeInSubjects`) plus one shared helper in `src/network/basin.ts` and its
use in `src/network/scene.ts`, only as `docs/plan/STAB-handoff.md` specifies. It does
not extend to other work. A drag changes a category's members only when the
category is drawn from its basin (interim rule A3; the long-term model is open
as review decision D3).

## Environment notes

- Do not run `npx playwright install` in the cloud sandbox. The browser is at
  `/opt/pw-browsers/chromium`. Export
  `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium` before running
  e2e; both Playwright configs then launch it with `--no-sandbox` (STAB-1 / RU-0.2).
  The benchmark config also accepts `ITO_CHROMIUM_PATH` as an alias. Unset, the
  pinned browser is used, as in GitHub CI.
- Failing browser tests are fixed or reported to the owner, never quarantined:
  no `test.fixme`/`test.skip`/`test.only`, `force: true`, longer timeouts or
  added retries to get a test green. RU-0.5 (quarantine) is dropped.
- Current e2e state (2026-12-01, plan 1.1): 6 map/hub tests fail on
  `m22-stabilise-baseline`. STAB-2 (`m22-stab-2`, pending) fixes three; the
  three `m21-ui-ux.spec.ts` ones await an owner decision (plan deviation log).
- Checks: `npm run typecheck`, `npx vitest run`.
