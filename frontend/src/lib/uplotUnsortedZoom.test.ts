// A zoom on an UNSORTED x column: every series kind draws every point inside the zoomed range.
// uPlot derives the index window it hands a path builder by a binary search over the x column
// (`closestIdx`), which assumes ascending x. An NMR stick plot (Origin Graph1, 15 bars, x in no order)
// drew all its bars at full view and NOTHING after a box zoom to 8-12 ppm, though five bars lie there.
// Lines were already immune (`fullLine` ignores the window); every other builder was not. Read back from
// the REAL uPlot draw: the rectangles / vertices each series paints after a real `setScale`.
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  const mq = { matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} };
  window.matchMedia ??= (() => mq) as unknown as typeof window.matchMedia;
});

import uPlot from "uplot";

import { loadToolPlugins } from "./axisExtrasHook";
import type { PlotPayload } from "./plotdata";

import type { SeriesStyle } from "./seriesStyleTypes";
import { buildOpts } from "./uplotOpts";

// Unsorted x: 15 sticks like the NMR plot (positions in ppm, deliberately shuffled).
const X = [12.5, 4.1, 9.2, 6.9, 11.0, 5.5, 9.5, 4.8, 10.6, 6.3, 5.6, 9.1, 6.1, 6.4, 7.0];
const inside = (lo: number, hi: number) => X.filter((x) => x >= lo && x <= hi).length;

type Rec = { rects: number[][]; moves: number; xs: number[] };
const recs: Rec[] = [];
const proto = Path2D.prototype as unknown as { rect: (...a: number[]) => void; moveTo: (...a: number[]) => void; lineTo: (...a: number[]) => void; arc: (...a: number[]) => void };
const realRect = proto.rect;
const realMove = proto.moveTo;
const realLine = proto.lineTo;
const realArc = proto.arc;
let current: Rec = { rects: [], moves: 0, xs: [] };
proto.rect = function (this: unknown, ...a: number[]) {
  current.rects.push(a);
  return realRect.apply(this, a as never);
};
proto.moveTo = function (this: unknown, ...a: number[]) {
  current.moves++;
  current.xs.push(a[0]);
  return realMove.apply(this, a as never);
};
proto.lineTo = function (this: unknown, ...a: number[]) {
  current.xs.push(a[0]);
  return realLine.apply(this, a as never);
};
proto.arc = function (this: unknown, ...a: number[]) {
  current.xs.push(a[0]);
  return realArc.apply(this, a as never);
};

beforeAll(() => loadToolPlugins());

const hosts: HTMLElement[] = [];
const plots: uPlot[] = [];
afterEach(() => {
  plots.splice(0).forEach((u) => u.destroy());
  hosts.splice(0).forEach((h) => h.remove());
  recs.length = 0;
});

const ARGS = { width: 600, height: 300, xScale: "linear" as const, yScale: "linear" as const, tool: "zoom" as const, onReadout: () => {} };

function build(styles: (SeriesStyle | undefined)[], extra: object = {}, cols = 1, x: number[] = X): uPlot {
  const payload: PlotPayload = {
    data: [x, ...Array.from({ length: cols }, () => x.map(() => 0.6))] as PlotPayload["data"],
    series: Array.from({ length: cols }, (_, i) => ({ label: `s${i}`, unit: "" })),
    xLabel: "x",
    xUnit: "",
  };
  const host = document.body.appendChild(document.createElement("div"));
  hosts.push(host);
  const u = new uPlot(buildOpts(payload, { ...ARGS, seriesStyles: styles, ...extra } as never), payload.data, host);
  plots.push(u);
  return u;
}

/** Zoom to [lo, hi] (a real setScale) and read the rects the draw painted. */
async function zoomRects(u: uPlot, lo: number, hi: number): Promise<number[][]> {
  current = { rects: [], moves: 0, xs: [] };
  u.setScale("x", { min: lo, max: hi });
  await new Promise((r) => setTimeout(r, 20));
  // A bar is in view when its centre is inside the plot box.
  return current.rects.filter(([x, , w]) => w < u.bbox.width * 0.9 && x + w / 2 >= u.bbox.left && x + w / 2 <= u.bbox.left + u.bbox.width);
}

describe("a zoom on unsorted x draws every bar in range", () => {
  it("bars, forward axis", async () => {
    const u = build([{ bars: true }]);
    expect(await zoomRects(u, 8, 12)).toHaveLength(inside(8, 12));
  });
  it("bars, reversed axis", async () => {
    const u = build([{ bars: true }], { xReversed: true, xLim: [13, 3] });
    expect(await zoomRects(u, 8, 12)).toHaveLength(inside(8, 12));
  });
  it("bars, zoomed to a single stick", async () => {
    const u = build([{ bars: true }]);
    expect(await zoomRects(u, 9.15, 9.25)).toHaveLength(1);
  });
  it("stacked bars", async () => {
    const u = build([{ bars: true }, { bars: true, stack: true }], {}, 2);
    expect(await zoomRects(u, 8, 12)).toHaveLength(2 * inside(8, 12));
  });
  it("floating bars", async () => {
    const u = build([{ bars: true, float: "low" }, { bars: true, float: "high" }], {}, 2);
    expect(await zoomRects(u, 8, 12)).toHaveLength(inside(8, 12));
  });
});

