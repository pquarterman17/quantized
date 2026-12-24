// Y-axis breaks on the interactive canvas (lib/axisBreakExtras.ts through
// lib/axisExtras.ts and uplotOpts.buildOpts), the Axis dialog model that
// authors them, and the export wire that carries them.

import type uPlot from "uplot";
import { describe, expect, it } from "vitest";

import { xCutNote } from "./axisBreakNoteX";
import { activeBreaks, xBreakRefusal, seriesExtent, type AxisExtrasContext } from "./axisBreakExtras";
import { breakAutoRange, breakTicks } from "./axisBreaks";
import type { BreakRowDraft } from "./axisBreakDraft";
import { axisDraft, axisDraftErrors, axisPatch } from "./axisDialogModel";
import { applyAxisExtras } from "./axisExtras";
import { loadAxisExtras } from "./axisExtrasHook";
import { axisFmtParam, hasAxisExtras, inheritedAxisFormat } from "./axisFormat";
import { sanitizeAxisExtras } from "./axisFormatRead";
import { resolveSecondaryAxis } from "./axisspec";
import { defaultPlotView } from "./plotview";
import type { AxisFormat } from "./types";
import { buildOpts } from "./uplotOpts";

const BREAKS: [number, number][] = [[12, 990]];
const broken: AxisFormat = { mode: "auto", digits: 2, breaks: BREAKS };

const PAYLOAD = {
  data: [
    [0, 1, 2],
    [2, 6, 12],
    [1000, 1004, 1010],
    [5000, 5001, 5002],
  ],
  series: [{ label: "low", unit: "", axis: 0 }, { label: "high", unit: "", axis: 0 }, { label: "right", unit: "", axis: 1 }],
  xLabel: "x",
  xUnit: "",
};

function context(over: Partial<AxisExtrasContext> = {}): AxisExtrasContext {
  return {
    scales: { x: {}, y: { distr: 1 }, y2: { distr: 1 } },
    payload: PAYLOAD,
    typed: [false, false, false],
    steps: [null, null, null],
    scan: false,
    y2Own: false,
    ...over,
  };
}

type Splits = (u: uPlot, axisIdx: number, min: number, max: number, incr: number, space: number) => number[];
type Range = (u: uPlot, min: number | null, max: number | null, key: string) => [number | null, number | null];

