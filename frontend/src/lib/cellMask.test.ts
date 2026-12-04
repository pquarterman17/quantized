// Masked cells (W25): the model (a masked cell is a NaN cell whose number waits in a sidecar) and, one by one, the
// consumers that must leave a masked cell out in ITS column only. Expected numbers are computed independently here.

import { describe, expect, it } from "vitest";

import { dropGapRows } from "./api/finitePairs";
import { allMasked, hiddenRowSet, maskedCount, maskedValue, withHiddenRows, withMask } from "./cellMask";
import { applyFormulas } from "./formula";
import { buildColumns } from "./plotdata";
import { analysisData } from "./rowstate";
import { remapDatasetChannels } from "./channelRemap";
import { sliceRowSidecars } from "./rowSidecars";
import type { ComputedColumn, DataStruct, Dataset } from "./types";

const base = (): DataStruct => ({
  time: [0, 1, 2, 3, 4],
  values: [[10, 100], [11, 101], [12, 102], [13, 103], [14, 104]],
  labels: ["Y", "Z"],
  units: ["", ""],
  metadata: {},
});
const BASE = 2;

describe("withMask", () => {
  it("masks one cell: NaN in the data, its number in the sidecar, the neighbours untouched", () => {
    const r = withMask(base(), [{ row: 2, col: 0 }], true, BASE);
    expect(r.changed).toBe(1);
    expect(Number.isNaN(r.data.values[2][0])).toBe(true);
    expect(r.data.values[2][1]).toBe(102); // the row's other column keeps its number
    expect(maskedValue(r.data, 2, 0)).toBe(12);
    expect(maskedValue(r.data, 2, 1)).toBeUndefined();
    expect(base().values[2][0]).toBe(12); // the input was not mutated
  });

  it("unmask restores the number exactly and leaves no sidecar", () => {
    const m = withMask(base(), [{ row: 2, col: 0 }, { row: 4, col: 1 }], true, BASE).data;
    expect(maskedCount(m)).toBe(2);
    const u = withMask(m, allMasked(m), false, BASE);
    expect(u.changed).toBe(2);
    expect(u.data.values).toEqual(base().values);
    expect(Object.keys(u.data.metadata)).toEqual([]);
  });

  it("a blank cell, an X cell, a computed column and an outside cell are not masked, each with a reason", () => {
    const d = base();
    d.values[1][0] = Number.NaN;
    expect(withMask(d, [{ row: 1, col: 0 }], true, BASE).changed).toBe(0);
    expect(withMask(base(), [{ row: 1, col: -1 }], true, BASE).refused).toMatch(/X column/);
    expect(withMask(base(), [{ row: 1, col: 1 }], true, 1).refused).toMatch(/computed/);
    expect(withMask(base(), [{ row: 9, col: 0 }], true, BASE).refused).toMatch(/outside/);
  });

  it("a number written over a masked cell ends its mask: the stale entry is never shown", () => {
    const m = withMask(base(), [{ row: 2, col: 0 }], true, BASE).data;
    const typed = { ...m, values: m.values.map((r, i) => (i === 2 ? [99, r[1]] : r)) };
    expect(maskedValue(typed, 2, 0)).toBeUndefined();
    expect(maskedCount(typed)).toBe(0);
  });
});

describe("rows and columns carry the mask with them", () => {
  it("a row slice (sort, delete, extract) moves the number with its row", () => {
    const m = withMask(base(), [{ row: 3, col: 0 }], true, BASE).data;
    const order = [4, 3, 2, 1, 0]; // a descending sort
    const sorted: DataStruct = { ...m, values: order.map((r) => m.values[r]), time: order.map((r) => m.time[r]), metadata: sliceRowSidecars(m.metadata, order) };
    expect(maskedValue(sorted, 1, 0)).toBe(13);
    const kept = [0, 3, 4]; // rows 1 and 2 deleted
    const cut: DataStruct = { ...m, values: kept.map((r) => m.values[r]), time: kept.map((r) => m.time[r]), metadata: sliceRowSidecars(m.metadata, kept) };
    expect(maskedValue(cut, 1, 0)).toBe(13);
    const gone: DataStruct = { ...m, values: [m.values[0]], time: [0], metadata: sliceRowSidecars(m.metadata, [0]) };
    expect(maskedCount(gone)).toBe(0);
  });

  it("a column insert, delete and move keep the mask on its own column", () => {
    const data = withMask(base(), [{ row: 1, col: 1 }], true, BASE).data; // the mask is on column 1
    const at = (shift: Parameters<typeof remapDatasetChannels>[1]) => remapDatasetChannels({ data }, shift).data ?? data;
    // Insert a column before it: it moves to 2.
    expect(maskedValue({ values: data.values.map((r) => [r[0], Number.NaN, r[1]]), metadata: at({ inserted: 1 }).metadata }, 1, 2)).toBe(101);
    // Delete column 0: it moves to 0.
    expect(maskedValue({ values: data.values.map((r) => [r[1]]), metadata: at(0).metadata }, 1, 0)).toBe(101);
    // Delete its own column: the mask goes with it.
    expect(at(1).metadata["__quantized_masked_cells"]).toBeUndefined();
  });
});

