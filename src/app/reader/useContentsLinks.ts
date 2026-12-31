import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { SourceId } from "../../model";
import {
  findContentsEntries,
  resolveContentsLinks,
  type ResolvedContentsLink,
} from "../../pdf/contents";
import type { Workbench } from "../workbench";
import {
  documentLines,
  scanDocumentLines,
  type DocumentLines,
  type LinesDoc,
} from "./contentsLines";

/**
 * TOC-3: the checked contents links of the open PDF, detected (TOC-1) and set
 * by hand (TOC-2). `null` while the text is still being read.
 *
 * Cost: only the first pages are read unless a contents page is found or the
 * person has made a link; then every page is read once (cached per document,
 * shared by the sidebar and the page overlay).
 */
const NO_SUBSCRIBE = (): (() => void) => () => {};
const NO_SNAPSHOT = (): null => null;

const NO_LINKS: readonly never[] = [];

export function useContentsLinks(
  wb: Workbench | null,
  sourceId: SourceId | null,
  doc: LinesDoc | null,
): ResolvedContentsLink[] | null {
  // Re-render when a link is set or removed.
  useSyncExternalStore(
    wb ? wb.subscribe : NO_SUBSCRIBE,
    wb ? wb.snapshot : NO_SNAPSHOT,
    wb ? wb.snapshot : NO_SNAPSHOT,
  );
  const manual = wb && sourceId ? wb.contentsLinksFor(sourceId) : NO_LINKS;
  const [scan, setScan] = useState<{ doc: LinesDoc; lines: DocumentLines } | null>(null);
  const [full, setFull] = useState<{ doc: LinesDoc; lines: DocumentLines } | null>(null);

  useEffect(() => {
    if (!doc || !wb || !sourceId) return;
    let live = true;
    void scanDocumentLines(doc).then((lines) => {
      if (live) setScan({ doc, lines });
    });
    return () => {
      live = false;
    };
  }, [doc, wb, sourceId]);

  const entries = useMemo(
    () => (scan && scan.doc === doc ? findContentsEntries(scan.lines.pages) : null),
    [scan, doc],
  );
  const needFull = entries != null && (entries.length > 0 || manual.length > 0);

  useEffect(() => {
    if (!doc || !needFull) return;
    let live = true;
    void documentLines(doc).then((lines) => {
      if (live) setFull({ doc, lines });
    });
    return () => {
      live = false;
    };
  }, [doc, needFull]);

  return useMemo(() => {
    if (!doc || entries == null) return null;
    if (!needFull) return [];
    if (!full || full.doc !== doc) return null;
    return resolveContentsLinks(entries, manual, full.lines.texts, full.lines.labels);
  }, [doc, entries, needFull, full, manual]);
}
