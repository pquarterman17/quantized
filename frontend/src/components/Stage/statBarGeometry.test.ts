// The bars of a statistics bar chart stand where the shared rule says (`lib/barGeometry`, pinned by
// `tests/fixtures/wire/bar_geometry.json`, which `tests/test_bar_geometry.py` draws): on the canvas, in the double-click hit test, and
// the same as the export. The fixture's offsets are in slots; one slot is the plot's width over the number of categories.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { BAR_CAP, BAR_CLUSTER, BAR_FILL, barGeometry, barRule, barRuleWire } from "../../lib/barGeometry";
import { resolveStatMarks } from "../../lib/statMarks";
import { barSeriesAt } from "./statBarHit";
import { drawBar } from "./statRenderBar";
import { plotRect, type StatDrawData } from "./statRender";

const FIX = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../../tests/fixtures/wire/bar_geometry.json"), "utf-8")) as {
  cluster: number; fill: number; cap: number;
  cases: { n_series: number; stacked: boolean; bars: { offset: number; width: number }[] }[];
  rule_cases: { n_series: number; stacked: boolean; cluster: number; fill: number; bars: { offset: number; width: number }[] }[];
  percent: { bar_width: number | null; bar_gap: number | null; rule: [number, number] | null }[];
};

const barDraw = (n: number, stacked: boolean): Extract<StatDrawData, { mode: "bar" }> => ({
  mode: "bar", valueLabel: "v", groupLabel: "g", stacked,
  data: {
    seriesLabels: Array.from({ length: n }, (_, i) => `s${i}`),
    groups: ["g1", "g2", "g3"].map((label) => ({ label, series: Array.from({ length: n }, (_s, k) => ({ mean: 2 + k, sem: 0.1, n: 4 })) })),
  },
  marks: resolveStatMarks("bar", {} as never),
});

/** Every `fillRect` (the bars) and the whisker caps' x extents, on a recording canvas. */
function paint(d: StatDrawData) {
  const rects: { x: number; w: number }[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (t, k: string) => (k in t ? t[k] : k === "measureText" ? () => ({ width: 6 }) : k === "fillRect" ? (x: number, _y: number, w: number) => void rects.push({ x, w }) : () => {}),
    set: (t, k: string, v) => { t[k] = v; return true; },
  }) as unknown as CanvasRenderingContext2D;
  const rect = plotRect(600, 400, d);
  drawBar(ctx, rect, d as Extract<StatDrawData, { mode: "bar" }>, "#fff", "#999");
  return { rects, rect };
}

describe("the shared bar rule", () => {
  it("is the fixture's", () => {
    expect([BAR_CLUSTER, BAR_FILL, BAR_CAP]).toEqual([FIX.cluster, FIX.fill, FIX.cap]);
    for (const c of FIX.cases) {
      const got = barGeometry(c.n_series, c.stacked);
      expect(got).toHaveLength(c.bars.length);
      got.forEach((b, i) => {
        expect(b.offset).toBeCloseTo(c.bars[i]!.offset, 12);
        expect(b.width).toBeCloseTo(c.bars[i]!.width, 12);
      });
    }
  });

  it("is what the canvas draws: each bar at its offset and width, in slots of the plot", () => {
    for (const c of FIX.cases.filter((k) => !k.stacked)) {
      const { rects, rect } = paint(barDraw(c.n_series, false));
      const slotW = rect.w / 3;
      const first = rects.slice(0, c.n_series); // category 1
      first.forEach((r, i) => {
        expect((r.x + r.w / 2 - (rect.x + 0.5 * slotW)) / slotW).toBeCloseTo(c.bars[i]!.offset, 6);
        expect(r.w / slotW).toBeCloseTo(c.bars[i]!.width, 6);
      });
    }
  });

  it("is what the double-click finds: a point on the first bar of a cluster hits it, the old narrow edge does not miss it", () => {
    const d = barDraw(3, false);
    const rect = plotRect(600, 400, d);
    const slotW = rect.w / 3;
    const bar = barGeometry(3, false)[0]!;
    const x = rect.x + 0.5 * slotW + (bar.offset - bar.width / 2 + 0.02) * slotW; // just inside the wider bar's left edge
    expect(barSeriesAt(d, 600, 400, x, rect.y + rect.h - 3)).toBe("s0");
    expect(barSeriesAt(d, 600, 400, rect.x + 0.5 * slotW + (bar.offset - bar.width / 2 - 0.03) * slotW, rect.y + rect.h - 3)).toBeNull();
  });

  it("draws a stack as one bar of the stack width", () => {
    const { rects, rect } = paint(barDraw(2, true));
    expect(rects[0]!.w / (rect.w / 3)).toBeCloseTo(BAR_CLUSTER * BAR_FILL, 6);
  });
});

describe("a chosen bar width and gap (S58)", () => {
  it("follows the fixture", () => {
    for (const c of FIX.rule_cases) {
      const got = barGeometry(c.n_series, c.stacked, { cluster: c.cluster, fill: c.fill });
      got.forEach((b, i) => {
        expect(b.offset).toBeCloseTo(c.bars[i]!.offset, 12);
        expect(b.width).toBeCloseTo(c.bars[i]!.width, 12);
      });
    }
    for (const c of FIX.percent) {
      const marks = { ...(c.bar_width !== null ? { barWidth: c.bar_width } : {}), ...(c.bar_gap !== null ? { barGap: c.bar_gap } : {}) };
      const r = barRule(marks);
      if (c.rule) expect([r.cluster, r.fill]).toEqual([expect.closeTo(c.rule[0], 12), expect.closeTo(c.rule[1], 12)]);
      else expect(r).toEqual({ cluster: BAR_CLUSTER, fill: BAR_FILL });
      expect(Object.keys(barRuleWire(marks)).length).toBe(Object.keys(marks).length);
    }
  });
  it("is what the canvas draws and the double-click finds; the untouched chart is the same as before", () => {
    const d = { ...barDraw(2, false), marks: resolveStatMarks("bar", { barWidth: 60, barGap: 0 }) };
    const { rects, rect } = paint(d);
    const slotW = rect.w / 3;
    expect(rects[0]!.w / slotW).toBeCloseTo(0.3, 6);
    const centre = rect.x + 0.5 * slotW;
    expect(barSeriesAt(d, 600, 400, centre - 0.15 * slotW, rect.y + rect.h - 3)).toBe("s0");
    expect(barSeriesAt(d, 600, 400, centre - 0.34 * slotW, rect.y + rect.h - 3)).toBeNull(); // outside the narrower cluster
    const plain = paint(barDraw(2, false)).rects.map((r) => [r.x, r.w]);
    const same = paint({ ...barDraw(2, false), marks: resolveStatMarks("bar", { barWidth: 80, barGap: 15 }) }).rects.map((r) => [r.x, r.w]);
    expect(same).toEqual(plain); // the defaults typed in are no change
  });
});
