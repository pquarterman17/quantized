// The value on the bars of a statistics bar chart: the painter's placement against the whisker and the n caption, the letters and the legend that
// keep clear of it, the series look that carries it, and the request's wire.
import { describe, expect, it } from "vitest";

import { normalizeSeriesLooks, seriesLooksWire } from "../../lib/statSeriesLooks";
import { percentBars } from "../../lib/barMatrix";
import { resolveStatMarks } from "../../lib/statMarks";
import { barCaps } from "./statNoteClearCap";
import { barLegendCorner } from "./statBarLegendPlace";
import { drawBarValues, hasBarValues } from "./statBarValuePaint";
import { barDomain, drawMarks } from "./statDrawMarks";
import { layoutMetrics } from "./statCompareLayout";
import { barYDomain } from "./statExportDomain";
import type { StatDrawData } from "./statRender";

type Bar = Extract<StatDrawData, { mode: "bar" }>;
const cell = (mean: number, sem = 2) => ({ mean, n: 5, sem, err: sem });
const draw = (marks: unknown, extra: Record<string, unknown> = {}): Bar => ({
  mode: "bar", stacked: false, valueLabel: "v", groupLabel: "g", showLegend: true, showN: false,
  data: { seriesLabels: ["S"], groups: [{ label: "A", series: [cell(10)] }, { label: "B", series: [cell(20, 3)] }] },
  marks, ...extra,
} as unknown as Bar);
const marks = (look: Record<string, unknown>) => resolveStatMarks("bar", { seriesLooks: { S: look } } as never);
const withLook = (look: Record<string, unknown>, extra: Record<string, unknown> = {}) => draw(marks(look), extra);

/** A canvas that records the text it is asked to write: [text, x, y]. */
function recorder() {
  const log: [string, number, number][] = [];
  const turns: string[] = []; // the texts written turned a quarter turn
  let origin: [number, number] = [0, 0];
  let turned = false;
  const ctx = {
    save() { turned = false; }, restore() {}, rotate() { turned = true; }, translate(x: number, y: number) { origin = [x, y]; },
    fillText(t: string) { log.push([t, origin[0], origin[1]]); if (turned) turns.push(t); }, fillStyle: "", font: "", textAlign: "", textBaseline: "",
  } as unknown as CanvasRenderingContext2D;
  return { ctx, log, turns };
}
const rect = { x: 50, y: 20, w: 300, h: 200 };
const run = (d: Bar) => {
  const { ctx, log } = recorder();
  const vy = (v: number) => rect.y + rect.h - (v / 40) * rect.h;
  drawBarValues(ctx, rect, d, drawMarks(d), [{ cx: 0.25 }, { cx: 0.75 }], vy, vy(0), "#000");
  return { log, vy };
};

