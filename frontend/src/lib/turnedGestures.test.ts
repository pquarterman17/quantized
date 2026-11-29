// Gestures on a TURNED plot (horizontal bars, Plot > Exchange X-Y axes: X runs up the side): wheel zoom and the drag
// editing of reference lines. Each test drives the real event on a real uPlot built by `buildOpts`, twice over the same
// data and the same data-space gesture (upright, then turned), and demands the same result. uPlot reads the device
// pixel ratio once, at load, so jsdom plots are always at ratio 1; both gestures read CSS px only (the wheel scales
// about the cursor in CSS px, the line drag goes through posToVal), so they carry no device-pixel arithmetic to pin.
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
import type { PlotPayload } from "./plotdata";
import { regionDecorSettled } from "./regionDecorLoader";
import { buildOpts, type BuildOptsArgs } from "./uplotOpts";
import { orientTurnSettled } from "./uplotOrient";
import { dataToPx } from "./uplotPointerPx";

const X = Array.from({ length: 101 }, (_, i) => i / 10);
const Y = X.map((x) => 0.5 + 5 * Math.exp(-((x - 5) ** 2) / 2));
const payload: PlotPayload = { data: [X, Y] as PlotPayload["data"], series: [{ label: "y", unit: "" }], xLabel: "x", xUnit: "" };

const live: uPlot[] = [];
const tick = () => new Promise((r) => setTimeout(r, 0));

async function mount(turned: boolean, extra: Partial<BuildOptsArgs>, data: PlotPayload = payload): Promise<uPlot> {
  const opts = buildOpts(data, {
    width: 600, height: 400, xScale: "linear", yScale: "linear", tool: "zoom", onReadout: vi.fn(),
    linearPaths: uPlot.paths.linear!(), exchangeXY: turned, ...extra,
  });
  const u = new uPlot(opts, data.data, document.body.appendChild(document.createElement("div")));
  live.push(u);
  await tick();
  // jsdom lays nothing out: the plot area is uPlot's own bbox (ratio 1).
  const [w, h] = [u.bbox.width, u.bbox.height];
  Object.defineProperty(u.over, "clientWidth", { value: w });
  Object.defineProperty(u.over, "clientHeight", { value: h });
  const box = { left: 0, top: 0, right: w, bottom: h, width: w, height: h, x: 0, y: 0 };
  u.over.getBoundingClientRect = () => ({ ...box, toJSON: () => box });
  expect(u.scales.x.ori).toBe(turned ? 1 : 0);
  return u;
}

const lim = (u: uPlot, k: string): [number, number] => [u.scales[k].min!, u.scales[k].max!];
const both = [false, true] as const;

beforeAll(async () => {
  await Promise.all([loadToolPlugins(), loadGadgetPlugins(), orientTurnSettled, regionDecorSettled]);
});
afterEach(() => live.splice(0).forEach((u) => u.destroy()));

describe("wheel zoom on a turned plot", () => {
  const STEP = 1.18; // wheelZoomPlugin's notch

  // The zoomed range about data point d, from the formula, not from the plugin: each edge moves 1/STEP of the way.
  const about = ([lo, hi]: [number, number], d: number): [number, number] => [d - (d - lo) / STEP, d + (hi - d) / STEP];

  {
    it(`zooms both axes about the cursor's DATA point, as upright does`, async () => {
      const out: number[][] = [];
      for (const turned of both) {
        const u = await mount(turned, { wheelZoom: true });
        const [bx, by] = [lim(u, "x"), lim(u, "y")];
        const [dx, dy] = [3, 2]; // the data point under the cursor
        const [cx, cy] = dataToPx(u, dx, dy, "y");
        u.over.dispatchEvent(new WheelEvent("wheel", { deltaY: -100, clientX: cx, clientY: cy, cancelable: true }));
        await tick();
        const [ax, ay] = [lim(u, "x"), lim(u, "y")];
        about(bx, dx).forEach((v, i) => expect(ax[i]).toBeCloseTo(v, 6));
        about(by, dy).forEach((v, i) => expect(ay[i]).toBeCloseTo(v, 6));
        out.push([...ax, ...ay]);
      }
      out[0].forEach((v, i) => expect(out[1][i]).toBeCloseTo(v, 6));
    });
  }

  it("zooms out on a wheel down, and the modifiers keep their axes (Ctrl = X only, Shift = Y only)", async () => {
    for (const turned of both) {
      const u = await mount(turned, { wheelZoom: true });
      const [bx, by] = [lim(u, "x"), lim(u, "y")];
      const [cx, cy] = dataToPx(u, 4, 3, "y");
      const wheel = (init: WheelEventInit) =>
        u.over.dispatchEvent(new WheelEvent("wheel", { clientX: cx, clientY: cy, cancelable: true, ...init }));
      wheel({ deltaY: 100, ctrlKey: true }); // out, X only
      await tick();
      expect(lim(u, "y")).toEqual(by);
      const [ox0, ox1] = lim(u, "x");
      expect(ox1 - ox0).toBeCloseTo((bx[1] - bx[0]) * STEP, 6);
      wheel({ deltaY: 100, shiftKey: true }); // out, Y only
      await tick();
      expect(lim(u, "x")).toEqual([ox0, ox1]);
      const [oy0, oy1] = lim(u, "y");
      expect(oy1 - oy0).toBeCloseTo((by[1] - by[0]) * STEP, 6);
    }
  });
});

