// lib/libraryPagesViews.ts: the page grouping for Details and Tiles, as pure projections.

import { describe, expect, it } from "vitest";

import { buildLibraryHierarchy } from "./libraryHierarchy";
import { libraryDetailsRows } from "./libraryDetails";
import { detailsPageIndex, flattenPagedDetails, pageDetailsRows, pageLeadKey, pageTileItems } from "./libraryPagesViews";
import type { OriginFigureEntry } from "./originFigures";
import type { Dataset } from "./types";

const ds: Dataset = { id: "d1", name: "Book1:S", workbookId: "w1", data: { time: [0], values: [[1]], labels: ["y"], units: [""], metadata: { origin_book: "Book1" } } };
const layer = (id: string, name: string, n: number): OriginFigureEntry => ({
  id, stem: "p", datasetId: "d1", siblingIds: ["d1"],
  figure: { name, layer: n, x_from: 0, x_to: 1, x_log: false, y_from: 0, y_to: 1, y_log: false, n_curves: 1, annotations: [] },
});
const h = buildLibraryHierarchy({
  folders: [], workbooks: [{ id: "w1", name: "Book1", originBook: "Book1" }], datasets: [ds],
  originFigures: [layer("a1", "G4", 1), layer("g1", "G1", 1), layer("a2", "G4", 2)],
});
const rows = libraryDetailsRows(h);

describe("pageDetailsRows", () => {
  const index = detailsPageIndex(rows);
  it("collapsed: one head row per page, layer 2 hidden; expanded: layers follow with the lead's location", () => {
    const c = pageDetailsRows(rows, index, new Set());
    expect(c.heads.filter((r) => r.node.kind === "origin-figure").map((r) => r.node.name)).toEqual(["G4", "G1"]);
    expect([...c.hidden]).toEqual([["a2", "page-a1"]]);
    const e = pageDetailsRows(rows, index, new Set(["page-a1"]));
    const flat = flattenPagedDetails(e.heads, e.layers);
    expect(flat.length).toBe(c.heads.length + 2);
    const layerRow = flat.find((r) => r.node.key === "origin-figure:a2")!;
    expect(layerRow.location).toBe(rows.find((r) => r.node.key === "origin-figure:a2")!.location);
    expect(pageLeadKey(c.heads.find((r) => c.pages.has(r.node.key))!.node.key)).toBe("origin-figure:a1");
  });
  it("without a page the same rows come back", () => {
    const flat = buildLibraryHierarchy({ folders: [], workbooks: [{ id: "w1", name: "Book1", originBook: "Book1" }], datasets: [ds], originFigures: [layer("g1", "G1", 1)] });
    const r = libraryDetailsRows(flat);
    expect(pageDetailsRows(r, detailsPageIndex(r), new Set()).heads).toEqual(r);
  });
});

describe("pageTileItems", () => {
  it("one tile per page under layer 1's key, with its layer count and a map from the other layers", () => {
    const wb = h.byKey.get("workbook:w1")!;
    const t = pageTileItems(wb.children);
    expect(t.items.map((n) => n.key)).toEqual(["worksheet:d1", "origin-figure:a1", "origin-figure:g1"]);
    expect(t.layers.get("origin-figure:a1")).toBe(2);
    expect(t.leadOf.get("origin-figure:a2")).toBe("origin-figure:a1");
  });
});
