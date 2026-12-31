# Parking lot

One line per open product question: the question, the options, and what was
done meanwhile (CLAUDE.md, parking rule). The owner decides; nothing here is
settled early. Add friction found while using ito here too.

- **Identity thresholds** (LIVE-6, `identity-dryrun.md`): `revised-draft` fires on a shared file name with only 0.23–0.30 text overlap; `textbook` matches different documents built from shared template text (0.65–0.90). Options: require Jaccard ≥ 0.5 for revised-draft; require stem overlap for textbook or raise it to ~0.7; leave as is. Meanwhile: both tiers ask Replace / Keep both (LIVE-5).
- **Folder import asks once per fuzzy match** (LIVE-5): the brief asked for one dialog listing all matches. Options: a batch dialog; an "apply to all" box; leave per-match questions. Meanwhile: one question per match, Escape keeps both.
- **Replace keeps no copy of the old PDF** (LIVE-5): Replace overwrites the stored file (as before). Options: keep the old bytes as an offloaded version (data-model change, needs an ADR); leave as is. Meanwhile: the dialog says the old file is not kept.
- **Imports outside the Library do not ask for persistent storage** (STAB-5): the Reader header and app-shell drop paths. Options: call the same request there; leave. Meanwhile: unchanged.
- **Test-API chunk in a normal build** (STAB, Q7): emitted but never loaded. Options: exclude it from the build; leave. Meanwhile: unchanged.
- **Map membership gaps** (STAB-3, D3): the interim rule leaves hull-drawn categories untouched by drags. Decide the long-term model with the map redesign.
- **Node action panel covers the node's label** (STAB-2, cosmetic): with the map redesign.
- **Contents entries that wrap onto two lines** (TOC-1): the second line carries the number and only it is detected, under a partial title. Options: join a line without a number to the next one; leave. Meanwhile: a hand-made link fixes a single entry.
- **PDFs with a built-in outline** (TOC-3): the Outline tab (pdf.js bookmarks) and the Contents tab (printed page) are separate. Options: check outline targets the same way; merge the tabs; leave. Meanwhile: both tabs.
- **Contents checking past page 1500** (TOC-3): pages beyond are not read, so their entries show "not checked". Options: read on demand; raise the cap. Meanwhile: unchanged.
