import { describe, expect, it } from "vitest";
import { InMemoryStorageAdapter } from "../test/InMemoryStorageAdapter";
import { sha256Hex } from "../storage";
import { Workbench, type FuzzyMatchPrompt } from "./workbench";

/**
 * LIVE-5 (owner decision B3): two DIFFERENT papers that share boilerplate (a
 * journal header and licence paragraph) pass the identity engine's fuzzy
 * "textbook" tier. Before LIVE-5 the second import silently re-hydrated the
 * first source and overwrote its stored PDF bytes. Now a fuzzy match asks;
 * without an answer it keeps both, and the first paper's bytes never change.
 */

const BOILERPLATE = Array.from(
  { length: 12 },
  (_, i) =>
    `This article is distributed under the terms of the Creative Commons Attribution licence which permits unrestricted use distribution and reproduction in any medium provided the original work is properly cited section ${i}.`,
).join(" ");

const PAPER_A = [
  `Journal of Applied Things volume twelve. ${BOILERPLATE}`,
  "Enzyme kinetics of the zirconium catalysed hydrolysis were measured at five temperatures.",
];
const PAPER_B = [
  `Journal of Applied Things volume twelve. ${BOILERPLATE}`,
  "Protein folding pathways were simulated with a coarse grained lattice model of ubiquitin.",
];

function bytes(seed: number): Uint8Array {
  return new Uint8Array(Array.from({ length: 64 }, (_, i) => (i * 31 + seed) % 251));
}

async function setup(): Promise<{ wb: Workbench; storage: InMemoryStorageAdapter; first: string; firstAsset: string; firstHash: string }> {
  const storage = new InMemoryStorageAdapter();
  const wb = await Workbench.open(storage);
  const a = bytes(1);
  const source = await wb.importSource({
    title: "Smith 2021 Enzyme kinetics",
    bytes: a,
    versionHash: await sha256Hex(a),
    pageCount: 2,
    pageTexts: PAPER_A,
  });
  return {
    wb,
    storage,
    first: source.id,
    firstAsset: source.assetId,
    firstHash: await sha256Hex(a),
  };
}

async function importB(wb: Workbench) {
  const b = bytes(2);
  return wb.importSource({
    title: "Jones 2022 Protein folding",
    bytes: b,
    versionHash: await sha256Hex(b),
    pageCount: 2,
    pageTexts: PAPER_B,
  });
}

async function storedHash(wb: Workbench, storage: InMemoryStorageAdapter, assetId: string): Promise<string> {
  const stored = await storage.readAsset(wb.rawData().manifest.brainId, assetId as never);
  return sha256Hex(stored!);
}

describe("LIVE-5: a fuzzy identity match asks before replacing a paper", () => {
  it("keeps both papers when no one has answered, and the first PDF is untouched", async () => {
    const { wb, storage, first, firstAsset, firstHash } = await setup();
    const second = await importB(wb);
    expect(wb.rawData().sources).toHaveLength(2);
    expect(second.id).not.toBe(first);
    expect(await storedHash(wb, storage, firstAsset)).toBe(firstHash);
  });

  it("asks with the match's details, and Keep both keeps both", async () => {
    const { wb, storage, first, firstAsset, firstHash } = await setup();
    const asked: FuzzyMatchPrompt[] = [];
    wb.setReplaceConfirmer(async (prompt) => {
      asked.push(prompt);
      return "keep-both";
    });
    await importB(wb);
    expect(asked).toHaveLength(1);
    expect(asked[0]!.existingSourceId).toBe(first);
    expect(asked[0]!.existingTitle).toBe("Smith 2021 Enzyme kinetics");
    expect(asked[0]!.incomingTitle).toBe("Jones 2022 Protein folding");
    expect(asked[0]!.tier).toBe("textbook");
    expect(wb.rawData().sources).toHaveLength(2);
    expect(await storedHash(wb, storage, firstAsset)).toBe(firstHash);
  });

  it("Replace re-hydrates the existing paper, as before", async () => {
    const { wb, first } = await setup();
    wb.setReplaceConfirmer(async () => "replace");
    const second = await importB(wb);
    expect(second.id).toBe(first);
    expect(wb.rawData().sources).toHaveLength(1);
  });

  it("re-importing the exact same file stays automatic (no question)", async () => {
    const { wb, first } = await setup();
    let asked = 0;
    wb.setReplaceConfirmer(async () => {
      asked += 1;
      return "keep-both";
    });
    const a = bytes(1);
    const again = await wb.importSource({
      title: "Smith 2021 Enzyme kinetics (copy)",
      bytes: a,
      versionHash: await sha256Hex(a),
      pageCount: 2,
      pageTexts: PAPER_A,
    });
    expect(asked).toBe(0);
    expect(again.id).toBe(first);
  });
});
