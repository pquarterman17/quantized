// A horizontal reference line's label on the canvas: at the start of its line, above it, unless a curve is in the way there, then at the
// other end of the plot or below the line (`flatLabelPlace`); and every label drawn is a box the automatic legend keeps off
// (`refLabelBoxes`, read by lib/legendAutoPlace). The export's half: tests/test_figure_refline_flat.py.
import type uPlot from "uplot";
import { describe, expect, it, vi } from "vitest";

import { refLabelBoxes } from "./refLabelRows";
import type { RefLine } from "./types";
import { refLinePlugin } from "./uplotRegionShades";

const FRAME = { left: 10, top: 20, width: 200, height: 100 };
type Rect = { left: number; top: number; width: number; height: number };

function stage(curve?: number[]) {
  const halos: Rect[] = [];
  const ctx = {
    save() {}, restore() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, setLineDash() {}, fillText() {},
    // The halo is a stroke under the text: its box is the text's own plus the pad (10 px font: 1.5), the font box 8 + 2 high.
    strokeText(t: string, x: number, y: number) { halos.push({ left: x - 1.5, top: y - 9.5, width: t.length * 6 + 3, height: 13 }); },
    measureText: (t: string) => ({ width: t.length * 6 }),
    lineWidth: 1, lineJoin: "miter", globalAlpha: 1, strokeStyle: "", fillStyle: "", font: "10px sans-serif", textAlign: "left", textBaseline: "alphabetic",
  };
  const u = { ctx, bbox: FRAME, scales: { x: {}, y: {} }, valToPos: (v: number, s: string) => (s === "x" ? 10 + v : 120 - v), redraw: vi.fn(),
    ...(curve ? { data: [curve.map((_, i) => (i * 200) / (curve.length - 1)), curve], series: [{}, { width: 1, scale: "y" }] } : {}) } as unknown as uPlot;
  return { u, halos };
}

const draw = (u: uPlot, lines: RefLine[]) => (refLinePlugin(lines, "#888", { paper: "#fff" }).hooks.draw as (u: uPlot) => void)(u);
const line = (value: number, label = "Ms"): RefLine => ({ id: `r${value}`, axis: "y", value, label });
const LINE_Y = 120 - 50; // the line at y = 50

describe("a horizontal reference line's label with no place of its own", () => {
  it("stands at the start of its line, above it, when nothing is in the way", () => {
    const { u, halos } = stage([10, 10, 10, 10, 10, 10]);
    draw(u, [line(50)]);
    expect(halos[0].left).toBeLessThan(FRAME.left + 20);
    expect(halos[0].top + halos[0].height).toBeLessThanOrEqual(LINE_Y);
  });

  it("goes to the other end of the plot when a curve crosses its place at the start", () => {
    // y = 55 over the first fifth of the plot: just above the line, where the label would stand; low everywhere else.
    const { u, halos } = stage([55, 55, 55, 10, 10, 10, 10, 10, 10, 10, 10]);
    draw(u, [line(50)]);
    expect(halos[0].left + halos[0].width).toBeGreaterThan(FRAME.left + FRAME.width - 20);
    expect(halos[0].top + halos[0].height).toBeLessThanOrEqual(LINE_Y); // still above its line
  });

  it("goes below its line when the curve runs above it along the whole plot", () => {
    const { u, halos } = stage([55, 55, 55, 55, 55, 55]);
    draw(u, [line(50)]);
    expect(halos[0].top).toBeGreaterThanOrEqual(LINE_Y);
    expect(halos[0].left).toBeLessThan(FRAME.left + 20);
  });

  it("is a box the automatic legend keeps off", () => {
    const { u, halos } = stage([10, 10, 10, 10, 10, 10]);
    draw(u, [line(50, "Ms saturation")]);
    const boxes = refLabelBoxes.get(u) ?? [];
    expect(boxes).toHaveLength(1);
    const b = boxes[0], h = halos[0];
    expect(b.left).toBeLessThanOrEqual(h.left + 0.5);
    expect(b.left + b.width).toBeGreaterThanOrEqual(h.left + h.width - 0.5);
  });

  // The export's half: test_automatic_labels_keep_off_a_label_the_user_placed (tests/test_figure_refline_flat.py).
  it("an automatic label, upright or flat, keeps off a label the user placed", () => {
    const apart = (a: Rect, b: Rect) => a.left >= b.left + b.width || b.left >= a.left + a.width || a.top >= b.top + b.height || b.top >= a.top + a.height;
    const { u, halos } = stage();
    draw(u, [{ id: "a", axis: "x", value: 100, label: "(220)" }, { id: "b", axis: "x", value: 145, label: "(311)", look: { lp: "s", la: "b" } }]);
    expect(halos).toHaveLength(2);
    expect(apart(halos[0], halos[1])).toBe(true);
    const two = stage();
    draw(two.u, [line(50), { id: "p", axis: "y", value: 55, label: "Mr", look: { lp: "s", la: "a" } }]);
    expect(apart(two.halos[0], two.halos[1])).toBe(true);
    // The placed label's line reads the second Y axis (the stub gives both one scale), either way round.
    for (const [auto, held] of [["y", "y2"], ["y2", "y"]] as const) {
      const s = stage();
      Object.assign(s.u.scales, { y2: {} });
      draw(s.u, [{ ...line(50), axis: auto }, { id: "q", axis: held, value: 55, label: "Mr", look: { lp: "s", la: "a" } }]);
      expect(s.halos).toHaveLength(2);
      expect(apart(s.halos[0], s.halos[1])).toBe(true);
    }
  });

  it("a label with a place of its own is a box the legend keeps off too", () => {
    const { u } = stage([10, 10, 10, 10, 10, 10]);
    draw(u, [{ id: "v", axis: "x", value: 100, label: "Tc", look: { lp: "m", la: "a" } }, { ...line(50), look: { lp: "e", la: "b" } }]);
    expect(refLabelBoxes.get(u)).toHaveLength(2);
  });
});