describe("value on a statistics bar", () => {
  it("writes nothing for a chart nobody set it on", () => {
    expect(hasBarValues(draw(undefined), drawMarks(draw(undefined)))).toBe(false);
    expect(run(draw(undefined)).log).toEqual([]);
  });

  it("beyond the end starts over the whisker, and higher over the n caption", () => {
    const plain = run(withLook({ barValue: "outside" }));
    expect(plain.log.map((l) => l[0])).toEqual(["10", "20"]);
    expect(plain.log[1]![2]).toBeLessThan(plain.vy(23)); // up the screen from the cap of 20 + 3
    const counted = run(withLook({ barValue: "outside" }, { showN: true }));
    expect(counted.log[1]![2]).toBeLessThan(plain.log[1]![2]);
  });

  it("inside ends under the whisker's lower end", () => {
    const { log, vy } = run(withLook({ barValue: "inside" }));
    expect(log[1]![2]).toBeGreaterThanOrEqual(vy(17)); // down the screen from the whisker's lower end
  });

  it("a label wider than its bar is turned a quarter turn; means read to 4 figures", () => {
    const d = draw(marks({ barValue: "outside", barValueSize: 18 }), { data: { seriesLabels: ["S"], groups: [{ label: "A", series: [cell(113.4333333, 2)] }, { label: "B", series: [cell(160, 2)] }] } });
    const narrow = { x: 50, y: 20, w: 90, h: 200 }; // two slots of 45 px: the 14 pt text is wider than its bar
    const { ctx, log, turns } = recorder();
    const vy = (v: number) => narrow.y + narrow.h - (v / 400) * narrow.h;
    drawBarValues(ctx, narrow, { ...d, valueRange: [0, 400] } as Bar, drawMarks(d), [{ cx: 0.25 }, { cx: 0.75 }], vy, vy(0), "#000");
    expect(log.map((l) => l[0])).toEqual(["113.4", "160"]);
    expect(turns).toContain("113.4"); // turned, so it stands beside its own bar instead of over the taller one
    expect(log[0]![2]).toBeGreaterThan(vy(160)); // lower on the screen than the taller bar's top
  });

  it("a wide label with no room to turn beyond the end is written inside it, still turned", () => {
    const d = draw(marks({ barValue: "outside", barValueSize: 18 }), { data: { seriesLabels: ["S"], groups: [{ label: "A", series: [cell(140.5, 2)] }, { label: "B", series: [cell(10, 2)] }] } });
    const narrow = { x: 50, y: 20, w: 90, h: 200 };
    const { ctx, log, turns } = recorder();
    const vy = (v: number) => narrow.y + narrow.h - (v / 200) * narrow.h; // 43 pt over the first bar: a turned label (57 pt) does not fit, a level one does
    drawBarValues(ctx, narrow, { ...d, valueRange: [0, 200] } as Bar, drawMarks(d), [{ cx: 0.25 }, { cx: 0.75 }], vy, vy(0), "#000");
    expect(log.map((l) => l[0])).toEqual(["140.5", "10"]);
    expect(turns).toContain("140.5"); // one orientation per series: never written level instead
  });

  it("on a stack to 100 % writes each series' share of its stack, not its raw value", () => {
    const raw = { seriesLabels: ["S", "T"], groups: [{ label: "A", series: [cell(10, 0), cell(30, 0)] }, { label: "B", series: [cell(5, 0), cell(15, 0)] }] };
    const d = draw(marks({ barValue: "centre", barValueDigits: undefined }), { stacked: true, data: percentBars(raw), valueRange: [0, 100] });
    const { ctx, log } = recorder();
    const vy = (v: number) => rect.y + rect.h - (v / 100) * rect.h;
    drawBarValues(ctx, rect, d, drawMarks(d), [{ cx: 0.25 }, { cx: 0.75 }], vy, vy(0), "#000");
    // `marks` styles the series "S" only: its two shares (10 of 40 and 5 of 20 are both 25 %), never the raw 10 and 5
    expect(log.map((l) => l[0])).toEqual(["25", "25"]);
    expect(log.map((l) => l[0])).not.toContain("10");
  });

  it("is left out when there is no room over the whisker", () => {
    const d = withLook({ barValue: "outside" }, { valueRange: [0, 24] });
    const { ctx, log } = recorder();
    const vy = (v: number) => rect.y + rect.h - (v / 24) * rect.h;
    drawBarValues(ctx, rect, d, drawMarks(d), [{ cx: 0.25 }, { cx: 0.75 }], vy, vy(0), "#000");
    expect(log.map((l) => l[0])).toEqual(["10"]);
  });

  it("holds room over the tallest bar, in the canvas and in the request, only when it is on", () => {
    const off = draw(undefined);
    const on = withLook({ barValue: "outside" });
    expect(barDomain(on)[1]).toBeGreaterThan(barDomain(off)[1]);
    expect(barYDomain(off)).toEqual({});
    expect(barYDomain(on).y_domain).toEqual(barDomain(on));
    expect(barYDomain(withLook({ barValue: "outside" }, { valueRange: [0, 30] })).y_domain).toEqual([0, 30]);
  });

  it("a letter over a bar clears the value too, as does a computed one; the legend keeps off it", () => {
    const on = withLook({ barValue: "outside", barValueSize: 12 });
    expect(barCaps(on)[0]!.rise).toBe(3 + 12);
    expect(barCaps(draw(undefined))[0]!.rise).toBeUndefined();
    expect(layoutMetrics(on as never).caption).toBeGreaterThan(layoutMetrics(draw(undefined) as never).caption);
    expect(barLegendCorner(draw(marks({ barValue: "outside" }), { data: { seriesLabels: ["S", "T"], groups: [{ label: "A", series: [cell(10), cell(38)] }] }, valueRange: [0, 40] }))).not.toBeNull();
  });
});

describe("series look", () => {
  it("keeps a valid value setting, drops a bad one, and sends it on the wire as the X-Y plot's keys", () => {
    const looks = normalizeSeriesLooks({ S: { barValue: "centre", barValueFmt: "fixed", barValueDigits: 1, barValueSize: 11, barValueTurn: true }, T: { barValue: "sideways", fillColor: "#112233" } });
    expect(looks?.S).toEqual({ barValue: "centre", barValueFmt: "fixed", barValueDigits: 1, barValueSize: 11, barValueTurn: true });
    expect(looks?.T).toEqual({ fillColor: "#112233" });
    expect(seriesLooksWire(looks, ["S", "T"])?.[0]).toEqual({ bar_value: "centre", bar_value_fmt: "fixed", bar_value_digits: 1, bar_value_size: 11, bar_value_turn: true });
  });
});