describe("axis breaks on the canvas", () => {
  it("turns a linear Y scale into the broken one: transform, ticks and auto range", () => {
    const ctx = context();
    const axes: uPlot.Axis[] = [{}, { scale: "y" }];
    const plugin = applyAxisExtras(axes, [{ mode: "auto", digits: 2 }, broken], ["linear", "linear"], "#000", ctx);
    expect(plugin).not.toBeNull();
    const y = ctx.scales.y;
    expect(y.distr).toBe(100);
    // 978 units are elided: 990 sits one gap above 12, not 978 above it.
    const gapPx = y.fwd!(990) - y.fwd!(12);
    expect(gapPx).toBeGreaterThan(0);
    expect(gapPx).toBeLessThan(2);
    expect(y.bwd!(y.fwd!(1004))).toBeCloseTo(1004, 9);
    expect((axes[1].splits as Splits)({} as uPlot, 1, 0, 1012, 200, 40)).toEqual(breakTicks(0, 1012, BREAKS));
    expect((y.range as Range)({} as uPlot, 2, 1010, "y")).toEqual(breakAutoRange(2, 1010, BREAKS));
    expect((y.range as Range)({} as uPlot, null, null, "y")).toEqual([null, null]);
    expect(ctx.scales.x).toEqual({}); // x is never broken this way
  });

  it("a typed gap, share and own step reach the scale, the ticks and the range", () => {
    const ctx = context();
    const axes: uPlot.Axis[] = [{}, { scale: "y" }];
    const look = { rows: [{ at: 12, gap: 20, share: 30, step: 50 }] };
    applyAxisExtras(axes, [null, { ...broken, breakLook: look }], ["linear", "linear"], "#000", ctx);
    const y = ctx.scales.y;
    const total = y.fwd!(1010) - y.fwd!(2);
    expect((y.fwd!(990) - y.fwd!(12)) / total).toBeCloseTo(0.2, 6);
    expect((y.fwd!(1010) - y.fwd!(990)) / total).toBeCloseTo(0.3, 6);
    const ticks = (axes[1].splits as Splits)({} as uPlot, 1, 0, 1012, 200, 40);
    expect(ticks.filter((t) => t > 990).every((t) => t % 50 === 0)).toBe(true);
    expect(ticks).toContain(1000);
    expect((y.range as Range)({} as uPlot, 2, 1010, "y")![0]).toBeLessThan(2);
  });

  it("a plot with no typed value is the plain break, and a bad saved value is dropped when read", () => {
    const plain = context();
    applyAxisExtras([{}, { scale: "y" }], [null, broken], ["linear", "linear"], "#000", plain);
    const same = context();
    applyAxisExtras([{}, { scale: "y" }], [null, { ...broken, breakLook: { rows: [{ at: 12, gap: -3, share: 99, step: 0 }, { at: 5, gap: 2 }] } }], ["linear", "linear"], "#000", same);
    for (const v of [2, 12, 500, 990, 1010]) expect(same.scales.y.fwd!(v)).toBe(plain.scales.y.fwd!(v));
  });

  it("an X axis breaks as ONE axis when asked: its own scale, ticks, marks and note, x range kept", () => {
    const xs = { data: [[0, 1, 2, 500, 1000, 1001], [1, 2, 3, 4, 5, 6]], series: [{ label: "s", unit: "", axis: 0 }], xLabel: "x", xUnit: "" };
    const ctx = context({ payload: xs, scales: { x: { range: [0, 1001] }, y: { distr: 1 } } });
    const axes: uPlot.Axis[] = [{ scale: "x" }, { scale: "y" }];
    const fmt: AxisFormat = { mode: "auto", digits: 2, breaks: [[10, 990]], breakLook: { one: true } };
    expect(applyAxisExtras(axes, [fmt, null], ["linear", "linear"], "#000", ctx)).not.toBeNull();
    const x = ctx.scales.x;
    expect(x.distr).toBe(100);
    expect(x.range).toEqual([0, 1001]); // the x range is whatever it was: no padding of our own
    expect(x.fwd!(990) - x.fwd!(10)).toBeLessThan(0.1 * (x.fwd!(1001) - x.fwd!(0)));
    expect(x.bwd!(x.fwd!(1000))).toBeCloseTo(1000, 9);
    expect((axes[0].splits as Splits)({} as uPlot, 0, 0, 1001, 200, 40).some((t) => t > 10 && t < 990)).toBe(false);
    // one drawn x (500) lies inside the elided stretch: the plot says so, in the broken Y axis' sentence
    expect(xCutNote(ctx, [[10, 990]])).toBe("1 plotted value lies inside an elided stretch: drawn in the break gap, not to scale");
    expect(xCutNote({ ...ctx, hidden: [true] }, [[10, 990]])).toBeNull();
    expect(xCutNote(ctx, [[1100, 1200]])).toBeNull();
  });

  it("an X break without the one-axis flag is left to the panels command", () => {
    const ctx = context();
    applyAxisExtras([{ scale: "x" }, { scale: "y" }], [{ mode: "auto", digits: 2, breaks: [[1, 2]] }, null], ["linear", "linear"], "#000", ctx);
    expect(ctx.scales.x).toEqual({});
  });

  it("labels every tick: uPlot's distr >= 3 default filter is the log one (live check)", () => {
    const axes: uPlot.Axis[] = [{}, { scale: "y" }];
    applyAxisExtras(axes, [{ mode: "auto", digits: 2 }, broken], ["linear", "linear"], "#000", context());
    const splits = breakTicks(0, 1012, BREAKS);
    expect(typeof axes[1].filter).toBe("function");
    expect((axes[1].filter as (u: uPlot, s: number[], i: number, sp: number, inc: number) => (number | null)[])({} as uPlot, splits, 1, 40, 5)).toEqual(splits);
  });

  it("a typed limit keeps its range; a typed increment sets the ticks", () => {
    const typed = [1, 990] as [number, number];
    const ctx = context({ scales: { x: {}, y: { distr: 1, range: typed } }, typed: [false, true, false], steps: [null, 4, null] });
    const axes: uPlot.Axis[] = [{}, { scale: "y" }];
    applyAxisExtras(axes, [null, broken], ["linear", "linear"], "#000", ctx);
    expect(ctx.scales.y.range).toBe(typed);
    expect((axes[1].splits as Splits)({} as uPlot, 1, 0, 1012, 200, 40)).toEqual(breakTicks(0, 1012, BREAKS, 4));
  });

  it("hands the tick formatter the increment of the ticks actually drawn", () => {
    const seen: number[] = [];
    const axes: uPlot.Axis[] = [{}, { scale: "y", values: (_u, splits, _i, _s, incr) => { seen.push(incr); return splits.map(String); } }];
    applyAxisExtras(axes, [null, { mode: "auto", digits: 2, breaks: [[0.2, 5]] }], ["linear", "linear"], "#000", context());
    const values = axes[1].values as (u: uPlot, splits: number[], i: number, space: number, incr: number) => unknown;
    values({} as uPlot, [0, 0.1, 0.2, 5, 5.1], 1, 40, 1);
    expect(seen[0]).toBeCloseTo(0.1, 9); // not uPlot's 1, which would print "0", "0", "0"
  });

  it("is refused where it means nothing: X unless one axis, a log axis, an inherited Y2, no context", () => {
    const ctx = context();
    expect(activeBreaks(0, BREAKS, "linear", ctx)).toBeNull();
    expect(activeBreaks(0, BREAKS, "linear", ctx, true)).toEqual(BREAKS);
    expect(activeBreaks(0, BREAKS, "linear", context({ scan: true }), true)).toEqual(BREAKS); // not ascending: drawn, the points keep their order
    expect(activeBreaks(0, BREAKS, "linear", context({ scales: { x: { time: true }, y: {} } }), true)).toBeNull(); // dates
    expect(activeBreaks(0, BREAKS, "log", ctx, true)).toBeNull();
    expect(activeBreaks(0, BREAKS, "linear", context({ styles: [{ bars: "horizontal" }] }), true)).toBeNull(); // a turned plot
    expect(activeBreaks(1, BREAKS, "log", ctx)).toBeNull();
    expect(activeBreaks(1, BREAKS, "reciprocal", ctx)).toBeNull();
    expect(activeBreaks(2, BREAKS, "linear", ctx)).toBeNull(); // inherited from Y
    expect(activeBreaks(2, BREAKS, "linear", context({ y2Own: true }))).toEqual(BREAKS);
    expect(activeBreaks(1, BREAKS, "linear", undefined)).toBeNull();
    expect(activeBreaks(1, [], "linear", ctx)).toBeNull();
    const axes: uPlot.Axis[] = [{ scale: "x" }, { scale: "y" }];
    applyAxisExtras(axes, [broken, { ...broken }], ["linear", "log"], "#000", ctx);
    expect(ctx.scales.y.distr).toBe(1);
    expect(axes[1].splits).toBeUndefined();
  });

  it("names the reason an X break that was asked for is not drawn (the note under the plot carries it)", () => {
    expect(xBreakRefusal("linear", context())).toBeNull();
    expect(xBreakRefusal("log", context())).toBe("x is not on a linear scale");
    expect(xBreakRefusal("linear", context({ scales: { x: { time: true }, y: {} } }))).toBe("x is a date or time");
    expect(xBreakRefusal("linear", context({ styles: [{ bars: "horizontal" }] }))).toBe("the bars are horizontal");
    const ctx = context({ scales: { x: { time: true }, y: {} } });
    const axes: uPlot.Axis[] = [{ scale: "x" }, { scale: "y" }];
    const plugin = applyAxisExtras(axes, [{ mode: "auto", digits: 2, breaks: [[2, 5]], breakLook: { one: true } }, null], ["linear", "linear"], "#000", ctx);
    expect(plugin).not.toBeNull(); // the plugin that draws the note
  });

  it("measures each axis' own visible series for the gap", () => {
    expect(seriesExtent(PAYLOAD, 0)).toEqual([2, 1010]);
    expect(seriesExtent(PAYLOAD, 1)).toEqual([5000, 5002]);
    expect(seriesExtent(PAYLOAD, 0, [false, true, false])).toEqual([2, 12]); // hidden "high"
    expect(seriesExtent({ data: [[0]], series: [] }, 0)).toBeNull();
  });

  it("a non-ascending x (hysteresis loop) ranges the broken axis by its full scan", () => {
    const ctx = context({ scan: true });
    applyAxisExtras([{}, { scale: "y" }], [null, broken], ["linear", "linear"], "#000", ctx);
    // uPlot's windowed min/max is not trusted for a loop: the full extent rules.
    expect((ctx.scales.y.range as Range)({} as uPlot, 500, 600, "y")).toEqual(breakAutoRange(2, 1010, BREAKS));
  });

  it("buildOpts breaks the Y scale once the on-demand module has loaded", async () => {
    await loadAxisExtras();
    const args = { width: 400, height: 300, xScale: "linear" as const, yScale: "linear" as const, tool: "zoom" as const, onReadout: () => {} };
    const plain = buildOpts(PAYLOAD as never, args as never);
    const withBreak = buildOpts(PAYLOAD as never, { ...args, yFmt: broken } as never);
    expect(plain.scales?.y?.distr).toBe(1);
    expect(withBreak.scales?.y?.distr).toBe(100);
    expect((withBreak.plugins?.length ?? 0) - (plain.plugins?.length ?? 0)).toBe(1);
    // A log Y keeps its own scale.
    expect(buildOpts(PAYLOAD as never, { ...args, yScale: "log", yFmt: broken } as never).scales?.y?.distr).toBe(3);
  });
});

