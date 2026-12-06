import { describe, expect, it } from "vitest";

import { rowCap, rowFeet } from "./useTrayRowCap";

describe("rowCap", () => {
  it("is null when every row fits under the cap", () => {
    expect(rowCap([30, 62], 200, 7)).toBeNull();
  });
  it("ends on the foot of the last row that fits whole, plus the tray's own padding and border", () => {
    // rows end at 30, 62, 94, 126; a 100 px cap would cut the fourth: stop after the third (94 + 7)
    expect(rowCap([30, 62, 94, 126], 110, 7)).toBe(101);
    expect(rowCap([30, 30, 62, 62, 94, 126], 110, 7)).toBe(101); // controls on one row share a foot
  });
  it("keeps at least the first row when even that is over the cap", () => {
    expect(rowCap([60, 92], 40, 7)).toBe(67);
  });
  it("is null for an empty tray", () => {
    expect(rowCap([], 100, 7)).toBeNull();
  });
});

describe("rowFeet", () => {
  it("puts boxes of unequal height that overlap on one row, at the lowest foot", () => {
    expect(rowFeet([[6, 30], [8, 34], [40, 64], [41, 62]])).toEqual([34, 64]);
  });
  it("starts a new row for a box below the foot, however the boxes are ordered", () => {
    expect(rowFeet([[40, 64], [6, 30]])).toEqual([30, 64]);
    expect(rowFeet([])).toEqual([]);
  });
});
