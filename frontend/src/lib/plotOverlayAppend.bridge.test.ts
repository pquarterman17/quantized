// A fit curve is drawn across the rows the plot leaves out (excluded, or dropped by the Data filter): its column carries
// `undefined` there, the cell uPlot draws a line across (lib/plotMask.ts), while the overlay's own column keeps its null.

import { describe, expect, it } from "vitest";

import { buildColumns, composeDisplayPayload } from "./plotdata";
import type { Dataset, FitOverlay } from "./types";

const DS: Dataset = {
  id: "d1", name: "ds",
  data: { time: [1, 2, 3, 4], values: [[1], [2], [3], [4]], labels: ["A"], units: [""], metadata: {} },
};
const fit = (): FitOverlay => ({
  datasetId: "d1", binding: { yKey: 0, xKey: null } as never, y: [1.1, null, 3.1, null],
  band: [{ label: "upper", y: [1.2, null, 3.2, null] }],
});
const compose = (dropped: number[], overlay: FitOverlay) =>
  composeDisplayPayload(buildColumns(DS.data, null, null, [0]), {
    id: "d1", waterfall: 0, dropped: new Set(dropped), excludedDisplay: "hide", fitOverlay: overlay, baselineOverlay: null, peakOverlay: null, derivOverlay: null, selection: null,
  });
const cols = (p: { data: unknown }) => p.data as unknown as (number | null | undefined)[][];

describe("the fit curve over excluded rows", () => {
  it("is `undefined` (a line goes across) on an excluded row and stays null on a row nothing dropped", () => {
    const overlay = fit();
    const c = cols(compose([1], overlay));
    expect(c[1]).toEqual([1, undefined, 3, 4]); // the data: dropped row undefined, as before
    expect(c[2]).toEqual([1.1, undefined, 3.1, null]); // the fit: row 1 excluded, row 3 simply has no value (a gap)
    expect(c[3]).toEqual([1.2, undefined, 3.2, null]); // and its band edge
    expect(overlay.y).toEqual([1.1, null, 3.1, null]); // the overlay itself (sheets, cursor) is not touched
  });
  it("changes nothing when no row is dropped", () => {
    expect(cols(compose([], fit()))[2]).toEqual([1.1, null, 3.1, null]);
  });
});
