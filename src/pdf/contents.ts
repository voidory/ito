import type { NormalizedRect } from "../model";

/**
 * TOC-1: contents-page links that are checked, not trusted.
 *
 * A paper's printed contents page says "2 Methods ..... 3". Following that
 * number blindly is often wrong: the PDF usually has front matter before
 * printed page 1, and contents pages carry typos. This module, pure and DOM-free:
 *
 *  1. finds contents pages among the first pages and parses their entries
 *     (`findContentsEntries`);
 *  2. works out which PDF page each entry should land on (the PDF's own page
 *     labels when it has them, else the printed number plus the front-matter
 *     offset that most entries agree on), checks that the heading is really in
 *     that page's text, and when it is not, looks for it elsewhere
 *     (`resolveContentsLinks`). Every link carries a status and a reason in plain
 *     words;
 *  3. applies the person's own links (`ManualContentsLink`, stored on the
 *     Source), which win over detection and are checked the same way.
 *
 * Owner decisions 2026-12-31 (C1-C3): detect + verify + fix by hand; a wrong
 * number follows the page where the heading was found; hand-made links are kept
 * in the brain (and backups).
 */

export interface PageLine {
  readonly text: string;
  /** The line's box, normalized 0..1 to the page. */
  readonly rect: NormalizedRect;
}

export interface PageLines {
  /** 1-based PDF page number. */
  readonly page: number;
  readonly lines: readonly PageLine[];
}

export interface ContentsEntry {
  readonly title: string;
  /** The page number as printed on the contents line ("12", "vii"). */
  readonly printed: string;
  /** 1-based PDF page the contents line sits on. */
  readonly onPage: number;
  readonly rect?: NormalizedRect | undefined;
}

/** A contents link the person set by hand (stored on `Source.contentsLinks`). */
export interface ManualContentsLink {
  readonly title: string;
  /** 1-based PDF page of the contents line. */
  readonly onPage: number;
  readonly printedPage?: string | undefined;
  /** 1-based PDF page the person chose. */
  readonly targetPage: number;
  /** Box of the linked text on the contents page, for a line not detected. */
  readonly rect?: NormalizedRect | undefined;
}

export type ContentsLinkStatus = "verified" | "corrected" | "unverified" | "broken" | "manual";

export interface ResolvedContentsLink {
  readonly key: string;
  readonly title: string;
  readonly printed?: string | undefined;
  readonly onPage: number;
  readonly rect?: NormalizedRect | undefined;
  /** 1-based PDF page a click goes to; null when there is nowhere sensible. */
  readonly target: number | null;
  /** The page the printed number points at, before checking (null if none). */
  readonly expected: number | null;
  readonly status: ContentsLinkStatus;
  readonly reason: string;
  readonly manual: boolean;
}

/** How many leading pages are searched for a contents page. */
export const CONTENTS_SCAN_PAGES = 20;

const ENTRY_RE =
  /^(.*?\p{L}.*?)(?:\s*[.·•_…]{2,}\s*|\s*…\s*|\s+)(\d{1,4}|[ivxlcdm]{1,8})$/iu;
const CONTENTS_HEADING_RE = /^(table of contents|contents|inhalt|inhaltsverzeichnis|sommaire|table des matières|índice|indice)$/i;

/** Value of a roman numeral up to 50 (front matter); null otherwise. */
function romanValue(s: string): number | null {
  const t = s.toLowerCase();
  if (!/^(xl|l?x{0,3})(ix|iv|v?i{0,3})$/.test(t) || t.length === 0) return null;
  const v: Record<string, number> = { i: 1, v: 5, x: 10, l: 50 };
  let total = 0;
  for (let i = 0; i < t.length; i++) {
    const cur = v[t[i]!]!;
    const next = i + 1 < t.length ? v[t[i + 1]!]! : 0;
    total += cur < next ? -cur : cur;
  }
  return total > 0 && total <= 50 ? total : null;
}

/** Parse one contents line into its title and printed number, or null. */
export function parseContentsLine(text: string): { title: string; printed: string } | null {
  const m = ENTRY_RE.exec(text.replace(/\s+/g, " ").trim());
  if (!m) return null;
  const title = m[1]!.replace(/[\s.·•_…]+$/u, "").trim();
  const printed = m[2]!;
  if (!/^\d+$/.test(printed) && romanValue(printed) == null) return null;
  if ((title.match(/\p{L}/gu) ?? []).length < 2) return null;
  return { title, printed };
}

