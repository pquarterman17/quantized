// An encoded facet panel names its rows through `rowIds`, each point verified against the sheet (lib/encodedPanelRows.ts).
import { describe, expect, it } from "vitest";

import { encodedPanelSheetRows } from "./encodedPanelRows";
import type { FacetPanel } from "./facet";
import { panelBoxRows, PANEL_SPLIT_UNTRACEABLE } from "./panelBoxRows";
import type { Dataset } from "./types";

// time 0..5, channel 0 = y, channel 1 = parity. Panel = rows 1, 2, 4 (dataset rows); two cells: even rows, odd rows.
const view: Dataset = {
  id: "d", name: "d.csv",
  data: { time: [0, 1, 2, 3, 4, 5], values: [[10, 0], [11, 1], [12, 0], [13, 1], [14, 0], [15, 1]], labels: ["y", "p"], units: ["", ""], metadata: {} },
};
const panel = (over: Partial<FacetPanel> = {}): FacetPanel => ({
  label: "a",
  channels: [0, 0],
  rowIds: [1, 2, 4],
  payload: {
    data: [[1, 2, 4], [11, undefined, undefined], [undefined, 12, 14]] as never,
    series: [{ label: "odd" }, { label: "even" }],
    xLabel: "t", xUnit: "",
  } as never,
  ...over,
});

describe("encodedPanelSheetRows", () => {
  it("names the sheet row of every point, offset by the row window", () => {
    expect(encodedPanelSheetRows(panel(), view, null, 0)).toEqual([1, 2, 4]);
    expect(encodedPanelSheetRows(panel(), view, null, 100)).toEqual([101, 102, 104]);
  });

  it("refuses a point whose X is not its row's, or whose value is not its channel's", () => {
    expect(encodedPanelSheetRows(panel({ rowIds: [1, 2, 5] }), view, null, 0)).toBeNull();
    const bad = panel();
    (bad.payload.data[2] as unknown as number[])[1] = 99;
    expect(encodedPanelSheetRows(bad, view, null, 0)).toBeNull();
  });

  it("a greyed panel's muted companions are never selectable, and a companion on a kept row is refused", () => {
    const greyView: Dataset = { ...view, excludedRows: [2] };
    const grey = (comp: (number | undefined)[]) => panel({ payload: { data: [[1, 2, 4], [11, undefined, 14], comp], series: [{ label: "odd" }, { label: "(excluded)", muted: true, kind: "points" }], xLabel: "t", xUnit: "" } as never, channels: [0] });
    expect(encodedPanelSheetRows(grey([undefined, 12, undefined]), greyView, null, 0)).toEqual([1, 2, 4]);
    // the box takes row 4 (14) but never the excluded row 2, drawn only by its companion
    expect(panelBoxRows(grey([undefined, 12, undefined]), greyView, null, 0, { x0: 0, x1: 9, y: [11.5, 14.5] })).toEqual([4]);
    expect(panelBoxRows(grey([undefined, 12, undefined]), greyView, null, 0, { x0: 0, x1: 9 })).toEqual([1, 4]); // an x band too
    expect(encodedPanelSheetRows(grey([11, 12, undefined]), greyView, null, 0)).toBeNull(); // a companion draws only dropped rows
    expect(encodedPanelSheetRows(grey([undefined, 12, undefined]), { ...view }, null, 0)).toBeNull(); // not dropped here: stale
  });

  it("refuses a row out of range, a length mismatch, and a panel with companion series", () => {
    expect(encodedPanelSheetRows(panel({ rowIds: [1, 2, 60] }), view, null, 0)).toBeNull();
    expect(encodedPanelSheetRows(panel({ rowIds: [1, 2] }), view, null, 0)).toBeNull();
    expect(encodedPanelSheetRows(panel({ channels: [0] }), view, null, 0)).toBeNull();
  });
});

describe("panelBoxRows on an encoded panel", () => {
  it("selects the rows of any series inside the box, and says why it refused", () => {
    // y in [11.5, 14.5] and x in [1.5, 4.5]: rows 2 (12) and 4 (14), not row 1 (11).
    expect(panelBoxRows(panel(), view, null, 0, { x0: 1.5, x1: 4.5, y: [11.5, 14.5] })).toEqual([2, 4]);
    expect(panelBoxRows(panel(), view, null, 0, { x0: 0, x1: 9 })).toEqual([1, 2, 4]); // an x band
    expect(panelBoxRows(panel({ rowIds: [1, 2, 5] }), view, null, 0, { x0: 0, x1: 9 })).toBe(PANEL_SPLIT_UNTRACEABLE);
  });
});
