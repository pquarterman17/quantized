import { describe, expect, it } from "vitest";

import {
  buildGrid, gridDataStruct, gridHash, gridToBlock, gridToXyz, readGrid, resized, withLimits, xyzToGrid,
  type BlockSource, type LabelField, type MatrixSpec,
} from "./matrixBuild";

// A hand-made, non-square, asymmetric worksheet: 4 rows, X column + 3 value columns (names are numbers: 10, 20, 30).
// Row r, column c holds 100 * (r + 1) + c, so every cell is different and a transposed read cannot hide in symmetry.
const NAMES = ["10", "20", "30"];
const sheet = (over: Partial<BlockSource> = {}): BlockSource => ({
  rowCount: 4,
  cell: (r, c) => (c === -1 ? [0.5, 1.5, 2.5, 3.5][r]! : 100 * (r + 1) + c),
  header: (c, f: LabelField) => (f === "name" ? NAMES[c]! : f === "units" ? ["a", "b", "c"][c]! : ""),
  colName: (c) => (c === -1 ? "X" : NAMES[c]!),
  isText: () => false,
  ...over,
});
const spec = (over: Partial<MatrixSpec> = {}): MatrixSpec => ({
  cols: [0, 1, 2], rows: [0, 1, 2, 3], across: { kind: "label", field: "name" }, down: { kind: "column", col: -1 }, transposed: false, ...over,
});