/** Find contents pages among the first pages and return their entries. */
export function findContentsEntries(
  pages: readonly PageLines[],
  scanPages: number = CONTENTS_SCAN_PAGES,
): ContentsEntry[] {
  const out: ContentsEntry[] = [];
  for (const p of pages) {
    if (p.page > scanPages) continue;
    const parsed = p.lines
      .map((line) => ({ line, entry: parseContentsLine(line.text) }))
      .filter((x): x is { line: PageLine; entry: { title: string; printed: string } } => x.entry != null);
    const headed = p.lines.some((l) => CONTENTS_HEADING_RE.test(l.text.trim()));
    const enough = parsed.length >= 3 && parsed.length / Math.max(1, p.lines.length) >= 0.4;
    if (!(enough || (headed && parsed.length >= 1))) continue;
    // Contents numbers mostly rise; body text that happens to end in numbers
    // does not.
    const nums = parsed.map((x) => x.entry.printed).filter((s) => /^\d+$/.test(s)).map(Number);
    if (!headed && nums.length >= 3) {
      let rising = 0;
      for (let i = 1; i < nums.length; i++) if (nums[i]! >= nums[i - 1]!) rising++;
      if (rising / (nums.length - 1) < 0.6) continue;
    }
    for (const { line, entry } of parsed) {
      out.push({ title: entry.title, printed: entry.printed, onPage: p.page, rect: line.rect });
    }
  }
  return out;
}

