import { afterEach, describe, expect, it } from "vitest";

// C16 and C26: what a closed symbol shows inside, and the jitter, drawn by ONE painter from one sprite. The canvas of jsdom has no 2-D
// context, so a recorder stands in for it: what is asserted is WHAT is painted, in which colour, and where it is stamped.
import { seriesPoints } from "./markers";
import { jitterUnit, needsPainter, paintSpec, painterPlugins, sprite, type PaintSpec } from "./symbolPainter";
import { symbolPoints } from "./symbolDetails";
import type { SeriesStyle } from "./types";

type Call = [string, ...unknown[]];
const original = HTMLCanvasElement.prototype.getContext;
afterEach(() => {
  HTMLCanvasElement.prototype.getContext = original;
});
function recorder(): Call[] {
  const calls: Call[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (t, k: string) => (k in t ? t[k] : (...a: unknown[]) => { calls.push([k, ...a]); }),
    set: (t, k: string, v) => { t[k] = v; calls.push(["set " + k, v]); return true; },
  });
  HTMLCanvasElement.prototype.getContext = (() => ctx) as never;
  return calls;
}

const JITTER_ROWS_X = [0.920916, 0.137066, 0.704173, 0.727934, 0.889079, 0.507615, 0.465731, 0.334145]; // rows 0 to 7, salt 1 (X)
const SPEC: PaintSpec = { shape: "square", size: 10, edgeW: 1, edge: "#000000", fill: "#ff0000", jx: 0, jy: 0, every: 1 };

describe("the jitter of a row", () => {
  it("is a fixed number in [0, 1) per row and salt, so a row never moves (the values the export twin repeats)", () => {
    const x = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => jitterUnit(i, 1));
    expect(x.every((v) => v >= 0 && v < 1)).toBe(true);
    expect(new Set(x).size).toBe(8);
    expect([0, 1, 2, 3].map((i) => jitterUnit(i, 2))).not.toEqual(x.slice(0, 4)); // X and Y differ
    expect(jitterUnit(5, 1)).toBe(jitterUnit(5, 1));
    expect(x.map((v) => Math.round(v * 1e6) / 1e6)).toEqual(JITTER_ROWS_X); // pinned below, and in tests/fixtures/wire/symbol_looks.json
  });
});

describe("when the painter is asked for", () => {
  it("only for an inside of a closed shape or a jitter, never for a plain symbol", () => {
    expect(needsPainter({ marker: true })).toBe(false);
    expect(needsPainter({ marker: true, markerShape: "square", markerFill: "hollow", markerEdgeWidth: 2 })).toBe(false);
    expect(needsPainter({ marker: true, markerInterior: "plus" })).toBe(true);
    expect(needsPainter({ marker: true, jitterX: 0.05 })).toBe(true);
    expect(needsPainter({ marker: true, jitterX: 0 })).toBe(false);
    expect(needsPainter({ marker: true, markerInterior: "bogus" as never, jitterY: 1 })).toBe(false); // read as absent
    expect(paintSpec({ marker: true, markerInterior: "plus" }, "plus", 8, 1, { edge: "#000", fill: "#f00" })).toBeNull(); // an open shape has no inside
    expect(paintSpec({ marker: true, markerInterior: "plus" }, "square", 8, 1, { edge: "#000", fill: "#f00" })?.interior).toBe("plus");
  });

  it("symbolPoints switches the native points off and carries the spec; an untouched symbol keeps today's points", () => {
    const resolve = (c: string) => c;
    const plain: SeriesStyle = { marker: true, markerShape: "square", markerSize: 8 };
    const pts = symbolPoints(seriesPoints(plain, "Line", "#f00"), plain, "#f00", resolve);
    expect(pts).not.toHaveProperty("qzPaint");
    expect(pts.show).toBe(true);
    const half: SeriesStyle = { ...plain, markerInterior: "halfleft", markerEdge: "#000000", markerFillColor: "#ffaa00", jitterX: 0.1, markerEdgeWidth: 2 };
    const out = symbolPoints(seriesPoints(half, "Line", "#f00"), half, "#f00", resolve) as { show: boolean; qzPaint?: PaintSpec };
    expect(out.show).toBe(false);
    expect(out.qzPaint).toMatchObject({ shape: "square", interior: "halfleft", size: 8, edgeW: 2, edge: "#000000", fill: "#ffaa00", jx: 0.1, jy: 0 });
    const open: SeriesStyle = { marker: true, markerShape: "circle", markerFill: "hollow", markerInterior: "dot" };
    expect((symbolPoints(seriesPoints(open, "Line", "#f00"), open, "#f00", resolve) as { qzPaint?: PaintSpec }).qzPaint?.fill).toBeNull();
    const kind: SeriesStyle = { marker: true, markerShape: "circle", markerKind: "hexagon", markerInterior: "cross" };
    expect((symbolPoints(seriesPoints(kind, "Line", "#f00"), kind, "#f00", resolve) as { qzPaint?: PaintSpec }).qzPaint?.shape).toBe("hexagon");
  });
});

