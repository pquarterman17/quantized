// What the drag tools DRAW on a turned plot, and their handle hit tests on a HiDPI screen. The tool's own draw hooks run
// on a real uPlot built by `buildOpts` (upright and turned, same data), with the plot's canvas swapped for a recorder
// that tracks the transform, so each assertion is in canvas pixels as the user sees them: a point is drawn where the
// plot places that value, and an X band is a horizontal stripe across the turned plot's full width.
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  class NoopPath extends (globalThis as unknown as { Path2D: new () => object }).Path2D {
    moveTo() {}
    lineTo() {}
    addPath() {}
    rect() {}
    arc() {}
    closePath() {}
    bezierCurveTo() {}
  }
  (globalThis as { Path2D?: unknown }).Path2D = NoopPath;
  const mq = { matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} };
  window.matchMedia ??= (() => mq) as unknown as typeof window.matchMedia;
});

import uPlot from "uplot";

import { loadGadgetPlugins, loadToolPlugins } from "./axisExtrasHook";
import { fwhm } from "./peakwidth";
import type { PlotPayload } from "./plotdata";
import { buildOpts, type BuildOptsArgs } from "./uplotOpts";
import { orientTurnSettled } from "./uplotOrient";
import { dataToPx } from "./uplotPointerPx";

const X = Array.from({ length: 101 }, (_, i) => i / 10);
const Y = X.map((x) => 0.5 + 5 * Math.exp(-((x - 5) ** 2) / 2));
const payload: PlotPayload = { data: [X, Y] as PlotPayload["data"], series: [{ label: "y", unit: "" }], xLabel: "x", xUnit: "" };

type M = [number, number, number, number, number, number];
const mul = (m: M, n: M): M => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];
const apply = (m: M, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

/** A canvas that records what it draws in canvas pixels, with the transform. */
function recorder() {
  let m: M = [1, 0, 0, 1, 0, 0];
  const stack: M[] = [];
  const segs: number[][] = [];
  const rects: number[][] = [];
  const points: number[][] = [];
  let pen: [number, number] = [0, 0];
  const ctx: Record<string, unknown> = {
    textAlign: "left", textBaseline: "alphabetic",
    save: () => void stack.push(m),
    restore: () => void (m = stack.pop() ?? m),
    transform: (a: number, b: number, c: number, d: number, e: number, f: number) => void (m = mul(m, [a, b, c, d, e, f])),
    setTransform: (a: number, b: number, c: number, d: number, e: number, f: number) => void (m = [a, b, c, d, e, f]),
    moveTo: (x: number, y: number) => void (pen = apply(m, x, y)),
    lineTo: (x: number, y: number) => {
      const p = apply(m, x, y);
      segs.push([pen[0], pen[1], p[0], p[1]]);
      pen = p;
    },
    rect: (x: number, y: number, w: number, h: number) => {
      const [a, b] = apply(m, x, y);
      const [c, d] = apply(m, x + w, y + h);
      rects.push([Math.min(a, c), Math.min(b, d), Math.abs(c - a), Math.abs(d - b)]);
    },
    fillRect: (x: number, y: number, w: number, h: number) => (ctx.rect as (...a: number[]) => void)(x, y, w, h),
    arc: (x: number, y: number) => void points.push(apply(m, x, y)),
  };
  const proxied = new Proxy(ctx, { get: (t, p) => (p in t ? t[p as string] : () => undefined), set: (t, p, v) => ((t[p as string] = v), true) });
  return { ctx: proxied as unknown as CanvasRenderingContext2D, segs, rects, points };
}

const near = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 0.05);
const hasRect = (r: { rects: number[][] }, want: number[]) => r.rects.some((x) => near(x, want));
const hasPoint = (r: { points: number[][] }, want: number[]) => r.points.some((x) => near(x, want));
const hasSeg = (r: { segs: number[][] }, [a, b, c, d]: number[]) =>
  r.segs.some((s) => near(s, [a, b, c, d]) || near(s, [c, d, a, b]));
const hasEnd = (r: { segs: number[][] }, [a, b]: number[]) => r.segs.some((s) => near([s[2], s[3]], [a, b]));

const live: uPlot[] = [];
const tick = () => new Promise((r) => setTimeout(r, 0));
const setDpr = (v: number) => Object.defineProperty(window, "devicePixelRatio", { value: v, configurable: true });

