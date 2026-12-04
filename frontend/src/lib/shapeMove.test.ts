// Moving a whole drawn object (lib/shapeMove): one pixel offset for every point, one limit for the box. Linear axes give today's
// result away from the edges; a log axis keeps the pixel size; an object against the edge keeps its form; a turned plot, a page-pinned
// object and an object larger than the canvas are covered; a click or a one-axis move leaves the other stored numbers alone.
import { describe, expect, it } from "vitest";

import { limitDelta, moveAxis, moveShapePoints } from "./shapeMove";

type Scale = { ori?: 0 | 1; log?: boolean };
/** A plot 400 x 300 canvas px: X 0..100 (or 1..1e4 on a log axis) over px 50..350 (or 30..270 up the side), Y 0..10 over px 250..50. */
function plot(over: { x?: Scale; y?: Scale } = {}) {
  const root = document.createElement("div");
  const overEl = document.createElement("div");
  root.appendChild(overEl);
  const scales = { x: { ori: 0, ...over.x }, y: { ori: 1, ...over.y } } as Record<string, Scale>;
  const rng = (key: "x" | "y") => {
    const sc = scales[key]!;
    const [a, b] = sc.log ? [0, 4] : key === "x" ? [0, 100] : [0, 10];
    const [p0, p1] = sc.ori === 0 ? [50, 350] : key === "x" ? [270, 30] : [250, 50];
    const to = (v: number) => (sc.log ? Math.log10(v) : v);
    return {
      pos: (v: number) => p0 + ((to(v) - a) / (b - a)) * (p1 - p0),
      val: (p: number) => { const t = a + ((p - p0) / (p1 - p0)) * (b - a); return sc.log ? 10 ** t : t; },
    };
  };
  const u = {
    root, over: overEl, ctx: { canvas: { width: 400, height: 300 } }, scales,
    valToPos: (v: number, key: string) => rng(key as "x" | "y").pos(v),
    posToVal: (p: number, key: string) => rng(key as "x" | "y").val(p),
  };
  const rects = { root: { left: 0, top: 0, width: 400 }, over: { left: 0, top: 0 } };
  return { u: u as never, rects };
}
const rect = [[20, 2], [40, 2], [40, 5], [20, 5]] as [number, number][];

describe("limitDelta", () => {
  it("keeps the whole box inside, lets a bigger object keep a part inside, and never pulls an object in that is already past an edge", () => {
    expect(limitDelta([100, 150], 50, 400, 6)).toBe(50);
    expect(limitDelta([100, 150], 500, 400, 6)).toBe(400 - 6 - 150);
    expect(limitDelta([100, 150], -500, 400, 6)).toBe(6 - 100);
    expect(limitDelta([-100, 600], 5000, 400, 6)).toBe(400 - 6 - -100); // larger than the canvas: free until only `pad` of it is left
    expect(limitDelta([-100, 600], -5000, 400, 6)).toBe(6 - 600);
    expect(limitDelta([2, 50], 3, 400, 6)).toBe(3); // already past the edge by 4 px: the first pixel does not jump
    expect(limitDelta([2, 50], -3, 400, 6)).toBe(0);
  });
});

describe("moveAxis", () => {
  it("a zero offset or a value with no position returns the stored numbers untouched", () => {
    const id = (v: number) => v;
    expect(moveAxis([1.1, 2.2], 0, (v) => v * 3, (p) => p / 3, 100, 6)).toEqual([1.1, 2.2]);
    expect(moveAxis([0, 5], 10, (v) => Math.log10(v), id, 100, 6)).toEqual([0, 5]);
  });
});

