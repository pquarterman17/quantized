// A marker whose point lies outside the axis range is not drawn over the frame, the ticks or the
// labels. uPlot clips the points of its own circle builder to the plot area grown by one diameter;
// a glyph builder (lib/markers.ts markerPaths: triangle, square, ...) returned no clip, so a point
// beyond the range was painted wherever its pixel fell (SOP_meas Graph4). The test draws the
// builder's result the way uPlot's `strokeFill` does, on a real raster, and counts the ink.

import { createCanvas } from "@napi-rs/canvas";
import { beforeAll, describe, expect, it } from "vitest";

import type { PlotPayload } from "./plotdata";
import { regionDecorSettled } from "./regionDecorLoader";
import { buildOpts } from "./uplotOpts";

// The clip rides the region-decor startup chunk.
beforeAll(() => regionDecorSettled);

const BOX = { left: 50, top: 20, width: 200, height: 100 };
const W = 300;
const H = 160;

type Build = (u: unknown, sidx: number, i0: number, i1: number, filt?: number[] | null) => { stroke: Path2D | null; fill: Path2D | null; clip?: Path2D | null };

/** The `points.paths` builder buildOpts gives series 1, for the given style and x order. */
function pointsBuilder(x: number[], marker: "triangle" | "square" | "circle"): Build {
  const payload: PlotPayload = { data: [x, x.map(() => 5)], series: [{ label: "y", unit: "" }], xLabel: "x", xUnit: "" };
  const opts = buildOpts(payload, {
    width: W, height: H, xScale: "linear", yScale: "linear", tool: "zoom", onReadout: () => undefined,
    seriesStyles: [{ marker: true, markerShape: marker, markerSize: 10, width: 0 }],
  });
  const paths = (opts.series?.[1] as { points: { paths?: Build } }).points.paths;
  if (!paths) throw new Error("no points builder for " + marker);
  return paths;
}

/** Pixels painted outside the frame rectangle, and inside it. */
function ink(build: Build, x: number[]): { outside: number; inside: number } {
  const u = {
    data: [x, x.map(() => 5)],
    series: [{}, { scale: "y", points: { size: 10 } }],
    bbox: BOX,
    pxRatio: 1,
    // x: value v sits at pixel v; y: the single value 5 sits mid-height.
    valToPos: (v: number, scale: string) => (scale === "x" ? v : BOX.top + BOX.height / 2),
  };
  const out = build(u, 1, 0, x.length - 1);
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#000";
  ctx.strokeStyle = "#000";
  ctx.lineWidth = 1;
  ctx.save();
  if (out.clip) ctx.clip(out.clip as never); // what uPlot's strokeFill does with a points result
  if (out.fill) ctx.fill(out.fill as never);
  if (out.stroke) ctx.stroke(out.stroke as never);
  ctx.restore();
  const px = ctx.getImageData(0, 0, W, H).data;
  let outside = 0;
  let inside = 0;
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      if (px[(j * W + i) * 4 + 3] === 0) continue;
      const within = i >= BOX.left && i < BOX.left + BOX.width && j >= BOX.top && j < BOX.top + BOX.height;
      if (within) inside++;
      else outside++;
    }
  }
  return { outside, inside };
}

describe("a glyph marker outside the axis range", () => {
  it.each(["triangle", "square"] as const)("%s: a point far left of the frame leaves no ink on the axis labels", (m) => {
    const x = [-120, 30, 140]; // pixel 30 is 20 px left of the frame (50), pixel -120 is off the canvas
    const r = ink(pointsBuilder(x, m), x);
    expect(r.outside, "ink outside the frame").toBe(0);
    expect(r.inside, "the point inside the range is still drawn").toBeGreaterThan(0);
  });

  it("a point whose centre is inside the frame still overhangs it by its radius (as Origin draws it)", () => {
    const x = [BOX.left + 1]; // 1 px inside the left edge; the glyph reaches 4 px past it
    const r = ink(pointsBuilder(x, "square"), x);
    expect(r.outside).toBeGreaterThan(0);
    expect(r.inside).toBeGreaterThan(0);
  });

  it("a point a diameter past the edge is gone; a point on the frame is drawn", () => {
    const edge = BOX.left + BOX.width;
    const gone = ink(pointsBuilder([edge + 14], "triangle"), [edge + 14]);
    expect(gone.outside + gone.inside).toBe(0);
    const on = ink(pointsBuilder([edge], "triangle"), [edge]);
    expect(on.inside).toBeGreaterThan(0);
  });

  it("an unsorted x column (the fullPoints wrapper) clips the same way", () => {
    const x = [200, 20, 120, -50]; // not ascending
    const r = ink(pointsBuilder(x, "triangle"), x);
    expect(r.outside).toBe(0);
    expect(r.inside).toBeGreaterThan(0);
  });
});

describe("the circle marker keeps uPlot's own builder (and its own clip)", () => {
  it("has no custom points builder", () => {
    const payload: PlotPayload = { data: [[1, 2], [3, 4]], series: [{ label: "y", unit: "" }], xLabel: "x", xUnit: "" };
    const opts = buildOpts(payload, {
      width: W, height: H, xScale: "linear", yScale: "linear", tool: "zoom", onReadout: () => undefined,
      seriesStyles: [{ marker: true, markerShape: "circle", markerSize: 10, width: 0 }],
    });
    expect((opts.series?.[1] as { points: { paths?: unknown } }).points.paths).toBeUndefined();
  });
});