async function mount(turned: boolean, extra: Partial<BuildOptsArgs> & { tool: BuildOptsArgs["tool"] }, dpr = 1): Promise<uPlot> {
  setDpr(dpr);
  const opts = buildOpts(payload, { width: 600, height: 400, xScale: "linear", yScale: "linear", onReadout: vi.fn(), linearPaths: uPlot.paths.linear!(), exchangeXY: turned, ...extra });
  (opts as { pxRatio?: number }).pxRatio = dpr;
  const u = new uPlot(opts, payload.data, document.body.appendChild(document.createElement("div")));
  live.push(u);
  await tick();
  const [w, h] = [u.bbox.width / dpr, u.bbox.height / dpr]; // the plot area in CSS px
  Object.defineProperty(u.over, "clientWidth", { value: w });
  Object.defineProperty(u.over, "clientHeight", { value: h });
  const box = { left: 0, top: 0, right: w, bottom: h, width: w, height: h, x: 0, y: 0 };
  u.over.getBoundingClientRect = () => ({ ...box, toJSON: () => box });
  expect(u.scales.x.ori).toBe(turned ? 1 : 0);
  return u;
}

function drag(u: uPlot, [xa, ya]: [number, number], [xb, yb]: [number, number]): void {
  const [ax, ay] = dataToPx(u, xa, ya, "y");
  const [bx, by] = dataToPx(u, xb, yb, "y");
  u.over.dispatchEvent(new MouseEvent("mousedown", { button: 0, clientX: ax, clientY: ay, bubbles: true }));
  for (const [mx, my] of [[(ax + bx) / 2, (ay + by) / 2], [bx, by]]) {
    const e = new MouseEvent("mousemove", { clientX: mx, clientY: my, bubbles: true });
    Object.defineProperty(e, "movementX", { value: 1 });
    u.over.dispatchEvent(e);
  }
  document.dispatchEvent(new MouseEvent("mouseup", { clientX: bx, clientY: by, bubbles: true }));
}

/** Run the plot's draw hooks (the tool plugins') against a recording canvas. */
function drawn(u: uPlot) {
  const rec = recorder();
  (u as unknown as { ctx: unknown }).ctx = rec.ctx;
  for (const h of (u.hooks.draw ?? []) as ((u: uPlot) => void)[]) h(u);
  return rec;
}

/** Canvas px of data point (x, y) on `u`: X vertical on a turned plot, horizontal otherwise. */
const cpx = (u: uPlot, x: number, y: number): [number, number] => {
  const [a, b] = [u.valToPos(x, "x", true), u.valToPos(y, "y", true)];
  return u.scales.x.ori === 1 ? [b, a] : [a, b];
};

/** The canvas line of X = x across the plot: vertical when upright, horizontal when turned. */
function xLine(u: uPlot, x: number): number[] {
  const { left, top, width, height } = u.bbox;
  const [px, py] = cpx(u, x, 0);
  return u.scales.x.ori === 1 ? [left, py, left + width, py] : [px, top, px, top + height];
}
/** The canvas stripe of X in [x0, x1]: full height when upright, full width when turned. */
function xBand(u: uPlot, x0: number, x1: number): number[] {
  const { left, top, width, height } = u.bbox;
  const [a, b] = [cpx(u, x0, 0), cpx(u, x1, 0)];
  return u.scales.x.ori === 1
    ? [left, Math.min(a[1], b[1]), width, Math.abs(b[1] - a[1])]
    : [Math.min(a[0], b[0]), top, Math.abs(b[0] - a[0]), height];
}

beforeAll(async () => {
  await Promise.all([loadToolPlugins(), loadGadgetPlugins(), orientTurnSettled]);
});
afterEach(() => {
  live.splice(0).forEach((u) => u.destroy());
  setDpr(1);
});

const both = [false, true] as const;

