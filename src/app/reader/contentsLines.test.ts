import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { findContentsEntries, resolveContentsLinks } from "../../pdf/contents";
import { readDocumentLines, type LinesDoc } from "./contentsLines";

/** TOC-3: the real fixture, through pdf.js, gives the links TOC-1 expects. */
describe("readDocumentLines on sample-contents.pdf", () => {
  it("finds the contents lines with boxes and checks every entry", async () => {
    const bytes = new Uint8Array(readFileSync(resolve(__dirname, "../../test/fixtures/sample-contents.pdf")));
    const doc = await pdfjs.getDocument({ data: bytes, verbosity: 0 }).promise;
    const read = await readDocumentLines(doc as unknown as LinesDoc);
    expect(read.texts).toHaveLength(8);

    const entries = findContentsEntries(read.pages);
    expect(entries.map((e) => [e.title, e.printed, e.onPage])).toEqual([
      ["Preface", "iii", 2],
      ["1 Introduction", "1", 2],
      ["2 Methods", "3", 2],
      ["3 Results", "5", 2],
      ["Appendix", "4", 2],
      ["Acknowledgements", "9", 2],
    ]);
    // Boxes are normalized, on the left half, and stacked top to bottom.
    const ys = entries.map((e) => e.rect!.y);
    expect([...ys].sort((a, b) => a - b)).toEqual(ys);
    for (const e of entries) {
      expect(e.rect!.x).toBeGreaterThan(0);
      expect(e.rect!.x).toBeLessThan(0.2);
      expect(e.rect!.width).toBeGreaterThan(0.5);
      expect(e.rect!.height).toBeGreaterThan(0);
      expect(e.rect!.y + e.rect!.height).toBeLessThan(1);
    }

    const links = resolveContentsLinks(entries, [], read.texts, read.labels);
    expect(links.map((l) => [l.title, l.status, l.target])).toEqual([
      ["Preface", "verified", 3],
      ["1 Introduction", "verified", 4],
      ["2 Methods", "corrected", 7],
      ["3 Results", "verified", 8],
      ["Appendix", "unverified", 7],
      ["Acknowledgements", "broken", null],
    ]);
    await doc.destroy();
  });
});
