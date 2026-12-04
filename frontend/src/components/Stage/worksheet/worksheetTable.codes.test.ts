// Where a masked cell's number is written back (Copy, worksheet export, file exports), a cell missing by a
// missing-value code stays missing; a cell the user masked still writes its number (W22 beside W25).

import { describe, expect, it } from "vitest";

import { withMask } from "../../../lib/cellMask";
import { cellTextAt, withCellTexts } from "../../../lib/cellText";
import { unmaskedForExport } from "../../../lib/liveErrorRoles";
import { applyCodes } from "../../../lib/missingCodes";
import type { Dataset } from "../../../lib/types";
import { maskOps } from "./cellMaskOps";
import { worksheetTableWire, worksheetTsvTable } from "./worksheetTable";

function sheet(): Dataset {
  let data = { time: [1, 2, 3, 4], values: [[10], [-9999], [30], [40]], labels: ["T"], units: ["K"], metadata: {} };
  data = applyCodes(data, 0, [-9999]);
  data = withMask(data, [{ row: 3, col: 0 }], true, 1).data; // the user's own mask on 40
  data = withCellTexts({ ...data, values: [...data.values.slice(0, 2), [Number.NaN], data.values[3]] }, [{ row: 2, col: 0, text: "n/a" }]);
  return { id: "d", name: "d", data, columnProps: { 0: { missing: [-9999], type: "mixed" } } };
}

describe("missing-value codes at the places that write masked numbers back", () => {
  it("Copy and Export write blank for the code cell, the number for a user mask, the text for a text cell", () => {
    const ds = sheet();
    const col = worksheetTableWire(ds, [0, 1, 2, 3]).find((c) => c.name === "T")!;
    expect(col.kind).toBe("text"); // a Text and numbers column is written as text cells
    expect(col.cells).toEqual([10, null, "n/a", 40]);
    expect(worksheetTsvTable(ds, [0, 1, 2, 3]).data.map((r) => r[1])).toEqual(["10", "", "n/a", "40"]);
  });

  it("a file export restores the user's mask but not the code", () => {
    const ds = sheet();
    const out = unmaskedForExport(ds.data, ds.columnProps);
    expect(out.values.map((r) => (Number.isNaN(r[0]) ? null : r[0]))).toEqual([10, null, null, 40]);
    expect(cellTextAt(ds.data, 2, 0)).toBe("n/a");
  });

  it("the mask commands count only the user's masks", () => {
    const ds = sheet();
    expect(maskOps(ds, [0, 1, 2, 3], [0]).sheetMasked).toBe(1);
    expect(maskOps(ds, [1], [0]).blockMask()).toEqual({ maskable: 0, masked: 0 });
  });
});
