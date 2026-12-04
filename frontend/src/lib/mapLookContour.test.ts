import { describe, expect, it } from "vitest";

import { cleanMapLook } from "./mapLook";
import { cleanLevels, cleanLines, resolveContours } from "./mapLookContour";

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
    expect(resolveContours({ kind: "lines" }, LEG, 0, 10, false)?.levels).toEqual([0, 2.5, 5, 7.5, 10]);
    expect(resolveContours({ kind: "lines", levels: { count: 3 } }, LEG, 0, 10, false)?.levels).toEqual([0, 5, 10]);
  });
  it("from, to and step, and a typed list", () => {
    expect(resolveContours({ kind: "lines", levels: { mode: "step", from: 1, to: 2, step: 0.25 } }, LEG, 0, 10, false)?.levels).toEqual([1, 1.25, 1.5, 1.75, 2]);
    expect(resolveContours({ kind: "lines", levels: { mode: "step", step: 4 } }, LEG, 0, 10, false)?.levels).toEqual([0, 4, 8]);
    expect(resolveContours({ kind: "lines", levels: { mode: "list", list: [7, 3, 5] } }, LEG, 0, 10, false)?.levels).toEqual([3, 5, 7]);
    expect(resolveContours({ kind: "lines", levels: { mode: "step" } }, LEG, 0, 10, false)?.levels).toEqual([]);
  });
  it("minor levels sit between the major ones, evenly (log scale: geometrically), and are tier 0", () => {
    const lin = resolveContours({ kind: "lines", levels: { count: 3, minor: 1 } }, LEG, 0, 10, false);
    expect(lin?.levels).toEqual([0, 2.5, 5, 7.5, 10]);
    expect(lin?.tiers).toEqual([1, 0, 1, 0, 1]);
    const log = resolveContours({ kind: "lines", levels: { mode: "list", list: [1, 100], minor: 1, scale: "log" } }, LEG, 1, 100, false);
    expect(log?.levels[1]).toBeCloseTo(10, 9);
  });
  it("every n-th major line is thick", () => {
    const r = resolveContours({ kind: "lines", levels: { count: 6 }, lines: { every: 3 } }, LEG, 0, 10, false);
    expect(r?.tiers).toEqual([1, 1, 2, 1, 1, 2]);
  });
  it("a log colour scale spaces levels logarithmically by default and keeps only positive ones", () => {
    const r = resolveContours({ kind: "lines", levels: { count: 4 } }, LEG, 1, 1000, true);
    expect(r?.levels.map((v) => Math.round(v))).toEqual([1, 10, 100, 1000]);
    expect(resolveContours({ kind: "lines", levels: { mode: "list", list: [-5, 0, 10, 100] } }, LEG, 1, 1000, true)?.levels).toEqual([10, 100]);
  });
  it("a fill needs two edges: with fewer the map keeps its colours", () => {
    expect(resolveContours({ kind: "filled", levels: { mode: "list", list: [5] } }, LEG, 0, 10, false)?.kind).toBe("heat");
    expect(resolveContours({ kind: "filledLines", levels: { mode: "list", list: [5] } }, LEG, 0, 10, false)?.kind).toBe("heatLines");
  });
  it("line style: ink or one colour, palette for lines only, the dash in points, labels only on major levels", () => {
    const a = resolveContours({ kind: "heatLines" }, LEG, 0, 10, false);
    expect(a).toMatchObject({ colour: null, palette: false, width: 1, dash: null, labels: null });
    expect(resolveContours({ kind: "lines" }, LEG, 0, 10, false)?.palette).toBe(true);
    expect(resolveContours({ kind: "lines", lines: { colour: "#ff0000" } }, LEG, 0, 10, false)).toMatchObject({ colour: "#ff0000", palette: false });
    const b = resolveContours({ kind: "lines", levels: { count: 3, minor: 1 }, lines: { dash: "dashed", labels: true, digits: 2 } }, LEG, 0, 10, false);
    expect(b?.dash).toEqual([8, 4]);
    expect(b?.labels?.texts).toEqual(["0", "", "5", "", "10"]);
    expect(resolveContours({ kind: "filled", lines: { labels: true } }, LEG, 0, 10, false)?.labels).toBeNull();
  });
});
