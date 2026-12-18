import { describe, expect, it } from "vitest";
import { categoryXTrace } from "./categoryXTrace";
import type { DataStruct } from "./types";

const ds = (codes: number[], levels: string[]): DataStruct => ({
  time: codes.map((_, i) => i + 1),
  values: codes.map((c, i) => [i * 1.5, c]),
  labels: ["value", "group"],
  units: ["", ""],
  metadata: {},
  cat_levels: { 1: levels },
});

describe("categoryXTrace (owner decision 2026-12-17)", () => {
  const repeated = ds([0, 0, 0, 1, 1, 1], ["ctrl", "drug"]);
  it("draws symbols only when the X is a text category with repeated groups", () => {
    expect(categoryXTrace("Line", repeated, 1)).toBe("Scatter");
    expect(categoryXTrace("Line + markers", repeated, 1)).toBe("Scatter");
  });
  it("leaves an explicit non-line default, a numeric X and a one-row-per-category X alone", () => {
    expect(categoryXTrace("Step", repeated, 1)).toBe("Step");
    expect(categoryXTrace("Line", repeated, 0)).toBe("Line"); // channel 0 is numeric
    expect(categoryXTrace("Line", repeated, null)).toBe("Line");
    expect(categoryXTrace("Line", ds([0, 1, 2], ["a", "b", "c"]), 1)).toBe("Line");
    expect(categoryXTrace(undefined, repeated, 1)).toBeUndefined();
    expect(categoryXTrace("Line", null, 1)).toBe("Line");
  });
});
