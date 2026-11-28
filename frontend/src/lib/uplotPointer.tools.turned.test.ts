// The drag tools on a TURNED plot (horizontal bars, Plot > Exchange X-Y axes: X runs up the side): Pan, Measure,
// Region stats, Integrate, Peak / FWHM and Live fit. Every test drives the real gesture (mouse events on a real
// uPlot built by `buildOpts`) twice over the same data and the same data-space gesture, once upright and once
// turned, and demands the same numbers; each is also held against an independent computation from the samples.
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
import type { Measurement } from "./measure";
import type { FwhmResult } from "./peakwidth";
import type { PlotPayload } from "./plotdata";
import type { RegionStats } from "./regionStats";
import { buildOpts, type BuildOptsArgs } from "./uplotOpts";
import { orientTurnSettled } from "./uplotOrient";
import { dataToPx } from "./uplotPointerPx";

// A peak on a baseline: y = 0.5 + 5 exp(-(x - 5)^2 / 2), x = 0, 0.1, ..., 10.
const X = Array.from({ length: 101 }, (_, i) => i / 10);
const Y = X.map((x) => 0.5 + 5 * Math.exp(-((x - 5) ** 2) / 2));
const payload: PlotPayload = { data: [X, Y] as PlotPayload["data"], series: [{ label: "y", unit: "" }], xLabel: "x", xUnit: "" };

const live: uPlot[] = [];
const tick = () => new Promise((r) => setTimeout(r, 0)); // uPlot commits on a microtask

async function mount(turned: boolean, extra: Partial<BuildOptsArgs> & { tool: BuildOptsArgs["tool"] }): Promise<uPlot> {
  const opts = buildOpts(payload, { width: 600, height: 400, xScale: "linear", yScale: "linear", onReadout: vi.fn(), linearPaths: uPlot.paths.linear!(), exchangeXY: turned, ...extra });
  const u = new uPlot(opts, payload.data, document.body.appendChild(document.createElement("div")));
  live.push(u);
  await tick();
  Object.defineProperty(u.over, "clientWidth", { value: u.bbox.width });
  Object.defineProperty(u.over, "clientHeight", { value: u.bbox.height });
  const box = { left: 0, top: 0, right: u.bbox.width, bottom: u.bbox.height, width: u.bbox.width, height: u.bbox.height, x: 0, y: 0 };
  u.over.getBoundingClientRect = () => ({ ...box, toJSON: () => box });
  expect(u.scales.x.ori).toBe(turned ? 1 : 0);
  return u;
}

/** A data-space drag, as the pointer makes it on `u`: press at (xa, ya), drag through the midpoint, release at (xb, yb). */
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

const last = <T>(f: { mock: { calls: unknown[][] } }): T => f.mock.calls[f.mock.calls.length - 1][0] as T;
const both = [false, true] as const;

beforeAll(async () => {
  await Promise.all([loadToolPlugins(), loadGadgetPlugins(), orientTurnSettled]);
});
afterEach(() => live.splice(0).forEach((u) => u.destroy()));

describe("Pan on a turned plot", () => {
  it("moves the view by the dragged data distance on both axes, as an upright plot does", async () => {
    const after: number[][] = [];
    for (const turned of both) {
      const u = await mount(turned, { tool: "pan" });
      const before = { x: [u.scales.x.min!, u.scales.x.max!], y: [u.scales.y.min!, u.scales.y.max!] };
      // Drag the point (3, 2) onto (5, 4): the data follows the pointer, so each view edge moves by -2.
      drag(u, [3, 2], [5, 4]);
      await tick();
      const now = { x: [u.scales.x.min!, u.scales.x.max!], y: [u.scales.y.min!, u.scales.y.max!] };
      for (const k of ["x", "y"] as const) {
        expect(now[k][0]).toBeCloseTo(before[k][0] - 2, 1);
        expect(now[k][1]).toBeCloseTo(before[k][1] - 2, 1);
      }
      after.push([...now.x, ...now.y]);
    }
    after[0].forEach((v, i) => expect(after[1][i]).toBeCloseTo(v, 1));
  });
});

describe("Measure on a turned plot", () => {
  it("reports the same dx, dy and slope as an upright plot, from the dragged data points", async () => {
    const got: Measurement[] = [];
    for (const turned of both) {
      const onMeasure = vi.fn();
      const u = await mount(turned, { tool: "measure", onMeasure });
      drag(u, [3, 1], [6, 4]);
      got.push(last<Measurement>(onMeasure));
    }
    for (const m of got) {
      expect([m.x0, m.y0, m.x1, m.y1]).toEqual([expect.closeTo(3, 1), expect.closeTo(1, 1), expect.closeTo(6, 1), expect.closeTo(4, 1)]);
      expect(m.dx).toBeCloseTo(3, 1);
      expect(m.dy).toBeCloseTo(3, 1);
      expect(m.slope).toBeCloseTo(1, 1);
    }
    for (const k of ["x0", "y0", "x1", "y1", "dx", "dy"] as const) expect(got[1][k]).toBeCloseTo(got[0][k], 3);
  });
});