describe("buildGrid", () => {
  it("reads X across the columns from the names and Y down from the X column", () => {
    const r = buildGrid(sheet(), spec());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.grid.x).toEqual([10, 20, 30]);
    expect(r.grid.y).toEqual([0.5, 1.5, 2.5, 3.5]);
    expect(r.grid.z).toEqual([[100, 101, 102], [200, 201, 202], [300, 301, 302], [400, 401, 402]]);
  });

  it("transposed turns the block: 3 wide by 4 tall becomes 4 wide by 3 tall, each cell at its own X and Y", () => {
    const r = buildGrid(sheet(), spec({ transposed: true }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.grid.x).toEqual([0.5, 1.5, 2.5, 3.5]); // the rows' values are now X
    expect(r.grid.y).toEqual([10, 20, 30]);
    expect(r.grid.z).toEqual([[100, 200, 300, 400], [101, 201, 301, 401], [102, 202, 302, 402]]);
    // cell by cell against the sheet: z[j][i] is the sheet's row i, column j
    r.grid.z.forEach((row, j) => row.forEach((v, i) => expect(v).toBe(100 * (i + 1) + j)));
  });

  it("takes the first row as the X values and leaves it out of the data", () => {
    const r = buildGrid(sheet(), spec({ rows: [1, 2, 3], across: { kind: "firstRow" } }));
    expect(r.ok && r.grid.x).toEqual([200, 201, 202]);
    expect(r.ok && r.grid.z).toEqual([[300, 301, 302], [400, 401, 402]]);
    expect(r.ok && r.grid.y).toEqual([2.5, 3.5]);
  });

  it("keeps descending and unevenly spaced axes as they stand", () => {
    const r = buildGrid(sheet({ cell: (rw, c) => (c === -1 ? [9, 4, 3, 0][rw]! : rw + c) }), spec({ across: { kind: "label", field: "name" } }));
    expect(r.ok && r.grid.y).toEqual([9, 4, 3, 0]);
    const names = ["30", "5", "1"];
    const u = buildGrid(sheet({ header: (c) => names[c]! }), spec());
    expect(u.ok && u.grid.x).toEqual([30, 5, 1]);
  });

  it("uses a range from .. to or the index when no axis is read", () => {
    const r = buildGrid(sheet(), spec({ across: { kind: "range", from: 0, to: 1 }, down: { kind: "index" } }));
    expect(r.ok && r.grid.x).toEqual([0, 0.5, 1]);
    expect(r.ok && r.grid.y).toEqual([1, 2, 3, 4]);
    const d = buildGrid(sheet(), spec({ across: { kind: "index" }, down: { kind: "range", from: 10, to: 40 } }));
    expect(d.ok && d.grid.y).toEqual([10, 20, 30, 40]);
  });

  it("refuses a header that is not a number and names it", () => {
    const r = buildGrid(sheet({ header: (c) => ["10", "20 K", "30"][c]! }), spec());
    expect(r.ok).toBe(false);
    expect(!r.ok && r.reason).toContain("20 K");
    const units = buildGrid(sheet(), spec({ across: { kind: "label", field: "units" } }));
    expect(!units.ok && units.reason).toContain("units");
    const empty = buildGrid(sheet(), spec({ across: { kind: "label", field: "comment" } }));
    expect(!empty.ok && empty.reason).toContain("(empty)");
  });

  it("refuses an axis that repeats, turns back or has a missing value", () => {
    const rep = buildGrid(sheet({ header: (c) => ["10", "10", "30"][c]! }), spec());
    expect(!rep.ok && rep.reason).toMatch(/equal/);
    const turn = buildGrid(sheet({ header: (c) => ["10", "30", "20"][c]! }), spec());
    expect(!turn.ok && turn.reason).toMatch(/rise or fall/);
    const gap = buildGrid(sheet({ cell: (r, c) => (c === -1 ? (r === 2 ? NaN : r) : 1) }), spec());
    expect(!gap.ok && gap.reason).toMatch(/Y .*value 3 is missing/);
  });

  it("keeps a missing cell missing, never zero", () => {
    const r = buildGrid(sheet({ cell: (rw, c) => (rw === 1 && c === 2 ? NaN : c === -1 ? rw : 7) }), spec());
    expect(r.ok && r.grid.z[1]![2]).toBeNaN();
    expect(r.ok && r.grid.z[1]![1]).toBe(7);
  });

  it("refuses a text column, a Y column inside the block, an unknown row, and an empty block", () => {
    expect(buildGrid(sheet({ isText: (c) => c === 1 }), spec()).ok).toBe(false);
    expect(buildGrid(sheet(), spec({ down: { kind: "column", col: 1 } })).ok).toBe(false);
    expect(buildGrid(sheet(), spec({ rows: [0, 9] })).ok).toBe(false);
    expect(buildGrid(sheet(), spec({ rows: [] })).ok).toBe(false);
    expect(buildGrid(sheet(), spec({ rows: [2], across: { kind: "firstRow" } })).ok).toBe(false);
  });

  it("follows the rows in the order it is given, not in sheet order", () => {
    const r = buildGrid(sheet(), spec({ rows: [3, 2, 1, 0], across: { kind: "label", field: "name" }, down: { kind: "index" } }));
    expect(r.ok && r.grid.z[0]).toEqual([400, 401, 402]);
  });
});

describe("a matrix dataset", () => {
  const grid = { x: [10, 20, 30], y: [0.5, 1.5], z: [[1, 2, 3], [4, NaN, 6]] };
  it("is the native-grid map shape and reads back exactly", () => {
    const d = gridDataStruct(grid, { x: "X", y: "Y", z: "Z" });
    expect(d.metadata["map_shape"]).toEqual([2, 3]);
    expect(d.metadata["map_grid"]).toBe("native");
    expect(d.values[4]).toEqual([20, 1.5, NaN]);
    const back = readGrid(d)!;
    expect(back.x).toEqual(grid.x);
    expect(back.y).toEqual(grid.y);
    expect(back.z).toEqual(grid.z);
  });
  it("is not read when its rows do not lie in the grid order", () => {
    const d = gridDataStruct(grid, { x: "X", y: "Y", z: "Z" });
    const bad = { ...d, values: [d.values[1]!, d.values[0]!, ...d.values.slice(2)] };
    expect(readGrid(bad)).toBeNull();
    expect(readGrid({ ...d, metadata: {} })).toBeNull();
  });
});

