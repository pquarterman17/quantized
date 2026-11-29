// Dragging and resizing annotations and shapes on a TURNED plot (horizontal bars, Plot > Exchange X-Y axes). Each test
// drives the real mouse events on a real uPlot built by `buildOpts` with the real plugins, twice over the same data and
// the same data-space gesture (upright, then turned), and demands the same stored result. The pointer is placed from
// the CANVAS position of the data point (uPlot's own `valToPos`), which is where the draw puts it, not from the
// plugin's own geometry. jsdom plots are at pixel ratio 1 and the root is not laid out, so a client position IS a
// canvas pixel.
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

import { annotationLayout } from "./annotationGeometry";
import { annotationsSettled } from "./annotationsLoader";
import type { PlotPayload } from "./plotdata";
import { regionDecorSettled } from "./regionDecorLoader";
import { shapesSettled } from "./shapesLoader";
import type { Annotation, Shape } from "./types";
import { buildOpts, type BuildOptsArgs } from "./uplotOpts";
import { orientTurnSettled } from "./uplotOrient";
import { turnedFrame, uprightView } from "./uplotTurnView";

const X = Array.from({ length: 101 }, (_, i) => i / 10);
const Y = X.map((x) => 0.5 + 5 * Math.exp(-((x - 5) ** 2) / 2));
const payload: PlotPayload = { data: [X, Y] as PlotPayload["data"], series: [{ label: "y", unit: "" }], xLabel: "x", xUnit: "" };
const live: uPlot[] = [];
const tick = () => new Promise((r) => setTimeout(r, 0));
const both = [false, true] as const;

async function mount(turned: boolean, extra: Partial<BuildOptsArgs>): Promise<uPlot> {
  const opts = buildOpts(payload, {
    width: 600, height: 400, xScale: "linear", yScale: "linear", tool: "pointer", onReadout: vi.fn(),
    linearPaths: uPlot.paths.linear!(), exchangeXY: turned, ...extra,
  });
  const u = new uPlot(opts, payload.data, document.body.appendChild(document.createElement("div")));
  live.push(u);
  await tick();
  const [w, h] = [u.bbox.width, u.bbox.height];
  Object.defineProperty(u.over, "clientWidth", { value: w });
  Object.defineProperty(u.over, "clientHeight", { value: h });
  // The plot area sits at its bbox offset inside the (unlaid-out, so zero-origin) root: client px = canvas px.
  const [l, t] = [u.bbox.left, u.bbox.top];
  const box = { left: l, top: t, right: l + w, bottom: t + h, width: w, height: h, x: l, y: t };
  const none = { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0 };
  // A browser reads a DETACHED element (a plot destroyed by a rebuild) as an all-zero rect.
  u.over.getBoundingClientRect = () => (u.root.isConnected ? { ...box, toJSON: () => box } : { ...none, toJSON: () => none });
  expect(u.scales.x.ori).toBe(turned ? 1 : 0);
  return u;
}

/** The canvas pixel of data point (x, y), as the draw puts it: X is the vertical offset on a turned plot. */
const canvasPx = (u: uPlot, x: number, y: number): [number, number] => {
  const [a, b] = [u.valToPos(x, "x", true), u.valToPos(y, "y", true)];
  return u.scales.x.ori === 1 ? [b, a] : [a, b];
};

function drag(u: uPlot, from: [number, number], to: [number, number]): void {
  const mouse = (type: string, [x, y]: [number, number]) => new MouseEvent(type, { button: 0, clientX: x, clientY: y, bubbles: true, cancelable: true });
  u.root.dispatchEvent(mouse("mousedown", from));
  document.dispatchEvent(mouse("mousemove", to));
  document.dispatchEvent(mouse("mouseup", to));
}

beforeAll(async () => {
  await Promise.all([annotationsSettled, shapesSettled, regionDecorSettled, orientTurnSettled]);
});
afterEach(() => live.splice(0).forEach((u) => u.destroy()));

const note: Annotation = { id: "a1", x: 3, y: 2, text: "an annotation with a long label" };

