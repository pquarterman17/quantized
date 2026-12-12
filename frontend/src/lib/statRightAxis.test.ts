// The right-hand Y picks of a box / violin plot (F-967): cleaning, the column -> group map, the affine map and the ticks.
import { describe, expect, it } from "vitest";

import { cleanDist2Extra, mergeDist2Extra } from "./statDist2Extra";
import { cleanRightAxis, mapSpan, rightGroupIdx, rightTicks } from "./statRightAxis";
import { niceTicks } from "./niceTicks";

describe("cleanRightAxis", () => {
  it("keeps well formed picks and drops the rest to their defaults", () => {
    expect(cleanRightAxis({ rightCols: [4, 2, 2], rightRange: [-0.1, 0.9], rightStep: 0.1, rightTitle: "SiV" })).toEqual({ rightCols: [2, 4], rightRange: [-0.1, 0.9], rightStep: 0.1, rightTitle: "SiV" });
    expect(cleanRightAxis({ rightCols: [], rightRange: [1, 1], rightStep: 0.1, rightTitle: "  " })).toEqual({});
    expect(cleanRightAxis({ rightCols: [-1, 2] })).toEqual({});
    expect(cleanRightAxis({ rightCols: [1.5] })).toEqual({});
    expect(cleanRightAxis({ rightRange: [0, Infinity] })).toEqual({});
    expect(cleanRightAxis({ rightRange: [0, 1], rightStep: 0 })).toEqual({ rightRange: [0, 1] });
    expect(cleanRightAxis({ rightRange: [0, 1], rightStep: 1e-9 })).toEqual({ rightRange: [0, 1] }); // a step that makes a million ticks
    expect(cleanRightAxis({ rightStep: 0.1 })).toEqual({}); // a step needs the range it ticks
  });
  it("rides in dist2Extra, absent by default, and merges and clears by key", () => {
    expect(cleanDist2Extra({})).toEqual({});
    const one = mergeDist2Extra({}, { rightCols: [3], rightTitle: "R" });
    expect(one).toEqual({ rightCols: [3], rightTitle: "R" });
    expect(mergeDist2Extra(one, { rightTitle: undefined })).toEqual({ rightCols: [3] });
    expect(mergeDist2Extra(one, { rightCols: undefined, rightTitle: undefined })).toBeUndefined();
    expect(cleanDist2Extra({ rightCols: "x", rightRange: "y" })).toEqual({}); // a malformed save is dropped, never drawn
  });
});

describe("rightGroupIdx", () => {
  const g = (...n: number[]) => ({ values: n });
  it("maps plotted columns to the draw's finite groups", () => {
    expect(rightGroupIdx([g(1), g(2), g(3)], [5, 6, 7], [6, 7])).toEqual([1, 2]);
    expect(rightGroupIdx([g(1), g(), g(3)], [5, 6, 7], [7])).toEqual([1]); // an empty group is not in the draw
    expect(rightGroupIdx([g(1), g(2)], [5, 6], undefined)).toEqual([]);
    expect(rightGroupIdx([g(1), g(2)], [5, 6, 7], [5])).toEqual([]); // not one group per column: no assignment
  });
});

describe("mapSpan and rightTicks", () => {
  it("maps the right span's ends onto the left span's", () => {
    expect(mapSpan(0.2, [0.2, 0.7], [0, 0.06])).toBeCloseTo(0);
    expect(mapSpan(0.7, [0.2, 0.7], [0, 0.06])).toBeCloseTo(0.06);
    expect(mapSpan(0.45, [0.2, 0.7], [0, 0.06])).toBeCloseTo(0.03);
  });
  it("ticks a step apart from the first end, else the painter's own", () => {
    expect(rightTicks([-0.1, 0.9], 0.1, niceTicks)).toHaveLength(11);
    expect(rightTicks([-0.1, 0.9], 0.1, niceTicks)[0]).toBe(-0.1);
    expect(rightTicks([-0.1, 0.9], 0.1, niceTicks)[10]).toBe(0.9);
    expect(rightTicks([0, 1], undefined, niceTicks)).toEqual(niceTicks(0, 1));
  });
});