describe("what the drag tools draw on a turned plot", () => {
  it("Measure: the segment and its end dots sit at the data points' own canvas positions", async () => {
    for (const turned of both) {
      const u = await mount(turned, { tool: "measure", onMeasure: vi.fn() });
      drag(u, [3, 1], [6, 4]);
      const r = drawn(u);
      const [a, b] = [cpx(u, 3, 1), cpx(u, 6, 4)];
      expect(hasSeg(r, [...a, ...b])).toBe(true);
      expect(hasPoint(r, a) && hasPoint(r, b)).toBe(true);
    }
  });

  it("Region stats: the band is a full-height stripe upright and a full-width stripe turned, with an edge line at each end", async () => {
    for (const turned of both) {
      const u = await mount(turned, { tool: "stats", onStats: vi.fn() });
      drag(u, [3.55, 1], [6.45, 1]);
      const r = drawn(u);
      expect(hasRect(r, xBand(u, 3.55, 6.45))).toBe(true);
      expect(hasSeg(r, xLine(u, 3.55)) && hasSeg(r, xLine(u, 6.45))).toBe(true);
    }
  });

  it("Integrate: the band's edges and the shaded trace follow X along its own axis", async () => {
    for (const turned of both) {
      const u = await mount(turned, { tool: "integ", integral: { xlo: 3, xhi: 6.5, area: 0 } });
      const r = drawn(u);
      expect(hasSeg(r, xLine(u, 3)) && hasSeg(r, xLine(u, 6.5))).toBe(true);
      for (const i of [31, 40, 50, 64]) expect(hasEnd(r, cpx(u, X[i], Y[i]))).toBe(true); // the trace inside the band
      expect(hasEnd(r, cpx(u, 2, Y[20]))).toBe(false); // and none outside it
    }
  });

  it("Peak / FWHM: the half-max bar, the centre line and the apex dot are placed by their data values", async () => {
    const res = fwhm(X, Y, 2.05, 7.95)!;
    for (const turned of both) {
      const u = await mount(turned, { tool: "fwhm", fwhmResult: res });
      const r = drawn(u);
      expect(hasSeg(r, [...cpx(u, res.x1, res.half), ...cpx(u, res.x2, res.half)])).toBe(true);
      const { left, top, height } = u.bbox;
      const apex = cpx(u, res.center, res.height);
      expect(hasSeg(r, turned ? [apex[0], apex[1], left, apex[1]] : [apex[0], apex[1], apex[0], top + height])).toBe(true);
      expect(hasPoint(r, apex)).toBe(true);
    }
  });

  it("Live fit: the fit band and its edges are a stripe along X, and the cursors gadget draws a line at each X", async () => {
    for (const turned of both) {
      const u = await mount(turned, { tool: "qfit", qfitRoi: [3, 6.5], onRoiChange: vi.fn() });
      const r = drawn(u);
      expect(hasRect(r, xBand(u, 3, 6.5))).toBe(true);
      expect(hasSeg(r, xLine(u, 3)) && hasSeg(r, xLine(u, 6.5))).toBe(true);
      const c = await mount(turned, { tool: "qfit", gadgetMode: "cursors", gadgetCursors: [3, 6.5], onCursorsChange: vi.fn() });
      const rc = drawn(c);
      expect(hasSeg(rc, xLine(c, 3)) && hasSeg(rc, xLine(c, 6.5))).toBe(true);
    }
  });
});

describe("a Live fit edge resize, on a HiDPI screen", () => {
  for (const dpr of [1, 2]) {
    for (const turned of both) {
      it(`drags the left edge of the fit band from X=3 to X=2 (devicePixelRatio ${dpr}, ${turned ? "turned" : "upright"})`, async () => {
        const onRoiChange = vi.fn();
        const u = await mount(turned, { tool: "qfit", qfitRoi: [3, 6.5], onRoiChange }, dpr);
        drag(u, [3, 1], [2, 1]);
        const roi = onRoiChange.mock.calls[onRoiChange.mock.calls.length - 1][0] as [number, number];
        expect(roi[0]).toBeCloseTo(2, 1); // the edge moved; a miss would have started a new band
        expect(roi[1]).toBeCloseTo(6.5, 6); // the other edge stays exactly where it was
      });

      it(`drags a cursor of the paired-cursors gadget from X=3 to X=2 (devicePixelRatio ${dpr}, ${turned ? "turned" : "upright"})`, async () => {
        const onCursorsChange = vi.fn();
        const u = await mount(turned, { tool: "qfit", gadgetMode: "cursors", gadgetCursors: [3, 6.5], onCursorsChange }, dpr);
        drag(u, [3, 1], [2, 1]);
        const c = onCursorsChange.mock.calls[onCursorsChange.mock.calls.length - 1][0] as [number, number];
        expect(c[0]).toBeCloseTo(2, 1);
        expect(c[1]).toBeCloseTo(6.5, 6);
      });
    }
  }
});
