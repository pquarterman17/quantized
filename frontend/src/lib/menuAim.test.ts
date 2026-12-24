import { describe, expect, it } from "vitest";

import { aimingAt, inTriangle } from "./menuAim";

const right = { left: 200, right: 400, top: 100, bottom: 400 };
const left = { left: 0, right: 200, top: 100, bottom: 400 };

describe("aimingAt", () => {
  it("is true on a diagonal move toward the flyout's near edge, down or up", () => {
    expect(aimingAt({ x: 100, y: 120 }, { x: 130, y: 160 }, right)).toBe(true);
    expect(aimingAt({ x: 100, y: 390 }, { x: 130, y: 340 }, right)).toBe(true);
  });
  it("works for a flyout on the left", () => {
    expect(aimingAt({ x: 300, y: 120 }, { x: 270, y: 160 }, left)).toBe(true);
    expect(aimingAt({ x: 300, y: 120 }, { x: 330, y: 160 }, left)).toBe(false);
  });
  it("is false straight down, straight up, away, or too steep", () => {
    expect(aimingAt({ x: 100, y: 120 }, { x: 100, y: 144 }, right)).toBe(false);
    expect(aimingAt({ x: 100, y: 390 }, { x: 100, y: 366 }, right)).toBe(false);
    expect(aimingAt({ x: 100, y: 120 }, { x: 80, y: 130 }, right)).toBe(false);
    expect(aimingAt({ x: 100, y: 390 }, { x: 101, y: 440 }, right)).toBe(false);
  });
  it("is false with no earlier point, no movement, or already past the edge", () => {
    expect(aimingAt(null, { x: 130, y: 160 }, right)).toBe(false);
    expect(aimingAt({ x: 130, y: 160 }, { x: 130, y: 160 }, right)).toBe(false);
    expect(aimingAt({ x: 210, y: 160 }, { x: 220, y: 170 }, right)).toBe(false);
  });
});

describe("inTriangle", () => {
  it("counts edges as inside, either winding", () => {
    const [a, b, c] = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 10 }];
    expect(inTriangle({ x: 5, y: 0 }, a, b, c)).toBe(true);
    expect(inTriangle({ x: 2, y: 2 }, a, c, b)).toBe(true);
    expect(inTriangle({ x: 8, y: 8 }, a, b, c)).toBe(false);
  });
});
