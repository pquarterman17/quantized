// A polynomial's smooth curve is evaluated from its coefficients, which cancels badly over a large
// x offset: it is drawn only when it passes through the fitted rows.
import { describe, expect, it } from "vitest";

import type { FitOverlay } from "../../../lib/types";
import { followsRows } from "./useRobustFit";

const overlay = (denseY: number[]): FitOverlay => ({
  datasetId: "d", binding: { yKey: 0, xKey: null }, y: [1, 2, 3],
  dense: { x: [0, 0.5, 1, 2], y: denseY, rowX: [0, 1, 2], rowY: [1, 2, 3] },
});

describe("followsRows", () => {
  it("accepts a curve through the rows, to rounding", () => {
    expect(followsRows(overlay([1, 1.5, 2 + 1e-12, 3]))).toBe(true);
    expect(followsRows({ ...overlay([]), dense: undefined })).toBe(true);
  });
  it("rejects one that misses them", () => {
    expect(followsRows(overlay([1, 1.5, 2.01, 3]))).toBe(false);
  });
});