const ramp: PlotPayload = { ...payload, data: [X, X.map((x) => x * 2)] as PlotPayload["data"] };

describe("an X-only or Y-only wheel zoom leaves the other axis's range exactly as it was", () => {
  // Pass 18, U: Y is auto-ranged, and a narrower X window re-fit it (a zoom in left [0, 4.6], out [-0.5, 4.6]).
  it("holds Y under Ctrl (zoom in and out) and X under Shift, upright and turned", async () => {
    for (const turned of both) {
      const u = await mount(turned, { wheelZoom: true }, ramp); // a ramp: Y's auto range follows the X window
      const [cx, cy] = dataToPx(u, 7, 7, "y");
      const wheel = (init: WheelEventInit) =>
        u.over.dispatchEvent(new WheelEvent("wheel", { clientX: cx, clientY: cy, cancelable: true, ...init }));
      const y0 = lim(u, "y");
      for (const deltaY of [-100, -100, 100, 100, 100]) {
        wheel({ deltaY, ctrlKey: true });
        await tick();
        expect(lim(u, "y")).toEqual(y0);
      }
      const x1 = lim(u, "x");
      expect(x1[1] - x1[0]).not.toBeCloseTo(10, 3);
      for (const deltaY of [-100, 100]) {
        wheel({ deltaY, shiftKey: true });
        await tick();
        expect(lim(u, "x")).toEqual(x1);
      }
    }
  });
});

describe("dragging a reference line on a turned plot", () => {
  const lines = [{ id: "rx", axis: "x" as const, value: 5 }, { id: "ry", axis: "y" as const, value: 2 }];

  {
    it(`stores the DATA value under the pointer, X and Y, as upright does`, async () => {
      const stored: [string, number][][] = [];
      for (const turned of both) {
        const onRefLineMove = vi.fn();
        const u = await mount(turned, { tool: "pointer", refLines: lines, onRefLineMove });
        const grab = (id: string, from: [number, number], to: [number, number]) => {
          const [ax, ay] = dataToPx(u, ...from, "y");
          const [bx, by] = dataToPx(u, ...to, "y");
          u.over.dispatchEvent(new MouseEvent("mousedown", { button: 0, clientX: ax, clientY: ay, bubbles: true, cancelable: true }));
          document.dispatchEvent(new MouseEvent("mousemove", { clientX: bx, clientY: by }));
          document.dispatchEvent(new MouseEvent("mouseup", { clientX: bx, clientY: by }));
          expect(onRefLineMove).toHaveBeenLastCalledWith(id, expect.any(Number));
        };
        grab("rx", [5, 1], [7, 1]); // the X line, picked on its own coordinate (x = 5), dragged to x = 7
        grab("ry", [9, 2], [9, 4]); // the Y line, picked at y = 2, dragged to y = 4
        const calls = onRefLineMove.mock.calls as [string, number][];
        expect(calls).toHaveLength(2);
        expect(calls[0][1]).toBeCloseTo(7, 1);
        expect(calls[1][1]).toBeCloseTo(4, 1);
        stored.push(calls);
      }
      stored[0].forEach(([, v], i) => expect(stored[1][i][1]).toBeCloseTo(v, 6));
    });
  }

  it("ignores a press off every line (it stays a box zoom) and shows the resize cursor along the drag axis", async () => {
    for (const turned of both) {
      const onRefLineMove = vi.fn();
      const u = await mount(turned, { tool: "pointer", refLines: lines, onRefLineMove });
      const [fx, fy] = dataToPx(u, 2, 3.5, "y"); // far from x = 5 and y = 2
      u.over.dispatchEvent(new MouseEvent("mousedown", { button: 0, clientX: fx, clientY: fy, bubbles: true, cancelable: true }));
      document.dispatchEvent(new MouseEvent("mouseup", { clientX: fx, clientY: fy }));
      expect(onRefLineMove).not.toHaveBeenCalled();
      const [lx, ly] = dataToPx(u, 5, 3.5, "y");
      u.over.dispatchEvent(new MouseEvent("mousemove", { clientX: lx, clientY: ly, bubbles: true }));
      // The X line is vertical upright (drags sideways) and horizontal turned (drags up and down).
      expect(u.over.style.cursor).toBe(turned ? "ns-resize" : "ew-resize");
    }
  });
});
