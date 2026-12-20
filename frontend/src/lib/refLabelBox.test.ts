// A reference line's label on the canvas keeps clear of the tick marks, the frame and its own line, on a backing in the plot's
// colour (`lib/refLabelBox.ts`; the export's half is tests/test_figure_refline_box.py). Measured on what the plugin paints: the
// tick rectangles are laid down here by hand, not read from the code under test.
import type uPlot from "uplot";
import { describe, expect, it, vi } from "vitest";

import { rememberTicks, tickReach } from "./noteFace";
import { refLabelBoxes } from "./refLabelRows";
import { refLinePlugin } from "./uplotRegionShades";
import type { RefLine } from "./types";

const FRAME = { left: 10, top: 20, width: 200, height: 100 };
const TICK = 6;
const PAPER = "#f7f7fa";
type Rect = { left: number; top: number; width: number; height: number };

/** The inward tick marks of a framed plot: every 30 px along each side, `TICK` px into the plot. */
function ticks(into: number): Rect[] {
  const out: Rect[] = [];
  for (let p = 40; p < 200; p += 30) {
    out.push({ left: FRAME.left + p, top: FRAME.top, width: 1, height: into }); // top
    out.push({ left: FRAME.left + p, top: FRAME.top + FRAME.height - into, width: 1, height: into }); // bottom
  }
  for (let p = 30; p < 100; p += 20) {
    out.push({ left: FRAME.left, top: FRAME.top + p, width: into, height: 1 }); // left
    out.push({ left: FRAME.left + FRAME.width - into, top: FRAME.top + p, width: into, height: 1 }); // right
  }
  return out;
}

function stage(into: number, curve?: number[]) {
  const fills: { x: number; y: number; w: number; h: number; style: string; width: number; fill: string }[] = [];
  const texts: { t: string; x: number; y: number }[] = [];
  const ctx = {
    save() {}, restore() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, setLineDash() {},
    // The halo is a stroke under the text; its box is the text's own plus the pad (10 px font: 1.5), the font box 8 + 2 high.
    strokeText(t: string, x: number, y: number) { fills.push({ x: x - 1.5, y: y - 9.5, w: t.length * 6 + 3, h: 13, style: String(ctx.strokeStyle), width: ctx.lineWidth, fill: "" }); },
    fillText(t: string, x: number, y: number) { texts.push({ t, x, y }); },
    measureText: (t: string) => ({ width: t.length * 6 }),
    lineWidth: 1, lineJoin: "miter", globalAlpha: 1, strokeStyle: "", fillStyle: "", font: "10px sans-serif", textAlign: "left", textBaseline: "alphabetic",
  };
  const u = { ctx, bbox: FRAME, scales: { x: {}, y: {} }, valToPos: (v: number, s: string) => (s === "x" ? 10 + v : 120 - v), redraw: vi.fn(),
    ...(curve ? { data: [curve.map((_, i) => (i * 200) / (curve.length - 1)), curve], series: [{}, { width: 1, scale: "y" }] } : {}) } as unknown as uPlot;
  rememberTicks(u, "marks", ticks(into));
  return { u, fills, texts, ctx };
}

const draw = (u: uPlot, lines: RefLine[], paper = PAPER) => (refLinePlugin(lines, "#888", { paper }).hooks.draw as (u: uPlot) => void)(u);
const meets = (a: Rect, b: Rect) => a.left < b.left + b.width && b.left < a.left + a.width && a.top < b.top + b.height && b.top < a.top + a.height;
const GAP = 4;

