// Letters and brackets stand over a value written on the bars that is turned or lifted over a taller bar (the layout reads it on a reference plot).
import { describe, expect, it } from "vitest";

import { buildComparisons, type PairP, type StatComparisonsResult } from "../../lib/statComparisons";
import { resolveStatMarks } from "../../lib/statMarks";
import { barLegendCorner } from "./statBarLegendPlace";
import { labelRise } from "./statBarLabelRise";
import { barDomain, drawMarks } from "./statDrawMarks";
import { groupTops, layoutComparisons, layoutMetrics, type CategoricalDraw } from "./statCompareLayout";
import type { StatDrawData } from "./statRender";

type Bar = Extract<StatDrawData, { mode: "bar" }>;
const cell = (mean: number) => ({ mean, n: 5, sem: 1, err: 1 });
// twelve narrow categories, a tall bar then a short one: a 34 pt value is wider than a short bar's neighbours' gap, so its label is lifted over the tall bar beside it
const groups = Array.from({ length: 12 }, (_, i) => ({ label: `g${i}`, series: [cell(i % 2 ? 1000 : 2000)] }));
const marks = (look: Record<string, unknown> | undefined) => resolveStatMarks("bar", look ? ({ seriesLooks: { S: look } } as never) : ({} as never));
const draw = (look?: Record<string, unknown>): Bar =>
  ({ mode: "bar", stacked: false, valueLabel: "v", groupLabel: "g", showN: false, data: { seriesLabels: ["S"], groups }, marks: marks(look) } as unknown as Bar);
const values = (d: Bar) => d.data.groups.map((g) => g.series[0]!.mean);
const letters = (): StatComparisonsResult => ({
  method: "tukey", display: "letters", exact: false, pairs: [], letters: groups.map((_, i) => "abcdefghijkl"[i]!), note: "",
});
const pair = (a: number, b: number, p: number): PairP => ({ a, b, p });
const LOOK = { barValue: "outside", barValueSize: 34 };

describe("a written value that is turned or lifted over a taller bar", () => {
  it("reaches over the neighbour it was lifted over, and nothing is counted when no value is written", () => {
    const rise = labelRise(draw(LOOK));
    expect(rise.over(1, 1)).toBeGreaterThan(groupTops(draw(LOOK) as CategoricalDraw)[0]!); // higher than the tall bar beside it
    expect(labelRise(draw(undefined)).over(0, 11)).toBe(-Infinity);
  });

  it("puts every letter over the value written for it", () => {
    const on = draw(LOOK) as CategoricalDraw;
    const gap = layoutMetrics(on).gap;
    const rise = labelRise(on as Bar);
    const marksOn = layoutComparisons(on, letters(), groups.map((_, i) => i));
    expect(marksOn.letters).toHaveLength(12);
    marksOn.letters.forEach((l, i) => {
      expect(l.y).toBeGreaterThanOrEqual(rise.over(i, i) + gap - 1e-9);
      expect(l.y).toBeGreaterThanOrEqual(groupTops(on)[i]! + gap);
    });
    expect(marksOn.top).toBeGreaterThan(Math.max(...marksOn.letters.map((l) => l.y)));
    // the marks raise the axis, which makes a written value taller in value units: the letters stand over it on the axis they make the chart draw
    const drawn = barDomain({ ...on, comparisons: marksOn } as Bar, drawMarks(on as Bar));
    const settled = labelRise(on as Bar, drawn);
    marksOn.letters.forEach((l, i) => expect(l.y).toBeGreaterThanOrEqual(settled.over(i, i) + gap - 0.02 * (drawn[1] - drawn[0])));
  });

  it("puts a bracket over the values of the groups it spans, and leaves a draw that writes none as it was", () => {
    const on = draw(LOOK) as CategoricalDraw;
    const r = buildComparisons("tukey", "brackets", false, values(draw(LOOK)), [pair(2, 6, 0.0004)], null);
    if ("error" in r) throw new Error(r.error);
    const idx = groups.map((_, i) => i);
    const m = layoutComparisons(on, r, idx);
    expect(m.brackets[0]!.y).toBeGreaterThanOrEqual(labelRise(on as Bar).over(2, 6) + layoutMetrics(on).gap - 1e-9);
    const off = draw(undefined) as CategoricalDraw;
    const mo = layoutComparisons(off, r, idx);
    const tops = groupTops(off);
    expect(mo.brackets[0]!.y).toBeCloseTo(Math.max(...tops.slice(2, 7)) + layoutMetrics(off).bracketGap, 9);
  });

  it("the legend keeps off a turned value, which stands as tall as its text is long", () => {
    // twelve categories of two series; the last one's value ("1500.000", turned) stands up under the legend's upper right corner
    const two = {
      mode: "bar", stacked: false, valueLabel: "v", groupLabel: "g", showN: false, showLegend: true, valueRange: [0, 3200],
      data: { seriesLabels: ["S", "T"], groups: Array.from({ length: 12 }, (_, i) => ({ label: `g${i}`, series: [cell(i === 11 ? 1500 : 300), cell(200)] })) },
      marks: marks({ barValue: "outside", barValueFmt: "fixed", barValueDigits: 3, barValueSize: 16 }),
    } as unknown as Bar;
    const boxes = labelRise(two, [0, 3200]).boxes;
    expect(boxes.length).toBeGreaterThan(0);
    expect(Math.max(...boxes.map((b) => b.y1))).toBeGreaterThan(0.6); // taller than the one line the legend used to allow for
    expect(barLegendCorner(two)).not.toBe("upper right");
  });

  it("counts a value the reference plot has no room for, so the legend keeps off it", () => {
    const tall = {
      mode: "bar", stacked: false, valueLabel: "v", groupLabel: "g", showN: false, showLegend: true, valueRange: [0, 3200],
      data: { seriesLabels: ["S", "T"], groups: Array.from({ length: 10 }, (_, i) => ({ label: `g${i}`, series: [cell(i === 9 ? 2900 : 500), cell(300)] })) },
      marks: marks({ barValue: "outside", barValueSize: 12 }),
    } as unknown as Bar;
    expect(labelRise(tall, [0, 3200]).boxes.some((b) => b.x0 > 0.85 && b.y1 > 0.95)).toBe(true);
    expect(barLegendCorner(tall)).not.toBe("upper right");
  });
});
