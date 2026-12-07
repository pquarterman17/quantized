// An imported Origin column / bar plot's look (wave 50): the one rule for the X-Y stage and the Stat Stage's bars.

import { describe, expect, it } from "vitest";

import { originBarLookFields, withBarSeriesLooks } from "./originBarLook";
import { originCurveSeriesStyle } from "./originCurveText";
import type { StatMarksByMode, StatPicks } from "./plotviewSanitize";
import type { Dataset } from "./types";

describe("originBarLookFields", () => {
  it("a bar's cluster share of its slot is its width, only inside 10 to 100 percent", () => {
    expect(originBarLookFields({ color: "#C0C0C0", barCluster: 80 }).barWidth).toBe(0.8);
    expect(originBarLookFields({ color: "#C0C0C0", barCluster: 5 }).barWidth).toBeUndefined();
    expect(originBarLookFields({ color: "#C0C0C0" }).barWidth).toBeUndefined();
  });

  it("a solid non-white fill is the colour, with its border", () => {
    expect(originBarLookFields({ color: "#C0C0C0", barEdge: "#000000", barEdgeWidth: 1, barAlpha: 0.5 })).toEqual({ color: "#C0C0C0", fillAlpha: 0.5, edgeColor: "#000000", edgeWidth: 1 });
  });

  it("a white fill is a fillColor and the colour is the border's, never white", () => {
    const out = originBarLookFields({ color: "#FFFFFF", barEdge: "#000000", barEdgeWidth: 0.5, barAlpha: 1 });
    expect(out).toEqual({ fillColor: "#FFFFFF", fillAlpha: 1, edgeColor: "#000000", edgeWidth: 0.5, color: "#000000" });
  });

  it("purple hatching on white: the pattern is drawn in the border colour when its own is automatic", () => {
    const out = originBarLookFields({ color: "#FFFFFF", barEdge: "#7F469B", barPattern: 3, barPatternWidth: 0.25 });
    expect(out).toMatchObject({ fillColor: "#FFFFFF", fillPattern: "forward", patternColor: "#7F469B", patternWidth: 0.25, color: "#7F469B" });
  });

  it("an explicit pattern colour wins; 6 and 9 are backward and cross; an unproven number is no pattern", () => {
    expect(originBarLookFields({ color: "#FDC897", barPattern: 6, barPatternColor: "#112233" })).toMatchObject({ fillPattern: "backward", patternColor: "#112233", color: "#FDC897" });
    expect(originBarLookFields({ color: "#FDC897", barPattern: 9 }).fillPattern).toBe("cross");
    expect(originBarLookFields({ color: "#FDC897", barPattern: 4 }).fillPattern).toBeUndefined();
  });

  it("no fill and no border; a gradient or a colour per point keeps the palette (no colour at all)", () => {
    expect(originBarLookFields({ barFill: "none", barEdge: "#333333" })).toEqual({ fillColor: "none", edgeColor: "#333333", color: "#333333" });
    expect(originBarLookFields({ barEdge: "none", color: "#FF0000" })).toEqual({ color: "#FF0000", edgeColor: "none" });
    expect(originBarLookFields({ barFill: "gradient" })).toEqual({});
    expect(originBarLookFields({ barByPoint: true })).toEqual({});
  });

  it("the fill's opacity is Origin's: 0.5 where Origin reads 50 % transparency, none where it did not say", () => {
    expect(originBarLookFields({ color: "#FFFF00", barAlpha: 0.5 })).toMatchObject({ color: "#FFFF00", fillAlpha: 0.5 });
    expect(originBarLookFields({ color: "#FFFF00" }).fillAlpha).toBeUndefined();
    expect(originBarLookFields({ barFill: "none", barAlpha: 0.5 }).fillAlpha).toBeUndefined(); // no fill, no opacity
    expect(originBarLookFields({ color: "#FFFF00", barAlpha: 7 }).fillAlpha).toBeUndefined();
  });

  it("a curve with none of it states nothing but its fill colour", () => {
    expect(originBarLookFields({ color: "#336699" })).toEqual({ color: "#336699" });
    expect(originBarLookFields({})).toEqual({});
  });
});

