// What the canvas draws for the fill baseline, the 100 % stack and the side-by-side bars (wave 52), through the real series builder and the
// real options builder, with the marks chunk loaded: the paths, `fillTo`, the 0 to 100 range, the title, and nothing changed without a flag.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { beforeAll, describe, expect, it } from "vitest";
import type uPlot from "uplot";

import { loadMarks } from "./marksLoader";
import type { PlotPayload } from "./plotdata";
import type { SeriesStyle } from "./seriesStyleTypes";
import { errorReach } from "./uplotErrorRange";
import { buildSeriesDefs } from "./uplotSeries";
import { marks } from "./marksLoader";

class FakePath {
  rects: number[][] = [];
  rect(...r: number[]) { this.rects.push(r); }
  moveTo() {}
  lineTo() {}
  closePath() {}
}
const COLORS = { accentColor: "#8b5cf6", inkColor: "#000", inkDimColor: "#666", isDarkBg: false };

beforeAll(async () => {
  (globalThis as unknown as { Path2D: unknown }).Path2D = FakePath;
  await loadMarks();
});

const payload = (axes: number[] = [0, 0, 0]): PlotPayload => ({
  data: [[1, 2, 3], [2, 1, 0], [2, 1, 0], [4, 2, 0]], series: axes.map((axis, i) => ({ label: `S${i}`, unit: "", axis })),
  xLabel: "X", xUnit: "",
} as unknown as PlotPayload);

const series = (styles: SeriesStyle[], p = payload()) =>
  buildSeriesDefs(p, { seriesStyles: styles }, p.series.map((s) => s.label), true, COLORS).series;

/** A uPlot stand-in: the pixel of a value is the value itself, so a rect reads straight back as data. */
function fakeU(p: PlotPayload, log = false): uPlot {
  return {
    data: p.data, series: [{}, ...p.series.map(() => ({ scale: "y" }))], scales: { x: {}, y: { distr: log ? 3 : 1, min: 0 } },
    valToPos: (v: number) => v,
  } as unknown as uPlot;
}
const rects = (b: unknown, u: uPlot, s: number): number[][] => ((b as (u: uPlot, s: number, a: number, z: number) => { stroke: FakePath })(u, s, 0, 2).stroke).rects;

describe("a 100 % stack", () => {
  const styles: SeriesStyle[] = [0, 1, 2].map((i) => ({ bars: true, stack: true, ...(i === 1 ? { stackPercent: true } : {}) }));

  it("draws every stacked bar as its share, from where the share below ends (one flagged curve flags the axis)", () => {
    const p = payload();
    const s = series(styles, p);
    const u = fakeU(p);
    // row 0: 2 / 2 / 4 of 8 -> series 1 stands from 25 to 50 (a rect is x, y, w, h)
    const r = rects(s[2].paths, u, 2);
    expect(r[0].slice(1)).toEqual([25, expect.any(Number), 25]);
    expect(r[1].slice(1, 4)[0]).toBe(25);
    expect(r).toHaveLength(2); // row 2 sums to zero: a share of nothing draws no bar
  });

  it("an unflagged plot keeps the plain stacked path", () => {
    const plain = series(styles.map((s) => ({ ...s, stackPercent: undefined })));
    const flagged = series(styles);
    expect(flagged[2].paths).not.toBe(plain[2].paths);
    expect(plain[2].paths).toBeDefined();
  });

  it("a log axis draws the stack plain, in true values", () => {
    const p = payload();
    const s = series(styles, p);
    const r = rects(s[2].paths, fakeU(p, true), 2);
    expect(r[0].slice(1)).toEqual([2, expect.any(Number), 2]); // from the total below (2), its own height (2): true values
  });
});

