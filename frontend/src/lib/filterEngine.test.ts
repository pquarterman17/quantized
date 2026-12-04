import { describe, expect, it } from "vitest";

import { CELL_MASK_KEY } from "./cellMask";
import { filteredOutRows } from "./datafilter";
import { entryIssue, failingRows } from "./filterEngine";
import type { ColumnFilter, DataStruct, Dataset } from "./types";

const data = (time: number[], cols: number[][], extra: Partial<DataStruct> = {}): DataStruct =>
  ({ time, values: time.map((_, r) => cols.map((c) => c[r])), labels: cols.map((_, i) => `c${i}`), units: cols.map(() => ""), metadata: {}, ...extra }) as DataStruct;
const asSheet = (d: DataStruct): Dataset => ({ id: "t", name: "t", data: d });
const out = (f: ColumnFilter[], d: DataStruct) => [...failingRows(f, d)].sort((a, b) => a - b);

describe("filter engine", () => {
  const d = data([0, 1, 2, 3, 4, 5], [[1, 2, 3, NaN, Infinity, 3]]);
  it("strict bounds, not equal: a blank or infinite cell fails every number test", () => {
    expect(out([{ col: 0, kind: "cond", op: "gt", a: 2 }], d)).toEqual([0, 1, 3, 4]);
    expect(out([{ col: 0, kind: "cond", op: "lt", a: 3 }], d)).toEqual([2, 3, 4, 5]);
    expect(out([{ col: 0, kind: "cond", op: "ne", a: 3 }], d)).toEqual([2, 3, 4, 5]);
  });
  it("empty and not empty", () => {
    expect(out([{ col: 0, kind: "cond", op: "empty" }], d)).toEqual([0, 1, 2, 5]);
    expect(out([{ col: 0, kind: "cond", op: "full" }], d)).toEqual([3, 4]);
  });
  it("a masked cell and a text cell are not numbers; the text cell is not empty", () => {
    const m = data([0, 1, 2], [[1, NaN, NaN]], { metadata: { [CELL_MASK_KEY]: { 0: ["", "", "Hello"] } } });
    expect(out([{ col: 0, kind: "cond", op: "full" }], m)).toEqual([1]);
    expect(out([{ col: 0, kind: "cond", op: "has", text: "ell" }], m)).toEqual([0, 1]);
    expect(out([{ col: 0, kind: "cond", op: "gt", a: 0 }], m)).toEqual([1, 2]);
  });
  it("text tests on a category column read the level label, ignoring case", () => {
    const c = data([0, 1, 2, 3], [[0, 1, 2, 1]], { cat_levels: { 0: ["Alpha", "beta", "Gamma"] } });
    expect(out([{ col: 0, kind: "cond", op: "starts", text: "AL" }], c)).toEqual([1, 2, 3]);
    expect(out([{ col: 0, kind: "cond", op: "in", texts: ["BETA", "gamma"] }], c)).toEqual([0]);
    expect(entryIssue(asSheet(c), { col: 0, kind: "cond", op: "gt", a: 1 })).toMatch(/category/);
    expect(out([{ col: 0, kind: "cond", op: "gt", a: 1 }], c)).toEqual([]); // inert, never empties the sheet
  });
  it("a text test on a number column is left out with a reason", () => {
    expect(entryIssue(asSheet(d), { col: 0, kind: "cond", op: "is", text: "x" })).toMatch(/no text/);
    expect(out([{ col: 0, kind: "cond", op: "is", text: "x" }], d)).toEqual([]);
  });
  it("off conditions are kept but say nothing; groups are OR-ed, entries in a group AND-ed", () => {
    const f: ColumnFilter[] = [
      { col: 0, kind: "cond", op: "gt", a: 2, off: true },
      { col: 0, kind: "range", min: 1, max: 1, g: 1 },
      { col: 0, kind: "range", min: 3, g: 2 },
      { col: -1, kind: "range", max: 2, g: 2 },
    ];
    expect(out(f, d)).toEqual([1, 3, 4, 5]); // keeps row 0 (c0=1) and row 2 (c0=3, x=2)
    expect(out([{ col: 0, kind: "cond", op: "gt", a: 2, off: true }], d)).toEqual([]);
  });
  it("is what the eager reader asks, and old filters keep the old answer", () => {
    expect([...filteredOutRows([{ col: 0, kind: "cond", op: "gt", a: 2 }], d)].length).toBe(4);
    const old: ColumnFilter[] = [{ col: 0, kind: "range", min: 2, max: 3 }, { col: -1, kind: "range", max: 4 }];
    const legacy = filteredOutRows(old, d);
    expect(out(old, d)).toEqual([...legacy].sort((a, b) => a - b));
  });
  it("1,000,000 rows", () => {
    const n = 1_000_000;
    const time = Array.from({ length: n }, (_, i) => i);
    const big = data(time, [time.map((i) => (i * 7919) % 1000), time.map((i) => (i % 5 === 0 ? NaN : i))]);
    const f: ColumnFilter[] = [{ col: 0, kind: "cond", op: "gt", a: 250 }, { col: 1, kind: "cond", op: "full" }, { col: 0, kind: "range", max: 800, g: 1 }];
    const t0 = performance.now();
    const r = failingRows(f.slice(0, 2), big);
    const t1 = performance.now();
    const r2 = failingRows(f, big);
    const t2 = performance.now();
    console.log(`engine 1M rows: AND ${(t1 - t0).toFixed(0)} ms (${r.size} dropped), OR ${(t2 - t1).toFixed(0)} ms (${r2.size} dropped)`);
    expect(t1 - t0).toBeLessThan(1000);
  });
});