describe("moveShapePoints", () => {
  it("a linear axis gives today's result away from the edges: the same data offset for every point", () => {
    const { u, rects } = plot();
    const out = moveShapePoints(u, rect, "data", { x: 30, y: -20 }, rects); // 30 px right = +10 data, 20 px up = +1 data
    out.forEach((p, i) => { expect(p[0]).toBeCloseTo(rect[i]![0] + 10, 9); expect(p[1]).toBeCloseTo(rect[i]![1] + 1, 9); });
  });
  it("a log axis keeps the pixel size of the object and never reaches zero", () => {
    const { u, rects } = plot({ x: { log: true } });
    const pts: [number, number][] = [[10, 2], [100, 2], [100, 5], [10, 5]];
    const px = (q: readonly [number, number][]) => q.map((p) => (u as never as { valToPos: (v: number, k: string) => number }).valToPos(p[0], "x"));
    const out = moveShapePoints(u, pts, "data", { x: -40, y: 0 }, rects);
    const [a, b] = [px(pts), px(out)];
    out.forEach((p, i) => { expect(b[i]! - a[i]!).toBeCloseTo(-40, 6); expect(p[0]).toBeGreaterThan(0); });
    expect(out.map((p) => p[1])).toEqual(pts.map((p) => p[1])); // a move along X only: Y's stored numbers are the same
    const far = moveShapePoints(u, pts, "data", { x: -5000, y: 0 }, rects);
    expect(far.every((p) => p[0] > 0)).toBe(true);
  });
  it("against the edge the object keeps its form: one offset, not each point stopped on its own", () => {
    const { u, rects } = plot();
    const pos = (q: readonly [number, number][]) => q.map((p) => [(u as never as { valToPos: (v: number, k: string) => number }).valToPos(p[0], "x"), (u as never as { valToPos: (v: number, k: string) => number }).valToPos(p[1], "y")]);
    const out = moveShapePoints(u, rect, "data", { x: 900, y: 900 }, rects);
    const [a, b] = [pos(rect), pos(out)];
    for (let i = 1; i < a.length; i++) {
      expect(b[i]![0]! - b[0]![0]!).toBeCloseTo(a[i]![0]! - a[0]![0]!, 6);
      expect(b[i]![1]! - b[0]![1]!).toBeCloseTo(a[i]![1]! - a[0]![1]!, 6);
    }
    expect(Math.max(...b.map((p) => p[0]!))).toBeCloseTo(400 - 6, 6); // the box rests on the edge
    expect(Math.max(...b.map((p) => p[1]!))).toBeCloseTo(300 - 6, 6);
  });
  it("a turned plot moves along each scale's own axis", () => {
    const { u, rects } = plot({ x: { ori: 1 }, y: { ori: 0 } });
    const out = moveShapePoints(u, rect, "data", { x: 24, y: 30 }, rects); // 24 px along X's axis (240 px for 0..100) is 10 data units
    expect(out[0]![0]).toBeCloseTo(rect[0]![0] - 10, 6); // X runs 270 -> 30 up the side: more pixels, less value
    expect(out[0]![1]).toBeCloseTo(rect[0]![1] + (30 / 300) * 10, 6);
  });
  it("a page-pinned object moves by one offset in fractions and stops at the page edge as a whole", () => {
    const { u, rects } = plot();
    const pts: [number, number][] = [[0.2, 0.2], [0.4, 0.2], [0.4, 0.5]];
    const out = moveShapePoints(u, pts, "page", { x: 0.1, y: -0.05 }, rects);
    out.forEach((p, i) => { expect(p[0]).toBeCloseTo(pts[i]![0] + 0.1, 12); expect(p[1]).toBeCloseTo(pts[i]![1] - 0.05, 12); });
    const edge = moveShapePoints(u, pts, "page", { x: 5, y: 5 }, rects);
    expect(Math.max(...edge.map((p) => p[0]))).toBeCloseTo(1 - 6 / 400, 12);
    expect(edge[1]![0] - edge[0]![0]).toBeCloseTo(0.2, 12);
  });
  it("an object larger than the canvas moves freely while some of it stays inside", () => {
    const { u, rects } = plot();
    const big: [number, number][] = [[-50, 0], [200, 10]]; // wider than the 0..100 axis and the canvas
    const out = moveShapePoints(u, big, "data", { x: -200, y: 0 }, rects);
    expect(out[0]![0]).toBeLessThan(-50);
    const right = (u as never as { valToPos: (v: number, k: string) => number }).valToPos(out[1]![0], "x");
    expect(right).toBeGreaterThanOrEqual(6 - 1e-9);
  });
  it("a press without a move changes no stored number", () => {
    const { u, rects } = plot({ x: { log: true } });
    const pts: [number, number][] = [[12.345, 2.1], [97.7, 5.55]];
    expect(moveShapePoints(u, pts, "data", { x: 0, y: 0 }, rects)).toEqual(pts);
  });
});
