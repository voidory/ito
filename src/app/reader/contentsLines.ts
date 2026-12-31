import { CONTENTS_SCAN_PAGES, type PageLine, type PageLines } from "../../pdf/contents";

/**
 * TOC-3: read every page's text as LINES with their boxes, through pdf.js, for
 * contents-link detection (`src/pdf/contents.ts`). One read per document: the
 * result is cached on the document object, so the sidebar and the page overlay
 * share it.
 */

interface TextItemLike {
  readonly str?: string;
  readonly transform?: readonly number[];
  readonly width?: number;
  readonly height?: number;
}

interface ViewportLike {
  readonly width: number;
  readonly height: number;
  convertToViewportRectangle(rect: number[]): number[];
}

/** The slice of pdf.js `PDFDocumentProxy` used here (also fine in Node). */
export interface LinesDoc {
  readonly numPages: number;
  getPage(n: number): Promise<{
    getViewport(opts: { scale: number }): ViewportLike;
    getTextContent(): Promise<{ items: readonly unknown[] }>;
  }>;
  getPageLabels?(): Promise<string[] | null>;
}

export interface DocumentLines {
  /** Lines with boxes, per page. */
  readonly pages: readonly PageLines[];
  /** Plain text per page (index 0 = page 1). */
  readonly texts: readonly string[];
  /** The PDF's own page labels, when it defines them. */
  readonly labels: readonly string[] | null;
}

/** Pages read at most; contents links beyond this are not checked. */
export const MAX_PAGES_READ = 1500;

interface Box {
  str: string;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

export async function readPageLines(doc: LinesDoc, pageNumber: number): Promise<PageLine[]> {
  const page = await doc.getPage(pageNumber);
  const vp = page.getViewport({ scale: 1 });
  const content = await page.getTextContent();
  const boxes: Box[] = [];
  for (const raw of content.items) {
    const item = raw as TextItemLike;
    if (!item.str || !item.str.trim() || !item.transform) continue;
    const t = item.transform;
    const h = item.height && item.height > 0 ? item.height : Math.hypot(t[2]!, t[3]!);
    const x = t[4]!;
    const y = t[5]!;
    const [a, b, c, d] = vp.convertToViewportRectangle([x, y, x + (item.width ?? 0), y + h]);
    boxes.push({
      str: item.str,
      x0: Math.min(a!, c!),
      x1: Math.max(a!, c!),
      y0: Math.min(b!, d!),
      y1: Math.max(b!, d!),
    });
  }
  boxes.sort((p, q) => (p.y0 + p.y1) / 2 - (q.y0 + q.y1) / 2 || p.x0 - q.x0);

  const lines: Box[][] = [];
  for (const box of boxes) {
    const last = lines[lines.length - 1];
    const mid = (box.y0 + box.y1) / 2;
    if (last) {
      const ref = last[0]!;
      const refMid = (ref.y0 + ref.y1) / 2;
      if (Math.abs(mid - refMid) <= Math.max(2, 0.5 * (ref.y1 - ref.y0))) {
        last.push(box);
        continue;
      }
    }
    lines.push([box]);
  }

  return lines.map((parts) => {
    parts.sort((p, q) => p.x0 - q.x0);
    let text = "";
    let prev: Box | null = null;
    for (const p of parts) {
      if (prev) {
        const gap = p.x0 - prev.x1;
        const glue = gap > 0.15 * (p.y1 - p.y0) && !/\s$/.test(text) && !/^\s/.test(p.str);
        text += glue ? " " : "";
      }
      text += p.str;
      prev = p;
    }
    const x0 = Math.min(...parts.map((p) => p.x0));
    const x1 = Math.max(...parts.map((p) => p.x1));
    const y0 = Math.min(...parts.map((p) => p.y0));
    const y1 = Math.max(...parts.map((p) => p.y1));
    return {
      text: text.replace(/\s+/g, " ").trim(),
      rect: { x: x0 / vp.width, y: y0 / vp.height, width: (x1 - x0) / vp.width, height: (y1 - y0) / vp.height },
    };
  });
}

/**
 * Read pages `from..to` (1-based, inclusive) as lines. Never throws: an
 * unreadable page has no text.
 */
async function readRange(doc: LinesDoc, from: number, to: number): Promise<PageLines[]> {
  const pages: PageLines[] = [];
  for (let p = from; p <= to; p++) {
    let lines: PageLine[] = [];
    try {
      lines = await readPageLines(doc, p);
    } catch {
      // unreadable page: no text
    }
    pages.push({ page: p, lines });
  }
  return pages;
}

async function readLabels(doc: LinesDoc): Promise<string[] | null> {
  try {
    return (await doc.getPageLabels?.()) ?? null;
  } catch {
    return null;
  }
}

function assemble(pages: PageLines[], labels: readonly string[] | null): DocumentLines {
  return { pages, texts: pages.map((p) => p.lines.map((l) => l.text).join("\n")), labels };
}

/** Read every page (up to {@link MAX_PAGES_READ}) as lines. Never throws. */
export async function readDocumentLines(doc: LinesDoc): Promise<DocumentLines> {
  const n = Math.min(doc.numPages, MAX_PAGES_READ);
  return assemble(await readRange(doc, 1, n), await readLabels(doc));
}

const scans = new WeakMap<object, Promise<DocumentLines>>();
const fulls = new WeakMap<object, Promise<DocumentLines>>();

/**
 * The first {@link CONTENTS_SCAN_PAGES} pages only: enough to find a contents
 * page. Cached per document object.
 */
export function scanDocumentLines(doc: LinesDoc): Promise<DocumentLines> {
  let hit = scans.get(doc);
  if (!hit) {
    hit = (async () =>
      assemble(await readRange(doc, 1, Math.min(doc.numPages, CONTENTS_SCAN_PAGES)), await readLabels(doc)))();
    scans.set(doc, hit);
  }
  return hit;
}

/** Every page, reusing the scan. Cached per document object. */
export function documentLines(doc: LinesDoc): Promise<DocumentLines> {
  let hit = fulls.get(doc);
  if (!hit) {
    hit = (async () => {
      const scan = await scanDocumentLines(doc);
      const n = Math.min(doc.numPages, MAX_PAGES_READ);
      const rest = await readRange(doc, scan.pages.length + 1, n);
      return assemble([...scan.pages, ...rest], scan.labels);
    })();
    fulls.set(doc, hit);
  }
  return hit;
}
