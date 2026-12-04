// The many-point shapes on a stubbed uPlot (plan item 56, P75): the drawing gestures (click points, a double-click or Enter ends,
// freehand by dragging and thinned, Escape leaves nothing), selecting, a point drag and a body move (each ONE commit), the popup by a
// double-click and the menu, and the paint (a curve is Beziers, a polygon is filled, heads stand on the ends).
import { afterEach, describe, expect, it, vi } from "vitest";
import type uPlot from "uplot";

import { CLICK_PX } from "./pointGesture";
import type { Shape } from "./types";
import { polyShapesPlugin } from "./uplotPolyShapes";

function makeU() {
  const root = document.createElement("div");
  const over = document.createElement("div");
  root.appendChild(over);
  document.body.appendChild(root);
  const conv = (v: number, scale: string) => (scale === "x" ? v : 100 - v); // self-inverse
  const calls: string[] = [];
  const ctx = new Proxy({ canvas: { width: 100, height: 100 } } as Record<string, unknown>, {
    get: (t, k: string) => (k in t ? t[k] : (..._a: unknown[]) => void calls.push(k)),
    set: (t, k: string, v) => ((t[k] = v), true),
  });
  const u = { root, over, ctx, bbox: { left: 0, top: 0, width: 100, height: 100 }, valToPos: conv, posToVal: conv, redraw: vi.fn() } as unknown as uPlot;
  return { u, root, calls };
}
const ready = (p: uPlot.Plugin, u: uPlot) => (p.hooks.ready as (u: uPlot) => void)(u);
const mouse = (type: string, x: number, y: number, extra: MouseEventInit = {}) => new MouseEvent(type, { clientX: x, clientY: y, button: 0, bubbles: true, cancelable: true, ...extra });
/** The drawing mode's commit as the stage gets it: a plain shape commit whose extra is the points. */
const commits = (fn: (kind: string, pts: unknown) => void) => (kind: string, _x1: number, _y1: number, _x2: number, _y2: number, extra?: { pts?: unknown }) => fn(kind, extra?.pts);
const click = (el: EventTarget, x: number, y: number) => el.dispatchEvent(mouse("mousedown", x, y));
afterEach(() => { document.body.innerHTML = ""; });

describe("drawing", () => {
  it("a polyline: each click is a point, a second press on the same spot ends it, with the point once", () => {
    const { u, root } = makeU();
    const onDrawPoly = vi.fn();
    ready(polyShapesPlugin([], "#eee", { drawKind: "polyline", onDrawCommit: commits(onDrawPoly) }), u);
    click(root, 10, 10);
    click(root, 50, 10);
    click(root, 50, 60);
    click(root, 50, 60);
    expect(onDrawPoly).toHaveBeenCalledOnce();
    expect(onDrawPoly).toHaveBeenCalledWith("polyline", [[10, 90], [50, 90], [50, 40]]);
  });
  it("Enter ends it; too few points leave the tool waiting; a polygon needs three", () => {
    const { u, root } = makeU();
    const onDrawPoly = vi.fn();
    ready(polyShapesPlugin([], "#eee", { drawKind: "polygon", onDrawCommit: commits(onDrawPoly) }), u);
    click(root, 10, 10);
    click(root, 50, 10);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    expect(onDrawPoly).not.toHaveBeenCalled();
    click(root, 50, 50);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    expect(onDrawPoly).toHaveBeenCalledWith("polygon", expect.arrayContaining([[10, 90]]));
    expect(onDrawPoly.mock.calls[0]![1]).toHaveLength(3);
  });
  it("Escape (the plugin is torn down) ends a begun drawing without committing anything", () => {
    const { u, root } = makeU();
    const onDrawPoly = vi.fn();
    const plugin = polyShapesPlugin([], "#eee", { drawKind: "curve", onDrawCommit: commits(onDrawPoly) });
    ready(plugin, u);
    click(root, 10, 10);
    click(root, 50, 10);
    (plugin.hooks.destroy as () => void)();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    expect(onDrawPoly).not.toHaveBeenCalled();
  });
  it("freehand: a drag is one stroke, thinned to at most 300 points, the ends kept; a plain click draws nothing", () => {
    const { u, root } = makeU();
    const onDrawPoly = vi.fn();
    ready(polyShapesPlugin([], "#eee", { drawKind: "freehand", onDrawCommit: commits(onDrawPoly) }), u);
    click(root, 20, 20);
    for (let i = 1; i <= 3000; i++) document.dispatchEvent(mouse("mousemove", 20 + (i % 70), 20 + Math.floor(i / 60) + ((i * 7) % 3)));
    document.dispatchEvent(mouse("mouseup", 60, 70));
    expect(onDrawPoly).toHaveBeenCalledOnce();
    const [kind, pts] = onDrawPoly.mock.calls[0]!;
    expect(kind).toBe("freehand");
    expect(pts.length).toBeLessThanOrEqual(300);
    expect(pts.length).toBeGreaterThan(2);
    expect(pts[0]).toEqual([20, 80]);
    onDrawPoly.mockClear();
    click(root, 20, 20);
    document.dispatchEvent(mouse("mouseup", 20 + CLICK_PX - 1, 20));
    expect(onDrawPoly).not.toHaveBeenCalled();
  });
});