describe("the sprite", () => {
  const paint = (spec: Partial<PaintSpec>, k = 1) => {
    const calls = recorder();
    sprite({ ...SPEC, size: 10 + Math.random() * 1e-9, ...spec }, k); // a fresh key each time
    return calls;
  };
  const fills = (calls: Call[]) => calls.filter((c) => c[0] === "set fillStyle").map((c) => c[1]);

  it("a half is the fill colour as the body and the edge colour over the named side, clipped to the shape", () => {
    const left = paint({ interior: "halfleft" });
    expect(fills(left)).toEqual(["#ff0000", "#000000"]);
    expect(left.some((c) => c[0] === "clip")).toBe(true);
    const rect = left.find((c) => c[0] === "fillRect")!;
    expect(rect[1]).toBe(0); // from the middle to the right: the left half stays the fill colour
    const right = paint({ interior: "halfright" }).find((c) => c[0] === "fillRect")!;
    expect(right[1]).toBeLessThan(0);
    const top = paint({ interior: "halftop" }).find((c) => c[0] === "fillRect")!;
    expect(top[2]).toBe(0); // the edge colour is the bottom half
    const bottom = paint({ interior: "halfbottom" }).find((c) => c[0] === "fillRect")!;
    expect(bottom[2]).toBeLessThan(0);
  });

  it("a plus and a cross are lines in the edge colour over the fill body; an open symbol has no body fill", () => {
    const plus = paint({ interior: "plus" });
    expect(plus.filter((c) => c[0] === "stroke").length).toBe(3); // two lines and the outline
    expect(fills(plus)).toEqual(["#ff0000", "#000000"]); // the body, then the edge colour (also the lines)
    expect(paint({ interior: "cross" }).filter((c) => c[0] === "lineTo").length).toBeGreaterThan(plus.filter((c) => c[0] === "lineTo").length - 1);
    expect(fills(paint({ interior: "plus", fill: null }))).toEqual(["#000000"]); // no body fill
    expect(paint({ interior: "dot" }).some((c) => c[0] === "arc")).toBe(true);
  });

  it("Origin's dot centre is a dot as wide as the automatic edge, 8 % of the size, and never under a device pixel (F-1800)", () => {
    const radius = (calls: Call[]) => calls.filter((c) => c[0] === "arc").map((c) => c[3] as number);
    const big = radius(paint({ shape: "square", interior: "smalldot", size: 100 }));
    expect(big).toEqual([4]); // half of 100 px times 0.08
    expect(radius(paint({ shape: "square", interior: "dot", size: 100 }))).toEqual([15]);
    expect(radius(paint({ shape: "square", interior: "smalldot", size: 5 }))).toEqual([0.5]);
  });

  it("an edge width of 0 draws no outline; the sprite grows with the device pixel ratio", () => {
    expect(paint({ interior: "plus", edgeW: 0 }).filter((c) => c[0] === "stroke").length).toBe(2);
    recorder();
    const a = sprite({ ...SPEC, size: 11.5 }, 1);
    const b = sprite({ ...SPEC, size: 11.5 }, 2);
    expect(b.half).toBeGreaterThan(a.half * 1.5);
    expect(sprite({ ...SPEC, size: 11.5 }, 1).canvas).toBe(a.canvas); // memoised by value
  });
});

