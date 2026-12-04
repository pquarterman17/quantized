// The value on a bar (wave 52): the text and the placement rule, from the fixture the export reads too
// (`tests/fixtures/wire/bar_values.json`, Python half `tests/test_calc_figure_bar_values.py`), and what is read from a saved style.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { beforeAll, describe, expect, it } from "vitest";
import type uPlot from "uplot";

import { alignment, cleanBarValue, formatValue, labelExtent, placeLabel, type BarValueFmt, type BarValuePosition } from "./barValues";
import { kindsWire } from "./barKindsWire";
import { loadMarks, marks } from "./marksLoader";
import type { PlotPayload } from "./plotdata";
import type { SeriesStyle } from "./seriesStyleTypes";
import type { DrawnBar, ValueSeries } from "./uplotBarValues";
import { barValuePlugins } from "./uplotBarValues";
import { buildSeriesDefs } from "./uplotSeries";

const FIX = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../tests/fixtures/wire/bar_values.json"), "utf8")) as {
  text: { v: number; fmt: BarValueFmt; digits: number | null; percent: boolean; text: string }[];
  place: { position: BarValuePosition; length: number; width: number; room: number; along: number; across: number; expect: BarValuePosition | null }[];
};

describe("the shared numbers", () => {
  it("the text of a value is the export's", () => {
    for (const c of FIX.text) expect(formatValue(c.v, c.fmt, c.digits ?? undefined, c.percent), c.text).toBe(c.text);
  });

  it("a label is moved or left out by the export's one rule", () => {
    for (const c of FIX.place) expect(placeLabel(c.position, c.length, c.width, c.room, c.along, c.across), JSON.stringify(c)).toBe(c.expect);
  });

  it("a label is 0.6 size wide per character and size high, along or across the bar by its turn", () => {
    expect(labelExtent("123", 10, false, true)).toEqual({ along: 10, across: 18 });
    expect(labelExtent("123", 10, true, true)).toEqual({ along: 18, across: 10 });
    expect(labelExtent("123", 10, false, false)).toEqual({ along: 18, across: 10 });
    expect(labelExtent("123", 10, true, false)).toEqual({ along: 10, across: 18 });
  });

  it("the text sits beyond, inside or across by the side it extends to", () => {
    expect(alignment(1, true, false)).toEqual(["center", "bottom"]);
    expect(alignment(-1, true, false)).toEqual(["center", "top"]);
    expect(alignment(1, true, true)).toEqual(["left", "middle"]);
    expect(alignment(1, false, false)).toEqual(["left", "middle"]);
    expect(alignment(-1, false, true)).toEqual(["center", "bottom"]);
    expect(alignment(0, true, false)).toEqual(["center", "middle"]);
  });
});

describe("what is read from a saved style", () => {
  it("no label without bars or without a valid position", () => {
    expect(cleanBarValue({ barValue: "outside" })).toBeNull();
    expect(cleanBarValue({ bars: true })).toBeNull();
    expect(cleanBarValue({ bars: true, barValue: "above" as never })).toBeNull();
  });

  it("a bad field is read as absent, the rest stays", () => {
    const v = cleanBarValue({ bars: true, barValue: "inside", barValueSize: 900, barValueDigits: 99, barValueColor: "red", barValueFmt: "x" as never, barValueTurn: 1 as never });
    expect(v).toEqual({ position: "inside", fmt: "auto", digits: undefined, size: 9, color: undefined, turn: false, percent: false });
    expect(cleanBarValue({ bars: true, barValue: "centre", barValueSize: 12, barValueDigits: 3, barValueFmt: "sci", barValueColor: "#112233", barValueTurn: true, barValueShare: "percent" }))
      .toEqual({ position: "centre", fmt: "sci", digits: 3, size: 12, color: "#112233", turn: true, percent: true });
  });

  it("the wire carries the same fields", () => {
    expect(kindsWire({ bars: true, barValue: "outside" })).toEqual({ bar_value: "outside" });
    expect(kindsWire({ bars: true, barValue: "foot", barValueFmt: "fixed", barValueDigits: 1, barValueSize: 12, barValueColor: "#abcdef", barValueTurn: true, barValueShare: "percent" }))
      .toEqual({ bar_value: "foot", bar_value_fmt: "fixed", bar_value_digits: 1, bar_value_size: 12, bar_value_color: "#abcdef", bar_value_turn: true, bar_value_share: "percent" });
    expect(kindsWire({ barValue: "outside" })).toEqual({}); // no bars
    expect(kindsWire({ bars: true, barValue: "x" as never })).toEqual({});
    expect(kindsWire({ bars: true, barValue: "outside", barValueSize: 2, barValueDigits: 12, barValueColor: "red" })).toEqual({ bar_value: "outside" });
  });
});

// The canvas draws it through the real series builder and the real plugin.
class FakePath { rect() {} moveTo() {} lineTo() {} closePath() {} }
beforeAll(async () => {
  (globalThis as unknown as { Path2D: unknown }).Path2D = FakePath;
  await loadMarks();
});
const COLORS = { accentColor: "#8b5cf6", inkColor: "#101010", inkDimColor: "#666", isDarkBg: false };

