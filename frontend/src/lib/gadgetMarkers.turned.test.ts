// The curve-measurement gadget's markers on a TURNED plot (Plot > Exchange X-Y axes, horizontal bars): the ring at a
// measured point and the dashed guide at a level are drawn where the DATA is, through the upright view every overlay
// gets (lib/uplotTurn.ts), instead of being hidden. The plot is real (`buildOpts` + uPlot); only the canvas is a
// recorder that tracks the transform, so the geometry is read in canvas pixels, upright against turned.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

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

import { useApp } from "../store/useApp";
import { loadGadgetPlugins } from "./axisExtrasHook";
import type { GadgetMeasure } from "./gadgetMeasure";
import type { PlotPayload } from "./plotdata";
import type { Dataset } from "./types";
import { buildOpts } from "./uplotOpts";
import { orientTurnSettled } from "./uplotOrient";

const X = [0, 1, 2, 3, 4];
const Y = X.map((x) => x * 2);
const ds: Dataset = {
  id: "a", name: "A",
  data: { time: X, values: Y.map((y) => [y]), labels: ["V"], units: ["V"], metadata: {} },
};
const payload: PlotPayload = { data: [X, Y] as PlotPayload["data"], series: [{ label: "V", unit: "V" }], xLabel: "t", xUnit: "s" };
const LEVEL = 5; // y = 2x crosses it at x = 2.5
const measure = (): GadgetMeasure => ({
  mode: "levelcrossing", auto: false,
  units: { x: "s", y: "", yB: "" },
  source: { id: "a", computedOn: "f", roi: [0, 4], a: { yKey: 0, xKey: null }, b: null, bSheet: null, rows: null },
  r: { level: LEVEL, hysteresis: 0, crossings: [{ x: 2.5, direction: "rising" }], n_points: 5, dropped: 0, merged_duplicates: 0 },
} as GadgetMeasure);

type M = [number, number, number, number, number, number];
const mul = (m: M, n: M): M => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];
const apply = (m: M, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

/** A canvas that records rings and line segments in canvas pixels, with the transform. */
function recorder() {
  let m: M = [1, 0, 0, 1, 0, 0];
  const stack: M[] = [];
  const segs: number[][] = [];
  const rings: number[][] = [];
  let pen: [number, number] = [0, 0];
  const ctx: Record<string, unknown> = {
    save: () => void stack.push(m),
    restore: () => void (m = stack.pop() ?? m),
    transform: (a: number, b: number, c: number, d: number, e: number, f: number) => void (m = mul(m, [a, b, c, d, e, f])),
    moveTo: (x: number, y: number) => void (pen = apply(m, x, y)),
    lineTo: (x: number, y: number) => {
      const p = apply(m, x, y);
      segs.push([pen[0], pen[1], p[0], p[1]]);
      pen = p;
    },
    arc: (x: number, y: number) => void rings.push(apply(m, x, y)),
  };
  const proxied = new Proxy(ctx, { get: (t, p) => (p in t ? t[p as string] : () => undefined), set: (t, p, v) => ((t[p as string] = v), true) });
  return { ctx: proxied as unknown as CanvasRenderingContext2D, segs, rings };
}

const live: uPlot[] = [];
const tick = () => new Promise((r) => setTimeout(r, 0));

async function mount(turned: boolean): Promise<uPlot> {
  useApp.setState({
    datasets: [ds], activeId: "a", xKey: null, yKeys: [0], y2Keys: [], seriesOrder: null, hiddenChannels: [],
    exchangeXY: turned, seriesStyles: {}, waterfall: 0, waterfallDx: 0, gadgetMeasure: measure(),
  });
  const opts = buildOpts(payload, {
    width: 600, height: 400, xScale: "linear", yScale: "linear", onReadout: vi.fn(), linearPaths: uPlot.paths.linear!(),
    exchangeXY: turned, tool: "qfit", gadgetMode: "levelcrossing",
  });
  const u = new uPlot(opts, payload.data, document.body.appendChild(document.createElement("div")));
  live.push(u);
  await tick();
  expect(u.scales.x.ori).toBe(turned ? 1 : 0);
  return u;
}

/** Run the plot's draw hooks against a recording canvas. */
function drawn(u: uPlot) {
  const rec = recorder();
  (u as unknown as { ctx: unknown }).ctx = rec.ctx;
  for (const h of (u.hooks.draw ?? []) as ((u: uPlot) => void)[]) h(u);
  return rec;
}

const near = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 0.05);

beforeAll(async () => {
  await Promise.all([loadGadgetPlugins(), orientTurnSettled]);
});
beforeEach(() => useApp.setState({ gadgetMeasure: null }));
afterEach(() => live.splice(0).forEach((u) => u.destroy()));

describe("gadget markers on a turned plot", () => {
  for (const turned of [false, true]) {
    it(`${turned ? "turned" : "upright"}: the ring sits on the data point (2.5, ${LEVEL}) and the guide on the level`, async () => {
      const u = await mount(turned);
      const rec = drawn(u);
      const { left, top, width, height } = u.bbox;
      // Where the data point is on the canvas: X vertical on a turned plot, horizontal otherwise.
      const [cx, cy] = [u.valToPos(2.5, "x", true), u.valToPos(LEVEL, "y", true)];
      const at = turned ? [cy, cx] : [cx, cy];
      expect(rec.rings.some((r) => near(r, at))).toBe(true);
      // The level guide spans the plot across the Y axis: horizontal upright, vertical turned.
      const py = u.valToPos(LEVEL, "y", true);
      const guide = turned ? [py, top, py, top + height] : [left, py, left + width, py];
      const [a, b, c, d] = guide; // either direction
      expect(rec.segs.some((s) => near(s, guide) || near(s, [c, d, a, b]))).toBe(true);
    });
  }

  it("a waterfall still hides the lifted curve's markers on a turned plot (only the turn stopped hiding them)", async () => {
    const u = await mount(true);
    useApp.setState({ waterfall: 0.5, yKeys: [0, 0] });
    expect(drawn(u).rings).toHaveLength(1); // the first curve is not lifted
  });
});
