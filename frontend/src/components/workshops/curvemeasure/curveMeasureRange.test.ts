// Curve B is bounded by curve A's range only where the range means the same thing for it.

import { describe, expect, it } from "vitest";

import { secondCurveSubset } from "./curveMeasureRange";

const xRange = { rowIds: null, rowRange: null, range: { lo: 1, hi: 5, source: "typed" as const } };
const rows = { rowIds: null, rowRange: { from: 2, to: 9 }, range: null };

describe("secondCurveSubset", () => {
  it("an X range bounds B on the same worksheet and X column", () => {
    expect(secondCurveSubset(xRange, true, true)).toBe(xRange);
  });
  it("an X range is refused for another X column or worksheet, never applied to the wrong values", () => {
    expect(() => secondCurveSubset(xRange, true, false)).toThrow(/curve B reads another X column or worksheet/);
    expect(() => secondCurveSubset(xRange, false, true)).toThrow(/curve B reads another X column or worksheet/);
  });
  it("rows bound B on the same worksheet only", () => {
    expect(secondCurveSubset(rows, true, false)).toBe(rows);
    expect(secondCurveSubset(rows, false, true)).toBeNull();
    expect(secondCurveSubset(null, false, false)).toBeNull();
  });
});
