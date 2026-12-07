// Plan item 54 (P21-P24, P30, P91) on the canvas: tick labels drawn by the extras plugin when an axis asks for a colour, a
// font, no labels or a turned Y label; special ticks (colour, own grid line); the axis box taking a styled axis line;
// the Y-break note clear of a top axis. The export half: tests/test_axis_lines.py (+ axis_lines.json).

import type uPlot from "uplot";
import { beforeAll, describe, expect, it } from "vitest";

import { loadAxisExtras } from "./axisExtrasHook";
import { drawLineCutNote } from "./axisBreakNote";
import { labelFont, labelPlan } from "./axisLabelsDraw";
import { inheritedAxisFormat } from "./axisFormat";
import type { AxisFormat } from "./types";
import { buildOpts } from "./uplotOpts";
import { FIGURE_FAMILY } from "./figureFont";

const payload = () => ({ data: [[0, 5, 10], [0, 1, 2]], series: [{ label: "y", unit: "", axis: 0 }], xLabel: "T", xUnit: "K" });
const args = { width: 400, height: 300, xScale: "linear" as const, yScale: "linear" as const, tool: "zoom" as const, onReadout: () => {} };
const fmt = (extra: Partial<AxisFormat>): AxisFormat => ({ mode: "auto", digits: 2, ...extra });
const build = (extra: Record<string, unknown>) => buildOpts(payload() as never, { ...args, ...extra } as never);

beforeAll(async () => {
  await loadAxisExtras();
});

type Call = { op: string; args: unknown[]; fill: string; font: string; align: string; base: string };

/** A recording canvas context and a uPlot stand-in over `axes` (opts axes, after `values` ran once on each). */
function stage(opts: uPlot.Options, texts: Record<number, (string | null)[]>) {
  const calls: Call[] = [];
  const ctx = {
    fillStyle: "", strokeStyle: "", lineWidth: 1, font: "", textAlign: "", textBaseline: "", globalAlpha: 1,
    save() {}, restore() {}, setLineDash() {}, beginPath() {}, stroke() {}, strokeRect() {},
    translate(x: number, y: number) { calls.push({ op: "translate", args: [x, y], ...this.state() }); },
    rotate(a: number) { calls.push({ op: "rotate", args: [a], ...this.state() }); },
    moveTo(x: number, y: number) { calls.push({ op: "moveTo", args: [x, y], ...this.state() }); },
    lineTo(x: number, y: number) { calls.push({ op: "lineTo", args: [x, y], ...this.state() }); },
    fillText(t: string) { calls.push({ op: "fillText", args: [t], ...this.state() }); },
    state() { return { fill: this.fillStyle, font: this.font, align: this.textAlign, base: this.textBaseline }; },
  };
  const axes = (opts.axes as uPlot.Axis[]).map((a, i) => {
    const held = {
      ...a,
      font: [typeof a.font === "string" ? a.font : "12px mono", 12],
      stroke: () => "#222222",
      scale: a.scale ?? (i === 0 ? "x" : "y"),
      side: a.side ?? (i === 0 ? 2 : 3),
      _splits: i === 0 ? [0, 5, 10] : [0, 1, 2],
    } as unknown as uPlot.Axis & { _qzTexts?: unknown; _splits: number[] };
    if (typeof a.values === "function") {
      (a.values as (...x: unknown[]) => unknown).call(held, { axes: [] }, held._splits, i, 50, 5);
      if (texts[i]) held._qzTexts = texts[i];
    }
    return held;
  });
  const u = {
    ctx, axes,
    bbox: { left: 40, top: 20, width: 300, height: 200 },
    valToPos: (v: number, key: string) => (key === "x" ? 40 + v * 30 : 220 - v * 90),
  } as unknown as uPlot;
  const draw = (opts.plugins ?? []).map((p) => p.hooks?.draw).flat().filter(Boolean) as ((u: uPlot) => void)[];
  const drawAxes = (opts.plugins ?? []).map((p) => p.hooks?.drawAxes).flat().filter(Boolean) as ((u: uPlot) => void)[];
  return { u, calls, run: () => draw.forEach((d) => d(u)), runAxes: () => drawAxes.forEach((d) => d(u)), axes };
}