/** Every row of X inside [lo, hi] has a vertex (a step corner, a marker, a fill corner) at its pixel after the zoom. */
async function vertexRows(u: uPlot, lo: number, hi: number): Promise<{ want: number; got: number }> {
  await zoomRects(u, lo, hi);
  const rows = X.filter((x) => x >= lo && x <= hi);
  const got = rows.filter((x) => current.xs.some((v) => Math.abs(v - u.valToPos(x, "x", true)) < 1.5)).length;
  return { want: rows.length, got };
}

describe("a long unsorted column (several draw runs)", () => {
  it("draws each bar in range once", async () => {
    const n = 6000;
    const xs = Array.from({ length: n }, (_, i) => ((i * 7919) % n) / 10); // a permutation of 0 .. 599.9
    const u = build([{ bars: true }], {}, 1, xs);
    const want = xs.filter((x) => x >= 100 && x <= 120).length;
    const got = await zoomRects(u, 100, 120);
    expect(got.length).toBeGreaterThanOrEqual(want);
    expect(got.length).toBeLessThanOrEqual(want + 2); // a bar whose centre sits on the edge of the box
  });
});

describe("every other kind of series on unsorted x keeps its points in the zoomed range", () => {
  it("steps (after)", async () => {
    const u = build([{ step: "post" }], { steppedPaths: uPlot.paths.stepped!({ align: 1 }) });
    const r = await vertexRows(u, 8, 12);
    expect(r.got).toBe(r.want);
  });
  it("steps (before)", async () => {
    const u = build([{ step: "pre" }], { steppedPathsPre: uPlot.paths.stepped!({ align: -1 }) });
    const r = await vertexRows(u, 8, 12);
    expect(r.got).toBe(r.want);
  });
  it("a line with markers", async () => {
    const u = build([{ marker: true }], { linearPaths: uPlot.paths.linear!(), pointsPaths: uPlot.paths.points! });
    const r = await vertexRows(u, 8, 12);
    expect(r.got).toBe(r.want);
  });
  it("a plain line", async () => {
    const u = build([undefined], { linearPaths: uPlot.paths.linear!() });
    const r = await vertexRows(u, 8, 12);
    expect(r.got).toBe(r.want);
  });
  it("stacked area", async () => {
    const u = build([{ stack: true, fill: "under" }, { stack: true, fill: "under" }], {}, 2);
    const r = await vertexRows(u, 8, 12);
    expect(r.got).toBe(r.want);
  });
});

describe("the cursor readout on unsorted x names the row under the cursor", () => {
  it.each([[9.2], [4.1], [12.5], [6.4]])("x = %s", async (at) => {
    const seen: { x: number; idx?: number }[] = [];
    const u = build([{ bars: true }], { tool: "cursor", onReadout: (r: { x: number; idx?: number } | null) => r && seen.push(r) });
    await zoomRects(u, 3, 13);
    u.setCursor({ left: u.valToPos(at, "x"), top: 40 });
    await new Promise((r) => setTimeout(r, 20));
    const last = seen[seen.length - 1];
    expect(last.x).toBe(at);
    expect(X[last.idx!]).toBe(at);
  });
});

describe("the cursor markers on unsorted x", () => {
  it.each(["pointer", "zoom", "cursor"])("sit on the nearest row for every series and follow new data (%s tool)", async (tool) => {
    const u = build([{ marker: true }, { marker: true }], { tool, linearPaths: uPlot.paths.linear!(), pointsPaths: uPlot.paths.points! }, 2);
    await zoomRects(u, 3, 13);
    const at = async (x: number) => {
      u.setCursor({ left: u.valToPos(x, "x"), top: 40 });
      await new Promise((r) => setTimeout(r, 20));
      return (u.cursor.idxs ?? []).slice(1).map((i) => (u.data[0] as number[])[i!]);
    };
    expect(await at(9.2)).toEqual([9.2, 9.2]);
    expect(await at(4.1)).toEqual([4.1, 4.1]);
    const turned = [...X].reverse(); // the same x range, every row moved: an index kept from before would be wrong
    u.setData([turned, turned.map(() => 0.5), turned.map(() => 0.4)] as never, false);
    u.redraw();
    expect(await at(4.1)).toEqual([4.1, 4.1]);
  });
});

describe("sorted x keeps uPlot's own window", () => {
  it("a sorted column hands the builder the zoomed window, not the whole column", async () => {
    const sorted = [...X].sort((a, b) => a - b);
    const u = build([{ bars: true }], {}, 1, sorted);
    // Only the rows near the view are built (outer neighbours included): fewer rects than rows.
    expect((await zoomRects(u, 8, 12)).length).toBeLessThan(sorted.length);
  });
});
