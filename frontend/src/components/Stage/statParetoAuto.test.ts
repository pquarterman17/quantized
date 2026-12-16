// The Pareto's default for an already-tallied sheet (`statParetoAuto`): sum the value column instead of counting rows when
// every category appears exactly once, and only then.
import { describe, expect, it } from "vitest";

import type { DataStruct } from "../../lib/types";
import { autoParetoSum } from "./statParetoAuto";

// Channel 0 = Count (numeric), channel 1 = Defect (text, level codes).
const sheet = (defects: string[], counts: number[]): DataStruct => {
  const levels = [...new Set(defects)]; // levels-allowlist: a test fixture's own level list
  return {
    time: defects.map((_, i) => i + 1), values: defects.map((d, i) => [counts[i], levels.indexOf(d)]),
    labels: ["Count", "Defect"], units: ["", ""], metadata: {}, cat_levels: { 1: levels },
  };
};

describe("autoParetoSum", () => {
  it("sums a sheet that holds one total per category", () => {
    expect(autoParetoSum(sheet(["Scratch", "Dent", "Chip"], [42, 31, 12]), 1, 0)).toBe(true);
  });

  it("keeps counting rows when a category repeats (the rows ARE the tally)", () => {
    expect(autoParetoSum(sheet(["Scratch", "Dent", "Scratch", "Chip"], [4, 3, 2, 1]), 1, 0)).toBe(false);
  });

  it("keeps counting when summing would not be a tally", () => {
    expect(autoParetoSum(sheet(["Scratch"], [42]), 1, 0)).toBe(false); // one bar: nothing to compare
    expect(autoParetoSum(sheet(["Scratch", "Dent"], [42, NaN]), 1, 0)).toBe(false); // a blank cell
    expect(autoParetoSum(sheet(["Scratch", "Dent"], [42, -3]), 1, 0)).toBe(false); // a negative total
    expect(autoParetoSum(sheet(["Scratch", "Dent"], [42, 3]), 1, 1)).toBe(false); // the value column is the category (text codes)
    expect(autoParetoSum(sheet(["Scratch", "Dent"], [42, 3]), null, 0)).toBe(false); // no category picked
    expect(autoParetoSum(null, 1, 0)).toBe(false);
  });
});