describe("bars side by side", () => {
  it("stand apart inside the slot, each narrower, the group centred on the X", () => {
    const st: SeriesStyle[] = [{ bars: true, barSide: true }, { bars: true, barSide: true }];
    const p = payload([0, 0]);
    const s = series(st, p);
    const u = fakeU(p);
    const a = rects(s[1].paths, u, 1)[0];
    const b = rects(s[2].paths, u, 2)[0];
    expect(a[2]).toBeCloseTo(0.3, 9);
    expect(b[2]).toBeCloseTo(0.3, 9);
    expect(b[0] - a[0]).toBeCloseTo(0.3, 9);
    expect((a[0] + b[0] + b[2]) / 2 - 1).toBeCloseTo(0, 9); // centred on x = 1
  });

  it("on a turned plot the first bar stands LOWEST (Origin's sideways grouped bar, specimen h_group_text; the export too)", () => {
    const p = payload([0, 0]);
    const s = series([{ bars: "horizontal", barSide: true }, { bars: "horizontal", barSide: true }], p);
    // x scale vertical (ori 1): X value v sits at pixel 100 - v, so a LARGER pixel is lower on screen
    const u = { ...fakeU(p), scales: { x: { ori: 1 }, y: { distr: 1, min: 0 } }, valToPos: (v: number, sc: string) => (sc === "x" ? 100 - v : v) } as unknown as uPlot;
    const first = rects(s[1].paths, u, 1)[0]; // a turned rect is lo, top, length, thickness
    const second = rects(s[2].paths, u, 2)[0];
    expect(first[1] + first[3] / 2).toBeCloseTo(99 + 0.15, 9);
    expect(second[1] + second[3] / 2).toBeCloseTo(99 - 0.15, 9);
    expect(first[1]).toBeGreaterThan(second[1]);
  });

  it("a whisker sits on its own bar: the shift is the bar's offset in its slot", () => {
    const st: SeriesStyle[] = [{ bars: true, barSide: true }, { bars: true, barSide: true }];
    const p = payload([0, 0]);
    const s = series(st, p);
    const u = fakeU(p);
    const shift = (i: number) => (s[i] as unknown as { qzSideShift: (u: uPlot) => number }).qzSideShift(u);
    expect(shift(1)).toBeCloseTo(-0.15, 9);
    expect(shift(2)).toBeCloseTo(0.15, 9);
    const alone = series([{ bars: true }, { bars: true }], payload([0, 0]));
    expect((alone[1] as unknown as { qzSideShift?: unknown }).qzSideShift).toBeUndefined(); // a plain bar has none
  });

  it("a window that blanks rows (null X) still draws every bar and keeps the slot", () => {
    const p = { ...payload([0, 0]), data: [[1, 2, 3, 4, null, null], [5, 6, 7, 8, null, null], [4, 3, 2, 1, null, null]] } as unknown as PlotPayload;
    const s = series([{ bars: true, barSide: true }, { bars: true, barSide: true }], p);
    const u = fakeU(p);
    // uPlot reports the index window 3..5 once nulls trail the X: the bars before it must not vanish
    const r = ((s[1].paths as unknown) as (u: uPlot, s: number, a: number, z: number) => { stroke: FakePath })(u, 1, 3, 5).stroke.rects;
    expect(r).toHaveLength(4);
    expect(r[0][2]).toBeCloseTo(0.3, 9); // the slot is the whole column's gap, not a lone index
  });

  it("a group at a LONE X is one X unit wide, as the export draws it, and its whiskers follow (F-1803)", () => {
    // four columns of one row: Origin's picture of such a page is a cluster 0.8 of a unit wide, the export's too; the canvas drew 12 px slivers
    const p = { ...payload([0, 0]), data: [[1], [5], [4]] } as unknown as PlotPayload;
    const st: SeriesStyle[] = [{ bars: true, barSide: true, barWidth: 0.8 }, { bars: true, barSide: true }];
    const s = series(st, p);
    const u = fakeU(p);
    const [a, b] = [rects(s[1].paths, u, 1)[0], rects(s[2].paths, u, 2)[0]];
    expect(a[2]).toBeCloseTo(0.4, 9); // half of 0.8 of ONE unit each
    expect(a[0]).toBeCloseTo(0.6, 9);
    expect(b[0]).toBeCloseTo(1.0, 9);
    const shift = (i: number) => (s[i] as unknown as { qzSideShift: (u: uPlot) => number }).qzSideShift(u);
    expect(shift(1)).toBeCloseTo(-0.2, 9);
    expect(shift(2)).toBeCloseTo(0.2, 9);
  });

  it("without the flag the bars keep the shared path", () => {
    const flat = series([{ bars: true }, { bars: true }], payload([0, 0]));
    const side = series([{ bars: true, barSide: true }, { bars: true, barSide: true }], payload([0, 0]));
    expect(flat[1].paths).not.toBe(side[1].paths);
  });
});

