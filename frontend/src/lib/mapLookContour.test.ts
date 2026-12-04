import { describe, expect, it } from "vitest";

import { cleanMapLook } from "./mapLook";
import { dashPattern } from "./dashList";
import { cleanLevels, cleanLines, legacyContours, resolveContours } from "./mapLookContour";

const LEG = { count: 5, scale: "linear" as const };

describe("cleaning a saved kind, levels and lines", () => {
  it("keeps valid values, drops junk, never throws", () => {
    expect(cleanMapLook({ kind: "wavy" })).toBeUndefined();
    expect(cleanMapLook({ kind: "filled" })).toEqual({ kind: "filled" });
    for (const bad of [5, "x", [], null, [1, 2]]) {
      expect(cleanLevels(bad)).toBeUndefined();
      expect(cleanLines(bad)).toBeUndefined();
    }
  });
  it("levels: clamps the count, sorts and de-duplicates a list, refuses a bad step", () => {
    expect(cleanLevels({ count: 9999, list: [3, 1, 3, "x", Number.NaN, 2], step: -1, minor: 99, scale: "sqrt", mode: "wild" })).toEqual({ count: 200, list: [1, 2, 3], minor: 9 });
  });
  it("lines: width and size in range, a custom dash needs a valid list, colours are #rrggbb", () => {
    expect(cleanLines({ width: 99, dash: "custom", dashList: [0, -1], colour: "red", labelColour: "#ABCDEF", size: 1, every: 1, digits: 99 })).toEqual({ width: 6, labelColour: "#abcdef", size: 6, digits: 8 });
    expect(cleanLines({ dash: "custom", dashList: [6, 3], every: 3 })).toEqual({ dash: "custom", dashList: [6, 3], every: 3 });
    expect(cleanLines({ dash: "solid", width: 1 })).toBeUndefined();
  });
});

