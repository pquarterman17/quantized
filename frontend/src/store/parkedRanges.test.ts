// A range tool that is open but not focused keeps its own selection in `parked`. Every row operation and every
// named-range change reaches that slot the same way it reaches the owner's (bug hunt 26, B1 and B2): each analysis
// keeps its own range, and none of them may keep reading the old rows after the sheet or the named range moved.
import { beforeEach, describe, expect, it } from "vitest";

import type { Dataset } from "../lib/types";
import { seedAnalysisSelection, toolSelectionOf, useAnalysisSelection } from "./analysisSelection";
import { analysisInputFromNamedRange } from "./namedRangeUse";
import { defineNamedRange, namedRangeDependants, retargetNamedRange } from "./namedRanges";
import { resetRangeLinkSyncForTests, syncRangeLinks } from "./rangeLinkSync";
import { rowRangeOrderNote, shiftRowRangesForDelete, shiftRowRangesForInsert } from "./rowRangeShift";
import { useApp } from "./useApp";

const SHEET: Dataset = {
  id: "d", name: "run.csv",
  data: { time: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], values: Array.from({ length: 12 }, (_, i) => [i * 2]), labels: ["v"], units: [""], metadata: {} },
};
const rowsOf = (tool: string) => {
  const { from, to } = toolSelectionOf(useAnalysisSelection.getState(), tool)!.items[0].rowRange!;
  return { from, to };
};
/** peaks holds `rows`, then curvefit takes the shared slot, which parks peaks. */
function parkPeaksOn(rows: { from: number; to: number } | "named", id = ""): void {
  seedAnalysisSelection("peaks", "tool-default");
  if (rows === "named") expect(analysisInputFromNamedRange(id, "peaks")).toEqual({ ok: true });
  else useAnalysisSelection.getState().updateItem("d", { rowRange: rows }, "peaks");
  seedAnalysisSelection("curvefit", "tool-default");
  expect(useAnalysisSelection.getState().toolId).toBe("curvefit");
  expect(Object.keys(useAnalysisSelection.getState().parked)).toContain("peaks");
}

beforeEach(() => {
  resetRangeLinkSyncForTests();
  useAnalysisSelection.setState({ toolId: null, selection: null, offeredRanges: {}, parked: {} });
  useApp.setState({ datasets: [SHEET], workbooks: [], activeId: "d", selectedIds: ["d"], xKey: null, yKeys: [0], namedRanges: [], analysisResults: [], history: [], future: [], status: "", staleDatasets: [], rowRange: undefined, plotWindows: [] });
});

describe("a row insert or delete reaches a parked tool's row range", () => {
  it("an insert shifts the parked range, as it does the owner's", () => {
    parkPeaksOn({ from: 4, to: 6 });
    useAnalysisSelection.getState().updateItem("d", { rowRange: { from: 4, to: 6 } }); // curvefit owns the same rows
    shiftRowRangesForInsert("d", 0, 2);
    expect(rowsOf("peaks")).toEqual({ from: 6, to: 8 });
    expect(rowsOf("curvefit")).toEqual({ from: 6, to: 8 });
  });

  it("a delete shifts the parked range", () => {
    parkPeaksOn({ from: 4, to: 6 });
    shiftRowRangesForDelete("d", new Set([0, 1]));
    expect(rowsOf("peaks")).toEqual({ from: 2, to: 4 });
  });

  it("a delete of the parked range's own rows flags it (never widens it)", () => {
    parkPeaksOn({ from: 4, to: 5 });
    shiftRowRangesForDelete("d", new Set([4, 5]));
    expect(rowsOf("peaks").to).toBeLessThan(rowsOf("peaks").from);
  });

  it("another worksheet's range is left alone", () => {
    parkPeaksOn({ from: 4, to: 6 });
    shiftRowRangesForInsert("other", 0, 2);
    expect(rowsOf("peaks")).toEqual({ from: 4, to: 6 });
  });

  it("the sort / move note counts a parked range", () => {
    parkPeaksOn({ from: 4, to: 6 });
    expect(rowRangeOrderNote("d")).toBe("; 1 row range is by position and now covers different rows");
  });
});

describe("a named-range link follows its name in a parked tool", () => {
  let id = "";
  beforeEach(() => {
    const made = defineNamedRange({ name: "Base", scope: "sheet", datasetId: "d", cols: [0], rows: { from: 2, to: 4 } });
    id = made.ok ? made.id : "";
    expect(id).not.toBe("");
  });

  it("a retarget re-syncs the parked link", () => {
    parkPeaksOn("named", id);
    expect(rowsOf("peaks")).toMatchObject({ from: 2, to: 4 });
    expect(retargetNamedRange(id, { datasetId: "d", cols: [0], rows: { from: 6, to: 8 } })).toMatchObject({ ok: true });
    syncRangeLinks();
    expect(rowsOf("peaks")).toMatchObject({ from: 6, to: 8 });
  });

  it("the store subscriber re-syncs it without a manual call, and a row insert moves the name and the link together", () => {
    parkPeaksOn("named", id);
    shiftRowRangesForInsert("d", 0, 2);
    expect(rowsOf("peaks")).toMatchObject({ from: 4, to: 6 });
  });

  it("the delete dialog lists the parked analysis input", () => {
    parkPeaksOn("named", id);
    const impact = namedRangeDependants(id);
    expect(impact.map((d) => d.kind)).toContain("analysis input");
  });
});