describe("axis breaks — stored, inherited and sent", () => {
  it("counts as an extra, survives sanitizing, and reaches the export on an auto format", () => {
    expect(hasAxisExtras(broken)).toBe(true);
    expect(axisFmtParam(broken)).toEqual(broken);
    expect(sanitizeAxisExtras({ mode: "auto", digits: 2, breaks: [[5, 1], [3, 4]] })).toEqual({ mode: "auto", digits: 2, breaks: [[3, 4]] });
    expect(sanitizeAxisExtras({ mode: "auto", digits: 2, breaks: "x" as never })).toEqual({ mode: "auto", digits: 2 });
  });

  it("a Y2 axis with no format of its own inherits everything but the breaks", () => {
    expect(inheritedAxisFormat({ ...broken, minor: 2 })).toEqual({ mode: "auto", digits: 2, minor: 2 });
    const plain: AxisFormat = { mode: "fixed", digits: 1 };
    expect(inheritedAxisFormat(plain)).toBe(plain);
    const spec = { keys: [1], lim: null, scale: null, fmt: null, step: null, label: "" };
    expect(resolveSecondaryAxis([0, 1], spec, { scale: "linear", fmt: broken })?.fmt).toEqual({ mode: "auto", digits: 2 });
    expect(resolveSecondaryAxis([0, 1], { ...spec, fmt: broken }, { scale: "linear", fmt: plain })?.fmt).toEqual(broken);
  });
});