describe("resolveContours", () => {
  it("a look with no kind resolves to nothing: the Contour toggle keeps its old behaviour", () => {
    expect(resolveContours({ levels: { count: 3 } }, LEG, 0, 10, false)).toBeNull();
    expect(resolveContours(undefined, LEG, 0, 10, false)).toBeNull();
  });
  it("a count comes from the data's range, the Contour card's count when the look sets none", () => {
    // a line at the data's own lowest or highest value is no contour, so the extremes are not drawn
    expect(resolveContours({ kind: "lines" }, LEG, 0, 10, false)?.levels).toEqual([2.5, 5, 7.5]);
    expect(resolveContours({ kind: "lines", levels: { count: 3 } }, LEG, 0, 10, false)?.levels).toEqual([5]);
  });
  it("from, to and step, and a typed list", () => {
    expect(resolveContours({ kind: "lines", levels: { mode: "step", from: 1, to: 2, step: 0.25 } }, LEG, 0, 10, false)?.levels).toEqual([1, 1.25, 1.5, 1.75, 2]);
    expect(resolveContours({ kind: "lines", levels: { mode: "step", step: 4 } }, LEG, 0, 10, false)?.levels).toEqual([4, 8]);
    expect(resolveContours({ kind: "lines", levels: { mode: "list", list: [7, 3, 5] } }, LEG, 0, 10, false)?.levels).toEqual([3, 5, 7]);
    expect(resolveContours({ kind: "lines", levels: { mode: "step" } }, LEG, 0, 10, false)?.levels).toEqual([]);
  });
  it("minor levels sit between the major ones, evenly (log scale: geometrically), and are tier 0", () => {
    const lin = resolveContours({ kind: "lines", levels: { count: 3, minor: 1 } }, LEG, 0, 10, false);
    expect(lin?.levels).toEqual([2.5, 5, 7.5]);
    expect(lin?.tiers).toEqual([0, 1, 0]);
    const log = resolveContours({ kind: "lines", levels: { mode: "list", list: [1, 100], minor: 1, scale: "log" } }, LEG, 0.5, 200, false);
    expect(log?.levels[1]).toBeCloseTo(10, 9);
  });
  it("every n-th major line is thick", () => {
    const r = resolveContours({ kind: "lines", levels: { count: 6 }, lines: { every: 3 } }, LEG, 0, 10, false);
    expect(r?.levels).toEqual([2, 4, 6, 8]);
    expect(r?.tiers).toEqual([1, 2, 1, 1]);
  });
  it("a log colour scale spaces levels logarithmically by default and keeps only positive ones", () => {
    const r = resolveContours({ kind: "lines", levels: { count: 4 } }, LEG, 1, 1000, true);
    expect(r?.levels.map((v) => Math.round(v))).toEqual([10, 100]);
    expect(resolveContours({ kind: "lines", levels: { mode: "list", list: [-5, 0, 10, 100] } }, LEG, 1, 1000, true)?.levels).toEqual([10, 100]);
  });
  it("a fill reaches the data's own lowest and highest value: one more band on each side, no hole", () => {
    expect(resolveContours({ kind: "filled", levels: { mode: "list", list: [2, 4, 6] } }, LEG, 0, 10, false)?.fill).toEqual([0, 2, 4, 6, 10]);
    expect(resolveContours({ kind: "filled", levels: { count: 3 } }, LEG, 0, 10, false)?.fill).toEqual([0, 5, 10]);
    // one level gives two bands
    expect(resolveContours({ kind: "filled", levels: { mode: "list", list: [5] } }, LEG, 0, 10, false)?.fill).toEqual([0, 5, 10]);
    // a level beyond the data adds no band edge past it
    expect(resolveContours({ kind: "filled", levels: { mode: "list", list: [-5, 5, 20] } }, LEG, 0, 10, false)?.fill).toEqual([-5, 5, 20]);
  });
  it("a level that is the data's extreme up to rounding adds no sliver band", () => {
    const r = resolveContours({ kind: "filled", levels: { count: 4 } }, LEG, 0.05, 12.3, true);
    expect(new Set(r?.fill).size).toBe(r?.fill?.length);
    expect(r?.fill?.length).toBe(4);
  });
  it("the end edges are fills only: no line and no label there", () => {
    const r = resolveContours({ kind: "filledLines", levels: { mode: "list", list: [2, 4] }, lines: { labels: true } }, LEG, 0, 10, false);
    expect(r?.levels).toEqual([2, 4]);
    expect(r?.labels?.texts).toEqual(["2", "4"]);
    expect(r?.fill).toEqual([0, 2, 4, 10]);
  });
  it("only no level at all falls back to the colours (with the lines a kind had)", () => {
    expect(resolveContours({ kind: "filled", levels: { mode: "list" } }, LEG, 0, 10, false)?.kind).toBe("heat");
    expect(resolveContours({ kind: "filledLines", levels: { mode: "step" } }, LEG, 0, 10, false)?.kind).toBe("heatLines");
    expect(resolveContours({ kind: "filled" }, LEG, null, null, false)?.kind).toBe("heat");
  });
  it("a band bar's ticks are the major levels, thinned to at most eight", () => {
    const many = resolveContours({ kind: "filled", levels: { count: 20 }, lines: {} }, LEG, 0, 19, false);
    expect(many?.majors.length).toBeLessThanOrEqual(8);
    expect(resolveContours({ kind: "filled", levels: { count: 3, minor: 2 } }, LEG, 0, 10, false)?.majors).toEqual([0, 5, 10]);
  });
  it("the old Contour toggle resolves to the heat map with the card's ink lines at 0.8 opacity", () => {
    const r = legacyContours(5, "linear", 0, 10, false);
    expect(r).toMatchObject({ kind: "heatLines", levels: [2.5, 5, 7.5], width: 1, colour: null, palette: false, alpha: 0.8, fill: null });
    expect(r?.dashes.every((d) => d === null)).toBe(true);
    expect(legacyContours(5, "linear", 3, 3, false)).toBeNull();
    expect(legacyContours(4, "log", 1, 1000, true)?.levels.map((v) => Math.round(v))).toEqual([10, 100]);
  });
  it("a dash follows the width of its tier, as on a curve", () => {
    const r = resolveContours({ kind: "lines", levels: { count: 3, minor: 1 }, lines: { dash: "dashdot", width: 4 } }, LEG, 0, 10, false);
    expect(r?.dashes[1]).toEqual(dashPattern("dashdot", undefined, 4));
    expect(r?.dashes[0]).toEqual(dashPattern("dashdot", undefined, 2));
    expect(r?.dashes[0]).not.toEqual(r?.dashes[1]);
  });
  it("line style: ink or one colour, palette for lines only, the dash in points, labels only on major levels", () => {
    const a = resolveContours({ kind: "heatLines" }, LEG, 0, 10, false);
    expect(a).toMatchObject({ colour: null, palette: false, width: 1, labels: null, alpha: 1 });
    expect(resolveContours({ kind: "lines" }, LEG, 0, 10, false)?.palette).toBe(true);
    expect(resolveContours({ kind: "lines", lines: { colour: "#ff0000" } }, LEG, 0, 10, false)).toMatchObject({ colour: "#ff0000", palette: false });
    const b = resolveContours({ kind: "lines", levels: { count: 3, minor: 1 }, lines: { dash: "dashed", labels: true, digits: 2 } }, LEG, 0, 10, false);
    expect(b?.dashes[0]).toEqual([8, 4]);
    expect(b?.labels?.texts).toEqual(["", "5", ""]);
    expect(resolveContours({ kind: "filled", lines: { labels: true } }, LEG, 0, 10, false)?.labels).toBeNull();
  });
});
