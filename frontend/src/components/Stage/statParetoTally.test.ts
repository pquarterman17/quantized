// A Pareto chart of a sheet that already holds one total per category (Defect, Count) counted rows: six bars of 1. The stage says why.
import { describe, expect, it } from "vitest";

import { paretoSeries } from "../../lib/statPareto";
import { drawNote } from "./statDrawNote";
import type { ParetoDraw } from "./statRenderPareto";

function make(labels: string[], values: number[] | null): ParetoDraw {
  return { mode: "pareto", series: paretoSeries(labels, values), rows: { labels, values }, leftOut: 0, table: false, valueLabel: "Count", groupLabel: "Defect" };
}

describe("Pareto: every category appears once", () => {
  it("explains the all-1 bars and the Sum of switch", () => {
    const note = drawNote(make(["Scratch", "Void", "Crack"], null));
    expect(note).toMatch(/every bar is 1/);
    expect(note).toMatch(/Sum of/);
  });
  it("is silent for a real count, a single category, and a summed chart", () => {
    expect(drawNote(make(["a", "a", "b"], null))).toBeNull();
    expect(drawNote(make(["a"], null))).toBeNull();
    expect(drawNote(make(["x", "y"], [1, 1]))).toBeNull(); // summing: the totals happen to be 1, nothing to explain
  });
  it("sits beside the left-out count when both apply", () => {
    const d = { ...make(["x", "y"], null), leftOut: 2 };
    expect(drawNote(d)).toMatch(/2 rows with no category left out · Every category/);
  });
});
