// A turned plot (X and Y exchanged, horizontal bars: lib/uplotOrient.ts) through every series builder of ours that uPlot
// calls directly. uPlot turns a plot by scale orientation: its position of x then runs DOWN the canvas and its position
// of y across it. A builder that took (position of x, position of y) as (canvas x, canvas y) drew the turned plot
// mirrored about the diagonal: ResourceRatio Graph2's square symbols stood in a different place than the export put
// them, and in a low window most of them fell outside the plot. Each case states where a data point must be on the
// canvas and reads it back from the path. Positions come from one fake plot with unequal, offset scales, so a swapped
// or unswapped pair cannot pass by coincidence.

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type uPlot from "uplot";

vi.hoisted(() => { // uPlot reads the pixel ratio when it loads
  const w = window as unknown as Record<string, unknown>;
  w.matchMedia ??= (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} });
});

import { histPaths } from "./histSeries";
import { glyphCentre, markerPaths } from "./markers";
import { symbolPoints } from "./symbolDetails";
import { strokesOf } from "./uplotLineStyle";
import { orientPaths, orientTurnSettled } from "./uplotOrient";
import { STEPPED_MID_PATHS } from "./uplotPaths";
import { THIN_ABOVE, thinPoints } from "./uplotPixelThin";
import { connectPathsOf } from "./uplotSpline";
import { stackedAreaPaths } from "./uplotStack";

/** A Path2D that remembers its points; `addPath` applies the matrix as the canvas does. */
class Rec {
  pts: [number, number][] = [];
  rects: number[][] = [];
  moveTo(x: number, y: number) { this.pts.push([x, y]); }
  lineTo(x: number, y: number) { this.pts.push([x, y]); }
  bezierCurveTo(_a: number, _b: number, _c: number, _d: number, x: number, y: number) { this.pts.push([x, y]); }
  rect(x: number, y: number, w: number, h: number) { this.rects.push([x, y, w, h]); }
  closePath() {}
  addPath(p: Rec, m: { a: number; b: number; c: number; d: number; e: number; f: number }) {
    for (const [x, y] of p.pts) this.pts.push([m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f]);
  }
}
const g = globalThis as unknown as { Path2D: unknown };
const saved = g.Path2D;
beforeAll(async () => { g.Path2D = Rec; await orientTurnSettled; });
afterAll(() => { g.Path2D = saved; });

// Where the canvas has a value: X up the canvas (a larger x is a smaller canvas y), Y across it.
const alongX = (v: number) => 400 - 30 * v;
const alongY = (v: number) => 50 + 20 * v;
const XS = [0, 1, 2, 3];
const YS = [1, 3, 2, 4];
const plot = (turned: boolean, fill = false): uPlot => ({
  scales: { x: { ori: turned ? 1 : 0, min: 0, max: 3 }, y: { ori: turned ? 0 : 1, min: 0, max: 5 } },
  valToPos: (v: number, key: string) => (key === "x" ? alongX(v) : alongY(v)),
  data: [XS, YS],
  series: [{ scale: "x" }, { scale: "y", show: true, ...(fill ? { fill: "#000" } : {}), points: { show: false } }],
  bbox: { left: 40, top: 20, width: 300, height: 400 },
} as unknown as uPlot);
/** The canvas point of data row `i` on the turned plot: Y's position across, X's down. */
const turnedAt = (i: number): [number, number] => [alongY(YS[i]), alongX(XS[i])];
const uprightAt = (i: number): [number, number] => [alongX(XS[i]), alongY(YS[i])];
const stroke = (p: uPlot.Series.Paths | null) => (p!.stroke as unknown as Rec).pts;
const fillOf = (p: uPlot.Series.Paths | null) => (p!.fill as unknown as Rec).pts;

describe("glyph symbols on a turned plot", () => {
  it("a glyph is centred where the turned plot has the point", () => {
    expect(glyphCentre(plot(true), XS[1], YS[1], "y")).toEqual(turnedAt(1));
    expect(glyphCentre(plot(false), XS[1], YS[1], "y")).toEqual(uprightAt(1));
  });

  it.each(["square", "triangle", "diamond", "plus", "cross", "star"] as const)("%s symbols sit on their points, upright", (shape) => {
    const r = 3; // size 6
    const at = (turned: boolean) => stroke(markerPaths(shape, 6)!(plot(turned), 1, 0, 3) as uPlot.Series.Paths);
    const turned = at(true);
    const upright = at(false);
    expect(turned).toHaveLength(upright.length);
    const per = turned.length / XS.length;
    for (let i = 0; i < XS.length; i++) {
      const [cx, cy] = turnedAt(i);
      const [ux, uy] = uprightAt(i);
      for (let k = 0; k < per; k++) {
        const [px, py] = turned[i * per + k];
        expect(Math.hypot(px - cx, py - cy)).toBeLessThanOrEqual(r * Math.SQRT2 + 1e-9); // on its own point
        // the same glyph as on the upright plot: every vertex at the same offset from the centre (not mirrored)
        expect(px - cx).toBeCloseTo(upright[i * per + k][0] - ux, 9);
        expect(py - cy).toBeCloseTo(upright[i * per + k][1] - uy, 9);
      }
    }
  });
});