function normalize(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** The heading without its leading numbering ("2.1", "Chapter 3"). */
function coreWords(title: string): string[] {
  const words = normalize(title).split(" ").filter(Boolean);
  while (words.length > 1 && /^\d+$/.test(words[0]!)) words.shift();
  if (
    words.length > 2 &&
    /^(chapter|part|section)$/.test(words[0]!) &&
    (/^\d+$/.test(words[1]!) || romanValue(words[1]!) != null)
  ) {
    words.splice(0, 2);
  }
  return words.slice(0, 8);
}

const paddedCache = new WeakMap<readonly string[], readonly string[]>();

/** Normalized page texts, padded for whole-word search; once per array. */
function paddedTexts(pageTexts: readonly string[]): readonly string[] {
  let hit = paddedCache.get(pageTexts);
  if (!hit) {
    hit = pageTexts.map((t) => ` ${normalize(t)} `);
    paddedCache.set(pageTexts, hit);
  }
  return hit;
}

/** Stable identity of a contents line: its page and normalized title. */
export function contentsKey(onPage: number, title: string): string {
  return `${onPage}:${normalize(title)}`;
}

function pagesContaining(phrase: string, padded: readonly string[], skip: ReadonlySet<number>): number[] {
  if (phrase.replace(/ /g, "").length < 3) return [];
  const needle = ` ${phrase} `;
  const out: number[] = [];
  padded.forEach((text, i) => {
    if (!skip.has(i + 1) && text.includes(needle)) out.push(i + 1);
  });
  return out;
}

/**
 * Resolve every contents entry (and every hand-made link) to a target page,
 * with a status and a reason. `pageTexts[i]` is the text of PDF page i+1;
 * `pageLabels`, when the PDF defines them, is pdf.js `getPageLabels()`.
 */
export function resolveContentsLinks(
  entries: readonly ContentsEntry[],
  manual: readonly ManualContentsLink[],
  pageTexts: readonly string[],
  pageLabels: readonly string[] | null,
): ResolvedContentsLink[] {
  const pageCount = pageTexts.length;
  const padded = paddedTexts(pageTexts);
  const contentsPages = new Set([...entries.map((e) => e.onPage), ...manual.map((m) => m.onPage)]);
  const labels = pageLabels?.some((l, i) => l !== String(i + 1)) ? pageLabels : null;

  const candidatesFor = (title: string): number[] => {
    const full = pagesContaining(normalize(title).split(" ").slice(0, 10).join(" "), padded, contentsPages);
    return full.length > 0 ? full : pagesContaining(coreWords(title).join(" "), padded, contentsPages);
  };

  // The front-matter offset most entries agree on: printed page p is PDF page
  // p + offset. Each entry votes with the first page carrying its heading.
  const votes = new Map<number, number>();
  for (const e of entries) {
    if (!/^\d+$/.test(e.printed)) continue;
    const first = candidatesFor(e.title)[0];
    if (first == null) continue;
    const off = first - Number(e.printed);
    votes.set(off, (votes.get(off) ?? 0) + 1);
  }
  let offset = 0;
  let best = 0;
  for (const [off, n] of votes) {
    if (n > best || (n === best && Math.abs(off) < Math.abs(offset))) {
      offset = off;
      best = n;
    }
  }

  const expectedFor = (printed: string): { page: number | null; via: "label" | "number" } => {
    if (labels) {
      const i = labels.findIndex((l) => l.toLowerCase() === printed.toLowerCase());
      if (i >= 0) return { page: i + 1, via: "label" };
    }
    if (/^\d+$/.test(printed)) return { page: Number(printed) + offset, via: "number" };
    const r = romanValue(printed);
    return { page: r, via: "number" };
  };
  const inRange = (p: number | null): p is number => p != null && p >= 1 && p <= pageCount;
  const nearest = (cands: number[], to: number | null): number =>
    to == null ? cands[0]! : cands.reduce((a, b) => (Math.abs(b - to) < Math.abs(a - to) ? b : a));

  const auto = (e: ContentsEntry): ResolvedContentsLink => {
    const { page: expected, via } = expectedFor(e.printed);
    const cands = candidatesFor(e.title);
    const base = {
      key: contentsKey(e.onPage, e.title),
      title: e.title,
      printed: e.printed,
      onPage: e.onPage,
      rect: e.rect,
      expected,
      manual: false,
    };
    if (inRange(expected) && cands.includes(expected)) {
      let why = `Found the heading on PDF page ${expected}.`;
      if (via === "label") why = `Found the heading on PDF page ${expected} (labelled ${e.printed} in this PDF).`;
      else if (/^\d+$/.test(e.printed) && offset !== 0) {
        const n = Math.abs(offset);
        why +=
          offset > 0
            ? ` This PDF's printed page numbers run ${n} page${n === 1 ? "" : "s"} behind its page count (front matter comes before page 1).`
            : ` This PDF's printed page numbers run ${n} page${n === 1 ? "" : "s"} ahead of its page count.`;
      }
      return { ...base, target: expected, status: "verified", reason: why };
    }
    if (cands.length > 0) {
      const found = nearest(cands, expected);
      const why = inRange(expected)
        ? `Printed page ${e.printed} should be PDF page ${expected}, but the heading isn't there. Found it on PDF page ${found}.`
        : `Printed page ${e.printed} is past the end of this PDF (${pageCount} pages). Found the heading on PDF page ${found}.`;
      return { ...base, target: found, status: "corrected", reason: why };
    }
    if (inRange(expected)) {
      return {
        ...base,
        target: expected,
        status: "unverified",
        reason: `Couldn't find the heading in any page's text (it may be part of an image, or worded differently), so this follows the printed number to PDF page ${expected}.`,
      };
    }
    return {
      ...base,
      target: null,
      status: "broken",
      reason: `Printed page ${e.printed} is past the end of this PDF (${pageCount} pages), and the heading isn't in any page's text.`,
    };
  };

  const manualByKey = new Map(manual.map((m) => [contentsKey(m.onPage, m.title), m]));
  const fromManual = (m: ManualContentsLink, detected?: ContentsEntry): ResolvedContentsLink => {
    const cands = candidatesFor(m.title);
    const there = cands.includes(m.targetPage);
    const elsewhere = cands.filter((c) => c !== m.targetPage);
    const why = there
      ? `You linked this to page ${m.targetPage}. The heading is on that page.`
      : `You linked this to page ${m.targetPage}. The heading isn't in that page's text${
          elsewhere.length > 0 ? ` (it is on PDF page ${nearest(elsewhere, m.targetPage)})` : ""
        }.`;
    const printed = detected?.printed ?? m.printedPage;
    return {
      key: contentsKey(m.onPage, m.title),
      title: detected?.title ?? m.title,
      printed,
      onPage: m.onPage,
      rect: detected?.rect ?? m.rect,
      target: inRange(m.targetPage) ? m.targetPage : null,
      expected: printed != null ? expectedFor(printed).page : null,
      status: "manual",
      reason: why,
      manual: true,
    };
  };

  const out: ResolvedContentsLink[] = [];
  const used = new Set<string>();
  for (const e of entries) {
    const key = contentsKey(e.onPage, e.title);
    const m = manualByKey.get(key);
    out.push(m ? fromManual(m, e) : auto(e));
    used.add(key);
  }
  for (const m of manual) {
    const key = contentsKey(m.onPage, m.title);
    if (!used.has(key)) {
      out.push(fromManual(m));
      used.add(key);
    }
  }
  return out.sort((a, b) => a.onPage - b.onPage || (a.rect?.y ?? 0) - (b.rect?.y ?? 0));
}