describe("Axis dialog model — the Break rows", () => {
  const view = defaultPlotView();

  const row = (from: string, to: string, more: Partial<BreakRowDraft> = {}): BreakRowDraft => ({ from, to, gap: "", share: "", step: "", ...more });

  it("round-trips a Y break and clears it when the row is blanked", () => {
    const set = axisPatch(view, "y", { ...axisDraft(view, "y"), breakRows: [row("12", "990")] });
    expect(set.yFmt?.breaks).toEqual([[12, 990]]);
    expect(set.yFmt?.breakLook).toBeUndefined(); // nothing typed: today's look, nothing stored
    const after = { ...view, ...set };
    const draft = axisDraft(after, "y");
    expect(draft.breakRows).toEqual([row("12", "990")]);
    expect(axisPatch(after, "y", { ...draft, breakRows: [row("", "")] }).yFmt?.breaks).toBeUndefined();
  });

  it("edits every break, with its gap, share and own step, keyed by its from", () => {
    const rows = [row("100", "200", { share: "30", step: "5" }), row("3", "4", { gap: "6" })];
    const set = axisPatch(view, "y", { ...axisDraft(view, "y"), breakRows: rows });
    expect(set.yFmt?.breaks).toEqual([[3, 4], [100, 200]]);
    expect(set.yFmt?.breakLook).toEqual({ rows: [{ at: 3, gap: 6 }, { at: 100, share: 30, step: 5 }] });
    expect(axisDraft({ ...view, ...set }, "y").breakRows).toEqual([row("3", "4", { gap: "6" }), row("100", "200", { share: "30", step: "5" })]);
  });

  it("never offers Y's break to Y2 or X, and X breaks as one axis only when asked", () => {
    const two = { ...view, yFmt: { mode: "auto" as const, digits: 2, breaks: [[1, 2], [100, 200]] as [number, number][] } };
    expect(axisDraft(two, "y2").breakRows).toEqual([row("", "")]); // inherited format: no break
    const old = { ...view, xFmt: { mode: "auto" as const, digits: 2, breaks: [[1, 2]] as [number, number][] } };
    expect(axisDraft(old, "x").breakRows).toEqual([row("", "")]);
    expect(axisPatch(old, "x", axisDraft(old, "x")).xFmt?.breaks).toEqual([[1, 2]]); // kept as a file had it, not drawn
    expect(axisPatch(old, "x", axisDraft(old, "x")).xFmt?.breakLook).toBeUndefined();
    const one = axisPatch(view, "x", { ...axisDraft(view, "x"), breakOne: true, breakRows: [row("5", "9")] });
    expect(one.xFmt?.breakLook).toEqual({ one: true });
    expect(axisDraft({ ...view, ...one }, "x")).toMatchObject({ breakOne: true, breakRows: [row("5", "9")] });
    const y2 = axisPatch(view, "y2", { ...axisDraft(view, "y2"), inheritFmt: false, breakRows: [row("5", "9")] });
    expect(y2.y2Fmt?.breaks).toEqual([[5, 9]]);
  });

  it("validates the table before Apply", () => {
    const d = axisDraft(view, "y");
    const errs = (rows: BreakRowDraft[], more: object = {}) => axisDraftErrors({ ...d, ...more, breakRows: rows }, "y").join(" ");
    expect(errs([row("5", "")])).toMatch(/both Break from and Break to/);
    expect(errs([row("9", "5")])).toMatch(/must be below/);
    expect(errs([row("x", "5")])).toMatch(/Break from must be a number/);
    expect(errs([row("5", "9")], { scale: "log" })).toMatch(/needs a linear scale/);
    expect(errs([row("5", "9")])).toEqual("");
    expect(errs([row("1", "5"), row("4", "9")])).toMatch(/must not overlap/);
    expect(errs([row("1", "5", { gap: "50" })])).toMatch(/Gap must be above 0 and at most 30/);
    expect(errs([row("1", "5", { share: "0" })])).toMatch(/Share must be above 0/);
    expect(errs([row("1", "5", { step: "-1" })])).toMatch(/Step must be positive/);
    expect(errs([row("1", "5", { gap: "30", share: "60" })])).toMatch(/together must stay under 90/);
    expect(axisDraftErrors({ ...axisDraft(view, "x"), breakOne: true, breakRows: [row("1", "2")], topKind: "linear" }, "x").join(" ")).toMatch(/top axis cannot be drawn/);
    expect(axisDraftErrors({ ...axisDraft(view, "x"), breakOne: false, breakRows: [row("9", "5")] }, "x")).toEqual([]); // not drawn: not checked
    expect(errs([1, 2, 3, 4, 5].map((i) => row(String(i * 10), String(i * 10 + 1))))).toMatch(/At most 4 breaks/);
  });
});