describe("annotation drag and resize on a turned plot", () => {
  it("moves the annotation to the DATA delta of the drag, grabbed on its dot and on its label", async () => {
    const stored: [number, number][] = [];
    for (const grabLabel of [false, true]) {
      for (const turned of both) {
        const onMove = vi.fn();
        const onSelect = vi.fn();
        const u = await mount(turned, { annotations: [note], annotationEdit: { selectedId: null, onMove, onSelect } });
        const [dx, dy] = canvasPx(u, 3, 2);
        // The label sits right of the dot upright, and above it on a turned plot (it is drawn upright at the dot).
        const from: [number, number] = grabLabel ? (turned ? [dx + 20, dy - 12] : [dx + 20, dy - 5]) : [dx, dy];
        const [ex, ey] = canvasPx(u, 6, 4);
        drag(u, from, [from[0] + (ex - dx), from[1] + (ey - dy)]);
        expect(onSelect).toHaveBeenCalledWith("a1");
        expect(onMove).toHaveBeenCalledTimes(1);
        const [id, x, y] = onMove.mock.calls[0] as [string, number, number];
        expect(id).toBe("a1");
        expect(x).toBeCloseTo(6, 1);
        expect(y).toBeCloseTo(4, 1);
        stored.push([x, y]);
      }
    }
    for (const s of stored) {
      expect(s[0]).toBeCloseTo(stored[0][0], 6);
      expect(s[1]).toBeCloseTo(stored[0][1], 6);
    }
  });

  it("clamps a far off-canvas drag to the same edge of the data upright and turned", async () => {
    const out: [number, number][] = [];
    for (const turned of both) {
      const onMove = vi.fn();
      const u = await mount(turned, { annotations: [note], annotationEdit: { selectedId: null, onMove } });
      const [dx, dy] = canvasPx(u, 3, 2);
      // Far past the high end of X: right upright, up the side turned.
      drag(u, [dx, dy], turned ? [dx, dy - 5000] : [dx + 5000, dy]);
      const [, x, y] = onMove.mock.calls[0] as [string, number, number];
      out.push([x, y]);
      // X lands 6 px (the clamp pad) inside the canvas edge: the right one upright, the top one turned.
      const edge = canvasPx(u, x, y);
      expect(turned ? edge[1] : edge[0]).toBeCloseTo(turned ? 6 : u.ctx.canvas.width - 6, 0);
      expect(x).toBeGreaterThan(10); // past the data
    }
    expect(out[1][1]).toBeCloseTo(out[0][1], 6); // Y untouched by a drag along X
  });

  it("resizes from the handle drawn at the label's corner, by the same size", async () => {
    const sizes: number[] = [];
    for (const turned of both) {
      const onResize = vi.fn();
      const u = await mount(turned, { annotations: [note], annotationEdit: { selectedId: "a1", onResize } });
      // The handle is drawn at the layout box's bottom right in the upright view; a turned plot maps that to the canvas.
      const l = annotationLayout(turned ? uprightView(u) : u, note, "12px monospace")!;
      const vh = { x: l.tx + l.textWidth, y: l.ty };
      const [, , , , e, f] = turnedFrame(u).matrix;
      const h: [number, number] = turned ? [e - vh.y, f - vh.x] : [vh.x, vh.y];
      drag(u, h, [h[0], h[1] + 40]);
      expect(onResize).toHaveBeenCalledTimes(1);
      sizes.push((onResize.mock.calls[0] as [string, number])[1]);
    }
    expect(sizes[1]).toBeCloseTo(sizes[0], 6);
    expect(sizes[0]).toBeGreaterThan(12);
  });

  it("does not grab a page-anchored annotation on a turned plot, and still does upright", async () => {
    const page: Annotation = { id: "p1", x: 0.5, y: 0.5, text: "on the page", anchor: "page" };
    const hit: boolean[] = [];
    for (const turned of both) {
      const onSelect = vi.fn();
      const u = await mount(turned, { annotations: [page], annotationEdit: { selectedId: null, onSelect } });
      const [cw, ch] = [u.ctx.canvas.width, u.ctx.canvas.height];
      drag(u, [cw / 2, ch / 2], [cw / 2, ch / 2]);
      hit.push(onSelect.mock.calls.some((c) => c[0] === "p1"));
    }
    expect(hit).toEqual([true, false]);
  });
});

const box: Shape = { id: "s1", kind: "rect", x1: 2, y1: 1, x2: 5, y2: 3 };
const line: Shape = { id: "s2", kind: "line", x1: 6, y1: 1, x2: 9, y2: 4 };

