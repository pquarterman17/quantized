// Row and table operation audit: each expectation is written out by hand from
// the source arrays, never read back from the operation under test.
import { beforeEach, describe, expect, it, vi } from "vitest";

const algebra = vi.hoisted(() => ({ body: null as unknown }));
vi.mock("./api/datasetAlgebra", () => ({
  datasetAlgebra: (body: unknown) => {
    algebra.body = body;
    return Promise.resolve({ time: [1], values: [[1]], labels: ["a"], units: [""], metadata: {} });
  },
}));

import { analyzeMerge } from "./appendWarnings";
import { fillRightEdits } from "./clipboardGrid";
import { mergeDatasets } from "./merge";
import { computeClean } from "./transformClean";
import { computeTransformPreview } from "./transformPreviewCompute";
import { computeTransform } from "./transformRun";
import type { DataStruct, Dataset } from "./types";
import { joinWorksheets, stackWorksheet, transposeWorksheet, unstackWorksheet } from "./worksheetTransforms";

const ds = (id: string, data: Partial<DataStruct> & Pick<DataStruct, "time" | "values">, extra: Partial<Dataset> = {}): Dataset => ({
  id,
  name: id,
  data: { labels: data.values[0]?.map((_, i) => `c${i}`) ?? [], units: data.values[0]?.map(() => "") ?? [], metadata: {}, ...data },
  ...extra,
});

const A = ds("a", { time: [1, 2, 3], values: [[10], [999], [30]] }, { excludedRows: [1] });
const B = ds("b", { time: [4, 5], values: [[40], [50]] }, { filter: [{ col: 0, kind: "range", max: 45 }] });

describe("append and dataset math leave excluded and filtered rows out", () => {
  beforeEach(() => { algebra.body = null; });

  it("append", async () => {
    const r = await computeTransform({ op: "merge", with: [{ id: "b", name: "b" }], rows: "analysis" }, A, [B]);
    expect(r.data.time).toEqual([1, 3, 4]);
    expect(r.data.values).toEqual([[10], [30], [40]]);
    const pv = await computeTransformPreview({ op: "merge", with: [{ id: "b", name: "b" }], rows: "analysis" }, A, [B]);
    expect(pv.data.time).toEqual([1, 3, 4]);
  });

  it("dataset math", async () => {
    await computeTransform({ op: "algebra", operation: "A-B", interp: "linear", with: { id: "b", name: "b" }, rows: "analysis" }, A, [B]);
    const body = algebra.body as { dataset_a: DataStruct; dataset_b: DataStruct };
    expect(body.dataset_a.time).toEqual([1, 3]);
    expect(body.dataset_b.time).toEqual([4]);
  });

  it("an input with nothing left out is passed through unchanged", async () => {
    const plain = ds("p", { time: [1], values: [[1]] });
    await computeTransform({ op: "algebra", operation: "A-B", interp: "linear", with: { id: "p", name: "p" }, rows: "analysis" }, plain, [plain]);
    expect((algebra.body as { dataset_a: DataStruct }).dataset_a).toBe(plain.data);
  });
});

describe("remove duplicates reads text cells and imaginary parts", () => {
  const run = (data: DataStruct, keys: number[] = []) => computeClean({ op: "dedupe", keys, keep: "first" }, { name: "s", data }).data;

  it("rows that differ only in a Text column's text are kept", () => {
    const data: DataStruct = {
      time: [1, 1, 1], values: [[NaN], [NaN], [NaN]], labels: ["id"], units: [""],
      metadata: { __quantized_masked_cells: { "0": ["s1", "s2", "s1"] } },
    };
    expect(run(data).time).toHaveLength(2);
    expect(run(data, [0]).time).toHaveLength(2);
  });

  it("rows that differ only in the imaginary part are kept", () => {
    const data: DataStruct = {
      time: [1, 1, 1], values: [[5], [5], [5]], labels: ["Re(Z)"], units: [""],
      metadata: { __quantized_imaginary: { "0": [1, 2, 1] } },
    };
    expect(run(data).metadata.__quantized_imaginary).toEqual({ "0": [1, 2] });
  });
});