describe("tick labels drawn by the extras plugin", () => {
  it("only an axis that asks for colour, font, bold, no labels or a turned Y is taken over", () => {
    expect(labelPlan({ line: { width: 2 } }, undefined, 0, false)).toBeNull();
    expect(labelPlan({ labels: { show: true } }, undefined, 0, false)).toBeNull();
    expect(labelPlan(undefined, 30, 0, false)).toBeNull(); // uPlot turns an X axis' labels itself
    expect(labelPlan(undefined, 30, 1, false)).toMatchObject({ rotate: 30, show: true });
    expect(labelPlan({ labels: { show: false } }, undefined, 1, false)).toMatchObject({ show: false });
    expect(labelPlan({ special: [{ at: 1, length: 3 }] }, undefined, 0, false)).toBeNull(); // a length is the ticks' (axisLinesDraw)
    expect(labelPlan({ special: [{ at: 1, color: "#ff0000" }] }, undefined, 0, false)).not.toBeNull();
  });

  it("an axis with none of it is the config it always was", () => {
    const plain = (build({}).axes as uPlot.Axis[]).map((a) => JSON.stringify(a));
    const same = (build({ xFmt: fmt({ lines: { labels: { show: true } } }) }).axes as uPlot.Axis[]).map((a) => JSON.stringify(a));
    expect(same).toEqual(plain);
  });

  it("hands uPlot blank labels, keeps the texts, and draws them in the chosen colour, font and place", () => {
    const opts = build({ xFmt: fmt({ lines: { labels: { color: "#cc0000", family: "Arial", bold: true }, special: [{ at: 5, color: "#00aa00" }] } }) });
    const x = (opts.axes as uPlot.Axis[])[0];
    const held = {} as { _qzTexts?: unknown };
    const out = (x.values as (this: unknown, ...a: unknown[]) => string[]).call(held, {}, [0, 5, 10], 0, 50, 5);
    expect(out).toEqual(["", "", ""]);
    expect(held._qzTexts).toEqual(["0", "5", "10"]);
    const s = stage(opts, { 0: ["0", "5", "10"] });
    s.run();
    const text = s.calls.filter((c) => c.op === "fillText");
    expect(text.map((c) => c.args[0])).toEqual(["0", "5", "10"]);
    expect(text.map((c) => c.fill)).toEqual(["#cc0000", "#00aa00", "#cc0000"]); // the special tick's own
    expect(text[0].font).toMatch(/^bold 12px "Arial"/);
    expect(text[0].align).toBe("center");
    expect(text[0].base).toBe("top");
  });

  it("draws nothing for hidden labels and shrinks the band", () => {
    const opts = build({ xFmt: fmt({ lines: { labels: { show: false } } }) });
    const x = (opts.axes as uPlot.Axis[])[0];
    const plain = (build({}).axes as uPlot.Axis[])[0];
    expect((x.size as (...a: unknown[]) => number)({ axes: [] }, null, 0, 0)).toBeLessThan(plain.size as number);
    const s = stage(opts, { 0: ["0", "5", "10"] });
    s.run();
    expect(s.calls.filter((c) => c.op === "fillText")).toEqual([]);
  });

  it("turns a Y axis' labels about their end, and the band grows for them", () => {
    const opts = build({ yFmt: fmt({ rotate: 45 }) });
    const y = (opts.axes as uPlot.Axis[])[1];
    const flat = (build({}).axes as uPlot.Axis[])[1];
    const u = { axes: [{}, {}], ctx: { measureText: (t: string) => ({ width: 7 * t.length }), font: "" } } as unknown as uPlot;
    const held = { _qzTexts: ["0.0", "0.5", "1.0"] };
    const size = (y.size as (...a: unknown[]) => number).call(held, u, ["", "", ""], 1, 1);
    expect(size).toBeGreaterThanOrEqual((flat.size as (...a: unknown[]) => number)(u, ["0.0", "0.5", "1.0"], 1, 1));
    const s = stage(opts, { 1: ["0", "1", "2"] });
    s.run();
    const rot = s.calls.find((c) => c.op === "rotate");
    expect(rot?.args[0]).toBeCloseTo(-Math.PI / 4);
    const t = s.calls.find((c) => c.op === "fillText");
    expect([t?.align, t?.base]).toEqual(["right", "middle"]);
  });

  it("draws the grid line of a special tick under the series", () => {
    const opts = build({ xFmt: fmt({ lines: { special: [{ at: 5, grid: { color: "#0000ff", width: 2, dash: "dashdot" } }] } }) });
    const s = stage(opts, {});
    s.runAxes();
    const xs = s.calls.filter((c) => c.op === "moveTo").map((c) => c.args[0]);
    expect(xs).toEqual([40 + 5 * 30]); // only the special position
  });

  it("the axis box takes a styled axis line on the sides of that axis (not when the box is off)", () => {
    const lines = { line: { width: 3, color: "#cc0000" } };
    const withBox = stage(build({ axisBox: true, xFmt: fmt({ lines }) }), {});
    withBox.run();
    const hlines = withBox.calls.filter((c) => c.op === "moveTo").map((c) => c.args[1]);
    expect(hlines).toContain(220); // bottom
    expect(hlines).toContain(20); // top: the box's line of this axis
    const noBox = stage(build({ axisBox: false, xFmt: fmt({ lines }) }), {});
    noBox.run();
    expect(noBox.calls.filter((c) => c.op === "moveTo").map((c) => c.args[1])).not.toContain(20);
  });

  it("a Y2 follows Y's tick look but not its angle", () => {
    expect(inheritedAxisFormat(fmt({ rotate: 30, lines: { labels: { bold: true } } }))).toEqual(fmt({}));
  });

  it("the broken-axis note rises over a top axis", () => {
    const calls: number[] = [];
    const ctx = { save() {}, restore() {}, fillText: (_t: string, _x: number, y: number) => calls.push(y), font: "", fillStyle: "", globalAlpha: 1, textAlign: "", textBaseline: "" };
    const mk = (axes: object[]) => ({ ctx, bbox: { left: 40, top: 100, width: 300, height: 200 }, axes } as unknown as uPlot);
    drawLineCutNote(mk([]), "2 values", "#000", 0);
    drawLineCutNote(mk([{ side: 0, _size: 38 }]), "2 values", "#000", 0);
    expect(calls[0] - calls[1]).toBeCloseTo(38 * (devicePixelRatio || 1));
  });

  it("builds a canvas font from uPlot's", () => {
    expect(labelFont("24px JetBrains Mono", "Times New Roman", true)).toBe(`bold 24px "Times New Roman", serif, ${FIGURE_FAMILY}`);
    expect(labelFont("24px JetBrains Mono", null, false)).toBe("24px JetBrains Mono");
  });
});
