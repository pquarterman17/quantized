// What leaves the app (or is copied inside it) for a masked cell (W25). A mask is about analysis, not about the
// measurement: every file writes the number, as it does for an excluded row, and the .dwk, Duplicate, Extract and
// Split keep the mask on its own cell. Expected numbers are written out here, not read back from the code.

import { beforeEach, describe, expect, it } from "vitest";

import { planExtract } from "../components/Stage/worksheet/extractRows";
import { worksheetTableWire } from "../components/Stage/worksheet/worksheetTable";
import { maskedCount, maskedValue, withMask } from "./cellMask";
import { sliceDataStruct, splitColumn } from "./datasetsplit";
import { unmaskedForExport, withLiveErrorRoles } from "./liveErrorRoles";
import type { DataStruct, Dataset } from "./types";
import { parseWorkspaceDataset } from "./workspaceDatasetParse";
import { serializeWorkspace } from "./workspaceSerialize";
import { duplicateDatasetRun } from "../store/duplicateDatasetRun";
import { useApp } from "../store/useApp";

const base = (): DataStruct => ({
  time: [0, 1, 2, 3],
  values: [[10, 0], [20, 1], [30, 0], [40, 1]],
  labels: ["Y", "G"],
  units: ["", ""],
  metadata: {},
});
const masked = (): Dataset => ({ id: "d", name: "d.csv", data: withMask(base(), [{ row: 2, col: 0 }, { row: 3, col: 0 }], true, 2).data });

beforeEach(() => useApp.setState({ datasets: [masked()], activeId: "d", history: [], future: [], selectedIds: [] }));

describe("files carry the number", () => {
  it("Origin / .opj / COM / consolidated exports (withLiveErrorRoles) and HDF5 / XRD CSV / folder export (unmaskedForExport)", () => {
    for (const out of [withLiveErrorRoles(masked()), unmaskedForExport(masked().data)]) {
      expect(out.values.map((r) => r[0])).toEqual([10, 20, 30, 40]);
      expect(maskedCount(out)).toBe(0);
      expect(Object.keys(out.metadata)).not.toContain("__quantized_masked_cells");
    }
    expect(masked().data.values[2][0]).toBeNaN(); // the sheet itself is untouched
  });

  it("with designations and roles too", () => {
    const d = { ...masked(), columnDesignations: { 1: "group" as const }, errorRoles: [] };
    expect(withLiveErrorRoles(d).values.map((r) => r[0])).toEqual([10, 20, 30, 40]);
    expect(withLiveErrorRoles(d).metadata.user_column_designations).toEqual({ 1: "group" });
  });

  it("Copy, CSV, TSV, Excel and PDF table (worksheetTableWire) write the number unless asked to leave masked out", () => {
    expect(worksheetTableWire(masked(), [0, 1, 2, 3])[1].cells).toEqual([10, 20, 30, 40]);
    expect(worksheetTableWire(masked(), [0, 1, 2, 3], false, false, true)[1].cells).toEqual([10, 20, null, null]);
  });
});

describe("the project and the copies keep the mask on its cell", () => {
  it(".dwk: saved and read back masked, the number in the sidecar", () => {
    const doc = JSON.parse(serializeWorkspace({ datasets: [masked()] })).datasets[0];
    const back = parseWorkspaceDataset(doc, 0);
    expect(maskedValue(back.data, 2, 0)).toBe(30);
    expect(maskedValue(back.data, 3, 0)).toBe(40);
    expect(back.data.values[2][0]).toBeNaN();
  });

  it("Duplicate: the copy is masked on the same cells, independently", () => {
    duplicateDatasetRun("d", useApp.setState, useApp.getState);
    const [orig, copy] = useApp.getState().datasets;
    expect(maskedValue(copy.data, 2, 0)).toBe(30);
    const cleared = withMask(copy.data, [{ row: 2, col: 0 }], false, 2).data;
    expect(maskedValue(orig.data, 2, 0)).toBe(30); // the original keeps its mask
    expect(maskedValue(cleared, 2, 0)).toBeUndefined();
  });

  it("Extract: the extracted rows keep their masks, renumbered", () => {
    const plan = planExtract(masked().data, [1, 3])!;
    expect(plan.data.values.map((r) => r[0]).map((v) => (Number.isNaN(v) ? "nan" : v))).toEqual([20, "nan"]);
    expect(maskedValue(plan.data, 1, 0)).toBe(40);
    expect(maskedValue(plan.data, 0, 0)).toBeUndefined();
  });

  it("Split: each group's sheet keeps the masks of its own rows", () => {
    const ds = masked();
    const { groups } = splitColumn(ds, 1);
    const kids = groups.map((g) => sliceDataStruct(ds.data, g.rowIndexes));
    // group G = 0 holds rows 0 and 2 (row 2 masked), G = 1 holds rows 1 and 3 (row 3 masked)
    const byValue = (v: number) => kids[groups.findIndex((g) => g.value === v)];
    expect(maskedValue(byValue(0), 1, 0)).toBe(30);
    expect(maskedValue(byValue(1), 1, 0)).toBe(40);
    expect(maskedCount(byValue(0)) + maskedCount(byValue(1))).toBe(2);
  });
});
