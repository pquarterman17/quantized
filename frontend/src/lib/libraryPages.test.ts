// lib/libraryPages.ts: which layers form a page row, how rows regroup, and that search still sees every layer.

import { describe, expect, it } from "vitest";

import { buildLibraryHierarchy, flattenLibraryHierarchy } from "./libraryHierarchy";
import { figureRowCount, groupPageRows, pageGroups } from "./libraryPages";
import { libraryNodeMatches } from "./librarySearch";
import type { OriginFigureEntry } from "./originFigures";
import { parseQuery } from "./smartfolders";
import type { Dataset } from "./types";

const ds: Dataset = { id: "d1", name: "Book1:S", workbookId: "w1", data: { time: [0], values: [[1]], labels: ["y"], units: [""], metadata: { origin_book: "Book1" } } };
const layer = (id: string, name: string, n: number, note?: string, stem = "p"): OriginFigureEntry => ({
  id, stem, datasetId: "d1", siblingIds: ["d1"],
  figure: { name, layer: n, x_from: 0, x_to: 1, x_log: false, y_from: 0, y_to: 1, y_log: false, n_curves: 1, annotations: note ? [note] : [] },
});
const build = (figs: OriginFigureEntry[]) => buildLibraryHierarchy({
  folders: [], workbooks: [{ id: "w1", name: "Book1", originBook: "Book1" }], datasets: [ds], originFigures: figs,
});
const figs = [layer("a1", "G4", 1), layer("g1", "G1", 1), layer("a2", "G4", 2, "zebra note"), layer("a3", "G4", 3)];

describe("pageGroups", () => {
  it("groups by the apply path's family rule, layer 1 leads, layers keep Tree order", () => {
    const wb = build(figs).byKey.get("workbook:w1")!;
    const [group] = pageGroups(wb.children);
    expect(pageGroups(wb.children)).toHaveLength(1);
    expect(group.lead.entityId).toBe("a1");
    expect(group.layers.map((l) => l.entityId)).toEqual(["a1", "a2", "a3"]);
  });

  it("same window name in another import is another page", () => {
    const wb = build([layer("a1", "G4", 1), layer("b1", "G4", 1, undefined, "other")]).byKey.get("workbook:w1")!;
    expect(pageGroups(wb.children)).toHaveLength(0);
  });

  it("counts a page once: the rows 'figures: N' promises", () => {
    expect(figureRowCount(build(figs).byKey.get("workbook:w1")!.children)).toBe(2);
  });
});

describe("groupPageRows", () => {
  const rows = () => flattenLibraryHierarchy(build(figs), new Set(["workbook:w1"]));
  it("collapsed: one row at the first layer's place; the layers are named as hidden except layer 1", () => {
    const { rows: out, hidden } = groupPageRows(rows(), new Set());
    expect(out.map((r) => r.node.name)).toEqual(["Book1", "Book1:S", "G4", "G1"]);
    expect(out[2].pageLayers).toBe(3);
    expect([...hidden]).toEqual([["a2", "page-a1"], ["a3", "page-a1"]]);
  });
  it("expanded: layer rows follow, one level deeper, under the page row's key", () => {
    const { rows: out } = groupPageRows(rows(), new Set(["page-a1"]));
    expect(out.map((r) => r.node.entityId)).toEqual(["w1", "d1", "a1", "a1", "a2", "a3", "g1"]);
    expect(out[3].node.parentKey).toBe(out[2].node.key);
    expect(out[3].node.depth).toBe(out[2].node.depth + 1);
    expect(out[2].node.key).not.toBe(out[3].node.key);
  });
  it("no multi-layer page: the very same rows come back", () => {
    const flat = flattenLibraryHierarchy(build([layer("g1", "G1", 1)]), new Set(["workbook:w1"]));
    expect(groupPageRows(flat, new Set()).rows).toBe(flat);
  });
});

describe("search still finds a layer by its own name", () => {
  it("the hierarchy keeps every layer node", () => {
    const hit = [...build(figs).byKey.values()].filter((n) => n.kind === "origin-figure" && libraryNodeMatches(n, parseQuery("zebra")));
    expect(hit.map((n) => n.entityId)).toEqual(["a2"]);
  });
});
