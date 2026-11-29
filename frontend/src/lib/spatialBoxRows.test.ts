import { describe, expect, it } from "vitest";

import type { PlotPayload } from "./plotdata";
import { spatialBoxRows, SPATIAL_UNTRACEABLE } from "./spatialBoxRows";
import type { Dataset } from "./types";

const sheet = (excluded?: number[]): Dataset => ({
  id: "d", name: "d", excludedRows: excluded,
  data: { time: [0, 1, 2, 3, 4], values: [[10], [20], [30], [40], [50]], labels: ["y"], units: [""], metadata: {} },
});
const payload = (ys: (number | null)[], extra: Partial<PlotPayload> = {}): PlotPayload =>
  ({ data: [[0, 1, 2, 3, 4], ys], series: [{ label: "y" }], xLabel: "x", xUnit: "", ...extra }) as unknown as PlotPayload;

describe("spatialBoxRows", () => {
  it("names the sheet rows of the points in a box, offset by the window's first row, skipping an excluded row", () => {
    const view = sheet([2]);
    const p = payload([10, 20, null, 40, 50]);
    expect(spatialBoxRows(p, view, 100, [0], null, { x0: 0.5, x1: 3.5, y: [15, 45] })).toEqual([101, 103]);
    expect(spatialBoxRows(p, view, 100, [0], null, { x0: 0.5, x1: 3.5 })).toEqual([101, 103]); // a band never takes the excluded row
  });

  it("traces a decimated panel through its rowIds", () => {
    const p = { ...payload([10, 30, 50]), data: [[0, 2, 4], [10, 30, 50]], rowIds: [0, 2, 4], decimated: true } as unknown as PlotPayload;
    expect(spatialBoxRows(p, sheet(), 0, [0], null, { x0: 1, x1: 5, y: [0, 100] })).toEqual([2, 4]);
  });

  it("refuses a panel whose values are not the sheet's (never guesses by position)", () => {
    expect(spatialBoxRows(payload([10, 20, 31, 40, 50]), sheet(), 0, [0], null, { x0: 0, x1: 4, y: [0, 99] })).toBe(SPATIAL_UNTRACEABLE);
    expect(spatialBoxRows(payload([10, 20, 30, 40]), sheet(), 0, [0], null, { x0: 0, x1: 4, y: [0, 99] })).toBe(SPATIAL_UNTRACEABLE);
    expect(spatialBoxRows(payload([10, 20, 30, 40, 50], { rowIds: [0, 1] }), sheet(), 0, [0], null, { x0: 0, x1: 4 })).toBe(SPATIAL_UNTRACEABLE);
  });

  it("a box reads a y2 overlay series against its own y2 edges, and a pick with no y2 edges never takes it", () => {
    const view: Dataset = { id: "d", name: "d", data: { time: [0, 1, 2, 3], values: [[1, 100], [2, 200], [3, 300], [4, 400]], labels: ["a", "b"], units: ["", ""], metadata: {} } };
    const p = { data: [[0, 1, 2, 3], [1, 2, 3, 4], [100, 200, 300, 400]], series: [{ label: "a" }, { label: "b", axis: 1 }], xLabel: "x", xUnit: "" } as unknown as PlotPayload;
    expect(spatialBoxRows(p, view, 0, [0, 1], null, { x0: -1, x1: 4, y: [0.5, 1.5], y2: [250, 350] })).toEqual([0, 2]); // a on y, b on y2
    expect(spatialBoxRows(p, view, 0, [0, 1], null, { x0: -1, x1: 4, y2: [150, 250] })).toEqual([1]); // a y2-only box
    expect(spatialBoxRows(p, view, 0, [0, 1], null, { x0: -1, x1: 4, y: [150, 250] })).toEqual([]); // b is on y2: 150..250 on y reaches nothing
  });
});
