import { describe, expect, it } from "vitest";

import { niceScale, radarFmt, radarNote, radarOutside, radarPlace, radarRefusal, radarRuns, readRadarOptions, resolveRadar, wrapName } from "./radarOptions";
import { readChartView } from "./chartView";

describe("niceScale (hand-computed)", () => {
  it("takes in zero and cuts the range into n equal round steps", () => {
    expect(niceScale(2, 9, 5)).toEqual({ from: 0, to: 10 }); // step 2
    expect(niceScale(0, 100, 5)).toEqual({ from: 0, to: 100 });
    expect(niceScale(0, 101, 5)).toEqual({ from: 0, to: 125 }); // step 25 is the first of 1,2,2.5,5 x 10^k reaching 101
  });
  it("a range with negative values starts below them, on a whole step", () => {
    const s = niceScale(-3, 9, 5);
    expect(s.from).toBeLessThanOrEqual(-3);
    expect(s.to).toBeGreaterThanOrEqual(9);
    expect((s.to - s.from) / 5).toBeCloseTo(Math.round(((s.to - s.from) / 5) * 1000) / 1000);
    expect(s.from % ((s.to - s.from) / 5)).toBeCloseTo(0);
  });
  it("nothing finite, or all zero, is 0 to 1", () => {
    expect(niceScale(Infinity, -Infinity, 5)).toEqual({ from: 0, to: 1 });
    expect(niceScale(0, 0, 5)).toEqual({ from: 0, to: 1 });
  });
});

describe("radar geometry", () => {
  const values = [[3, 10], [9, 20], [4, 30], [7, 40]];
  it("the first spoke is up and the rest follow clockwise; counter-clockwise from another start reverses and moves it", () => {
    expect(resolveRadar({}, values, [0], 4).angles).toEqual([90, 0, -90, -180]);
    expect(resolveRadar({ counterClockwise: true, start: 0 }, values, [0], 4).angles).toEqual([0, 90, 180, 270]);
  });
  it("one scale: every spoke shares the range and the labels stand once, on the first spoke, true for all", () => {
    const g = resolveRadar({}, values, [0, 1], 4);
    expect(g.scales.every((s) => s === g.scales[0])).toBe(true);
    expect(g.labelSpokes).toEqual([0]);
    expect(g.ringLabels[0]).toEqual(["0", "10", "20", "30", "40", "50"]);
  });
  it("own scale: each spoke's labels are ITS values, and a value sits on its own spoke's fraction", () => {
    const g = resolveRadar({ scale: "own" }, values, [0, 1], 4);
    expect(g.labelSpokes).toEqual([0, 1, 2, 3]);
    expect(g.scales[0]).toEqual({ from: 0, to: 10 }); // values 3 and 10 on spoke 0
    expect(g.scales[3]).toEqual({ from: 0, to: 50 }); // 7 and 40: 8 is no round step, so 10 x 5 rings
    expect(g.ringLabels[3]).toEqual(["0", "10", "20", "30", "40", "50"]);
    expect(radarPlace(g, 0, 10)).toBe(1);
    expect(radarPlace(g, 3, 40)).toBeCloseTo(0.8);
    expect(radarPlace(g, 3, 25)).toBeCloseTo(0.5);
  });
  it("a missing cell has no place (never zero); a value outside a typed range is on the edge and counted", () => {
    const g = resolveRadar({ rFrom: 5, rTo: 8, rings: 3 }, [[3], [Number.NaN], [6], [9]], [0], 4);
    expect(g.scales[0]).toEqual({ from: 5, to: 8 });
    expect(radarPlace(g, 1, Number.NaN)).toBeNull();
    expect(radarPlace(g, 0, 3)).toBe(0);
    expect(radarPlace(g, 3, 9)).toBe(1);
    expect(radarOutside(g, [[3], [Number.NaN], [6], [9]], [0])).toBe(2);
    expect(g.ringLabels[0]).toEqual(["5", "6", "7", "8"]);
  });
  it("negative values: the range starts below the smallest and the tick labels say so", () => {
    const g = resolveRadar({}, [[-3], [9], [4]], [0], 3);
    expect(g.scales[0].from).toBeLessThan(0);
    expect(g.ringLabels[0][0]).toBe(radarFmt(g.scales[0].from));
    expect(radarPlace(g, 0, -3)).toBeGreaterThan(0);
  });
  it("a rim at or under the centre cannot stand", () => {
    const g = resolveRadar({ rFrom: 5 }, [[1], [2], [3]], [0], 3);
    expect(g.scales[0].to).toBeGreaterThan(5);
  });
});

describe("runs, names, refusals, notes", () => {
  it("no gap = one closed run; a gap breaks it; the wrap joins the ends", () => {
    expect(radarRuns([0.1, 0.2, 0.3])).toEqual([{ spokes: [0, 1, 2], closed: true }]);
    expect(radarRuns([0.1, null, 0.3, 0.4])).toEqual([{ spokes: [2, 3, 0], closed: false }]);
    expect(radarRuns([0.1, 0.2, null, 0.4, null])).toEqual([{ spokes: [0, 1], closed: false }, { spokes: [3], closed: false }]);
    expect(radarRuns([null, null])).toEqual([]);
  });
  it("wraps at spaces, never cuts a word", () => {
    expect(wrapName("Magnetic anisotropy energy density")).toEqual(["Magnetic", "anisotropy energy", "density"]);
    expect(wrapName("Supercalifragilisticexpialidocious")).toEqual(["Supercalifragilisticexpialidocious"]);
  });
  it("refuses fewer than 3 rows and more than 60 with the reason", () => {
    expect(radarRefusal(2, 1)).toMatch(/at least 3 rows.*has 2/);
    expect(radarRefusal(61, 1)).toMatch(/at most 60 spokes.*61 rows/);
    expect(radarRefusal(60, 1)).toBeNull();
    expect(radarRefusal(10, 0)).toMatch(/numeric column/);
  });
  it("the note names what was left out", () => {
    expect(radarNote(0, 0)).toBeNull();
    expect(radarNote(2, 1)).toBe("2 rows left out (excluded or filtered); 1 value outside the range, drawn on its edge");
  });
  it("saved options are validated when read", () => {
    expect(readRadarOptions({ rings: 99, start: 400, scale: "x", labels: 1.5, tickLabels: "off", counterClockwise: false, rTo: 1, rFrom: 2 })).toEqual({ tickLabels: "off", rFrom: 2 });
    expect(readRadarOptions(null)).toEqual({});
    expect(readChartView({ kind: "smith" })).toBeUndefined();
    expect(readChartView({ kind: "radar", rings: 3 })).toEqual({ kind: "radar", rings: 3 });
  });
});