describe("matrix, XYZ columns and a worksheet block", () => {
  const grid = { x: [30, 20, 10], y: [0.5, 1.5, 4], z: [[1, 2, 3], [4, NaN, 6], [7, 8, 9.25]] };
  it("round trips matrix -> XYZ -> matrix with the same numbers (axes come back ascending)", () => {
    const xyz = gridToXyz(grid, { x: "X", y: "Y", z: "Z" });
    expect(xyz.metadata["map_shape"]).toBeUndefined();
    expect(xyz.values).toHaveLength(9);
    const back = xyzToGrid(xyz.values.map((r) => r[0]!), xyz.values.map((r) => r[1]!), xyz.values.map((r) => r[2]!));
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    expect(back.grid.x).toEqual([10, 20, 30]);
    // every cell of the original sits at the same (x, y) in the rebuilt grid
    grid.y.forEach((y, j) => grid.x.forEach((x, i) => {
      const v = back.grid.z[back.grid.y.indexOf(y)]![back.grid.x.indexOf(x)]!;
      if (Number.isNaN(grid.z[j]![i]!)) expect(v).toBeNaN();
      else expect(v).toBe(grid.z[j]![i]);
    }));
  });
  it("leaves a combination no row holds missing and refuses two rows at one point", () => {
    const g = xyzToGrid([1, 2, 1], [5, 5, 6], [10, 20, 30]);
    expect(g.ok && g.grid.z).toEqual([[10, 20], [30, NaN]]);
    const dup = xyzToGrid([1, 1], [2, 2], [3, 4]);
    expect(dup.ok).toBe(false);
  });
  it("round trips matrix -> worksheet block -> matrix (names are the X values, descending kept)", () => {
    const block = gridToBlock(grid, "Y", "Z");
    const src = sheet({ rowCount: 3, cell: (r, c) => (c === -1 ? block.time[r]! : block.values[r]![c]!), header: (c) => block.labels[c]!, colName: () => "c" });
    const r = buildGrid(src, spec({ cols: [0, 1, 2], rows: [0, 1, 2] }));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.grid.x).toEqual(grid.x);
      expect(r.grid.y).toEqual(grid.y);
      expect(r.grid.z).toEqual(grid.z);
      expect(gridHash(r.grid)).toBe(gridHash(grid));
    }
  });
});

describe("limits and size", () => {
  const grid = { x: [1, 2, 3], y: [5, 6], z: [[1, 2, 3], [4, 5, 6]] };
  it("sets X and Y by limits without moving a cell, including reversed limits", () => {
    const r = withLimits(grid, [10, 0], [100, 200]);
    expect(r.ok && r.grid.x).toEqual([10, 5, 0]);
    expect(r.ok && r.grid.y).toEqual([100, 200]);
    expect(r.ok && r.grid.z).toBe(grid.z);
  });
  it("refuses limits that are not numbers or collapse a longer axis", () => {
    expect(withLimits(grid, [NaN, 1], [0, 1]).ok).toBe(false);
    expect(withLimits(grid, [1, 1], [0, 1]).ok).toBe(false);
  });
  it("shrinks by dropping the last columns and rows and grows with missing cells and the last step", () => {
    const s = resized(grid, 2, 1);
    expect(s.ok && s.grid).toEqual({ x: [1, 2], y: [5], z: [[1, 2]] });
    const g = resized(grid, 4, 3);
    expect(g.ok && g.grid.x).toEqual([1, 2, 3, 4]);
    expect(g.ok && g.grid.y).toEqual([5, 6, 7]);
    expect(g.ok && g.grid.z[0]).toEqual([1, 2, 3, NaN]);
    expect(g.ok && g.grid.z[2]).toEqual([NaN, NaN, NaN, NaN]);
    expect(resized(grid, 0, 2).ok).toBe(false);
    expect(resized(grid, 5000, 5000).ok).toBe(false);
  });
});
