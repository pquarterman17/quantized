// The graph-in-a-sheet model (lib/cellGraphs.ts): read validation, placing and refusals, and the sidecar following the rows and columns.

import { describe, expect, it } from "vitest";

import { CELL_GRAPHS_KEY, graphBlock, graphCovering, graphsOf, withGraph, withoutGraph, type CellGraph } from "./cellGraphs";
import { CELL_MERGES_KEY, sliceRowSidecars } from "./rowSidecars";

const g = (over: Partial<CellGraph> = {}): CellGraph => ({ row: 2, col: 0, rows: 3, cols: 2, kind: "window", id: "win-a1", ...over });
const place = (meta: Record<string, unknown>, graph: CellGraph, rows = 20, cols = 5) => withGraph(meta, graph, rows, cols);

describe("graphsOf", () => {
  it("reads only well-formed entries", () => {
    const meta = { [CELL_GRAPHS_KEY]: { 0: { 2: "3x2:w:win-a1", 5: "0x2:w:x", 6: "3x2:q:x", 7: "<b>", 8: 4 }, "-1": { 0: "1x1:f:fig_1" }, "-2": { 0: "1x1:w:x" }, bad: { 1: "1x1:w:x" }, 3: [1] } };
    expect(graphsOf(meta)).toEqual([
      { row: 0, col: -1, rows: 1, cols: 1, kind: "figure", id: "fig_1" },
      g(),
    ]);
  });
  it("refuses a size beyond the limits and a non-object sidecar", () => {
    expect(graphsOf({ [CELL_GRAPHS_KEY]: { 0: { 0: "201x2:w:x", 1: "2x61:w:x" } } })).toEqual([]);
    expect(graphsOf({ [CELL_GRAPHS_KEY]: [1, 2] })).toEqual([]);
    expect(graphsOf(undefined)).toEqual([]);
  });
});

describe("withGraph", () => {
  it("places, replaces at the same anchor, removes; an emptied sidecar leaves no key", () => {
    const a = place({}, g());
    expect(a.changed).toBe(true);
    expect(a.metadata[CELL_GRAPHS_KEY]).toEqual({ 0: { 2: "3x2:w:win-a1" } });
    const b = place(a.metadata, g({ kind: "figure", id: "fig_9", rows: 4 }));
    expect(graphsOf(b.metadata)).toEqual([g({ kind: "figure", id: "fig_9", rows: 4 })]);
    const c = withoutGraph(b.metadata, 2, 0);
    expect(c.metadata[CELL_GRAPHS_KEY]).toBeUndefined();
    expect(withoutGraph(c.metadata, 2, 0).changed).toBe(false);
  });
  it("refuses with a reason: off the sheet, too big for the sheet, over a picture, over a merged block, bad size or id", () => {
    expect(place({}, g({ row: 25 })).refused).toMatch(/outside the sheet/);
    expect(place({}, g({ row: 18, rows: 5 })).refused).toMatch(/2 rows from there down/);
    expect(place({}, g({ col: 4, cols: 2 })).refused).toMatch(/1 column from there right/);
    const a = place({}, g()).metadata;
    expect(place(a, g({ row: 3, col: 1, rows: 1, cols: 1, id: "other" })).refused).toMatch(/another picture/);
    expect(place({ [CELL_MERGES_KEY]: { 1: { 3: "m1", 4: "m1" } } }, g()).refused).toMatch(/merged block/);
    expect(place({}, g({ rows: 0 })).refused).toMatch(/spans 1 to 200 rows/);
    expect(place({}, g({ id: "a b" })).refused).toMatch(/cannot be placed/);
    expect(place({}, g({ row: 25 })).metadata).toEqual({});
  });
  it("the X column (-1) can be the anchor and counts as a column of the block", () => {
    const r = place({}, g({ col: -1, cols: 3 }));
    expect(graphBlock(graphsOf(r.metadata)[0], 20, 5)).toMatchObject({ c0: -1, c1: 1 });
  });
});

describe("the block and what it covers", () => {
  it("is cut at the sheet's last row and column", () => {
    expect(graphBlock(g({ row: 18, rows: 9, col: 3, cols: 9 }), 20, 5)).toMatchObject({ r0: 18, r1: 19, c0: 3, c1: 4 });
    expect(graphBlock(g({ row: 20 }), 20, 5)).toBeNull();
  });
  it("covering finds the picture from any cell of its block", () => {
    const m = place({}, g()).metadata;
    expect(graphCovering(m, 4, 1, 20, 5)?.id).toBe("win-a1");
    expect(graphCovering(m, 5, 1, 20, 5)).toBeUndefined();
    expect(graphCovering(m, 2, 2, 20, 5)).toBeUndefined();
  });
});

describe("following the rows", () => {
  const meta = place({}, g({ row: 4 })).metadata;
  it("a row inserted or removed above moves the anchor, the size stays", () => {
    const above = sliceRowSidecars(meta, [2, 3, 4, 5, 6, 7]); // two rows above dropped: old row 4 is row 2
    expect(graphsOf(above)[0]).toMatchObject({ row: 2, rows: 3, cols: 2 });
    const inserted = sliceRowSidecars(meta, [-1, 0, 1, 2, 3, 4, 5]); // a blank row above: old row 4 is row 5
    expect(graphsOf(inserted)[0]).toMatchObject({ row: 5 });
  });
  it("a row that carried the anchor and is removed takes the picture with it", () => {
    expect(graphsOf(sliceRowSidecars(meta, [0, 1, 2, 3, 5, 6]))).toEqual([]);
  });
  it("a sort carries the picture with its anchor row", () => {
    const order = [9, 8, 7, 6, 5, 4, 3, 2, 1, 0]; // reversed: old row 4 is row 5
    expect(graphsOf(sliceRowSidecars(meta, order))[0]).toMatchObject({ row: 5, kind: "window", id: "win-a1" });
  });
});
