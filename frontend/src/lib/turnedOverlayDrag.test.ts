// Dragging and resizing annotations and shapes on a TURNED plot (horizontal bars, Plot > Exchange X-Y axes). Each test
// drives the real mouse events on a real uPlot built by `buildOpts` with the real plugins, twice over the same data and
// the same data-space gesture (upright, then turned), and demands the same stored result. The pointer is placed from
// the CANVAS position of the data point (uPlot's own `valToPos`), which is where the draw puts it, not from the
// plugin's own geometry. jsdom plots are at pixel ratio 1 and the root is not laid out, so a client position IS a
// canvas pixel.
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

import { annotationLayout } from "./annotationGeometry";
import { figureFont } from "./figureFont";
import { annotationsSettled } from "./annotationsLoader";
import type { PlotPayload } from "./plotdata";
import { regionDecorSettled } from "./regionDecorLoader";
import { shapesSettled } from "./shapesLoader";
import { resetNoteClick } from "./uplotAnnotations";
import { resetShapeClick, shapeLayout } from "./uplotShapes";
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
beforeEach(() => { resetNoteClick(); resetShapeClick(); }); // the last press is remembered across a plot rebuild, so across tests too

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
      const l = annotationLayout(turned ? uprightView(u) : u, note, figureFont(12))!;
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

  it("grabs a page-anchored annotation where it is on the page, upright and turned", async () => {
    const page: Annotation = { id: "p1", x: 0.5, y: 0.5, text: "on the page", anchor: "page" };
    const hit: boolean[] = [];
    for (const turned of both) {
      const onSelect = vi.fn();
      const u = await mount(turned, { annotations: [page], annotationEdit: { selectedId: null, onSelect } });
      const [cw, ch] = [u.ctx.canvas.width, u.ctx.canvas.height];
      drag(u, [cw / 2, ch / 2], [cw / 2, ch / 2]);
      hit.push(onSelect.mock.calls.some((c) => c[0] === "p1"));
    }
    expect(hit).toEqual([true, true]);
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

  it("grabs a page-anchored shape where it is on the page, upright and turned", async () => {
    const page: Shape = { id: "g1", kind: "rect", x1: 0.3, y1: 0.3, x2: 0.7, y2: 0.7, anchor: "page" };
    const hit: boolean[] = [];
    for (const turned of both) {
      const onSelect = vi.fn();
      const u = await mount(turned, { shapes: [page], shapeEdit: { selectedId: null, onSelect } });
      const [cw, ch] = [u.ctx.canvas.width, u.ctx.canvas.height];
      drag(u, [0.3 * cw, 0.5 * ch], [0.3 * cw, 0.5 * ch]); // on its left edge upright
      hit.push(onSelect.mock.calls.some((c) => c[0] === "g1"));
    }
    expect(hit).toEqual([true, true]);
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
        const mounted: uPlot[] = []; // the plot the gesture drives, destroyed by the rebuild a selection causes
        const onSelect = vi.fn(() => rebuild && queueMicrotask(() => mounted[0].destroy()));
        const u = await mount(turned, { annotations: [note], annotationEdit: { selectedId: rebuild ? null : "a1", onMove, onSelect } });
        mounted.push(u);
        const [px, py] = canvasPx(u, 3, 2);
        await gesture(u, [px, py], [100, 0]);
        got.push((onMove.mock.calls[0] as number[]).slice(1));
      }
      expect(got[1][0]).toBeCloseTo(got[0][0], 6);
      expect(got[1][1]).toBeCloseTo(got[0][1], 6);
    }
  });

  it("moves a shape exactly as a selected one, upright and turned", async () => {
    for (const turned of both) {
      const moved: number[][] = [];
      for (const rebuild of [false, true]) {
        const onMove = vi.fn();
        const mounted: uPlot[] = []; // the plot the gesture drives, destroyed by the rebuild a selection causes
        const onSelect = vi.fn(() => rebuild && queueMicrotask(() => mounted[0].destroy()));
        const u = await mount(turned, { shapes: [box], shapeEdit: { selectedId: rebuild ? null : "s1", onMove, onSelect } });
        mounted.push(u);
        const [px, py] = canvasPx(u, 2, 2);
        await gesture(u, [px, py], turned ? [0, -60] : [100, 0]);
        moved.push((onMove.mock.calls[0] as number[]).slice(1, 5));
      }
      moved[0].forEach((v, i) => expect(moved[1][i]).toBeCloseTo(v, 6));
    }
  });
});

