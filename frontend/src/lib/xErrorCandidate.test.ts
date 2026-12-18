import { describe, expect, it } from "vitest";
import type { Dataset } from "./types";
import { xErrorCandidate } from "./xErrorCandidate";

function ds(labels: string[], units: string[], xName = "q", xUnit = "1/nm"): Dataset {
  return {
    id: "d",
    name: "d",
    data: {
      time: [1, 2],
      values: [labels.map(() => 1), labels.map(() => 2)],
      labels,
      units,
      metadata: { x_column_name: xName, x_column_unit: xUnit },
    },
  } as unknown as Dataset;
}

describe("xErrorCandidate", () => {
  it("offers dq beside a q axis", () => {
    const d = ds(["I", "dq", "dI"], ["counts", "1/nm", "counts"]);
    expect(xErrorCandidate(d, [1, 2])).toBe(1);
  });
  it("accepts q_err and a blank unit", () => {
    expect(xErrorCandidate(ds(["I", "q_err"], ["counts", ""]), [1])).toBe(1);
  });
  it("refuses a unit that contradicts the X unit", () => {
    expect(xErrorCandidate(ds(["I", "dq"], ["counts", "K"]), [1])).toBeNull();
  });
  it("refuses a column that is not named for the X axis", () => {
    expect(xErrorCandidate(ds(["I", "dT"], ["counts", "1/nm"]), [1])).toBeNull();
    expect(xErrorCandidate(ds(["I", "dq"], ["counts", "1/nm"], ""), [1])).toBeNull();
  });
});
