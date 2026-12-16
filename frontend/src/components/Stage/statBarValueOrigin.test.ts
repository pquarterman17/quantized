// The Origin labels on a statistics bar chart (F-1270): they are kept in a series look, sent on the export wire, and drawn by `drawStatOriginValues`
// at the end of each bar with Origin's text, size, gap and the one no-collision rule.

import { describe, expect, it } from "vitest";

import { normalizeSeriesLooks, seriesLooksWire } from "../../lib/statSeriesLooks";
import { withBarSeriesLooks } from "../../lib/originBarLook";
import type { BarWrite } from "./statBarValueBars";
import { drawStatOriginValues } from "./statBarValueOrigin";
import type { Rect } from "./statRender";

const ORIGIN = { position: "outside" as const, ratio: 1.25, dx: 0, dy: 0, percent: true as const };

describe("the look carries the labels", () => {
  it("a saved look keeps a valid Origin label and drops a bad one", () => {
    const got = normalizeSeriesLooks({ A: { barValueOrigin: ORIGIN, barValueColor: "#112233" }, B: { barValueOrigin: { ...ORIGIN, ratio: 0.1 } } });
    expect(got?.A).toEqual({ barValueOrigin: ORIGIN, barValueColor: "#112233" });
    expect(got?.B).toBeUndefined();
  });
  it("the export wire sends it, aligned to the series", () => {
    const wire = seriesLooksWire({ A: { barValueOrigin: ORIGIN } }, ["A", "B"]);
    expect(wire?.[0]).toEqual({ bar_value_origin: { position: "outside", ratio: 1.25, dx: 0, dy: 0, percent: true } });
    expect(wire?.[1]).toBeNull();
  });
  it("an imported page's series styles reach the Stat Stage looks", () => {
    const state: { statMode?: true; statPicks?: never; statMarks?: { bar?: { seriesLooks?: Record<string, { barValueOrigin?: unknown }> } } } = { statMode: true, statPicks: { mode: "bar" } as never };
    const styles = { 1: { color: "#ff0000", barValueOrigin: ORIGIN, barValueColor: "#000000" } };
    const ds = { data: { labels: ["x", "S1"] } } as never;
    const out = withBarSeriesLooks(state, { yKeys: [1], styles, labels: { 1: "S1" } }, ds);
    expect(out.statMarks?.bar?.seriesLooks?.S1?.barValueOrigin).toEqual(ORIGIN);
  });
});

function ctxOf(out: { text: string; x: number; y: number; align: string; base: string }[]): CanvasRenderingContext2D {
  const ctx = {
    textAlign: "", textBaseline: "", font: "", fillStyle: "",
    save() {}, restore() {},
    measureText: (t: string) => ({ width: t.length * 8 }),
    fillText(t: string, x: number, y: number) { out.push({ text: t, x, y, align: this.textAlign, base: this.textBaseline }); },
  };
  return ctx as unknown as CanvasRenderingContext2D;
}

const rect = { x: 50, y: 20, w: 600, h: 400 } as unknown as Rect;
const write = (cx: number, endV: number, value: number, o = ORIGIN): BarWrite =>
  ({ spec: { position: "outside", fmt: "auto", size: 9, turn: false, percent: false, origin: o }, text: "", cx, baseV: 300, endV, value, dir: value < 0 ? -1 : 1 }) as unknown as BarWrite;

describe("the Stat Stage draws them", () => {
  it("above a positive bar and below a negative one, in Origin's percent text with the true minus", () => {
    const out: { text: string; x: number; y: number; align: string; base: string }[] = [];
    drawStatOriginValues(ctxOf(out), rect, [write(200, 100, 0.4), write(400, 280 + 60, -0.12)], 16, "#000");
    expect(out.map((t) => t.text)).toEqual(["40%", "−12%"]);
    expect(out[0]).toMatchObject({ x: 200, align: "center", base: "bottom" });
    expect(out[0].y).toBeCloseTo(100 - 0.3 * 20, 6); // beyond the end by 0.3 of the label's size (1.25 x 16 px)
    expect(out[1]).toMatchObject({ x: 400, base: "top" });
  });
  it("a label that touches an earlier one, or runs past the plot, is left out", () => {
    const out: { text: string; x: number; y: number; align: string; base: string }[] = [];
    drawStatOriginValues(ctxOf(out), rect, [write(200, 100, 0.4), write(205, 100, 0.5), write(300, 10, 0.6)], 16, "#000");
    expect(out.map((t) => t.text)).toEqual(["40%"]); // 50% touches it; 60% would stand above the frame (y 20)
  });
});