describe("the curve style of a column or bar plot", () => {
  it("carries the look beside `bars`, and a bar plot turns on its side", () => {
    expect(originCurveSeriesStyle({ plotType: "column", color: "#FFFFFF", barEdge: "#000000", barAlpha: 1 })).toEqual({ bars: true, fillColor: "#FFFFFF", fillAlpha: 1, edgeColor: "#000000", color: "#000000" });
    expect(originCurveSeriesStyle({ plotType: "bar", color: "#C0C0C0" })).toEqual({ bars: "horizontal", color: "#C0C0C0" });
  });
});

describe("withBarSeriesLooks", () => {
  const ds = { id: "d", name: "d", data: { time: [0], values: [[1, 2]], labels: ["A", "B"], units: ["", ""], metadata: {} } } as Dataset;
  const selection = {
    yKeys: [0, 1],
    styles: { 0: { bars: true as const, color: "#C0C0C0", edgeColor: "#000000" }, 1: { bars: true as const, fillColor: "#FFFFFF", fillPattern: "cross" as const, color: "#7F469B" } },
    labels: { 1: "Treated" },
  };

  it("keys each series by the name the stage shows: the legend caption, else the column", () => {
    const state: { statMode?: true; statPicks?: StatPicks; statMarks?: StatMarksByMode } = { statMode: true, statPicks: { mode: "bar" } };
    const out = withBarSeriesLooks(state, selection, ds);
    expect(out.statMarks?.bar?.seriesLooks).toEqual({
      A: { color: "#C0C0C0", edgeColor: "#000000" },
      Treated: { color: "#7F469B", fillColor: "#FFFFFF", fillPattern: "cross" },
    });
  });

  it("leaves any other page, and a page with no look, as it was", () => {
    const box = { statMode: true as const, statPicks: { mode: "box" as const } };
    expect(withBarSeriesLooks(box, selection, ds)).toBe(box);
    const bar = { statMode: true as const, statPicks: { mode: "bar" as const } };
    expect(withBarSeriesLooks(bar, null, ds)).toBe(bar);
  });

  it("makes an Origin bar chart's bars touch (gap 0), with or without a look of its own", () => {
    const bar: { statMode?: true; statPicks?: StatPicks; statMarks?: StatMarksByMode } = { statMode: true, statPicks: { mode: "bar" } };
    const plain = withBarSeriesLooks(bar, { yKeys: [0], styles: { 0: { bars: true as const } }, labels: {} }, ds);
    expect(plain.statMarks?.bar).toEqual({ barGap: 0 });
    expect(withBarSeriesLooks(bar, selection, ds).statMarks?.bar?.barGap).toBe(0);
  });

  it("takes the cluster width from Origin's gap: 100 - Gap of the FIRST series, never for the bars' own look", () => {
    const bar: { statMode?: true; statPicks?: StatPicks; statMarks?: StatMarksByMode } = { statMode: true, statPicks: { mode: "bar" } };
    const sel = { yKeys: [0, 1], styles: { 0: { bars: true as const, barWidth: 0.8, color: "#C0C0C0" }, 1: { bars: true as const, barWidth: 0.5 } }, labels: {} };
    const out = withBarSeriesLooks(bar, sel, ds);
    expect(out.statMarks?.bar?.barWidth).toBe(80);
    expect(out.statMarks?.bar?.seriesLooks).toEqual({ A: { color: "#C0C0C0" } });
    expect(withBarSeriesLooks(bar, { yKeys: [0], styles: { 0: { bars: true as const } }, labels: {} }, ds).statMarks?.bar?.barWidth).toBeUndefined();
  });
});
