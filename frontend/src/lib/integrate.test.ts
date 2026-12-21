import { describe, expect, it } from "vitest";

import { trapz } from "./integrate";

describe("trapz", () => {
  it("integrates a constant exactly (area = height × width)", () => {
    const x = [0, 1, 2, 3, 4];
    const y = [2, 2, 2, 2, 2];
    expect(trapz(x, y, 0, 4)).toBeCloseTo(8, 12);
  });

  it("integrates a line y=x over [0,4] = 8", () => {
    const x = [0, 1, 2, 3, 4];
    const y = [0, 1, 2, 3, 4];
    expect(trapz(x, y, 0, 4)).toBeCloseTo(8, 12);
  });

  it("interpolates the end segments at fractional boundaries", () => {
    // y = x over [0.5, 2.5] → ∫ = (2.5² − 0.5²)/2 = 3
    const x = [0, 1, 2, 3];
    const y = [0, 1, 2, 3];
    expect(trapz(x, y, 0.5, 2.5)).toBeCloseTo(3, 12);
  });

  it("normalises reversed bounds", () => {
    const x = [0, 1, 2];
    const y = [1, 1, 1];
    expect(trapz(x, y, 2, 0)).toBeCloseTo(2, 12);
  });

  it("is signed (negative y subtracts)", () => {
    const x = [0, 1, 2];
    const y = [-3, -3, -3];
    expect(trapz(x, y, 0, 2)).toBeCloseTo(-6, 12);
  });

  it("skips segments with null/non-finite endpoints", () => {
    const x = [0, 1, 2, 3];
    const y = [1, null, 1, 1];
    // segments [0,1] and [1,2] drop (null at i=1); only [2,3] counts = 1
    expect(trapz(x, y, 0, 3)).toBeCloseTo(1, 12);
  });

  it("returns 0 when the range misses the data", () => {
    expect(trapz([0, 1, 2], [5, 5, 5], 10, 20)).toBe(0);
  });

  it("an excluded or filtered-out row (undefined) is bridged like the drawn line, as the ROI gadget reads it", () => {
    // y = x on 0..10 with row 5 excluded: the line is drawn across it, so the area stays 50 (it was 40 when the two
    // segments next to the excluded row were dropped, while the ROI Integrate gadget, which drops the row, gave 50).
    const x = Array.from({ length: 11 }, (_, i) => i);
    const y: (number | undefined)[] = x.map((v) => v);
    y[5] = undefined;
    expect(trapz(x, y, 0, 10)).toBeCloseTo(50, 12);
    const gap: (number | null)[] = x.map((v) => v);
    gap[5] = null; // a null is a real gap: the two segments beside it still drop
    expect(trapz(x, gap, 0, 10)).toBeCloseTo(40, 12);
  });
});