describe("the other symbol shapes and the thinning of very many symbols", () => {
  it("a left-pointing triangle sits on its point and still points left", () => {
    const pts = symbolPoints({ show: true, size: 6 }, { marker: true, markerKind: "lefttriangle", markerSize: 6 }, "#000", (c) => c);
    const drawn = stroke(pts.paths!(plot(true), 1, 0, 3) as uPlot.Series.Paths);
    const [cx, cy] = turnedAt(0);
    // the outline is [-1, 0], [1, -1], [1, 1] times the radius 3: the tip left of the centre, on its canvas y
    expect(drawn.slice(0, 3)).toEqual([[cx - 3, cy], [cx + 3, cy - 3], [cx + 3, cy + 3]]);
  });

  it("thinning keeps the symbols of a tall, narrow turned plot (it read their places mirrored, off the plot)", () => {
    const n = THIN_ABOVE + 10;
    const xs = Array.from({ length: n }, (_, i) => (i % 4)); // canvas y 400, 370, 340, 310: all inside the plot
    const ys = Array.from({ length: n }, (_, i) => 1 + (i % 3)); // canvas x 70, 90, 110
    const tall = {
      ...plot(true), data: [xs, ys], bbox: { left: 40, top: 290, width: 100, height: 130 },
      series: [{ scale: "x" }, { scale: "y", show: true, alpha: 1, points: { qzThin: true } }],
    } as unknown as uPlot;
    const thin = thinPoints({ show: true, size: 5 });
    const kept = (thin.filter as (u: uPlot, sidx: number, show: boolean) => number[])(tall, 1, true);
    expect(kept).toHaveLength(12); // the twelve distinct pixels, one symbol each
    // mirrored, the places would be (canvas x 310..400, canvas y 70..110): outside a plot 100 wide at left 40, none kept
  });
});

describe("line builders of ours on a turned plot", () => {
  it("a step with the riser at the midpoint runs through every point", () => {
    const pts = stroke(STEPPED_MID_PATHS(plot(true), 1, 0, 3));
    for (let i = 0; i < XS.length; i++) expect(pts).toContainEqual(turnedAt(i));
    // the riser between rows 0 and 1 is at the x midpoint: one canvas y, between the two points' canvas x
    expect(pts).toContainEqual([alongY(YS[0]), alongX(0.5)]);
    expect(pts).toContainEqual([alongY(YS[1]), alongX(0.5)]);
    expect(stroke(STEPPED_MID_PATHS(plot(false), 1, 0, 3))).toContainEqual(uprightAt(2)); // an upright plot as before
  });

  it("a fill under a step closes down to zero on the Y axis, which runs across", () => {
    const pts = fillOf(STEPPED_MID_PATHS(plot(true, true), 1, 0, 3));
    expect(pts).toContainEqual([alongY(0), alongX(XS[3])]);
    expect(pts).toContainEqual([alongY(0), alongX(XS[0])]);
  });

  it("a connect curve starts and ends on the first and last points", () => {
    const pts = stroke(connectPathsOf("segments2")(plot(true), 1, 0, 3));
    expect(pts[0]).toEqual(turnedAt(0));
    expect(stroke(connectPathsOf("spline")(plot(true), 1, 0, 3))[0]).toEqual(turnedAt(0));
    expect(stroke(connectPathsOf("spline")(plot(false), 1, 0, 3))[0]).toEqual(uprightAt(0));
  });

  it("a stacked area has its line on the points and its floor on zero", () => {
    const p = stackedAreaPaths([])(plot(true), 1, 0, 3);
    expect(stroke(p)).toEqual(XS.map((_, i) => turnedAt(i)));
    expect(fillOf(p)).toContainEqual([alongY(0), alongX(XS[0])]);
    expect(stroke(stackedAreaPaths([])(plot(false), 1, 0, 3))).toEqual(XS.map((_, i) => uprightAt(i)));
  });

  it("a doubled line runs beside the points, across the canvas from each", () => {
    const spec = { gap: 0, sep: 4, front: false, kind: "thin-thin" as const };
    const pieces = strokesOf(plot(true), 1, 0, 3, spec, true);
    expect(pieces).toHaveLength(2);
    for (const piece of pieces) {
      const [px, py] = piece[0];
      const [cx, cy] = turnedAt(0);
      expect(Math.hypot(px - cx, py - cy)).toBeLessThan(4); // within the separation of the first point
    }
    // the hook's upright view passes no flag and reads positions as it always did
    const [ux, uy] = uprightAt(0);
    expect(Math.hypot(strokesOf(plot(false), 1, 0, 3, spec)[0][0][0] - ux, strokesOf(plot(false), 1, 0, 3, spec)[0][0][1] - uy)).toBeLessThan(4);
  });

  it("histogram bars run across the canvas from zero, one bin down the canvas each", () => {
    const rects = (histPaths(plot(true), 1, 0, 3)!.stroke as unknown as Rec).rects;
    // bin 0: x from 0 to 1 (canvas y 370..400), height 1 (canvas x 50..70)
    expect(rects[0]).toEqual([alongY(0), alongX(1), alongY(1) - alongY(0), alongX(0) - alongX(1)]);
    const upright = (histPaths(plot(false), 1, 0, 3)!.stroke as unknown as Rec).rects;
    expect(upright[0]).toEqual([alongX(1), alongY(0), alongX(0) - alongX(1), alongY(1) - alongY(0)]);
  });
});

describe("orientPaths", () => {
  const raw: uPlot.Series.PathBuilder = () => {
    const p = new Path2D();
    p.moveTo(7, 11);
    return { stroke: p, fill: null, clip: p, band: null };
  };

  it("mirrors the stroke and the clip of a turned plot, and nothing of an upright one", () => {
    const turned = orientPaths(raw)(plot(true), 1, 0, 3)!;
    expect(stroke(turned)).toEqual([[11, 7]]);
    expect((turned.clip as unknown as Rec).pts).toEqual([[11, 7]]);
    expect(turned.fill).toBeNull();
    expect(stroke(orientPaths(raw)(plot(false), 1, 0, 3))).toEqual([[7, 11]]);
  });

  it("passes a builder's null through", () => {
    expect(orientPaths(() => null)(plot(true), 1, 0, 3)).toBeNull();
  });
});