describe("the fill baseline", () => {
  it("runs to the bottom of the axis or a typed value; zero keeps uPlot's own", () => {
    const u = { scales: { y: { distr: 1, min: -7 } }, series: [{}, { scale: "y" }] } as unknown as uPlot;
    const to = (s: SeriesStyle): unknown => {
      const def = series([s], payload([0]))[1];
      return typeof def.fillTo === "function" ? def.fillTo(u, 1, 0, 0) : def.fillTo;
    };
    expect(to({ fill: "under", fillBase: "axis" })).toBe(-7);
    expect(to({ fill: "under", fillBase: 5 })).toBe(5);
    expect(to({ fill: "under" })).toBe(0);
    expect(to({ fill: "under", fillBase: "nonsense" as never })).toBe(0); // read as absent
    expect(to({ fill: "under", stack: true, fillBase: 5 })).not.toBe(5); // a stacked area keeps its totals
  });

  it("below zero on a log axis runs to the axis", () => {
    const def = series([{ fill: "under", fillBase: -3 }], payload([0]))[1];
    const u = { scales: { y: { distr: 3, min: 0.5 } }, series: [{}, { scale: "y" }] } as unknown as uPlot;
    expect((def.fillTo as (u: uPlot, s: number) => number)(u, 1)).toBe(0.5);
  });
});

describe("the range and the title of a share axis", () => {
  const args = { yScale: "linear" as const, seriesStyles: [{ bars: true, stack: true, stackPercent: true }, { bars: true, stack: true }] as SeriesStyle[] };

  it("0 to 100 and a share title on the stack's axis only", () => {
    const out = marks()!.percentArgs({ ...args, y2Scale: null, yLim: null, yAxisLabel: "" }, [{ axis: 0 }, { axis: 0 }]);
    expect(out.yLim).toEqual([0, 100]);
    expect(out.yAxisLabel).toBe("Share of total (%)");
    expect(out.y2Lim).toBeUndefined(); // no Y2 curve: nothing lands there
    const y2 = marks()!.percentArgs({ ...args, yLim: [0, 5] as [number, number], yAxisLabel: "" }, [{ axis: 1 }, { axis: 1 }]);
    expect(y2.y2Lim).toEqual([0, 100]);
    expect(y2.yLim).toEqual([0, 5]); // the Y axis is not the stack's: untouched
    expect(y2.yAxisLabel).toBe("");
  });

  it("a typed limit and a typed title stay; a log axis and a plot with no flag are untouched", () => {
    const typed = marks()!.percentArgs({ ...args, yLim: [0, 50] as [number, number], yAxisLabel: "My title" }, [{ axis: 0 }, { axis: 0 }]);
    expect(typed.yLim).toEqual([0, 50]);
    expect(typed.yAxisLabel).toBe("My title");
    const log = { ...args, yScale: "log" as const };
    expect(marks()!.percentArgs(log, [{ axis: 0 }, { axis: 0 }])).toBe(log);
    const none = { yScale: "linear" as const, seriesStyles: [{ bars: true, stack: true }] as SeriesStyle[] };
    expect(marks()!.percentArgs(none, [{ axis: 0 }])).toBe(none);
  });
});


