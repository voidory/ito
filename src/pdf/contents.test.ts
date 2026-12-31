import { describe, expect, it } from "vitest";
import {
  contentsKey,
  findContentsEntries,
  parseContentsLine,
  resolveContentsLinks,
  type PageLines,
} from "./contents";

/**
 * TOC-1: read a paper's printed contents page and check every entry against the
 * page it claims, instead of trusting the printed number.
 */

const R = { x: 0.1, y: 0.1, width: 0.8, height: 0.02 };

function page(n: number, ...lines: string[]): PageLines {
  return { page: n, lines: lines.map((text, i) => ({ text, rect: { ...R, y: 0.1 + i * 0.04 } })) };
}

/**
 * An 8-page "book": a title page, a contents page and a preface come before
 * printed page 1, which is PDF page 4 (offset 3). The contents page has one
 * wrong number (Methods says 3, but Methods starts on printed page 4) and two
 * headings that no page carries.
 */
const BOOK: PageLines[] = [
  page(1, "A Study of Things", "J. Smith"),
  page(
    2,
    "Contents",
    "Preface ........ iii",
    "1 Introduction ........ 1",
    "2 Methods ........ 3",
    "3 Results ........ 5",
    "Appendix ........ 4",
    "Acknowledgements ........ 9",
  ),
  page(3, "Preface", "This preface explains the study."),
  page(4, "1 Introduction", "Things are studied here.", "1"),
  page(5, "More introduction text.", "2"),
  page(6, "Still introducing the topic.", "3"),
  page(7, "2 Methods", "We measured things.", "4"),
  page(8, "3 Results", "Things were found.", "5"),
];
const TEXTS = BOOK.map((p) => p.lines.map((l) => l.text).join("\n"));

describe("parseContentsLine", () => {
  it("reads a title and a printed number, with or without dot leaders", () => {
    expect(parseContentsLine("1 Introduction ........ 1")).toEqual({ title: "1 Introduction", printed: "1" });
    expect(parseContentsLine("Preface   vii")).toEqual({ title: "Preface", printed: "vii" });
    expect(parseContentsLine("2.3 Error analysis … 117")).toEqual({ title: "2.3 Error analysis", printed: "117" });
  });

  it("rejects lines that carry no title or no number", () => {
    expect(parseContentsLine("Contents")).toBeNull();
    expect(parseContentsLine("12")).toBeNull();
    expect(parseContentsLine("1.2 3")).toBeNull();
  });
});

describe("findContentsEntries", () => {
  it("finds the contents page and ignores body pages that end in a number", () => {
    const entries = findContentsEntries(BOOK);
    expect(entries.map((e) => e.title)).toEqual([
      "Preface",
      "1 Introduction",
      "2 Methods",
      "3 Results",
      "Appendix",
      "Acknowledgements",
    ]);
    expect(entries.every((e) => e.onPage === 2)).toBe(true);
    expect(entries[1]!.rect).toEqual(BOOK[1]!.lines[2]!.rect);
  });

  it("finds nothing in a paper without a contents page", () => {
    expect(
      findContentsEntries([page(1, "Abstract", "The yield rose to 45"), page(2, "Results were 12")]),
    ).toEqual([]);
  });
});

describe("resolveContentsLinks", () => {
  const entries = findContentsEntries(BOOK);
  const links = resolveContentsLinks(entries, [], TEXTS, null);
  const byTitle = (t: string) => links.find((l) => l.title === t)!;

  it("verifies an entry and explains the front-matter offset", () => {
    const intro = byTitle("1 Introduction");
    expect(intro.status).toBe("verified");
    expect(intro.target).toBe(4);
    expect(intro.reason).toContain("PDF page 4");
    expect(intro.reason).toContain("3 pages");
  });

  it("follows the page where the heading really is when the printed number is wrong", () => {
    const methods = byTitle("2 Methods");
    expect(methods.status).toBe("corrected");
    expect(methods.expected).toBe(6);
    expect(methods.target).toBe(7);
    expect(methods.reason).toMatch(/printed page 3 should be PDF page 6/i);
    expect(methods.reason).toMatch(/found it on PDF page 7/i);
  });

  it("follows the printed number, and says so, when no page carries the heading", () => {
    const appendix = byTitle("Appendix");
    expect(appendix.status).toBe("unverified");
    expect(appendix.target).toBe(7);
    expect(appendix.reason).toMatch(/couldn't find the heading/i);
  });

  it("reports a number past the end of the PDF as broken", () => {
    const ack = byTitle("Acknowledgements");
    expect(ack.status).toBe("broken");
    expect(ack.target).toBeNull();
    expect(ack.reason).toMatch(/past the end of this PDF \(8 pages\)/);
  });

  it("reads roman front-matter numbers", () => {
    const preface = byTitle("Preface");
    expect(preface.status).toBe("verified");
    expect(preface.target).toBe(3);
  });

  it("uses the PDF's own page labels when it has them", () => {
    const labels = ["i", "ii", "iii", "1", "2", "3", "4", "5"];
    const viaLabels = resolveContentsLinks(entries, [], TEXTS, labels);
    const intro = viaLabels.find((l) => l.title === "1 Introduction")!;
    expect(intro.status).toBe("verified");
    expect(intro.target).toBe(4);
    expect(intro.reason).toContain("labelled 1");
  });

  it("a link set by hand wins, and is checked too", () => {
    const manual = [{ title: "2 Methods", onPage: 2, printedPage: "3", targetPage: 5 }];
    const withManual = resolveContentsLinks(entries, manual, TEXTS, null);
    const methods = withManual.find((l) => l.key === contentsKey(2, "2 Methods"))!;
    expect(methods.manual).toBe(true);
    expect(methods.status).toBe("manual");
    expect(methods.target).toBe(5);
    expect(methods.reason).toMatch(/you linked this to page 5/i);
    expect(methods.reason).toMatch(/heading isn't in that page's text \(it is on PDF page 7\)/i);

    const correct = resolveContentsLinks(entries, [{ ...manual[0]!, targetPage: 7 }], TEXTS, null);
    expect(correct.find((l) => l.title === "2 Methods")!.reason).toMatch(/the heading is on that page/i);
  });

  it("keeps a hand-made link for a line that was not detected", () => {
    const extra = { title: "Index", onPage: 2, targetPage: 8, rect: R };
    const all = resolveContentsLinks(entries, [extra], TEXTS, null);
    const index = all.find((l) => l.title === "Index")!;
    expect(index.manual).toBe(true);
    expect(index.target).toBe(8);
    expect(index.rect).toEqual(R);
  });
});