describe("append by name moves per-cell records with their column", () => {
  it("imaginary parts, text cells and notes of the second input", () => {
    const first: DataStruct = { time: [1], values: [[10, 20]], labels: ["p", "Re(Z)"], units: ["", ""], metadata: {} };
    const second: DataStruct = {
      time: [2], values: [[21, NaN]], labels: ["Re(Z)", "p"], units: ["", ""],
      metadata: {
        __quantized_imaginary: { "0": [7] },
        __quantized_masked_cells: { "1": ["n/a"] },
        __quantized_cell_notes: { "0": { "0": "about Z" } },
      },
    };
    const out = mergeDatasets([first, second], ["a", "b"], "name");
    expect(out.values).toEqual([[10, 20], [NaN, 21]]);
    expect(out.metadata.__quantized_imaginary).toEqual({ "1": [null, 7] });
    expect(out.metadata.__quantized_masked_cells).toEqual({ "0": ["", "n/a"] });
    expect(out.metadata.__quantized_cell_notes).toEqual({ "1": { "1": "about Z" } });
  });
});

describe("append by position says when category names are lost", () => {
  const cat: DataStruct = { time: [1], values: [[0]], labels: ["g"], units: [""], metadata: {}, cat_levels: { 0: ["ref"] } };
  const num: DataStruct = { time: [2], values: [[5]], labels: ["g"], units: [""], metadata: {} };
  it("warns, naming the column", () => {
    const w = analyzeMerge([cat, num], ["a", "b"]);
    expect(w.map((x) => x.columns)).toEqual([["g"]]);
    expect(w[0].text).toMatch(/code numbers/);
  });
  it("says nothing when every input has names, or none does", () => {
    expect(analyzeMerge([cat, cat], ["a", "b"])).toEqual([]);
    expect(analyzeMerge([num, num], ["a", "b"])).toEqual([]);
  });
});

describe("reshapes name their X axis", () => {
  const src: DataStruct = {
    time: [100, 200], values: [[1, 2], [3, 4]], labels: ["m1", "m2"], units: ["emu", "emu"],
    metadata: { x_column_name: "Field", x_column_long: "Applied field", x_column_unit: "Oe", time_is_datetime: true },
  };
  it("stack keeps the source X name, unit and date flag", () => {
    expect(stackWorksheet(src, [0, 1]).metadata).toMatchObject({ x_column_name: "Field", x_column_long: "Applied field", x_column_unit: "Oe", time_is_datetime: true });
  });
  it("unstack names X after the key column", () => {
    const long: DataStruct = { time: [0, 1], values: [[5, 1, 9], [6, 1, 8]], labels: ["T", "cat", "v"], units: ["K", "", "V"], metadata: src.metadata };
    const out = unstackWorksheet(long, 0, 1, 2);
    expect(out.metadata).toMatchObject({ x_column_name: "T", x_column_unit: "K" });
    expect(out.metadata.x_column_long).toBeUndefined();
    expect(out.metadata.time_is_datetime).toBeUndefined();
    expect(unstackWorksheet(long, -1, 1, 2).metadata).toMatchObject({ x_column_name: "Field", x_column_unit: "Oe" });
  });
  it("join names X after the left key", () => {
    expect(joinWorksheets(src, src, -1, -1).metadata).toMatchObject({ x_column_name: "Field", x_column_unit: "Oe", time_is_datetime: true });
    const keyed = joinWorksheets(src, src, 0, 0).metadata;
    expect(keyed).toMatchObject({ x_column_name: "m1", x_column_unit: "emu" });
    expect(keyed.time_is_datetime).toBeUndefined();
  });
  it("transpose drops the old long name with the old axis", () => {
    expect(transposeWorksheet(src).metadata.x_column_long).toBeUndefined();
  });
});

describe("fill right across category columns", () => {
  const levels: Record<number, string[]> = { 0: ["cold", "hot"], 1: ["hot", "cold"] };
  const grid = [[1, 0, 7]];
  const bounds = { rows: 1, writableCols: 3, levelsAt: (c: number) => levels[c] };
  const at = (r: number, c: number) => grid[r][c];
  it("writes the matching name's code, and skips a column that has no such meaning", () => {
    // source "hot" (code 1 of column 0) is code 0 of column 1; column 2 is numeric.
    expect(fillRightEdits([0], [0, 1, 2], bounds, at)).toEqual({ edits: [{ row: 0, col: 1, value: 0 }], skipped: 1 });
  });
  it("copies numbers into numeric columns, never into a category column", () => {
    expect(fillRightEdits([0], [2, 0], bounds, at)).toEqual({ edits: [], skipped: 1 });
    expect(fillRightEdits([0], [2, 3], { ...bounds, writableCols: 4 }, () => 7).edits).toEqual([{ row: 0, col: 3, value: 7 }]);
  });
});
