// Merged cells (W30): the sidecar model, what follows the rows and columns, and what the view can draw.

import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { useCellMerges } from "../components/Stage/worksheet/useCellMerges";
import { blocksOf, drawnBlocks, growRangeToMerges, mergesOf, withEqualNeighbours, withMerge, withoutMerge, CELL_MERGES_KEY } from "./cellMerges";
import { remapDatasetChannels } from "./channelRemap";
import { sliceRowSidecars } from "./rowSidecars";
import type { DataStruct } from "./types";

const md = (m: Record<string, Record<string, string>>) => ({ [CELL_MERGES_KEY]: m });

describe("the model", () => {
  it("merges a block, reads it back as a rectangle, unmerges it", () => {
    const r = withMerge({}, [0, 1], [2, 3, 4]);
    expect(r.changed).toBe(1);
    const [b] = blocksOf(mergesOf(r.metadata));
    expect(b).toMatchObject({ r0: 2, r1: 4, c0: 0, c1: 1, whole: true });
    const u = withoutMerge(r.metadata, [1], [3]);
    expect(u.metadata[CELL_MERGES_KEY]).toBeUndefined();
  });
  it("refuses one cell and separated rows; an overlapped block is replaced whole", () => {
    expect(withMerge({}, [0], [1]).refused).toMatch(/two or more/);
    expect(withMerge({}, [0], [1, 3]).refused).toMatch(/next to each other/);
    const a = withMerge({}, [0], [0, 1]).metadata;
    const b = withMerge(a, [0], [1, 2]).metadata;
    expect(blocksOf(mergesOf(b)).filter((x) => x.whole)).toHaveLength(1);
  });
  it("merges runs of equal neighbours and never a blank", () => {
    const r = withEqualNeighbours({}, 0, ["a", "a", "a", "b", "", "", "a", "a"]);
    expect(r.changed).toBe(2);
    expect(blocksOf(mergesOf(r.metadata)).map((b) => [b.r0, b.r1])).toEqual([[0, 2], [6, 7]]);
  });
  it("reads a hand-edited file defensively", () => {
    expect(mergesOf({ [CELL_MERGES_KEY]: { 0: { 1: "m1", x: "m1", 2: 5, 3: "<script>" }, bad: { 1: "m1" }, 4: [1] } })).toEqual({ 0: { 1: "m1" } });
  });
});

describe("rows and columns", () => {
  it("a row operation carries the block with its rows; a sort that separates them breaks it", () => {
    const m = md({ 0: { 1: "m1", 2: "m1" } });
    const kept = sliceRowSidecars(m, [1, 2, 0]); // rows move up: block now rows 0,1
    expect(blocksOf(mergesOf(kept)).map((b) => [b.r0, b.r1, b.whole])).toEqual([[0, 1, true]]);
    const sorted = sliceRowSidecars(m, [2, 0, 1]); // 1 and 2 are now rows 2 and 0
    const [b] = blocksOf(mergesOf(sorted));
    expect(b.whole).toBe(false);
    const dropped = sliceRowSidecars(m, [0, 1]); // row 2 deleted: one cell left, not a block
    expect(blocksOf(mergesOf(dropped))[0].whole).toBe(false);
  });
  it("a column change follows the block", () => {
    const data = { time: [0, 1], values: [[1, 2], [3, 4]], labels: ["A", "B"], units: ["", ""], metadata: md({ 1: { 0: "m1", 1: "m1" } }) } as DataStruct;
    const out = remapDatasetChannels({ data } as never, { inserted: 0 });
    expect(Object.keys((out.data?.metadata?.[CELL_MERGES_KEY] ?? {}) as object)).toEqual(["2"]);
  });
});

describe("what the view draws", () => {
  const blocks = blocksOf(mergesOf(md({ 0: { 2: "m1", 3: "m1" } })));
  const ok = () => true;
  it("draws it in order, hides it when the order or a hidden row/column separates it", () => {
    expect(drawnBlocks(blocks, [0, 1, 2, 3], new Set(), new Set(), ok)).toMatchObject({ hidden: 0, drawn: [{ p0: 2, p1: 3 }] });
    expect(drawnBlocks(blocks, [0, 2, 1, 3], new Set(), new Set(), ok).hidden).toBe(1);
    expect(drawnBlocks(blocks, [0, 1, 2, 3], new Set([3]), new Set(), ok).hidden).toBe(1);
    expect(drawnBlocks(blocks, [0, 1, 2, 3], new Set(), new Set([0]), ok).hidden).toBe(1);
    expect(drawnBlocks(blocks, [0, 1, 2, 3], new Set(), new Set(), () => false).hidden).toBe(1);
  });
  it("a mouse selection grows to the whole block", () => {
    const m = md({ 0: { 2: "m1", 3: "m1", 4: "m1" } });
    const r = growRangeToMerges({ anchor: { pos: 3, col: 0 }, focus: { pos: 3, col: 0 } }, m, [0, 1, 2, 3, 4, 5], new Set());
    expect(r).toEqual({ anchor: { pos: 4, col: 0 }, focus: { pos: 2, col: 0 } });
    const same = { anchor: { pos: 0, col: 0 }, focus: { pos: 0, col: 0 } };
    expect(growRangeToMerges(same, m, [0, 1, 2, 3, 4, 5], new Set())).toBe(same);
  });
});

describe("a window that starts inside a block", () => {
  const meta = md({ 0: Object.fromEntries(Array.from({ length: 300 }, (_, i) => [String(i + 10), "m1"])) });
  const order = Array.from({ length: 400 }, (_, i) => i);
  const base = { metadata: meta, order, hiddenRows: new Set<number>(), hiddenCols: new Set<number>(), textBetween: () => false, renderedCols: [-1, 0, 1], pinned: new Set<number>(), widthOf: () => 100, rowHeight: 20 };
  it("is drawn by the first rendered row, with the rest of the block's height", () => {
    const { result } = renderHook(() => useCellMerges({ ...base, firstPos: 200 }));
    expect(result.current.of(5, 5, 0)).toBeUndefined(); // outside the block
    expect(result.current.of(150, 150, 0)).toEqual({ covered: true }); // covered, not the first rendered row (200 is)
    expect(result.current.of(200, 200, 0)?.box).toMatchObject({ row: 10, col: 0, height: (309 - 200 + 1) * 20, width: 100 });
    expect(result.current.of(201, 201, 0)?.box).toBeUndefined();
  });
  it("is drawn by its own first row when that row is in the window", () => {
    const { result } = renderHook(() => useCellMerges({ ...base, firstPos: 0 }));
    expect(result.current.of(10, 10, 0)?.box?.height).toBe(300 * 20);
  });
});
