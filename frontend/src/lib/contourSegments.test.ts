import { describe, expect, it } from "vitest";

import { computeContours } from "./contour";
import { keepContourPieces } from "./contourSegments";

const N = 9;
const axis = Array.from({ length: N }, (_, i) => i * 0.5);
const grid = (f: (i: number, j: number) => number | null) => Array.from({ length: N }, (_, j) => Array.from({ length: N }, (_, i) => f(i, j)));
const hill = (i: number, j: number) => 10 - Math.hypot(i - 4, j - 4) * 2;

const pieces = (g: (number | null)[][], level: number) => keepContourPieces(computeContours(axis, axis, g, [level])[0].rings, axis, axis, g);
// sample-index coordinates: sample i sits at i
const idx = ([x, y]: [number, number]): [number, number] => [x / 0.5, y / 0.5];
const valid = (g: (number | null)[][], i: number, j: number) => [g[j]?.[i], g[j]?.[i + 1], g[j + 1]?.[i], g[j + 1]?.[i + 1]].every((v) => v != null);
const segs = (ps: [number, number][][]) => ps.flatMap((p) => p.slice(1).map((q, k) => [idx(p[k]), idx(q)] as const));

describe("which pieces of a contour ring are contour", () => {
  it("a closed contour in the middle of the data is kept whole", () => {
    const g = grid(hill);
    const raw = computeContours(axis, axis, g, [5])[0].rings;
    const kept = pieces(g, 5);
    expect(kept.length).toBe(raw.length);
    expect(kept[0].length).toBe(raw[0].length);
  });

  it("a level below the whole grid is a ring along its border: nothing of it is contour", () => {
    expect(pieces(grid(hill), -50)).toEqual([]);
  });

  it("a gap in the middle: no kept segment lies in or along it", () => {
    const g = grid((i, j) => (i >= 3 && i <= 4 && j >= 3 && j <= 4 ? null : hill(i, j)));
    const kept = pieces(g, 5);
    expect(kept.length).toBeGreaterThan(0);
    for (const [a, b] of segs(kept)) {
      const mid: [number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      expect(valid(g, Math.floor(mid[0]), Math.floor(mid[1]))).toBe(true);
      // not along the side of a quad whose neighbour has no data
      for (const [u, v] of [a, b]) for (const [qi, qj] of [[Math.floor(u), Math.floor(v)]]) expect(valid(g, qi, qj) || valid(g, qi - 1, qj) || valid(g, qi, qj - 1) || valid(g, qi - 1, qj - 1)).toBe(true);
    }
    // the unfiltered ring has segments the filter dropped
    const total = (ps: [number, number][][]) => ps.reduce((n, p) => n + p.length - 1, 0);
    expect(total(kept)).toBeLessThan(computeContours(axis, axis, g, [5])[0].rings.reduce((n, r) => n + r.length - 1, 0));
  });

  it("a gap at the edge of the grid", () => {
    const g = grid((i, j) => (i === 0 && j >= 3 && j <= 5 ? null : hill(i, j) + 6));
    const kept = pieces(g, 5);
    for (const [a, b] of segs(kept)) {
      const mid: [number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      expect(valid(g, Math.floor(mid[0]), Math.floor(mid[1]))).toBe(true);
      // nothing along the outermost samples (the grid's border) or left of them
      expect(Math.min(a[0], b[0])).toBeGreaterThanOrEqual(-1e-6);
    }
    expect(segs(kept).some(([a, b]) => Math.abs(a[0]) < 1e-6 && Math.abs(b[0]) < 1e-6)).toBe(false);
  });

  it("a contour that runs off the grid ends at the outermost samples", () => {
    const g = grid((i, j) => i + j * 0.1);
    const kept = pieces(g, 2.5);
    expect(kept.length).toBeGreaterThan(0);
    for (const [a, b] of segs(kept)) for (const [u, v] of [a, b]) {
      expect(u).toBeGreaterThanOrEqual(-1e-6);
      expect(u).toBeLessThanOrEqual(N - 1 + 1e-6);
      expect(v).toBeGreaterThanOrEqual(-1e-6);
      expect(v).toBeLessThanOrEqual(N - 1 + 1e-6);
    }
  });
});
