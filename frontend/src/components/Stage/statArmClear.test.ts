import { describe, expect, it } from "vitest";

import { ARM_GAP_SHARE, clearArmEnd, clearBracketArms } from "./statArmClear";

const gap = 0.12; // a value axis 10 tall

describe("an arm of an Origin significance bracket stops clear of the cap it points at", () => {
  it("shortens an arm that touches the cap of the box under its bar", () => {
    expect(clearArmEnd(10, 10.8, 10, 2, gap)).toBeCloseTo(10.12, 12);
    expect(clearArmEnd(10.05, 10.8, 10, 2, gap)).toBeCloseTo(10.12, 12);
  });
  it("keeps an arm that already clears it, and one nowhere near", () => {
    expect(clearArmEnd(10.2, 10.8, 10, 2, gap)).toBe(10.2);
    expect(clearArmEnd(9.2, 10.8, 9, 2, gap)).toBe(9.2);
    expect(clearArmEnd(5, 10.8, 10, 2, gap)).toBe(5);
  });
  it("does the same under a box for a bracket below it", () => {
    expect(clearArmEnd(0, -0.45, 9, 0, gap)).toBeCloseTo(-0.12, 12);
    expect(clearArmEnd(-0.5, -0.45, 9, 0, gap)).toBe(-0.5);
  });
  it("never moves an arm past its own bar", () => {
    expect(clearArmEnd(10, 10.05, 10, 2, gap)).toBe(10);
  });
});

describe("a bracket's arms against the boxes drawn", () => {
  const boxes = [{ whislo: 0, whishi: 10 }, { whislo: 0, whishi: 9, fliers: [9.5] }];
  const b = { x1: 1, y1: 10, x2: 2, y2: 9.4, bar: 11 };
  it("clears each arm of the box at its x, outliers included", () => {
    const [c] = clearBracketArms([b], boxes, [0, 12]);
    const g = 12 * ARM_GAP_SHARE;
    expect(c!.y1).toBeCloseTo(10 + g, 12);
    expect(c!.y2).toBeCloseTo(9.5 + g, 12);
    expect(c).toMatchObject({ x1: 1, x2: 2, bar: 11 });
  });
  it("leaves an arm that is not on a box, and every bracket when no axis is known", () => {
    expect(clearBracketArms([{ ...b, x1: 1.5 }], boxes, [0, 12])[0]!.y1).toBe(10);
    expect(clearBracketArms([b], boxes, null)).toEqual([b]);
    expect(clearBracketArms([b], [], [0, 12])).toEqual([b]);
  });
});