// A curve hidden from the legend: the export is not sent it, so the canvas leaves it out of the stack, the share and the group at draw time
// (a live legend toggle changes `show` without rebuilding the options).
const HID = (JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../tests/fixtures/wire/bar_kinds.json"), "utf8")) as {
  hidden: { columns: Record<string, number[]>; plain_C: { base: number[]; top: number[] }; share_C: number[][]; side: { width: number; offsets: number[]; all_three_width: number } };
}).hidden;
const hp = (): PlotPayload => ({
  data: [[0, 1, 2], HID.columns.A, HID.columns.B, HID.columns.C], series: ["A", "B", "C"].map((label) => ({ label, unit: "", axis: 0 })), xLabel: "X", xUnit: "",
} as unknown as PlotPayload);
const hiddenU = (p: PlotPayload): uPlot => ({
  ...(fakeU(p) as unknown as object), series: [{}, { scale: "y" }, { scale: "y", show: false }, { scale: "y" }],
}) as unknown as uPlot;

describe("a curve hidden from the legend", () => {
  it("leaves a plain stack: the next bar stands on the visible curves, as the export", () => {
    const p = hp();
    const s = series([{ bars: true, stack: true }, { bars: true, stack: true }, { bars: true, stack: true }], p);
    const r = rects(s[3].paths, hiddenU(p), 3);
    expect(r.map((x) => x[1])).toEqual(HID.plain_C.base); // a rect is x, y (the lower edge), w, h with the pixel equal to the value
    expect(r.map((x) => x[1] + x[3])).toEqual(HID.plain_C.top);
  });

  it("leaves a 100 % stack: the shares are over the visible curves", () => {
    const p = hp();
    const s = series([{ bars: true, stack: true, stackPercent: true }, { bars: true, stack: true }, { bars: true, stack: true }], p);
    const r = rects(s[3].paths, hiddenU(p), 3);
    r.forEach((x, k) => {
      expect(x[1]).toBeCloseTo(HID.share_C[k][0], 4);
      expect(x[1] + x[3]).toBeCloseTo(HID.share_C[k][1], 4);
    });
  });

  it("closes the gap of a side-by-side group (and a lone survivor is a plain bar)", () => {
    const p = hp();
    const three = series([{ bars: true, barSide: true }, { bars: true, barSide: true }, { bars: true, barSide: true }], p);
    const u3 = { ...(fakeU(p) as unknown as object), series: [{}, { scale: "y" }, { scale: "y" }, { scale: "y" }] } as unknown as uPlot;
    expect(rects(three[3].paths, u3, 3)[0][2]).toBeCloseTo(HID.side.all_three_width, 9);
    const a = rects(three[1].paths, hiddenU(p), 1)[0];
    const c = rects(three[3].paths, hiddenU(p), 3)[0];
    expect(a[2]).toBeCloseTo(HID.side.width, 9);
    expect(c[2]).toBeCloseTo(HID.side.width, 9);
    expect(a[0] + a[2] / 2).toBeCloseTo(0 + HID.side.offsets[0], 9);
    expect(c[0] + c[2] / 2).toBeCloseTo(0 + HID.side.offsets[1], 9);
  });

  it("leaves the autoscale of a stack: the ends are asked again without the hidden curve", () => {
    const p = hp();
    const reach = errorReach(p, undefined, undefined, [{ bars: true, stack: true }, { bars: true, stack: true }, { bars: true, stack: true }])!;
    const top = reach.find((e) => e.series === 2 && e.on === 0 && e.rowsFor)!;
    expect(top.rows.map((r) => r[0])).toEqual([8, 4, 4.5]); // all three curves
    expect(top.rowsFor!((k) => k === 1)!.map((r) => r[0])).toEqual(HID.plain_C.top); // the second one hidden
    expect(top.rowsFor!(() => false)).toBeNull(); // nothing hidden: `rows` holds
  });
});
