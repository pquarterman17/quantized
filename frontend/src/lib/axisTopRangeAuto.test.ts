// A typed top X range over an AUTOSCALED bottom axis (item 54): the screen half. tests/fixtures/wire/axis_top_range.json is also read by
// tests/test_axis_top_range.py, so the screen and the export resolve the range to the same map and the same tick labels.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";
import uPlot from "uplot";

import { axisDraft, axisDraftErrors, axisPatch } from "./axisDialogModel";
import type { AxisFormat, TopAxis } from "./axisFormat";
import { sanitizeAxisExtras } from "./axisFormatRead";
import { topTicks } from "./axisTop";
import { topRangeFit } from "./axisTopDraft";
import { hasTopRange, topAtRange } from "./axisTopRange";
import { topAxis } from "./axisStyleExtras";
import { defaultPlotView } from "./plotview";
import { topXBlock, type TopXView } from "./topXCurves";

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "../../../tests/fixtures/wire/axis_top_range.json");
interface Case { name: string; top: TopAxis; range: [number, number]; resolved: { factor: number; shift: number }; ticks: { pos: number; label: string }[] }
const CASES = (JSON.parse(readFileSync(FIXTURE, "utf8")) as { cases: Case[] }).cases;

describe("a typed top range over an autoscaled bottom axis", () => {
  it.each(CASES)("$name: the screen resolves the same map and ticks as the export", ({ top, range, resolved, ticks }) => {
    const at = topAtRange(top, range[0], range[1]);
    expect(at.factor).toBeCloseTo(resolved.factor, 9);
    expect(at.shift ?? 0).toBeCloseTo(resolved.shift, 9);
    const got = topTicks(at, range[0], range[1]);
    expect(got.map((t) => t.label)).toEqual(ticks.map((t) => t.label));
    got.forEach((t, i) => expect(t.pos).toBeCloseTo(ticks[i].pos, 6));
  });

  it("is drawn by the uPlot top axis from the range uPlot autoscaled, whatever it is", () => {
    const axis = topAxis({ kind: "linear", rangeFrom: 100, rangeTo: 300 }, { font: "12px sans-serif" } as uPlot.Axis);
    const u = { valToPos: (v: number) => v * 10 } as unknown as uPlot;
    for (const [min, max] of [[0, 10], [5, 15]] as const) {
      const splits = axis.splits as (u: uPlot, i: number, min: number, max: number) => number[];
      const at = splits(u, 0, min, max);
      expect(at[0]).toBeCloseTo(min, 6);
      expect(at[at.length - 1]).toBeCloseTo(max, 6); // From sits at the bottom minimum and To at its maximum
      expect((axis.values as () => string[])()).toHaveLength(at.length);
    }
  });

  it("is saved from the dialog as from / to only when the bottom limits are not both typed", () => {
    const view = { ...defaultPlotView(), xLim: null };
    const d = { ...axisDraft(view, "x"), topKind: "linear" as const, topFrom: "100", topTo: "300" };
    const top = (axisPatch(view, "x", d).xFmt as AxisFormat).top;
    expect(top).toMatchObject({ kind: "linear", rangeFrom: 100, rangeTo: 300 });
    expect(top).not.toHaveProperty("factor");
    expect(axisDraftErrors(d, "x").filter((e) => /top/i.test(e))).toEqual([]);
    const typed = { ...d, from: "0", to: "10" };
    const solved = (axisPatch(view, "x", typed).xFmt as AxisFormat).top;
    expect(solved).toMatchObject({ factor: 20, shift: 100 }); // typed-bottom behaviour is unchanged
    expect(solved).not.toHaveProperty("rangeFrom");
    expect(axisDraft({ ...view, xFmt: { ...view.xFmt, top: top! } }, "x")).toMatchObject({ topFrom: "100", topTo: "300" });
  });

  it("still needs the bottom limits for a log axis and for curves drawn against the top axis", () => {
    const base = { topFrom: "1", topTo: "100", from: "", to: "", scale: "log" };
    expect(topRangeFit(base)).toMatch(/log X axis/);
    expect(topRangeFit({ topFrom: "1", topTo: "2", from: "", to: "", scale: "linear", own: true })).toMatch(/Curves drawn against the top axis/);
    expect(topRangeFit({ topFrom: "1", topTo: "2", from: "", to: "5", scale: "linear" })).toEqual({ from: 1, to: 2 });
  });

  it("is kept by the sanitizer for a linear top axis only, and leaves factor / shift documents alone", () => {
    const keep = (top: TopAxis) => sanitizeAxisExtras({ mode: "auto", digits: 2, top }).top;
    expect(keep({ kind: "linear", rangeFrom: 1, rangeTo: 2 })).toMatchObject({ rangeFrom: 1, rangeTo: 2 });
    expect(keep({ kind: "reciprocal", rangeFrom: 1, rangeTo: 2 })).not.toHaveProperty("rangeFrom");
    expect(keep({ kind: "linear", rangeFrom: 2, rangeTo: 2 })).not.toHaveProperty("rangeFrom");
    const old: TopAxis = { kind: "linear", factor: 20, shift: 100 };
    expect(keep(old)).toEqual(old);
    expect(topAtRange(old, 0, 99)).toBe(old);
    expect(hasTopRange(old)).toBe(false);
  });

  it("takes no curves of its own: their positions would chase the autoscale", () => {
    const v = { xFmt: { mode: "auto", digits: 2, top: { kind: "linear", own: true, rangeFrom: 1, rangeTo: 2 } }, xScale: "linear", y2Keys: null, waterfall: 0, stackMode: false, polarMode: false, statMode: false, exchangeXY: false, groupKey: null, facetKey: null } as TopXView;
    expect(topXBlock(v)).toBe("range");
  });
});