describe("a label's box on the canvas", () => {
  const cases: [string, RefLine][] = [];
  for (const axis of ["x", "y"] as const) for (const lp of ["s", "m", "e"] as const) for (const la of ["a", "b"] as const) {
    cases.push([`${axis} ${lp} ${la}`, { id: "r", axis, value: 50, label: "Tc", look: { lp, la } }]);
  }
  cases.push(["x with no place", { id: "r", axis: "x", value: 50, label: "Tc" }], ["y with no place", { id: "r", axis: "y", value: 50, label: "Tc" }]);

  it.each(cases)("%s stays off the ticks and the frame, %d px from its line, with a paper halo", (_n, ln) => {
    const { u, fills } = stage(TICK);
    draw(u, [ln]);
    const [box] = fills;
    expect(box.style).toBe(PAPER);
    expect(box.width).toBeGreaterThan(0);
    const r = { left: box.x, top: box.y, width: box.w, height: box.h };
    expect(ticks(TICK).some((t) => meets(r, t))).toBe(false);
    expect(r.left).toBeGreaterThanOrEqual(FRAME.left);
    expect(r.top).toBeGreaterThanOrEqual(FRAME.top);
    expect(r.left + r.width).toBeLessThanOrEqual(FRAME.left + FRAME.width);
    expect(r.top + r.height).toBeLessThanOrEqual(FRAME.top + FRAME.height);
    if (ln.axis === "x") {
      const line = 60;
      expect(r.left < line && line < r.left + r.width).toBe(false);
      expect(Math.min(Math.abs(r.left - line), Math.abs(r.left + r.width - line))).toBeGreaterThanOrEqual(GAP);
    } else {
      const line = 70;
      expect(r.top < line && line < r.top + r.height).toBe(false);
      expect(Math.min(Math.abs(r.top - line), Math.abs(r.top + r.height - line))).toBeGreaterThanOrEqual(GAP);
    }
  });

  it("the top label begins below the tick marks (it began at the frame, 3 px from its line, and the ticks crossed it)", () => {
    const { u, fills } = stage(TICK);
    draw(u, [{ id: "r", axis: "x", value: 50, label: "Tc" }]);
    expect(fills[0].y).toBe(FRAME.top + TICK + 2);
    const { u: bare, fills: f2 } = stage(0);
    draw(bare, [{ id: "r", axis: "x", value: 50, label: "Tc" }]);
    expect(f2[0].y).toBe(FRAME.top + 2); // ticks out: no room taken
  });

  it("labels side by side along the top do not overlap each other or the ticks", () => {
    const { u, fills } = stage(TICK);
    draw(u, [{ id: "a", axis: "x", value: 50, label: "Tc = 9.000 K" }, { id: "b", axis: "x", value: 54, label: "Tc = 9.014 K" }, { id: "c", axis: "x", value: 58, label: "Tc = 9.02 K" }]);
    const boxes = fills.map((f) => ({ left: f.x, top: f.y, width: f.w, height: f.h }));
    expect(boxes).toHaveLength(3);
    for (let i = 0; i < boxes.length; i++) {
      expect(ticks(TICK).some((t) => meets(boxes[i], t))).toBe(false);
      for (let j = i + 1; j < boxes.length; j++) expect(meets(boxes[i], boxes[j])).toBe(false);
    }
    expect(refLabelBoxes.get(u)).toEqual(boxes); // the legend keeps off the same boxes
  });
});

describe("the tick marks drawn after the labels", () => {
  it("reads the inward reach of each frame side", () => {
    const { u } = stage(TICK);
    expect(tickReach(u)).toEqual({ top: TICK, bottom: TICK, left: TICK, right: TICK });
  });

  it("repaints once when they reach further than the labels cleared", async () => {
    const { u } = stage(0);
    draw(u, [{ id: "r", axis: "x", value: 50, label: "Tc" }]);
    rememberTicks(u, "marks", ticks(TICK));
    await Promise.resolve();
    expect((u as unknown as { redraw: ReturnType<typeof vi.fn> }).redraw).toHaveBeenCalledTimes(1);
    draw(u, [{ id: "r", axis: "x", value: 50, label: "Tc" }]);
    rememberTicks(u, "marks", ticks(TICK));
    await Promise.resolve();
    expect((u as unknown as { redraw: ReturnType<typeof vi.fn> }).redraw).toHaveBeenCalledTimes(1); // settled
  });
});


describe("a label on a drawn curve", () => {
  const flat = Array.from({ length: 41 }, () => 88); // y px 32: across the first row (28 to 41), 12 px under the frame top
  it("moves to a free row, and onto no curve", () => {
    const { u, fills } = stage(TICK, flat);
    draw(u, [{ id: "r", axis: "x", value: 50, label: "Tc" }]);
    const [b] = fills;
    expect(b.y).toBe(FRAME.top + TICK + 2 + 13 + 2); // row 1: 28 + the row (13) + the gap (2)
    expect(b.y > 32 || b.y + b.h < 32).toBe(true);
  });
  it("takes the other side of its line before it goes down a row", () => {
    const { u, fills } = stage(TICK, Array.from({ length: 41 }, (_, i) => (i < 20 ? 0 : 88))); // the curve is only right of x = 110
    draw(u, [{ id: "r", axis: "x", value: 100, label: "Tc" }]);
    const [b] = fills;
    expect(b.y).toBe(FRAME.top + TICK + 2);
    expect(b.x + b.w).toBeLessThanOrEqual(110 - GAP); // left of its line (110)
  });
  it("with no free place keeps its place, its halo, and does not paint over the curve", () => {
    const saw = Array.from({ length: 41 }, (_, i) => (i % 2 ? 2 : 98)); // fills the plot from edge to edge
    const { u, fills, texts } = stage(TICK, saw);
    draw(u, [{ id: "r", axis: "x", value: 50, label: "Tc" }]);
    expect(texts).toHaveLength(1);
    expect(fills).toHaveLength(1);
    expect(fills[0].y).toBe(FRAME.top + TICK + 2); // row 0, where it would have stood
    expect(fills[0].width).toBe(3); // a halo of 1.5 px round the glyphs, not a box
  });
});