/** Drawing a NEW shape, the right-click object menu and page-anchored objects on a turned plot: each gesture through its
 *  real mouse event, the same data (or page) gesture upright and turned, the same stored result. */
describe("drawing a new shape on a turned plot", () => {
  const draw = async (turned: boolean, kind: Shape["kind"], from: [number, number], to: [number, number]): Promise<number[]> => {
    const onDrawCommit = vi.fn();
    const u = await mount(turned, { shapeDraw: { drawKind: kind, onDrawCommit } });
    const [ax, ay] = canvasPx(u, ...from);
    const [bx, by] = canvasPx(u, ...to);
    drag(u, [ax, ay], [bx, by]);
    expect(onDrawCommit).toHaveBeenCalledTimes(1);
    const [k, ...c] = onDrawCommit.mock.calls[0] as [string, ...number[]];
    expect(k).toBe(kind);
    return c.slice(0, 4);
  };

  it("stores the data coordinates of the drag, for a rectangle and a line", async () => {
    for (const kind of ["rect", "line"] as const) {
      const got = [await draw(false, kind, [2, 1], [6, 4]), await draw(true, kind, [2, 1], [6, 4])];
      [2, 1, 6, 4].forEach((v, i) => {
        expect(got[0][i]).toBeCloseTo(v, 1);
        expect(got[1][i]).toBeCloseTo(v, 1); // one canvas px of quantisation
      });
    }
  });

  it("snaps a scale bar along the axis the drag follows, in either orientation", async () => {
    const wide = [await draw(false, "scalebar", [2, 1], [8, 1.3]), await draw(true, "scalebar", [2, 1], [8, 1.3])];
    for (const g of wide) {
      expect(g[2]).toBeCloseTo(8, 1);
      expect(g[3]).toBeCloseTo(g[1], 6); // level in DATA terms: y2 = y1
    }
    const tall = [await draw(false, "scalebar", [2, 0], [2.3, 4]), await draw(true, "scalebar", [2, 0], [2.3, 4])];
    for (const g of tall) {
      expect(g[2]).toBeCloseTo(g[0], 6); // x2 = x1
      expect(g[3]).toBeCloseTo(4, 1);
    }
  });
});

type MenuConv = { toPage: Record<string, number>; toData: Record<string, number> };

describe("the right-click object menu on a turned plot", () => {
  const menu = (u: uPlot, at: [number, number]): void => {
    u.root.dispatchEvent(new MouseEvent("contextmenu", { button: 2, clientX: at[0], clientY: at[1], bubbles: true, cancelable: true }));
  };

  it("hands a shape's page and data conversion the same values upright and turned", async () => {
    for (const turned of both) {
      const onContextMenu = vi.fn();
      const u = await mount(turned, { shapes: [box], shapeEdit: { selectedId: null, onContextMenu } });
      menu(u, canvasPx(u, 3.5, 2));
      expect(onContextMenu).toHaveBeenCalledTimes(1);
      const [id, , , conv] = onContextMenu.mock.calls[0] as [string, number, number, MenuConv];
      expect(id).toBe("s1");
      // The page conversion is the CANVAS fraction of each corner as the draw puts it; the data one is the shape's own coordinates.
      const [cw, ch] = [u.ctx.canvas.width, u.ctx.canvas.height];
      const [p1, p2] = [canvasPx(u, box.x1, box.y1), canvasPx(u, box.x2, box.y2)];
      expect(conv.toPage.x1).toBeCloseTo(p1[0] / cw, 6);
      expect(conv.toPage.y1).toBeCloseTo(p1[1] / ch, 6);
      expect(conv.toPage.x2).toBeCloseTo(p2[0] / cw, 6);
      expect(conv.toPage.y2).toBeCloseTo(p2[1] / ch, 6);
      for (const [k, v] of Object.entries({ x1: box.x1, y1: box.y1, x2: box.x2, y2: box.y2 })) expect(conv.toData[k]).toBeCloseTo(v, 6);
    }
  });

  it("hands an annotation's page and data conversion its dot's", async () => {
    for (const turned of both) {
      const onContextMenu = vi.fn();
      const u = await mount(turned, { annotations: [note], annotationEdit: { selectedId: null, onContextMenu } });
      menu(u, canvasPx(u, note.x, note.y));
      expect(onContextMenu).toHaveBeenCalledTimes(1);
      const conv = (onContextMenu.mock.calls[0] as [string, number, number, MenuConv])[3];
      const [px, py] = canvasPx(u, note.x, note.y);
      expect(conv.toPage.x).toBeCloseTo(px / u.ctx.canvas.width, 6);
      expect(conv.toPage.y).toBeCloseTo(py / u.ctx.canvas.height, 6);
      expect(conv.toData.x).toBeCloseTo(note.x, 6);
      expect(conv.toData.y).toBeCloseTo(note.y, 6);
    }
  });
});

