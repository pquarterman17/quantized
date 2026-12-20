// S18 A-11: the waterfall export opened with every Library item ticked, a graph too, and refused without naming one.
import { describe, expect, it } from "vitest";

import type { Dataset } from "../../../lib/types";
import { noCommonChannelNote, unstackableReason } from "./waterfallSheets";

const sheet = (name: string, labels: string[], extra: Partial<Dataset> = {}): Dataset => ({
  id: name, name, data: { time: [0, 1], values: [labels.map(() => 1), labels.map(() => 2)], labels, units: labels.map(() => ""), metadata: {} }, ...extra,
});

describe("unstackableReason", () => {
  it("names a graph, and passes a sheet", () => {
    expect(unstackableReason(sheet("g", ["a"], { linkedCurves: [] }))).toBe("a graph, not a sheet");
    expect(unstackableReason(sheet("s", ["a"]))).toBeNull();
  });
});

describe("noCommonChannelNote", () => {
  it("names who lacks the channel most of the ticked sheets have", () => {
    const t = [sheet("benzene", ["Transmittance"]), sheet("ethanol", ["Transmittance"]), sheet("ethanol norm", ["Normalized"])];
    expect(noCommonChannelNote(t)).toBe("No channel is in every ticked sheet. “Transmittance” is in 2 of 3; “ethanol norm” has no “Transmittance”. Untick it.");
  });
  it("says so when nothing is shared, and is empty when something is", () => {
    expect(noCommonChannelNote([sheet("a", ["x"]), sheet("b", ["y"])])).toMatch(/^None of the ticked sheets/);
    expect(noCommonChannelNote([sheet("a", ["x"]), sheet("b", ["x"])])).toBe("");
    expect(noCommonChannelNote([])).toBe("");
  });
});
