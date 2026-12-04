// Plan item 54 on the canvas: an axis with `lines` hides uPlot's own ticks, moves its labels, gets an opposite-side
// label axis and draws its line and ticks from the extras plugin; an axis without them is the config it always was.
// The export half and the numbers shared with it: tests/test_axis_lines.py, axisLinesFixture.test.ts.

import type uPlot from "uplot";
import { beforeAll, describe, expect, it } from "vitest";

import { loadAxisExtras } from "./axisExtrasHook";
import { minorValues } from "./axisLinesDraw";
import type { AxisFormat } from "./types";
import { buildOpts } from "./uplotOpts";

const payload = (y2 = false) => ({
  data: [[0, 5, 10], [0, 1, 2], ...(y2 ? [[5, 6, 7]] : [])],
  series: [{ label: "y", unit: "", axis: 0 }, ...(y2 ? [{ label: "z", unit: "", axis: 1 }] : [])],
  xLabel: "T",
  xUnit: "K",
});
const args = { width: 400, height: 300, xScale: "linear" as const, yScale: "linear" as const, tool: "zoom" as const, onReadout: () => {} };
const fmt = (extra: Partial<AxisFormat>): AxisFormat => ({ mode: "auto", digits: 2, ...extra });
const build = (extra: Record<string, unknown>, y2 = false) => buildOpts(payload(y2) as never, { ...args, ...extra } as never);
const strip = (a: uPlot.Axis): unknown => JSON.parse(JSON.stringify(a));

beforeAll(async () => {
  await loadAxisExtras();
});

describe("axis line & ticks on the canvas", () => {
  it("an axis whose lines hold nothing valid is the config it always was", () => {
    const plain = build({}).axes as uPlot.Axis[];
    for (const lines of [{}, { line: { width: -3 } }, { major: { dir: "sideways" } }]) {
      const same = build({ xFmt: fmt({ lines: lines as never }) }).axes as uPlot.Axis[];
      expect(same.map(strip)).toEqual(plain.map(strip));
    }
  });

  it("hides uPlot's ticks and moves the labels out by the outward length", () => {
    const plain = (build({}).axes as uPlot.Axis[])[0];
    const x = (build({ xFmt: fmt({ lines: { major: { dir: "out", length: 12 } } }) }).axes as uPlot.Axis[])[0];
    expect(x.ticks?.show).toBe(false);
    expect((x.gap ?? 0) - (plain.gap ?? 5)).toBeCloseTo(16); // 12 pt = 16 px
    const none = (build({ xFmt: fmt({ lines: { major: { dir: "none" } } }) }).axes as uPlot.Axis[])[0];
    expect(none.gap).toBe(plain.gap ?? 5); // no tick: the labels hug the line
  });

  it("opposite labels add an axis on the far side that follows the primary's splits and values", () => {
    const axes = build({ yFmt: fmt({ lines: { opposite: { labels: true, ticks: true } } }) }).axes as uPlot.Axis[];
    expect(axes).toHaveLength(3);
    const mirror = axes[2];
    expect(mirror.side).toBe(1);
    const u = { axes: [{}, { _splits: [0, 1, 2], _values: ["0", "1", "2"] }] } as unknown as uPlot;
    expect((mirror.splits as (u: uPlot) => number[])(u)).toEqual([0, 1, 2]);
    expect((mirror.values as (u: uPlot) => unknown[])(u)).toEqual(["0", "1", "2"]);
    // A ticks-only opposite side reserves a band for the ticks but writes no labels.
    const ticksOnly = (build({ xFmt: fmt({ lines: { opposite: { ticks: true } } }) }).axes as uPlot.Axis[])[2];
    expect(ticksOnly.side).toBe(0);
    expect((ticksOnly.values as (u: uPlot, s: number[]) => string[])({} as uPlot, [1, 2])).toEqual(["", ""]);
  });

  it("has no opposite side where that side is taken (Y2 beside Y, a top axis over X, an offset axis)", () => {
    const on = { opposite: { labels: true } };
    expect(build({ yFmt: fmt({ lines: on }) }, true).axes).toHaveLength(3); // x, y, y2 only
    expect(build({ xFmt: fmt({ lines: on, top: { kind: "reciprocal" } }) }).axes).toHaveLength(3); // x, y, the top axis
    expect(build({ xFmt: fmt({ lines: on, offset: 4 }) }).axes).toHaveLength(2);
  });

  it("the extras plugin draws the line, the ticks and the opposite line", () => {
    const opts = build({ xFmt: fmt({ lines: { line: { width: 2, color: "#cc0000" }, major: { dir: "both", length: 9 }, opposite: { line: true, ticks: true } } }) });
    const draw = opts.plugins?.map((p) => p.hooks?.draw).flat().filter(Boolean) as ((u: uPlot) => void)[];
    const segments: { color: string; width: number; from: number[]; to: number[] }[] = [];
    let at: number[] = [];
    const ctx = {
      strokeStyle: "", fillStyle: "", lineWidth: 1, font: "", textAlign: "", textBaseline: "",
      save() {}, restore() {}, setLineDash() {}, beginPath() {}, fillText() {},
      moveTo(x: number, y: number) { at = [x, y]; },
      lineTo(x: number, y: number) { segments.push({ color: this.strokeStyle, width: this.lineWidth, from: at, to: [x, y] }); },
      stroke() {},
    };
    const u = {
      ctx,
      bbox: { left: 40, top: 20, width: 300, height: 200 },
      axes: [{ side: 2, scale: "x", _splits: [0, 5, 10], font: "12px sans-serif" }, { side: 3, scale: "y", _splits: [] }],
      valToPos: (v: number) => 40 + v * 30,
    } as unknown as uPlot;
    for (const d of draw) d(u);
    const horizontal = segments.filter((s) => s.from[1] === s.to[1]);
    // the axis line at the bottom edge and the opposite one at the top, in the line's colour
    expect(horizontal.filter((s) => s.color === "#cc0000" && s.from[1] === 220)).toHaveLength(1);
    expect(horizontal.filter((s) => s.color === "#cc0000" && s.from[1] === 20)).toHaveLength(1);
    // three majors at the bottom, each 9 pt long and half inward, half outward; three mirrored at the top
    const ticks = segments.filter((s) => s.from[0] === s.to[0] && s.color === "#cc0000");
    expect(ticks).toHaveLength(6);
    const bottom = ticks.filter((s) => Math.min(s.from[1], s.to[1]) > 100);
    expect(bottom).toHaveLength(3);
    expect(Math.abs(bottom[0].to[1] - bottom[0].from[1])).toBeCloseTo((9 * 96) / 72);
  });

  it("minor ticks run between the majors and skip a stretch", () => {
    expect(minorValues([0, 10, 20], 4)).toEqual([-8, -6, -4, -2, 2, 4, 6, 8, 12, 14, 16, 18, 22, 24, 26, 28]);
    expect(minorValues([0, 10], 1, (v) => v >= 5)).toEqual([-5]);
    expect(minorValues([0], 4)).toEqual([]);
  });
});
