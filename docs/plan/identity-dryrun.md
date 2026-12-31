# Identity matcher dry run (LIVE-6)

Run on 31 December 2026 with:

```bash
npx vite-node scripts/dev/identity-dryrun.ts src/science/research/latex src/test/fixtures
```

The script computes each PDF's identity signature the way the import path does
(byte hash, DOI/ISBN from the first 60 pages, file stem, text shingles) and runs
`matchExistingSource` on every pair, the later file as the incoming one. It
changes nothing; thresholds are the owner's call (parking rule).

## Result

40 files (38 with usable text), 780 pairs.

| Tier | Pairs matched | Different documents among them | Today's behaviour (after LIVE-5) |
|---|---|---|---|
| exact-bytes | 0 | 0 | automatic |
| canonical-id (DOI/ISBN) | 0 | 0 | automatic |
| textbook | 13 | 6 sure, 7 debatable | asks: Replace or Keep both |
| revised-draft | 10 | 10 | asks: Replace or Keep both |

- **revised-draft, all 10 false.** The benchmark keeps files with the same name
  in `corpus/`, `corpus-heldout/` and `corpus-sealed/` (for example
  `real-inline.pdf`), each holding different papers' equations. A shared stem
  plus a text overlap of only 0.23 to 0.30 (Jaccard of the sketches) is enough
  for this tier. In a real library the same thing happens with generic names
  such as `lecture-notes.pdf` or `paper.pdf` saved from different sources.
- **textbook, 6 sure false.** The four sample PDFs (`sample-3page`,
  `sample-multicol`, `sample-rotated`, `sample-12page-figure`) all match each
  other (overlap 0.65 to 0.90). They are different documents generated from
  shared template text: the same failure as two papers with the same journal
  header and licence paragraph. This is the case STAB observed.
- **textbook, 7 debatable.** Pairs such as `real-display-dvips` and
  `real-display-lm`, or `real-inline` and `real-inline-punct`: the same
  equations typeset in another font or with punctuation added. Whether that is
  "the same paper" depends on the use; the dialog lets the person decide.
- **The automatic tiers were clean** on this set: no false exact-bytes or
  DOI/ISBN matches.

## Proposals (not applied; for the owner)

1. Make `revised-draft` require real text agreement, for example Jaccard of
   0.5 or more, instead of 0.15 or two shared hashes. Today a shared file name
   does almost all the work.
2. Let `textbook` match only when the file stems also overlap, or raise it to
   about 0.7. The sample PDFs reach 0.65 to 0.90, so a threshold alone cannot
   separate template text from a real new edition; the dialog is the safety
   net either way.
3. Run this script on your own papers folder before deciding:
   `npx vite-node scripts/dev/identity-dryrun.ts ~/Papers`.

Both proposals are in `docs/plan/parking-lot.md`.
