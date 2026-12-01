/**
 * STAB-3 — a node drag never removes category membership the user cannot see.
 *
 * At the end of a node drag NodesCanvas calls
 * `wb.syncNodeBasinMembership(pageId, pos)` with the node's final scene
 * position. A category that has visible members and no stored basin is DRAWN as
 * a hull around those members (the hull branch of `buildScene`), so the shape
 * the user sees is not the default basin ellipse. Membership must therefore only
 * be re-derived for categories that are drawn from their basin (interim rule A3;
 * the long-term membership model is review decision D3).
 *
 * Driven against the REAL Workbench (in-memory storage) and the REAL scene
 * mapper — nothing mocked.
 */

import { describe, expect, it } from "vitest";
import { InMemoryStorageAdapter } from "../test/InMemoryStorageAdapter";
import { Workbench } from "./workbench";
import type { CategoryId, PageId } from "../model";
import { buildScene, pointInSubjectBasin, type SceneGraphInput } from "../network";

/** Map the live Workbench graph to the scene input, exactly as NodesCanvas does. */
function sceneInput(wb: Workbench): SceneGraphInput {
  const g = wb.conceptGraph();
  return {
    nodes: g.nodes.map((n) => ({
      pageId: n.pageId,
      title: n.title,
      hidden: n.hidden,
      position: n.position,
      nodeTier: n.nodeTier,
    })),
    links: g.links.map((l) => ({
      relationshipId: l.relationshipId,
      endpointPageIds: l.endpointPageIds,
      label: l.label,
      blendColor: l.blendColor,
      hidden: l.hidden,
    })),
    categories: g.categories.map((c) => ({
      categoryId: c.categoryId,
      name: c.name,
      colorCode: c.colorCode,
      memberPageIds: c.memberPageIds,
      ...(c.masterPageId != null ? { masterPageId: c.masterPageId } : {}),
      ...(c.basin != null ? { basin: c.basin } : {}),
    })),
  };
}

/** Every category's members, sorted, keyed by category id. */
function membershipOf(wb: Workbench): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const c of wb.conceptGraph().categories) {
    out[String(c.categoryId)] = c.memberPageIds.map(String).sort();
  }
  return out;
}

/** The categories (sorted ids) a page belongs to. */
function categoriesOf(wb: Workbench, pageId: PageId): string[] {
  return wb
    .conceptGraph()
    .categories.filter((c) => c.memberPageIds.includes(pageId))
    .map((c) => String(c.categoryId))
    .sort();
}

/**
 * Open a Workbench with one category per entry of `memberCounts`, each with that
 * many fresh member pages and NO stored basin.
 */
async function openWithHullCategories(
  memberCounts: readonly number[],
): Promise<{ wb: Workbench; members: Map<CategoryId, PageId[]> }> {
  const wb = await Workbench.open(new InMemoryStorageAdapter());
  const members = new Map<CategoryId, PageId[]>();
  for (let c = 0; c < memberCounts.length; c++) {
    const ids: PageId[] = [];
    for (let m = 0; m < memberCounts[c]!; m++) {
      const page = await wb.createSubjectPage(`Category ${c} member ${m}`);
      ids.push(page.id);
    }
    const cat = await wb.createCategory(`Category ${c}`, "#4b5578", ids);
    members.set(cat.id, ids);
  }
  return { wb, members };
}

describe("STAB-3 syncNodeBasinMembership leaves hull-drawn categories alone", () => {
  const configurations: readonly (readonly number[])[] = [
    [2, 2],
    [3, 2, 3],
    [2, 3, 2, 3],
    [3, 3, 3, 3],
  ];

  for (const memberCounts of configurations) {
    it(`a 2 px nudge of every member keeps membership (categories of ${memberCounts.join("/")} members)`, async () => {
      const { wb, members } = await openWithHullCategories(memberCounts);

      const scene = buildScene(sceneInput(wb));
      // Precondition: every category is drawn as a hull around its members, not
      // from a basin — this is what the user sees on the map.
      expect(scene.squircles).toHaveLength(memberCounts.length);
      for (const sq of scene.squircles) expect(sq.basin).toBe(false);

      const before = membershipOf(wb);
      for (const [, pageIds] of members) {
        for (const pageId of pageIds) {
          const p = scene.positions[pageId];
          expect(p).toBeDefined();
          await wb.syncNodeBasinMembership(pageId, { x: p!.x + 2, y: p!.y + 2 });
          expect(membershipOf(wb)).toEqual(before);
        }
      }
      expect(membershipOf(wb)).toEqual(before);
    });
  }
});

describe("STAB-3 placeNodeInSubjects with basins that do not overlap", () => {
  it("moves nothing, changes nothing and returns null", async () => {
    const wb = await Workbench.open(new InMemoryStorageAdapter());
    const catA = await wb.createCategory("A", "#4b5578");
    const catB = await wb.createCategory("B", "#b5653f");
    await wb.setSubjectBasin(catA.id, { x: -500, y: 0, rx: 100, ry: 100 });
    await wb.setSubjectBasin(catB.id, { x: 500, y: 0, rx: 100, ry: 100 });
    const basinA = wb.subjectBasin(catA.id)!;
    const basinB = wb.subjectBasin(catB.id)!;

    // The node starts inside A, at a durable position.
    const node = await wb.createSubjectPage("Observation");
    await wb.setNodePosition(node.id, -500, 0);
    await wb.syncNodeBasinMembership(node.id, { x: -500, y: 0 });
    expect(categoriesOf(wb, node.id)).toEqual([String(catA.id)]);

    // Precondition: the two basins share no point on the line between centres,
    // so in particular the centroid lies in neither.
    expect(pointInSubjectBasin({ x: 0, y: 0 }, basinA)).toBe(false);
    expect(pointInSubjectBasin({ x: 0, y: 0 }, basinB)).toBe(false);

    const dataBefore = wb.rawData();
    const snapshotBefore = structuredClone(dataBefore);

    const placed = await wb.placeNodeInSubjects(node.id, [catA.id, catB.id]);

    expect(placed).toBeNull();
    // Nothing changed: the same data object, deep-equal to the copy taken before.
    expect(wb.rawData()).toBe(dataBefore);
    expect(wb.rawData()).toEqual(snapshotBefore);
    expect(wb.rawData().presentation.nodePositions?.[node.id]).toEqual({ x: -500, y: 0 });
    expect(categoriesOf(wb, node.id)).toEqual([String(catA.id)]);
  });
});