describe("page-anchored objects on a turned plot", () => {
  const frac = (u: uPlot, f: [number, number]): [number, number] => [f[0] * u.ctx.canvas.width, f[1] * u.ctx.canvas.height];

  it("an annotation stays where it is on the page and moves by the page fraction of the drag", async () => {
    const page: Annotation = { id: "p1", x: 0.3, y: 0.4, text: "on the page", anchor: "page" };
    for (const turned of both) {
      const onMove = vi.fn();
      const u = await mount(turned, { annotations: [page], annotationEdit: { selectedId: "p1", onMove } });
      const [px, py] = frac(u, [0.3, 0.4]);
      drag(u, [px, py], [px + 60, py + 30]);
      const [, x, y] = onMove.mock.calls[0] as [string, number, number];
      expect(x).toBeCloseTo(0.3 + 60 / u.ctx.canvas.width, 6);
      expect(y).toBeCloseTo(0.4 + 30 / u.ctx.canvas.height, 6);
    }
  });

  it("a shape is laid out at its page fractions through the view, and a body drag moves it by the drag's fraction", async () => {
    const page: Shape = { id: "g1", kind: "rect", x1: 0.2, y1: 0.3, x2: 0.6, y2: 0.5, anchor: "page" };
    for (const turned of both) {
      const onMove = vi.fn();
      const u = await mount(turned, { shapes: [page], shapeEdit: { selectedId: null, onMove } });
      if (turned) {
        // The one geometry the draw and the hit test share: the corner lands on canvas (0.2 W, 0.3 H) once the view's transform is applied.
        const [, , , , e, f] = turnedFrame(u).matrix;
        const l = shapeLayout(uprightView(u), page)!;
        const [cx, cy] = frac(u, [0.2, 0.3]);
        expect(e - l.y1).toBeCloseTo(cx, 6);
        expect(f - l.x1).toBeCloseTo(cy, 6);
      }
      const [px, py] = frac(u, [0.4, 0.3]); // on its top edge
      drag(u, [px, py], [px + 40, py + 20]);
      const [id, x1, y1, x2, y2] = onMove.mock.calls[0] as [string, number, number, number, number];
      expect(id).toBe("g1");
      const [dx, dy] = [40 / u.ctx.canvas.width, 20 / u.ctx.canvas.height];
      [x1, y1, x2, y2].forEach((v, i) => expect(v).toBeCloseTo([0.2 + dx, 0.3 + dy, 0.6 + dx, 0.5 + dy][i], 6));
    }
  });

  it("every corner handle of a page rectangle patches the corner it was grabbed at, upright and turned", async () => {
    const page: Shape = { id: "g1", kind: "rect", x1: 0.2, y1: 0.3, x2: 0.6, y2: 0.5, anchor: "page" };
    // The canvas fraction of each corner, and the fields its drag patches.
    const corners: [number, number, "x1" | "x2", "y1" | "y2"][] = [[0.2, 0.3, "x1", "y1"], [0.6, 0.3, "x2", "y1"], [0.6, 0.5, "x2", "y2"], [0.2, 0.5, "x1", "y2"]];
    for (const [fx, fy, xf, yf] of corners) {
      for (const turned of both) {
        const onReshape = vi.fn();
        const u = await mount(turned, { shapes: [page], shapeEdit: { selectedId: "g1", onReshape } });
        const [px, py] = frac(u, [fx, fy]);
        drag(u, [px, py], [px + 25, py + 15]);
        const [, patch] = onReshape.mock.calls[0] as [string, Record<string, number>];
        expect(Object.keys(patch).sort()).toEqual([xf, yf]);
        expect(patch[xf]).toBeCloseTo(fx + 25 / u.ctx.canvas.width, 6);
        expect(patch[yf]).toBeCloseTo(fy + 15 / u.ctx.canvas.height, 6);
      }
    }
  });
});
