// The look of a bar or an area on the canvas (wave 50). The shared contract with the export is `tests/fixtures/wire/bar_look.json`
// (Python half: `tests/test_calc_figure_bar_look.py`): the pattern names and the gap table.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { barLookSpec, barPaint } from "./barLook";
import { lookWire } from "./barLookWire";
import { DRAWN_PATTERNS, FILL_PATTERNS, snapGap, snappedGap } from "./fillPattern";
import { usesMarks } from "./marksLoader";
import { applyLooks } from "./uplotBarLook";
import type { SeriesStyle } from "./seriesStyleTypes";
import type uPlot from "uplot";

const FIXTURE = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../tests/fixtures/wire/bar_look.json"), "utf8")) as {
  patterns: string[];
  snap: [number, number][];
};

const same = { resolve: (c: string) => c, guard: (c: string) => c, alpha: 0.7 };

describe("the shared vocabulary", () => {
  it("the pattern names are the export's", () => {
    expect([...FILL_PATTERNS]).toEqual(FIXTURE.patterns);
    expect(DRAWN_PATTERNS).not.toContain("none");
  });

  it("the gap rounds to 12 / n points exactly as the export's table", () => {
    for (const [gap, n] of FIXTURE.snap) expect(snapGap(gap)).toBe(n);
    expect(snapGap(undefined)).toBe(snapGap(Number.NaN));
    expect(snappedGap(5)).toBe(6);
    expect(snappedGap(undefined)).toBe(12); // the default, measured on the pictures of Origin itself
  });
});

describe("barLookSpec", () => {
  it("a style with no look key has no look: it is drawn as before", () => {
    expect(barLookSpec(undefined)).toBeNull();
    expect(barLookSpec({ color: "#336699", bars: true })).toBeNull();
    expect(usesMarks({ color: "#336699", bars: true })).toBe(false);
  });

  it("every key that makes a look asks for the marks chunk", () => {
    for (const s of [{ fillColor: "#ffffff" }, { fillAlpha: 1 }, { fillPattern: "cross" }, { edgeColor: "none" }, { edgeWidth: 0 }, { barWidth: 0.3 }] as SeriesStyle[]) {
      expect(usesMarks(s), JSON.stringify(s)).toBe(true);
    }
  });

  it("a bad value reads as absent, as on the export", () => {
    expect(barLookSpec({ fillColor: "red", fillAlpha: 3, fillPattern: "swirl" as never, edgeWidth: -1, barWidth: 7 })).toBeNull();
    const look = barLookSpec({ fillPattern: "cross", patternWidth: Number.NaN, patternGap: 99 });
    expect(look).toMatchObject({ pattern: "cross", patternWidth: 0.75, patternGap: 12 });
    expect(barLookSpec({ fillPattern: "none" })).toBeNull();
  });

  it("a token colour is a colour", () => {
    expect(barLookSpec({ fillColor: "--series-2" })?.fill).toBe("--series-2");
  });
});

describe("barPaint", () => {
  it("a white fill with a black border stays white and is not turned dark by the guard", () => {
    const look = barLookSpec({ fillColor: "#FFFFFF", edgeColor: "#000000", edgeWidth: 1 });
    const darken = { ...same, guard: () => "#FAFAFA" }; // the dark-theme guard turns black into ink; it never sees the fill
    const p = barPaint(look!, "#7F469B", 1.5, darken);
    expect(String(p.fill)).toContain("#FFFFFF");
    expect(p.stroke).toBe("#FAFAFA");
    expect(p.width).toBe(1);
  });

  it("no fill and no border draw nothing; an absent border is the series' own stroke at its width", () => {
    const none = barPaint(barLookSpec({ fillColor: "none", edgeColor: "none" })!, "#336699", 1.5, same);
    expect(none.fill).toBe("transparent");
    expect(none.width).toBe(0);
    const own = barPaint(barLookSpec({ fillPattern: "grid" })!, "#336699", 1.5, same);
    expect(own.stroke).toBe("#336699");
    expect(own.width).toBe(1.5);
  });

  it("an area has no border and a lighter default opacity", () => {
    const p = barPaint(barLookSpec({ edgeColor: "#000000", fillColor: "#ff0000" })!, "#336699", 0, { ...same, alpha: 0.25, area: true });
    expect(p.width).toBe(0);
    expect(String(p.fill)).toContain("25%");
  });

  it("a pattern fill is a function the canvas calls with its context", () => {
    const p = barPaint(barLookSpec({ fillPattern: "forward", patternColor: "#7F469B" })!, "#336699", 1, same);
    expect(typeof p.fill).toBe("function");
  });
});

describe("applyLooks", () => {
  const series = (): uPlot.Series[] => [{}, { stroke: "#336699", width: 1.5, fill: "color-mix(in oklab, #336699 70%, transparent)" }, { stroke: "#cc0000", width: 1.5 }];
  const colors = { accentColor: "#00f", inkColor: "#111", inkDimColor: "#444", isDarkBg: false };

  it("leaves a series with no look exactly as it was", () => {
    const s = series();
    const before = JSON.stringify(s);
    applyLooks(s, [], { plotted: [0, 1], seriesStyles: [{ bars: true }, { fill: "under" }] }, ["#336699", "#cc0000"], colors);
    expect(JSON.stringify(s)).toBe(before);
  });

  it("puts the bar's fill, border and width on its series", () => {
    const s = series();
    applyLooks(s, [], { plotted: [0], seriesStyles: [{ bars: true, fillColor: "#C0C0C0", edgeColor: "#000000", edgeWidth: 0.5, barWidth: 0.3 }] }, ["#336699"], colors);
    expect(String(s[1]!.fill)).toContain("#C0C0C0");
    expect(s[1]!.stroke).toBe("#000000");
    expect(s[1]!.width).toBe(0.5);
    expect((s[1] as { qzBarWidth?: number }).qzBarWidth).toBe(0.3);
  });

  it("puts an area's fill on its series and on the bands of a fill between", () => {
    const s = series();
    const bands: uPlot.Band[] = [{ series: [1, 2], fill: "x" }, { series: [2, 1], fill: "x" }, { series: [3, 1], fill: "y" }];
    applyLooks(s, bands, { plotted: [0, 1], seriesStyles: [{ fill: { vs: 1 }, fillColor: "#00ff00" }] }, ["#336699", "#cc0000"], colors);
    expect(String(bands[0]!.fill)).toContain("#00ff00");
    expect(String(bands[1]!.fill)).toContain("#00ff00");
    expect(bands[2]!.fill).toBe("y");
    expect(s[1]!.stroke).toBe("#336699"); // the line is the series'
  });
});

describe("lookWire", () => {
  it("names the keys the export reads and sends none for a plain style", () => {
    expect(lookWire({ bars: true }, 0)).toEqual({});
    expect(lookWire({ fillColor: "#ffffff", fillPattern: "cross", patternGap: 4, edgeColor: "none", edgeWidth: 1, barWidth: 0.4, fillAlpha: 1, patternColor: "#7F469B", patternWidth: 1 }, 0)).toEqual({
      fill_color: "#ffffff", fill_pattern: "cross", pattern_gap: 4, edge_color: "none", edge_width: 1, bar_width: 0.4, fill_alpha: 1, pattern_color: "#7F469B", pattern_width: 1,
    });
    expect(lookWire({ fillPattern: "none" }, 0)).toEqual({});
  });
});
