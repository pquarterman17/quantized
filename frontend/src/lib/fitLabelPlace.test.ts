import { describe, expect, it } from "vitest";

import { fitLabelPlace } from "./fitLabelPlace";

const xs = Array.from({ length: 50 }, (_, i) => i / 49);

describe("fitLabelPlace", () => {
  it("a decay puts its label top right, away from the curve", () => {
    const p = fitLabelPlace(xs, xs.map((x) => Math.exp(-4 * x)), "y = A\nA = 1");
    expect(p?.corner).toBe("tr");
    expect(p!.x).toBeLessThan(1);
    expect(p!.y).toBeLessThan(1);
  });
  it("a straight rise puts its label top left", () => {
    expect(fitLabelPlace(xs, xs.map((x) => x), "y = A (1 - exp(-x/t))\nA = 1.0 ± 0.1;  t = 0.2 ± 0.1\nR² = 0.99")?.corner).toBe(true);
  });
  it("lies inside the data box", () => {
    const p = fitLabelPlace([2, 4, 6], [10, 30, 20], "a")!;
    expect(p.x).toBeGreaterThanOrEqual(2);
    expect(p.x).toBeLessThanOrEqual(6);
    expect(p.y).toBeGreaterThanOrEqual(10);
    expect(p.y).toBeLessThanOrEqual(30);
  });
  it("gives up on data with no extent", () => {
    expect(fitLabelPlace([1, 1], [2, 2], "a")).toBeNull();
    expect(fitLabelPlace([], [], "a")).toBeNull();
    expect(fitLabelPlace([NaN], [1], "a")).toBeNull();
  });
});