describe("the plugin", () => {
  function run(spec: PaintSpec, xs: (number | null)[], ys: (number | null)[]) {
    const stamps: [number, number][] = [];
    recorder();
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (t, k: string) => (k === "drawImage" ? (_c: unknown, x: number, y: number) => stamps.push([x, y]) : (k in t ? t[k] : () => {})),
      set: (t, k: string, v) => { t[k] = v; return true; },
    });
    const u = {
      ctx, bbox: { left: 0, top: 0, width: 200, height: 100 }, data: [xs, ys], series: [{}, { scale: "y", points: { show: false, qzPaint: spec } }],
      valToPos: (v: number, scale: string) => (scale === "x" ? v * 10 : 100 - v * 10),
    };
    const [plugin] = painterPlugins([{ marker: true, markerInterior: "plus" }]);
    (plugin.hooks.draw as (u: never) => void)(u as never);
    return stamps;
  }

  it("stamps each drawn point once at its centre, skips holes and honours every-N", () => {
    const { half } = (recorder(), sprite({ ...SPEC, size: 12.5 }, 1));
    const plain = run({ ...SPEC, size: 12.5 }, [1, 2, 3, 4], [1, null, 3, 4]);
    expect(plain).toEqual([[10 - half, 90 - half], [30 - half, 70 - half], [40 - half, 60 - half]]);
    expect(run({ ...SPEC, size: 12.5, every: 2 }, [1, 2, 3, 4], [1, 2, 3, 4]).length).toBe(2);
  });

  it("jitter moves a row by a fixed share of the plot, the same on every draw, and none without it", () => {
    const base = run({ ...SPEC, size: 12.5 }, [1, 2, 3], [1, 2, 3]);
    const a = run({ ...SPEC, size: 12.5, jx: 0.1, jy: 0.05 }, [1, 2, 3], [1, 2, 3]);
    expect(run({ ...SPEC, size: 12.5, jx: 0.1, jy: 0.05 }, [1, 2, 3], [1, 2, 3])).toEqual(a);
    a.forEach(([x, y], i) => {
      expect(Math.abs(x - base[i][0])).toBeLessThanOrEqual(20 + 1); // up to 10 % of the 200 px wide plot, rounded
      expect(Math.abs(y - base[i][1])).toBeLessThanOrEqual(5 + 1);
    });
    expect(a.some(([x], i) => x !== base[i][0])).toBe(true);
    expect(run({ ...SPEC, size: 12.5, jx: 0.1 }, [1, 2, 3], [1, 2, 3]).map((p) => p[1])).toEqual(base.map((p) => p[1])); // X only: Y unchanged
  });

  it("registers nothing for a plot without any such series", () => {
    expect(painterPlugins([{ marker: true }, undefined])).toEqual([]);
    expect(painterPlugins(undefined)).toEqual([]);
  });
});

// The real stage path: a style with an inside reaches uPlot's series as a painter series, and the marks plugin list carries the painter.
import { beforeAll } from "vitest";
import type uPlot from "uplot";

import { loadMarks } from "./marksLoader";
import { marksPlugins } from "./marksImpl";
import { buildColumns, composeDisplayPayload, effectiveChannels } from "./plotdata";
import { defaultPlotView, type PlotView } from "./plotview";
import type { Dataset } from "./types";
import { buildSeriesDefs } from "./uplotSeries";

describe("the stage", () => {
  beforeAll(async () => {
    await loadMarks();
  });
  const DS: Dataset = { id: "d1", name: "d", data: { time: [0, 1, 2], values: [[1], [2], [3]], labels: ["S"], units: [""], metadata: {} } };
  const def = (style: SeriesStyle) => {
    const view: PlotView = { ...defaultPlotView(), yKeys: [0], seriesStyles: { 0: style } };
    const channels = effectiveChannels(DS.data, view.yKeys, view.xKey, DS.channelRoles, view.seriesOrder);
    const payload = composeDisplayPayload(buildColumns(DS.data, null, view.xKey, channels), {
      id: DS.id, waterfall: 0, dropped: new Set(), excludedDisplay: "hide", fitOverlay: null, baselineOverlay: null, peakOverlay: null, derivOverlay: null, selection: null,
    });
    return buildSeriesDefs(payload, { seriesStyles: [style] }, ["S"], true, { accentColor: "#00f", inkColor: "#eef0f6", inkDimColor: "#888", isDarkBg: true }).series[1] as uPlot.Series;
  };

  it("an inside or a jitter makes a painter series with the resolved colours; a plain symbol stays a native one", () => {
    const half = def({ marker: true, markerShape: "square", markerInterior: "halfleft", markerEdge: "#112233", markerFillColor: "#ffaa00", jitterX: 0.05 });
    const spec = (half.points as { qzPaint?: PaintSpec }).qzPaint;
    expect(half.points?.show).toBe(false);
    expect(spec).toMatchObject({ shape: "square", interior: "halfleft", jx: 0.05 });
    expect(spec?.edge).toMatch(/^#|rgb|color-mix|var/);
    const plain = def({ marker: true, markerShape: "square" });
    expect(plain.points?.show).toBe(true);
    expect(plain.points).not.toHaveProperty("qzPaint");
  });

  it("marksPlugins registers the painter for those styles only", () => {
    expect(marksPlugins([{ marker: true, markerInterior: "plus" }]).length).toBeGreaterThan(marksPlugins([{ marker: true }]).length);
  });
});
