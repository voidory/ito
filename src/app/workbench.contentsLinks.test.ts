import { describe, expect, it } from "vitest";
import { InMemoryStorageAdapter } from "../test/InMemoryStorageAdapter";
import { sha256Hex } from "../storage";
import { Workbench } from "./workbench";

/**
 * TOC-2 (owner decision C3): contents links set by hand are kept on the Source,
 * survive a reload, and travel in backups.
 */

const PDF = new Uint8Array([37, 80, 68, 70, 45, 49, 46, 55, 10, 1, 2, 3]);

async function setup() {
  const storage = new InMemoryStorageAdapter();
  const wb = await Workbench.open(storage);
  const source = await wb.importSource({
    title: "Book",
    bytes: PDF,
    versionHash: await sha256Hex(PDF),
    pageCount: 8,
  });
  return { storage, wb, source };
}

const methods = { title: "2 Methods", onPage: 2, printedPage: "3", targetPage: 7 };

describe("Workbench contents links", () => {
  it("sets, replaces and removes a link, keyed by contents page and title", async () => {
    const { wb, source } = await setup();
    await wb.setContentsLink(source.id, methods);
    expect(wb.contentsLinksFor(source.id)).toEqual([methods]);

    // Same line (title differs only in case and spacing): replaced, not added.
    await wb.setContentsLink(source.id, { ...methods, title: "2  methods", targetPage: 6 });
    expect(wb.contentsLinksFor(source.id)).toHaveLength(1);
    expect(wb.contentsLinksFor(source.id)[0]!.targetPage).toBe(6);

    await wb.removeContentsLink(source.id, 2, "2 Methods");
    expect(wb.contentsLinksFor(source.id)).toEqual([]);
  });

  it("ignores a target outside the paper", async () => {
    const { wb, source } = await setup();
    await wb.setContentsLink(source.id, { ...methods, targetPage: 99 });
    expect(wb.contentsLinksFor(source.id)).toEqual([]);
  });

  it("survives a reload", async () => {
    const { storage, wb, source } = await setup();
    await wb.setContentsLink(source.id, methods);
    const again = await Workbench.open(storage);
    expect(again.contentsLinksFor(source.id)).toEqual([methods]);
  });

  it("travels in a backup and comes back on restore", async () => {
    const { wb, source } = await setup();
    await wb.setContentsLink(source.id, methods);
    const { bytes } = await wb.exportBackup();

    const fresh = await Workbench.open(new InMemoryStorageAdapter());
    await fresh.stageImport(bytes);
    const result = await fresh.commitStagedImport();
    expect(result.committed).toBe(true);
    expect(fresh.contentsLinksFor(source.id)).toEqual([methods]);
  });
});