describe("shape drag and resize on a turned plot", () => {
  it("moves a rectangle and a line by the data delta of the drag", async () => {
    for (const shape of [box, line]) {
      const stored: number[][] = [];
      for (const turned of both) {
        const onMove = vi.fn();
        const u = await mount(turned, { shapes: [shape], shapeEdit: { selectedId: null, onMove } });
        const start: [number, number] =
          shape.kind === "rect" ? [shape.x1, (shape.y1 + shape.y2) / 2] : [(shape.x1 + shape.x2) / 2, (shape.y1 + shape.y2) / 2];
        const [px, py] = canvasPx(u, ...start);
        const [qx, qy] = canvasPx(u, start[0] + 1.5, start[1] + 0.5);
        drag(u, [px, py], [qx, qy]);
        expect(onMove).toHaveBeenCalledTimes(1);
        const [id, x1, y1, x2, y2] = onMove.mock.calls[0] as [string, number, number, number, number];
        expect(id).toBe(shape.id);
        [x1, y1, x2, y2].forEach((v, i) => expect(Math.abs(v - [shape.x1 + 1.5, shape.y1 + 0.5, shape.x2 + 1.5, shape.y2 + 0.5][i])).toBeLessThan(0.15)); // one canvas px of quantisation
        stored.push([x1, y1, x2, y2]);
      }
      stored[0].forEach((v, i) => expect(Math.abs(stored[1][i] - v)).toBeLessThan(0.2)); // canvas px quantise differently per axis length
    }
  });

  it("reshapes every handle of a rectangle to the dragged DATA point (the handle order survives the turn)", async () => {
    // Handles run (x1,y1), (x2,y1), (x2,y2), (x1,y2): each drags its own corner by (+0.5, +0.25).
    const corners: [number, number, "x1" | "x2", "y1" | "y2"][] = [[2, 1, "x1", "y1"], [5, 1, "x2", "y1"], [5, 3, "x2", "y2"], [2, 3, "x1", "y2"]];
    for (const [cx, cy, xf, yf] of corners) {
      const patches: Record<string, number>[] = [];
      for (const turned of both) {
        const onReshape = vi.fn();
        const u = await mount(turned, { shapes: [box], shapeEdit: { selectedId: "s1", onReshape } });
        drag(u, canvasPx(u, cx, cy), canvasPx(u, cx + 0.5, cy + 0.25));
        expect(onReshape).toHaveBeenCalledTimes(1);
        const [id, patch] = onReshape.mock.calls[0] as [string, Record<string, number>];
        expect(id).toBe("s1");
        expect(Object.keys(patch).sort()).toEqual([xf, yf]);
        expect(patch[xf]).toBeCloseTo(cx + 0.5, 1);
        expect(patch[yf]).toBeCloseTo(cy + 0.25, 1);
        patches.push(patch);
      }
      for (const k of Object.keys(patches[0])) expect(patches[1][k]).toBeCloseTo(patches[0][k], 6);
    }
  });

  it("does not grab a page-anchored shape on a turned plot", async () => {
    const page: Shape = { id: "g1", kind: "rect", x1: 0.3, y1: 0.3, x2: 0.7, y2: 0.7, anchor: "page" };
    const hit: boolean[] = [];
    for (const turned of both) {
      const onSelect = vi.fn();
      const u = await mount(turned, { shapes: [page], shapeEdit: { selectedId: null, onSelect } });
      const [cw, ch] = [u.ctx.canvas.width, u.ctx.canvas.height];
      drag(u, [0.3 * cw, 0.5 * ch], [0.3 * cw, 0.5 * ch]); // on its left edge upright
      hit.push(onSelect.mock.calls.some((c) => c[0] === "g1"));
    }
    expect(hit).toEqual([true, false]);
  });
});

/** What the app does on the first mousedown of an unselected object: `onSelect` rebuilds the plot (a new
 *  `annotationEdit` / `shapeEdit` identity re-runs PlotViewport's create effect), which destroys the instance the
 *  gesture is still driving. The result must equal the same drag on an already-selected object (pass 19, W4). */
describe("the first drag of an UNSELECTED object (the plot is rebuilt under the gesture)", () => {
  // React flushes the store update after the mousedown handler returns, so the rebuild lands between mousedown and move.
  const gesture = async (u: uPlot, at: [number, number], by: [number, number]): Promise<void> => {
    const mouse = (type: string, x: number, y: number) => new MouseEvent(type, { button: 0, clientX: x, clientY: y, bubbles: true, cancelable: true });
    u.root.dispatchEvent(mouse("mousedown", ...at));
    await tick();
    document.dispatchEvent(mouse("mousemove", at[0] + by[0], at[1] + by[1]));
    document.dispatchEvent(mouse("mouseup", at[0] + by[0], at[1] + by[1]));
  };

  it("moves an annotation exactly as a selected one, upright and turned", async () => {
    for (const turned of both) {
      const got: number[][] = [];
      for (const rebuild of [false, true]) {
        const onMove = vi.fn();
        let u!: uPlot;
        const onSelect = vi.fn(() => rebuild && queueMicrotask(() => u.destroy()));
        u = await mount(turned, { annotations: [note], annotationEdit: { selectedId: rebuild ? null : "a1", onMove, onSelect } });
        const [px, py] = canvasPx(u, 3, 2);
        await gesture(u, [px, py], [100, 0]);
        got.push((onMove.mock.calls[0] as number[]).slice(1));
      }
      expect(got[1][0]).toBeCloseTo(got[0][0], 6);
      expect(got[1][1]).toBeCloseTo(got[0][1], 6);
    }
  });

  it("moves a shape and reshapes through a handle the same way", async () => {
    for (const turned of both) {
      const moved: number[][] = [];
      for (const rebuild of [false, true]) {
        const onMove = vi.fn();
        let u!: uPlot;
        const onSelect = vi.fn(() => rebuild && queueMicrotask(() => u.destroy()));
        u = await mount(turned, { shapes: [box], shapeEdit: { selectedId: rebuild ? null : "s1", onMove, onSelect } });
        const [px, py] = canvasPx(u, 2, 2);
        await gesture(u, [px, py], turned ? [0, -60] : [100, 0]);
        moved.push((onMove.mock.calls[0] as number[]).slice(1, 5));
      }
      moved[0].forEach((v, i) => expect(moved[1][i]).toBeCloseTo(v, 6));
    }
  });
});