/** Mean, sample std (ddof=1) and median of the samples with x in [lo, hi], computed here, not by the app. */
function summary(lo: number, hi: number) {
  const ys = Y.filter((_, i) => X[i] >= lo && X[i] <= hi);
  const n = ys.length;
  const mean = ys.reduce((a, b) => a + b, 0) / n;
  const std = Math.sqrt(ys.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1));
  const s = [...ys].sort((a, b) => a - b);
  return { n, mean, std, median: n % 2 ? s[n >> 1] : (s[n / 2 - 1] + s[n / 2]) / 2, min: s[0], max: s[n - 1] };
}

describe("Region stats on a turned plot", () => {
  it("summarises the samples inside the dragged X band, as an upright plot does", async () => {
    const got: RegionStats[] = [];
    for (const turned of both) {
      const onStats = vi.fn();
      const u = await mount(turned, { tool: "stats", onStats });
      drag(u, [3.55, 1], [6.45, 1]); // between samples: the same 29 points in either orientation
      got.push(last<RegionStats>(onStats));
    }
    for (const r of got) {
      const want = summary(r.xMin, r.xMax);
      expect(want.n).toBe(29);
      const s = r.series[0];
      expect(s.n).toBe(want.n);
      for (const k of ["mean", "std", "median", "min", "max"] as const) expect(s[k]).toBeCloseTo(want[k], 10);
    }
    expect(got[1].series).toEqual(got[0].series);
  });
});

/** Area of the piecewise-linear trace over [lo, hi] by a fine trapezoid sum of the interpolant, not the app's `trapz`. */
function area(lo: number, hi: number): number {
  const f = (x: number) => {
    const i = Math.min(Math.max(Math.floor(x * 10 + 1e-9), 0), 99);
    return Y[i] + ((Y[i + 1] - Y[i]) * (x - X[i])) / (X[i + 1] - X[i]);
  };
  const n = 20000;
  const h = (hi - lo) / n;
  let sum = 0;
  for (let k = 0; k < n; k++) sum += ((f(lo + h * k) + f(lo + h * (k + 1))) / 2) * h;
  return sum;
}

describe("Integrate on a turned plot", () => {
  it("reports the area under the trace over the dragged X band, as an upright plot does", async () => {
    const got: { xlo: number; xhi: number; area: number }[] = [];
    for (const turned of both) {
      const onIntegrate = vi.fn();
      const u = await mount(turned, { tool: "integ", onIntegrate });
      drag(u, [3, 1], [6.5, 1]);
      got.push(last(onIntegrate));
    }
    for (const r of got) {
      expect(r.xlo).toBeCloseTo(3, 1);
      expect(r.xhi).toBeCloseTo(6.5, 1);
      expect(r.area).toBeCloseTo(area(r.xlo, r.xhi), 6);
    }
    expect(got[1].area).toBeCloseTo(got[0].area, 2);
  });
});

describe("Peak / FWHM on a turned plot", () => {
  it("finds the same peak and width as an upright plot, and the Gaussian's own", async () => {
    const got: FwhmResult[] = [];
    for (const turned of both) {
      const onFwhm = vi.fn();
      const u = await mount(turned, { tool: "fwhm", onFwhm });
      drag(u, [2.05, 1], [7.95, 1]);
      got.push(last<FwhmResult>(onFwhm));
    }
    for (const r of got) {
      expect(r.center).toBeCloseTo(5, 6);
      expect(r.height).toBeCloseTo(5.5, 6);
      expect(r.fwhm).toBeCloseTo(2 * Math.sqrt(2 * Math.LN2), 1); // sigma = 1
    }
    expect(got[1]).toEqual(got[0]);
  });
});

describe("Live fit on a turned plot", () => {
  it("drags out the same fit range as an upright plot", async () => {
    const got: [number, number][] = [];
    for (const turned of both) {
      const onRoiChange = vi.fn();
      const u = await mount(turned, { tool: "qfit", onRoiChange, qfitRoi: null });
      drag(u, [3, 1], [6.5, 1]);
      got.push(last<[number, number]>(onRoiChange));
    }
    for (const r of got) expect(r).toEqual([expect.closeTo(3, 1), expect.closeTo(6.5, 1)]);
    expect(got[1][0]).toBeCloseTo(got[0][0], 3);
    expect(got[1][1]).toBeCloseTo(got[0][1], 3);
  });
});
