// The canvas side of an imported heat-map page (mapPageDraw.ts + mapRender's hit test and projection): the frame the page
// drew (its ends and direction) decides where a data point lands, which cell the pointer is over and where the image sits.
import { describe, expect, it } from "vitest";

import type { MapPayload } from "../../lib/mapdataFetch";
import { axisTicks, contourClip, imageBox, mapExtent, nearestIndex } from "./mapPageDraw";
import { dataToPx, hitTest, plotRect } from "./mapRender";

const grid = (n: number): MapPayload => ({
  xAxis: Array.from({ length: n }, (_, i) => i + 1),
  yAxis: Array.from({ length: n }, (_, i) => i + 1),
  zGrid: Array.from({ length: n }, (_, j) => Array.from({ length: n }, (_, i) => j * 10 + i)),
  xLabel: "x", xUnit: "", yLabel: "y", yUnit: "", zLabel: "z", zUnit: "", zMin: 0, zMax: 99,
});
const framed = (n: number): MapPayload => ({ ...grid(n), page: { frame: [0.5, n + 0.5, n + 0.5, 0.5], steps: [1, 1], notes: [] } });
const W = 600;
const H = 500;

describe("a page's frame", () => {
  it("is the data's own extent without a page", () => {
    expect(mapExtent(grid(4))).toEqual({ xmin: 1, xmax: 4, ymin: 1, ymax: 4 });
    const r = plotRect(grid(4), W, H);
    const box = imageBox(grid(4), r);
    expect(box.x).toBeCloseTo(r.x - r.w / 6); // the old half-cell overhang, 3 cell widths over the frame
    expect(box.w).toBeCloseTo(r.w * (4 / 3));
    expect(box.flipX || box.flipY).toBe(false);
  });
  it("puts the first cell's left edge on the frame's, and mirrors the image when y is reversed", () => {
    const p = framed(4);
    const r = plotRect(p, W, H);
    const box = imageBox(p, r);
    expect(box.x).toBeCloseTo(r.x); // cell 1 spans 0.5..1.5, the frame starts at 0.5
    expect(box.w).toBeCloseTo(r.w);
    expect(box.y).toBeCloseTo(r.y);
    expect(box.h).toBeCloseTo(r.h);
    expect(box.flipY).toBe(true); // bottom (4.5) > top (0.5): the image's first row is the highest y
    expect(box.flipX).toBe(false);
  });
  it("projects data through the frame: y = 1 is at the top, and the cell edges are on the frame", () => {
    const p = framed(4);
    const r = plotRect(p, W, H);
    expect(dataToPx(p, W, H, 0.5, 0.5)).toEqual([r.x, r.y]);
    expect(dataToPx(p, W, H, 4.5, 4.5)).toEqual([r.x + r.w, r.y + r.h]);
    const [, y1] = dataToPx(p, W, H, 1, 1) as [number, number];
    expect(y1).toBeCloseTo(r.y + r.h / 8);
    expect(dataToPx(p, W, H, 5, 1)).toBeNull(); // outside the frame
  });
  it("reads the cell under the pointer, in the frame's direction", () => {
    const p = framed(4);
    const r = plotRect(p, W, H);
    const topLeft = hitTest(p, W, H, r.x + 2, r.y + 2);
    expect(topLeft).toMatchObject({ x: expect.closeTo(0.5 + 2 / r.w * 4, 2), z: 0 }); // x = 1, y = 1: z[0][0]
    expect(hitTest(p, W, H, r.x + r.w - 2, r.y + r.h - 2)?.z).toBe(33); // bottom right: x = 4, y = 4
    expect(hitTest(p, W, H, r.x - 5, r.y)).toBeNull();
  });
});

describe("nearestIndex and axisTicks", () => {
  it("picks the nearest grid value and clamps", () => {
    const a = [1, 2, 3, 4];
    expect([nearestIndex(a, 0.2), nearestIndex(a, 2.4), nearestIndex(a, 2.6), nearestIndex(a, 9), nearestIndex([5], 5)]).toEqual([0, 1, 2, 3, 0]);
  });
  it("uses the page's increment, else the round ticks", () => {
    expect(axisTicks(framed(4), 0, 0.5, 4.5)).toEqual([1, 2, 3, 4]);
    expect(axisTicks(grid(4), 0, 1, 4).length).toBeGreaterThan(0);
  });
});

describe("contourClip", () => {
  it("is the plot rectangle without a page, and the span of the data's centres inside a page's frame (either direction)", () => {
    const plain = grid(4);
    const r0 = plotRect(plain, W, H);
    expect(contourClip(plain, r0)).toEqual(r0);
    for (const frame of [[0.5, 4.5, 0.5, 4.5], [0.5, 4.5, 4.5, 0.5]] as [number, number, number, number][]) {
      const p: MapPayload = { ...grid(4), page: { frame, steps: [1, 1], notes: [] } };
      const r = plotRect(p, W, H);
      const c = contourClip(p, r);
      expect(c.w).toBeCloseTo((r.w * 3) / 4); // the centres of 4 cells span 3 of the frame's 4 cell widths
      expect(c.h).toBeCloseTo((r.h * 3) / 4);
      expect(c.x).toBeCloseTo(r.x + r.w / 8);
      expect(c.y).toBeCloseTo(r.y + r.h / 8);
    }
  });
});
