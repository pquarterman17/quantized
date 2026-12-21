import { describe, expect, it } from "vitest";

import type { HysteresisLoopEntry } from "./api/magnetometry";
import { HYSTERESIS_COLUMNS, heldTemperatureColumns, hysteresisColumnValues, loopCells, loopLabel, loopLevel, summaryMetrics } from "./hysteresisLoopRows";
import type { DataStruct } from "./types";

const DATA: DataStruct = {
  time: [1, 2, 3],
  values: [[0.1, 2, 7, 300], [0.2, 2, 7, 301], [0.3, 4, 7, 302]],
  labels: ["Moment", "Temperature", "Chamber pressure", "Sample Temp"],
  units: ["emu", "K", "Torr", "K"],
  metadata: {},
};
const loop = (over: Partial<HysteresisLoopEntry>): HysteresisLoopEntry => ({
  index: 0, start: 0, stop: 3, n: 3, how: "held", held: {}, cycle: 0, summary: null, error: null, ...over,
});

describe("heldTemperatureColumns", () => {
  it("keeps declared temperature channels on the kept rows, never the plotted moment or pressure", () => {
    const cols = heldTemperatureColumns(DATA, [0, 2], [null, 0]);
    expect(cols.map((c) => c.name)).toEqual(["Temperature", "Sample Temp"]);
    expect(cols[0]!.values).toEqual([2, 4]);
  });
  it("skips a column with a gap", () => {
    const gappy = { ...DATA, values: [[0.1, Number.NaN, 7, 300], [0.2, 2, 7, 301], [0.3, 4, 7, 302]] };
    expect(heldTemperatureColumns(gappy, [0, 1, 2], []).map((c) => c.name)).toEqual(["Sample Temp"]);
  });
});

describe("loopLabel / loopCells", () => {
  it("names a held loop by its level and unit", () => {
    expect(loopLabel(loop({ held: { Temperature: 2.0012 } }), { Temperature: "K" })).toBe("Temperature = 2.00 K");
  });
  it("names a sweep loop by its cycle", () => {
    expect(loopLabel(loop({ how: "sweeps", cycle: 2 }), {})).toBe("Loop 2");
  });
  it("carries the reason of a loop that could not be analysed, and flags open tails", () => {
    expect(loopCells(loop({ error: "need at least 20 data points" }))[6]).toBe("need at least 20 data points");
    const s = { HcMean: 1, MrMean: 1, MsMean: 1, squareness: 1, loopArea: 1, SFD: { peakH: 1, fwhm: 1 }, tailsOpen: true, backgroundSlope: null, warnings: [] };
    expect(loopCells(loop({ summary: s }))[6]).toMatch(/still open/);
  });
});

describe("loopLevel and the saved columns", () => {
  const summary = { HcMean: 10, HShift: 2, MrMean: 1, MsMean: 3, MShift: 0.1, squareness: 0.3, loopArea: 5, SFD: { peakH: 7, fwhm: 1 }, tailsOpen: false, backgroundSlope: null, warnings: [] };
  const loops = [2, 4, 6].map((t, i) => loop({ index: i, held: { Temperature: t }, summary }));
  it("gives the temperature as a number beside the text label, named with its unit", () => {
    expect(loopLevel(loops, { Temperature: "K" })).toMatchObject({ name: "Temperature", unit: "K", label: "Temperature (K)", values: [2, 4, 6] });
  });
  it("falls back to the cycle number for loops cut by repeated sweeps, and to nothing for one loop", () => {
    const cycles = [1, 2].map((c) => loop({ how: "sweeps", cycle: c }));
    expect(loopLevel(cycles, {})).toMatchObject({ label: "Cycle", values: [1, 2] });
    expect(loopLevel([loop({})], {})).toBeNull();
  });
  it("lists Hc, loop shift, Mr, Ms and the vertical shift under the names the trend figures read", () => {
    const cells = hysteresisColumnValues(summaryMetrics(loops[0]!), "Oe", "emu");
    expect(HYSTERESIS_COLUMNS.map((name, i) => [name, cells[i]])).toEqual([
      ["Hc", 10], ["Hc error", null], ["Loop shift", 2], ["H unit", "Oe"], ["Mr", 1], ["Ms", 3], ["Vertical shift", 0.1], ["M unit", "emu"],
      ["Squareness", 0.3], ["Loop area", 5], ["Area unit", "Oe·emu"], ["SFD peak H", 7],
    ]);
  });
  it("carries the resolution and cannot-be-told notes of a loop into its row", () => {
    const noted = loop({ summary: { ...summary, warnings: ["The field readings at the crossing are about 100 Oe apart, so Hc is only known to about 50 Oe (135% of Hc)."] } });
    expect(loopCells(noted)[6]).toMatch(/100 Oe apart/);
  });
});