describe("selecting and editing", () => {
  const poly = (over: Partial<Shape> = {}): Shape => ({ id: "p1", kind: "polyline", x1: 10, y1: 10, x2: 60, y2: 10, pts: [[10, 90], [60, 90], [60, 40]], ...over });
  // data y 90 -> canvas y 10: the polyline runs (10,10) (60,10) (60,60) on the canvas
  it("a click on the line selects it, and a click on nothing leaves the plain shapes' plugin to deselect", () => {
    const { u, root } = makeU();
    const onSelect = vi.fn();
    ready(polyShapesPlugin([poly()], "#eee", { interactive: true, selectedId: null, onSelect }), u);
    click(root, 30, 10);
    expect(onSelect).toHaveBeenCalledWith("p1");
    onSelect.mockClear();
    const empty = mouse("mousedown", 80, 90);
    root.dispatchEvent(empty);
    expect(onSelect).not.toHaveBeenCalled();
    expect(empty.defaultPrevented).toBe(false); // not claimed: the next plugin gets it
  });
  it("dragging a point of the selected shape commits ONCE with the new points and the new ends", () => {
    const { u, root } = makeU();
    const onReshape = vi.fn();
    ready(polyShapesPlugin([poly()], "#eee", { interactive: true, selectedId: "p1", onSelect: vi.fn(), onReshape }), u);
    click(root, 60, 60); // the third point
    document.dispatchEvent(mouse("mousemove", 70, 70));
    document.dispatchEvent(mouse("mousemove", 80, 80));
    document.dispatchEvent(mouse("mouseup", 80, 80));
    expect(onReshape).toHaveBeenCalledOnce();
    expect(onReshape).toHaveBeenCalledWith("p1", { pts: [[10, 90], [60, 90], [80, 20]], x1: 10, y1: 90, x2: 80, y2: 20 });
  });
  it("dragging the body moves every point by the same step, in one commit", () => {
    const { u, root } = makeU();
    const onReshape = vi.fn();
    ready(polyShapesPlugin([poly()], "#eee", { interactive: true, selectedId: null, onSelect: vi.fn(), onReshape }), u);
    click(root, 30, 10);
    document.dispatchEvent(mouse("mousemove", 40, 20));
    document.dispatchEvent(mouse("mouseup", 40, 20));
    expect(onReshape).toHaveBeenCalledOnce();
    expect(onReshape.mock.calls[0]![1].pts).toEqual([[20, 80], [70, 80], [70, 30]]);
  });
  it("a double-click opens the popup with both anchors' points, and a right-click the menu", () => {
    const { u, root } = makeU();
    const onOpen = vi.fn();
    const onContextMenu = vi.fn();
    ready(polyShapesPlugin([poly()], "#eee", { interactive: true, selectedId: null, onSelect: vi.fn(), onOpen, onContextMenu }), u);
    click(root, 30, 10);
    document.dispatchEvent(mouse("mouseup", 30, 10));
    click(root, 30, 10);
    expect(onOpen).toHaveBeenCalledOnce();
    const conv = onOpen.mock.calls[0]![1];
    expect(conv.toData.pts).toHaveLength(3);
    expect(conv.toPage.pts[0]).toEqual([0.1, 0.1]);
    root.dispatchEvent(mouse("contextmenu", 30, 10, { button: 2 }));
    expect(onContextMenu).toHaveBeenCalledOnce();
  });
  it("a press on a shape in draw mode draws, never selects", () => {
    const { u, root } = makeU();
    const onSelect = vi.fn();
    ready(polyShapesPlugin([poly()], "#eee", { interactive: true, selectedId: null, onSelect, drawKind: "polyline", onDrawCommit: vi.fn() }), u);
    click(root, 30, 10);
    expect(onSelect).not.toHaveBeenCalled();
  });
});

describe("the paint", () => {
  const draw = (s: Shape) => {
    const { u, calls } = makeU();
    (polyShapesPlugin([s], "#eee").hooks.draw as (u: uPlot) => void)(u);
    return calls;
  };
  const base: Shape = { id: "a", kind: "polyline", x1: 0, y1: 0, x2: 1, y2: 1, pts: [[10, 90], [40, 50], [70, 80], [90, 20]] };
  it("a curve is Beziers, a polyline lines, a polygon is closed and filled", () => {
    expect(draw({ ...base, kind: "curve" })).toContain("bezierCurveTo");
    const line = draw(base);
    expect(line).toContain("lineTo");
    expect(line).not.toContain("bezierCurveTo");
    const poly = draw({ ...base, kind: "polygon" });
    expect(poly).toContain("closePath");
    expect(poly).toContain("fill");
    expect(draw(base)).not.toContain("fill");
  });
  it("heads stand on the ends of an open shape and a polygon has none", () => {
    const heads = { hd: "se" as const };
    expect(draw({ ...base, look: heads }).filter((c) => c === "fill").length).toBe(2); // two filled triangles
    expect(draw({ ...base, kind: "polygon", look: heads }).filter((c) => c === "fill").length).toBe(1); // only the polygon's own fill
  });
  it("a shape without points, or a point off a log axis, draws nothing and never throws", () => {
    const { u, calls } = makeU();
    (u as unknown as { scales: unknown }).scales = { y: { distr: 3 } };
    expect(() => (polyShapesPlugin([{ ...base, pts: [[10, 0], [20, 5]] }], "#eee").hooks.draw as (u: uPlot) => void)(u)).not.toThrow();
    expect(calls).not.toContain("stroke");
  });
});
