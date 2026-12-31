# Review log

| Round | Pinned commit | Reviewer | Result |
|---|---|---|---|
| R0 | `a0f9472` | second-pass audit (2026-11-16) | 8 corrections, applied in `fdf7ec4`; see usability-plan section 11 |
| R1 | this commit | layout change only (no content change) | files moved to `docs/plan/`, roadmap deleted |
| R2 | `d632fec` (STAB PR) | independent reviewer agent (2026-12-01) | STAB-1, 3, 4, 5, 6 pass acceptance; STAB-2 stopped (3 `m21-ui-ux` tests, owner). Fixed: snapshot `target="_self"` navigation was mis-described as impossible (comment, ARCHITECTURE, deviation log); missing STAB-5 file in the deviation log; incomplete RD-19 exception text in `CLAUDE.md`. Open with the owner: the section 6 grep finds PR #19's three `force: true` clicks until `m22-stab-2` merges |
| R3 | LIVE-0 on `m22-stabilise-baseline` | lead agent (2026-12-31) | CI head of PR #20 had `e2e` 114/2 and `benchmark` red. Fixed: benchmark build flag; `m21-ui-ux` hub assertion per owner B1; snapshot resource stripping (`snapshotFrame.ts`, 7 unit tests). Local: snapshot-sandbox, m21-ui-ux, context-menu, zotero-website 20/20 |
