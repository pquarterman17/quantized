import { describe, expect, it } from "vitest";

import { withParamCell } from "../../../lib/userParams";
import type { Dataset } from "../../../lib/types";
import { worksheetLabelRowsWire } from "./worksheetLabelRowsWire";
import { worksheetTableWire } from "./worksheetTable";

const ds = (extra: Partial<Dataset> = {}): Dataset => {
  const meta: Record<string, unknown> = {};
  return {
    id: "s", name: "S",
    data: { time: [0, 1], values: [[1, 2], [3, 4]], labels: ["A", "B"], units: ["K", "T"], metadata: { label_rows: withParamCell(meta, "Temp", 1, "300 K", 2) } },
    columnProps: { 0: { comment: "c0" } },
    ...extra,
  };
};

describe("the label rows of an export", () => {
  it("a sheet that shows the default rows has none: its export is the usual one", () => {
    expect(worksheetLabelRowsWire(ds(), false)).toBeNull();
  });

  it("lists the shown parameter rows in order, one cell per exported column (the X column and text columns blank)", () => {
    const w = worksheetLabelRowsWire(ds({ labelRows: ["longName", "param:Temp", "spark", "comments"] }), false)!; // the sparkline is a picture: never written
    expect(w.rows).toEqual([{ name: "Temp", cells: ["", "", "300 K"] }]);
    expect(w.units).toBe(false);
    expect(w.comments).toBe(true);
    expect(worksheetTableWire(ds(), [0, 1], false, true, false)).toHaveLength(3); // X, A, B: the same three columns
  });
});
