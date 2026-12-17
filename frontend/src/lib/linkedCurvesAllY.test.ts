// "Add all its Y columns": an undesignated sheet gives every channel it plots, not only the first.

import { describe, expect, it } from "vitest";

import { allYCurves } from "./linkedCurvesAllY";
import type { Dataset } from "./types";

const sheet = (labels: string[], cols: number[][], over: Partial<Dataset> = {}): Dataset => ({
  id: "s",
  name: "s.csv",
  data: { time: [0, 1, 2], values: [0, 1, 2].map((r) => cols.map((c) => c[r])), labels, units: labels.map(() => ""), metadata: {} },
  ...over,
});
const first = () => 0;

describe("allYCurves", () => {
  it("takes every plotted channel of a sheet with no designation, named sheet: column", () => {
    const out = allYCurves(sheet(["y1", "y2"], [[1, 2, 3], [4, 5, 6]]), first);
    expect(out.map((c) => [c.yKey, c.label, c.xKey])).toEqual([[0, "s.csv: y1", null], [1, "s.csv: y2", null]]);
  });

  it("leaves out a channel too sparse to co-plot, as the plot itself does", () => {
    const many = Array.from({ length: 30 }, (_, i) => i);
    const wide = sheet(["a", "b"], [many, many.map((i) => (i === 3 ? 1 : NaN))]);
    wide.data = { ...wide.data, time: many, values: many.map((i) => [many[i], i === 3 ? 1 : NaN]) };
    expect(allYCurves(wide, first).map((c) => c.yKey)).toEqual([0]);
  });

  it("keeps a single-channel sheet as one curve named by the sheet", () => {
    const out = allYCurves(sheet(["y"], [[1, 2, 3]]), first);
    expect(out.map((c) => c.label)).toEqual(["s.csv"]);
  });

  it("gives a designated sheet exactly its designated Y columns", () => {
    const s = sheet(["t", "r1", "r2"], [[0, 1, 2], [1, 2, 3], [4, 5, 6]], { columnDesignations: ["X", "Y", "Y"] });
    expect(allYCurves(s, first).map((c) => [c.xKey, c.yKey])).toEqual([[0, 1], [0, 2]]);
  });
});
