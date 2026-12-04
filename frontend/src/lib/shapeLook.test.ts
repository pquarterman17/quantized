// A drawn shape's own dash and heads (plan item 56): the numbers the export is pinned to (tests/fixtures/wire/shape_look.json,
// tests/test_figure_shape_look.py), the draw of each head choice, a double-click on a shape, and that an old shape draws as before.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import type uPlot from "uplot";

import { drawOneShape, shapeDrawStyle } from "./shapeDraw";
import { shapeLookWire } from "./shapeLookWire";
import { defaultHeadPt, headEnds, SHAPE_DASHES, shapeDashPx } from "./shapeStyle";
import type { Shape } from "./types";
import { shapesPlugin } from "./uplotShapes";

const F = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "tests", "fixtures", "wire", "shape_look.json"), "utf8"),
) as {
  dashes: Record<string, number[]>;
  ends: { name: string; kind: Shape["kind"]; hd: "s" | "e" | "se" | null; start: boolean; end: boolean }[];
  default_head: { width: number; len_wid: [number, number] }[];
  wire: { name: string; look: NonNullable<Shape["look"]>; wire: object }[];
};

describe("the numbers the export shares", () => {
  it("the dash list", () => {
    for (const [id, px] of Object.entries(F.dashes)) expect(SHAPE_DASHES.find((d) => d.id === id)?.px).toEqual(px);
    expect(SHAPE_DASHES.map((d) => d.id)).toEqual(["solid", "dash", ...Object.keys(F.dashes)]); // "dash" is the one older shape dash, not a kind
  });
  it.each(F.ends)("which ends carry a head: $name", (c) => {
    expect(headEnds({ kind: c.kind, ...(c.hd ? { look: { hd: c.hd } } : {}) })).toEqual({ start: c.start, end: c.end });
  });
  it.each(F.default_head)("the usual head at width $width", (c) => {
    const d = defaultHeadPt(c.width);
    expect([d.len, d.wid]).toEqual([expect.closeTo(c.len_wid[0], 6), expect.closeTo(c.len_wid[1], 6)]);
  });
  it.each(F.wire)("the wire keys: $name", (c) => expect(shapeLookWire(c.look)).toEqual(c.wire));
});

function stub() {
  const rec = { moves: [] as [number, number][], lines: [] as [number, number][], fills: 0, strokes: 0, dashes: [] as number[][], widths: [] as number[] };
  const ctx = {
    save() {}, restore() {}, closePath() {}, beginPath() {},
    moveTo(x: number, y: number) { rec.moves.push([x, y]); },
    lineTo(x: number, y: number) { rec.lines.push([x, y]); },
    fill() { rec.fills++; }, stroke() { rec.strokes++; },
    setLineDash(d: number[]) { rec.dashes.push(d); },
    strokeRect() {}, fillRect() {}, ellipse() {},
    set lineWidth(w: number) { rec.widths.push(w); },
    strokeStyle: "", fillStyle: "", globalAlpha: 1,
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, rec };
}
const L = { x1: 10, y1: 50, x2: 110, y2: 50 };
const draw = (s: Shape) => {
  const { ctx, rec } = stub();
  drawOneShape(ctx, s.kind, L, shapeDrawStyle(s, "#000"));
  return rec;
};

describe("drawing the heads", () => {
  it("an old arrow keeps its one filled head at the end", () => {
    const rec = draw({ id: "a", kind: "arrow", ...L });
    expect(rec.fills).toBe(1);
    expect(rec.moves).toEqual([[10, 50], [110, 50]]); // the shaft, then the tip
  });
  it("an old line has no head", () => expect(draw({ id: "a", kind: "line", ...L }).fills).toBe(0));
  it("both heads: a tip at each end, the size in points over 3/4", () => {
    const rec = draw({ id: "a", kind: "arrow", ...L, look: { hd: "se", hl: 12, hw: 6 } });
    expect(rec.fills).toBe(2);
    expect(rec.moves.slice(1)).toEqual([[110, 50], [10, 50]]);
    // the end head's base stands 12 pt = 16 px back from the tip, 4 px (6 pt = 8 px wide, over 2) to either side
    expect(rec.lines).toContainEqual([94, 54]);
    expect(rec.lines).toContainEqual([94, 46]);
  });
  it("a head at the start only is drawn on a line, with no head at the end", () => {
    const rec = draw({ id: "a", kind: "line", ...L, look: { hd: "s" } });
    expect(rec.fills).toBe(1);
    expect(rec.moves[1]).toEqual([10, 50]);
  });
  it("an open head strokes two barbs and fills nothing", () => {
    const rec = draw({ id: "a", kind: "arrow", ...L, look: { hl: 9, ho: true } });
    expect(rec.fills).toBe(0);
    expect(rec.strokes).toBe(2); // the shaft and the barbs
  });
  it("a dash style draws its pattern; a dash: true shape keeps its one dash", () => {
    expect(shapeDashPx({ dash: true })).toEqual([9, 5]);
    expect(shapeDashPx({ dash: true, look: { ds: "dashdot" } })).toEqual(F.dashes.dashdot);
    expect(draw({ id: "a", kind: "line", ...L, dash: true, look: { ds: "dotted" } }).dashes[0]).toEqual(F.dashes.dotted);
    expect(shapeDashPx({})).toEqual([]);
  });
});

describe("a double-click on a shape", () => {
  afterEach(() => { document.body.innerHTML = ""; });
  it("opens its popup with where it stands, and a single click only selects", () => {
    const root = document.createElement("div");
    const over = document.createElement("div");
    root.appendChild(over);
    document.body.appendChild(root);
    const conv = (v: number, scale: string) => (scale === "x" ? v : 100 - v);
    const u = { root, over, ctx: { canvas: { width: 100, height: 100 } }, bbox: { left: 0, top: 0, width: 100, height: 100 }, valToPos: conv, posToVal: conv, redraw: vi.fn() } as unknown as uPlot;
    const onOpen = vi.fn();
    const onSelect = vi.fn();
    const plugin = shapesPlugin([{ id: "s1", kind: "line", x1: 10, y1: 50, x2: 90, y2: 50 }], "#000", { interactive: true, onOpen, onSelect });
    (plugin.hooks.ready as (u: uPlot) => void)(u);
    const mouse = (type: string) => new MouseEvent(type, { clientX: 50, clientY: 50, button: 0, bubbles: true, cancelable: true });
    root.dispatchEvent(mouse("mousedown"));
    document.dispatchEvent(mouse("mouseup"));
    expect(onSelect).toHaveBeenCalledWith("s1");
    expect(onOpen).not.toHaveBeenCalled();
    root.dispatchEvent(mouse("mousedown"));
    document.dispatchEvent(mouse("mouseup"));
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onOpen.mock.calls[0]![0]).toBe("s1");
    expect(onOpen.mock.calls[0]![1]).toHaveProperty("toPage");
  });
});