describe("consumers leave a masked cell out, in its own column only", () => {
  const masked = () => withMask(base(), [{ row: 2, col: 0 }], true, BASE).data;

  it("plot: the series has a gap at the row; the other series and the X do not", () => {
    const p = buildColumns(masked(), null, null, [0, 1]);
    expect(p.data[1]).toEqual([10, 11, null, 13, 14]);
    expect(p.data[2]).toEqual([100, 101, 102, 103, 104]);
    expect(p.data[0]).toEqual([0, 1, 2, 3, 4]);
  });

  it("fit: the pair (x, y) of that row is dropped; a fit of the other column keeps the row", () => {
    const d = masked();
    const yPair = dropGapRows(d.time, d.values.map((r) => r[0]));
    expect(yPair.keep).toEqual([0, 1, 3, 4]);
    expect(yPair.y).toEqual([10, 11, 13, 14]);
    const zPair = dropGapRows(d.time, d.values.map((r) => r[1]));
    expect(zPair.keep).toEqual([0, 1, 2, 3, 4]);
  });

  it("formula aggregates: mean / sum / count skip the cell (NaN-omitting), against numpy's nanmean", () => {
    const out = applyFormulas(masked(), [
      { name: "m", expr: "mean(A)" } as ComputedColumn,
      { name: "s", expr: "sum(A)" } as ComputedColumn,
      { name: "n", expr: "count(A)" } as ComputedColumn,
      { name: "mz", expr: "mean(B)" } as ComputedColumn,
    ]);
    const row = out.values[0];
    expect(row[2]).toBeCloseTo((10 + 11 + 13 + 14) / 4, 12);
    expect(row[3]).toBe(10 + 11 + 13 + 14);
    expect(row[4]).toBe(4);
    expect(row[5]).toBeCloseTo((100 + 101 + 102 + 103 + 104) / 5, 12); // the other column still counts the row
  });

  it("a row exclusion and a cell mask together: the analysis view drops the row, the mask stays on the others", () => {
    const ds: Dataset = { id: "d", name: "d", data: withMask(base(), [{ row: 4, col: 0 }], true, BASE).data, excludedRows: [1] };
    const view = analysisData(ds)!;
    expect(view.time).toEqual([0, 2, 3, 4]);
    expect(view.values.map((r) => r[0]).map((v) => (Number.isNaN(v) ? "nan" : v))).toEqual([10, 12, 13, "nan"]);
    expect(maskedValue(view, 3, 0)).toBe(14); // the sidecar followed the pruned rows
  });
});

describe("hidden rows share the sidecar without touching the masks", () => {
  it("hiding a row keeps a mask, masking keeps the hidden row, unmasking all keeps it too", () => {
    const m = withMask(base(), [{ row: 1, col: 0 }], true, BASE).data;
    const h = withHiddenRows(m, [3], true);
    expect([...hiddenRowSet(h.metadata)]).toEqual([3]);
    expect(maskedValue(h, 1, 0)).toBe(11);
    expect(maskedCount(h)).toBe(1); // the hidden-rows entry is not a masked cell
    const more = withMask(h, [{ row: 2, col: 1 }], true, BASE).data;
    expect([...hiddenRowSet(more.metadata)]).toEqual([3]);
    const cleared = withMask(more, allMasked(more), false, BASE).data;
    expect([...hiddenRowSet(cleared.metadata)]).toEqual([3]);
    expect(maskedCount(cleared)).toBe(0);
    expect(withHiddenRows(cleared, [3], false).metadata).toEqual({}); // the last hidden row goes: no sidecar left
  });

  it("a hidden row follows its row through a slice and a column removal leaves it", () => {
    const h = withHiddenRows(base(), [2], true);
    const order = [4, 2, 0];
    const cut = { ...h, time: order.map((r) => h.time[r]), values: order.map((r) => h.values[r]), metadata: sliceRowSidecars(h.metadata, order) };
    expect([...hiddenRowSet(cut.metadata)]).toEqual([1]);
    const moved = remapDatasetChannels({ data: h }, 0).data ?? h; // delete column 0
    expect([...hiddenRowSet(moved.metadata)]).toEqual([2]);
  });
});
