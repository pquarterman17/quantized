import { describe, expect, it } from "vitest";

import { fitLabelPlace, fitTableAt } from "./fitLabelPlace";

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

describe("fitTableAt", () => {
  const decay = xs.map((x) => Math.exp(-4 * x));
  it("goes to the emptiest corner and stays inside the plot area", () => {
    const at = fitTableAt(xs, decay, [0.32, 0.22], [])!;
    expect(at[0]).toBeGreaterThan(0.5); // top right: clear of the decay
    expect(at[1]).toBeLessThan(0.3);
    expect(at[0] + at[2]).toBeLessThanOrEqual(1);
    expect(at[1] + at[3]).toBeLessThanOrEqual(1);
  });
  it("keeps clear of the corner the fit label took", () => {
    const at = fitTableAt(xs, decay, [0.32, 0.22], ["tr"])!;
    expect(at[0] < 0.5 || at[1] > 0.4).toBe(true); // not the top right
  });
});

describe("fitTableAt hides no data", () => {
  it("finds a spot clear of every point when the plot has one", () => {
    const decay = xs.map((x) => Math.exp(-4 * x));
    const at = fitTableAt(xs, decay, [0.3, 0.38], ["tr"])!;
    const [l, t, w, h] = at;
    const pts = xs.map((x, i) => [0.05 + 0.9 * x, 0.05 + 0.9 * (1 - (decay[i]! - Math.min(...decay)) / (1 - Math.min(...decay)))] as const);
    expect(pts.some(([u, v]) => u > l && u < l + w && v > t && v < t + h)).toBe(false);
  });
});
