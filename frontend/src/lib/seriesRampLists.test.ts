// The curve lists inside `PlotView.seriesRamp` (wave 53): read validation, the graph's own vary answer, and that a graph with no
// lists draws as before (same style object, same cycle answer).
import { describe, expect, it } from "vitest";

import { sanitizeSeriesRamp } from "./seriesRampRead";
import { cleanLists, rampSeriesStyles } from "./seriesRampImpl";
import { defaultPlotView } from "./plotview";
import { windowCyclesSeriesStyles } from "./seriesStyleCycle";

describe("curve lists", () => {
  it("a saved value is validated when read", () => {
    expect(sanitizeSeriesRamp({ colors: "#fff", dashes: 3 })).toBeNull(); // not lists
    expect(cleanLists(sanitizeSeriesRamp({ symbols: [1, null] })!)).toEqual({}); // the eager reader keeps the array, the applying side drops what is not a name
    expect(sanitizeSeriesRamp({ vary: 1 })).toBeNull();
    expect(sanitizeSeriesRamp({ vary: 3, dashes: ["dashed"] })).toEqual({ vary: 3, dashes: ["dashed"] });
    expect(cleanLists({ dashes: Array(40).fill("dashed") }).dashes).toHaveLength(24); // the length is capped where the list is applied
    const both = sanitizeSeriesRamp({ map: "plasma", colors: ["#ffffff"], reverse: true })!;
    expect(both).toMatchObject({ map: "plasma", reverse: true });
    expect(cleanLists(both).colors).toBeUndefined(); // a gradient ignores the colour list where it is applied
    expect(cleanLists({ colors: ["#FFAA00", "red", "#12345"], dashes: ["wavy", "dotted"], symbols: ["hexagon", "blob", "star"] })).toEqual({
      colors: ["#ffaa00"], dashes: ["dotted"], symbols: ["hexagon", "star"],
    });
  });

  it("a ramp with nothing to apply returns the very same styles", () => {
    const styles = { 0: { width: 2 } };
    expect(rampSeriesStyles(styles, [0, 1], { vary: true }, () => "")).toBe(styles);
    expect(rampSeriesStyles(styles, [0, 1], { dashes: ["wavy"] }, () => "")).toBe(styles);
  });

  it("this graph's vary answers for the preference, including past the palette", () => {
    const v = defaultPlotView();
    expect(windowCyclesSeriesStyles(false, v, undefined, 3)).toBe(false);
    expect(windowCyclesSeriesStyles(false, { ...v, seriesRamp: { vary: true } }, undefined, 3)).toBe(true);
    expect(windowCyclesSeriesStyles(false, { ...v, seriesRamp: { vary: 3 } }, undefined, 3)).toBe(3);
    expect(windowCyclesSeriesStyles(true, { ...v, seriesRamp: { vary: false } }, undefined, 3)).toBe(false);
    expect(windowCyclesSeriesStyles(true, { ...v, seriesRamp: { dashes: ["dotted"] } }, undefined, 3)).toBe(true); // lists without an answer: the preference
  });
});
