// The recorded range survives a save and open: picked rows (the one recorded field) and the rows-moved marker.
import { describe, expect, it } from "vitest";

import { parseFitRange, parseFitSpec } from "./fitSpecParse";
import { recordedRowsMoved, ROWS_MOVED } from "./recordedRangeShift";

describe("parseFitRange keeps picked rows", () => {
  it("reads sorted, unique, non-negative integers", () => {
    expect(parseFitRange({ rows: [2, 9], rowIds: [5, 3, 5, 9] })).toEqual({ rows: [2, 9], rowIds: [3, 5, 9] });
    expect(parseFitRange({ rowIds: [4, 1] })).toEqual({ rowIds: [1, 4] });
  });
  it("drops unreadable picks without inventing a window", () => {
    expect(parseFitRange({ rowIds: [-1, 2] })).toBeUndefined();
    expect(parseFitRange({ x: [1, 2], rowIds: "oops" })).toEqual({ x: [1, 2] });
  });
  it("keeps the moved marker so the replay refuses it", () => {
    const spec = parseFitSpec({ model: "Linear", fitRange: { rows: [...ROWS_MOVED] } });
    expect(recordedRowsMoved(spec?.fitRange)).toBe(true);
  });
});