function drawn(styles: SeriesStyle[], columns: number[][], axes = columns.map(() => 0), hide?: number): { series: uPlot.Series[]; text: { text: string; x: number; y: number; align: string; base: string; fill: string }[] } {
  const xs = columns[0].map((_, i) => i + 1);
  const payload = { data: [xs, ...columns], xLabel: "x", xUnit: "", series: columns.map((_, i) => ({ label: `S${i}`, unit: "", axis: axes[i] })) } as unknown as PlotPayload;
  const { series } = buildSeriesDefs(payload, { seriesStyles: styles }, columns.map((_, i) => `S${i}`), true, COLORS);
  const out: { text: string; x: number; y: number; align: string; base: string; fill: string }[] = [];
  const ctx = {
    fillStyle: "", textAlign: "", textBaseline: "", font: "", tx: 0, ty: 0,
    save() {}, restore() {}, beginPath() {}, rect() {}, clip() {}, rotate() {},
    translate(x: number, y: number) { this.tx = x; this.ty = y; },
    fillText(t: string) { out.push({ text: t, x: this.tx, y: this.ty, align: this.textAlign, base: this.textBaseline, fill: this.fillStyle }); },
  };
  const u = {
    ctx, bbox: { left: 0, top: 0, width: 400, height: 300 }, data: payload.data, series, scales: { x: {}, y: { distr: 1, min: 0 } },
    valToPos: (v: number, key: string) => (key === "x" ? v * 50 : 300 - v * 30),
  } as unknown as uPlot;
  const draw = barValuePlugins(styles)[0]?.hooks.draw as ((u: uPlot) => void) | undefined;
  for (const [i, s] of series.entries()) if (i) series[i] = s;
  (series as ValueSeries[]).forEach((s) => s.paths?.(u, series.indexOf(s), 0, xs.length - 1));
  if (hide != null) series[hide].show = false;
  draw?.(u);
  return { series, text: out };
}

describe("the canvas writes the value", () => {
  const sizes = (b?: DrawnBar[]) => b?.length;

  it("nothing without the option; a plain bar plot is unchanged", () => {
    const plain = drawn([{ bars: true }], [[1, 3, 2]]);
    expect(plain.text).toEqual([]);
    expect((plain.series[1] as ValueSeries).qzBars).toBeUndefined();
    expect(barValuePlugins([{ bars: true }])).toEqual([]);
  });

  it("each bar shows its own value beyond its end in the ink, level text centred above it", () => {
    const d = drawn([{ bars: true, barValue: "outside" }], [[1, 3, 2]]);
    expect(d.text.map((t) => t.text)).toEqual(["1", "3", "2"]);
    expect(d.text.every((t) => t.fill === "#101010" && t.align === "center" && t.base === "bottom")).toBe(true);
    expect(d.text[1].y).toBeLessThan(300 - 3 * 30); // above the end of the bar of 3 (canvas y runs down)
    expect(sizes((d.series[1] as ValueSeries).qzBars)).toBe(3);
  });

  it("a stacked bar shows its own value, a floating bar its length, a negative bar below its end", () => {
    const stack = drawn([{ bars: true, stack: true, barValue: "centre" }, { bars: true, stack: true, barValue: "centre" }], [[1, 2], [3, 4]]);
    expect(stack.text.map((t) => t.text).sort()).toEqual(["1", "2", "3", "4"]);
    const float = drawn([{ bars: true, float: "low" }, { bars: true, float: "high", barValue: "outside" }], [[2, 3], [5, 9]]);
    expect(float.text.map((t) => t.text)).toEqual(["3", "6"]);
    const neg = drawn([{ bars: true, barValue: "outside" }], [[-2, 2]]);
    expect(neg.text[0].base).toBe("top"); // beyond the end of a bar that hangs down: the text hangs below it
    expect(neg.text[1].base).toBe("bottom");
  });

  it("a share shows the true value or, asked, the percent", () => {
    const base = { bars: true, stack: true, stackPercent: true, barValue: "centre" as const };
    expect(drawn([base, { ...base }], [[1, 3], [3, 1]]).text.map((t) => t.text).sort()).toEqual(["1", "1", "3", "3"]);
    const pct = { ...base, barValueShare: "percent" as const };
    expect(drawn([pct, { ...pct }], [[1, 3], [3, 1]]).text.map((t) => t.text).sort()).toEqual(["25 %", "25 %", "75 %", "75 %"]);
  });

  it("a hidden curve writes nothing", () => {
    expect(drawn([{ bars: true, barValue: "outside" }], [[1, 3, 2]], [0], 1).text).toEqual([]);
  });

  it("a label too big for the inside moves beyond the end", () => {
    const small = drawn([{ bars: true, barValue: "inside", barValueSize: 30 }], [[0.2, 8]]);
    expect(small.text).toHaveLength(2);
    expect(small.text[0].base).toBe("bottom"); // the short bar's label moved out (beyond its end)
    expect(small.text[1].base).toBe("top"); // the tall one fits inside, hanging from its end
  });

  it("is lazy: the plugin and the rules ride the marks chunk", () => {
    expect(typeof marks()?.applyKinds).toBe("function");
  });
});
