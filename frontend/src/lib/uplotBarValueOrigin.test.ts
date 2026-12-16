// The canvas half of the Origin bar labels (F-1270): where the text lands on a column and on a horizontal bar (a turned plot's hook gets an upright
// view whose context is transformed, so the labels are drawn on the real context in plain canvas pixels), the percent text, the offsets and the
// one no-collision rule. The bars are the ones `uplotBarKinds` records (`qzBars`, canvas pixels).

import { describe, expect, it } from "vitest";
import type uPlot from "uplot";

import type { OriginLook } from "./barValueOrigin";
import { drawOriginValues } from "./uplotBarValueOrigin";
import type { DrawnBar, ValueSeries } from "./uplotBarValues";

const GAP = 0.3 * 16; // the label size is 16 px (ratio 1 over a 16 px tick)

interface Drawn { text: string; x: number; y: number; align: string; base: string; font: string }

function run(bars: DrawnBar[], look: Partial<OriginLook>, turned: boolean, bbox = { left: 50, top: 20, width: 600, height: 300 }): Drawn[] {
  const out: Drawn[] = [];
  const state = { textAlign: "", textBaseline: "", font: "", fillStyle: "" };
  const ctx = {
    ...state,
    canvas: { getContext: () => ctx },
    save() {}, restore() {}, setTransform() {},
    measureText: (t: string) => ({ width: t.length * 8 }),
    fillText(t: string, x: number, y: number) { out.push({ text: t, x, y, align: this.textAlign, base: this.textBaseline, font: this.font }); },
  };
  const origin: OriginLook = { position: "outside", ratio: 1, dx: 0, dy: 0, percent: false, ...look };
  const series = { qzBars: bars, qzValue: { origin, ink: "#000" } } as unknown as ValueSeries;
  // a turned plot's view has its bbox swapped: the plot's own is (left, top, width, height), the view's (left, top, height, width)
  const u = { ctx, bbox: turned ? { ...bbox, width: bbox.height, height: bbox.width } : bbox, axes: [{ font: "16px Arimo" }] } as unknown as uPlot;
  drawOriginValues(u, [series], turned, 1);
  return out;
}

describe("a column's label", () => {
  const bars: DrawnBar[] = [{ across: 200, width: 60, from: 300, to: 100, value: 4 }, { across: 400, width: 60, from: 200, to: 240, value: -1 }];
  it("starts a little beyond the end of its bar (0.3 of its size): above a positive one, below a negative one, centred across", () => {
    const d = run(bars, {}, false);
    expect(d.map((t) => t.text)).toEqual(["4", "−1"]);
    expect(d[0]).toMatchObject({ x: 200, y: 100 - GAP, align: "center", base: "bottom" });
    expect(d[1]).toMatchObject({ x: 400, y: 240 + GAP, align: "center", base: "top" });
  });
  it("a centred label stands in the middle of the bar, and the offset follows the font size", () => {
    const d = run(bars.slice(0, 1), { position: "centre", dx: 100, dy: 50 }, false);
    expect(d[0]).toMatchObject({ x: 200 + 100 * 0.0133 * 16, y: 200 - 50 * 0.0133 * 16, align: "center", base: "middle" });
  });
  it("a Y offset on a negative column leaves the label out", () => {
    expect(run(bars.slice(1), { dy: 5 }, false)).toEqual([]);
    expect(run(bars.slice(1), { dx: 5 }, false)).toHaveLength(1);
  });
});

describe("a horizontal bar's label", () => {
  const bars: DrawnBar[] = [{ across: 100, width: 40, from: 300, to: 500, value: 0.16 }, { across: 200, width: 40, from: 300, to: 200, value: -0.12 }];
  it("starts beyond the end of its bar, to the right of a positive one and the left of a negative one, in Origin's percent text", () => {
    const d = run(bars, { percent: true }, true);
    expect(d.map((t) => t.text)).toEqual(["16%", "−12%"]);
    expect(d[0]).toMatchObject({ x: 500 + GAP, y: 100, align: "left", base: "middle" });
    expect(d[1]).toMatchObject({ x: 200 - GAP, y: 200, align: "right", base: "middle" });
  });
  it("the X offset runs along the bar in the sign of its value, the Y offset up", () => {
    const d = run(bars, { position: "centre", dx: 52, dy: 9 }, true);
    expect(d[0].x).toBeCloseTo(400 + 52 * 0.0133 * 16, 6);
    expect(d[1].x).toBeCloseTo(250 - 52 * 0.0133 * 16, 6);
    expect(d[0].y).toBeCloseTo(100 - 9 * 0.0133 * 16, 6);
  });
  it("the plot area is the turned plot's real rectangle: a label that runs past it is dropped", () => {
    // the plot is 600 wide (x 50 to 650): a bar ending at 640 leaves no room for "16%" beside it
    expect(run([{ across: 100, width: 40, from: 300, to: 640, value: 0.16 }], { percent: true }, true)).toEqual([]);
    expect(run([{ across: 100, width: 40, from: 300, to: 590, value: 0.16 }], { percent: true }, true)).toHaveLength(1);
  });
});

describe("one rule over every series", () => {
  it("a label that touches an earlier one is not drawn", () => {
    const bars: DrawnBar[] = [{ across: 200, width: 60, from: 300, to: 100, value: 1234.5 }, { across: 210, width: 60, from: 300, to: 100, value: 5678.9 }];
    expect(run(bars, {}, false).map((t) => t.text)).toEqual(["1234.5"]);
  });
  it("the size is the ratio times the tick size", () => {
    const d = run([{ across: 200, width: 60, from: 300, to: 100, value: 1 }], { ratio: 1.5 }, false);
    expect(d[0].font.startsWith("24px")).toBe(true);
  });
});
