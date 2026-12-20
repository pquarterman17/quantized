import { describe, expect, it } from "vitest";

import type { HysteresisLoopEntry } from "./api/magnetometry";
import { heldTemperatureColumns, loopCells, loopLabel } from "./hysteresisLoopRows";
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
    expect(loopCells(loop({ error: "need at least 20 data points" }))[5]).toBe("need at least 20 data points");
    const s = { HcMean: 1, MrMean: 1, MsMean: 1, squareness: 1, loopArea: 1, SFD: { peakH: 1, fwhm: 1 }, tailsOpen: true, backgroundSlope: null, warnings: [] };
    expect(loopCells(loop({ summary: s }))[5]).toMatch(/still open/);
  });
});
