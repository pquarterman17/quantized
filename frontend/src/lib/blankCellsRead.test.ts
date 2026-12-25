// An imported or corrected blank cell is `null` (the wire has no NaN): formulas and the clean-data operations
// read it as missing, never as 0.
import { describe, expect, it } from "vitest";

import { applyFormulas } from "./formula";
import { computeClean } from "./transformClean";
import type { DataStruct } from "./types";

const blank = null as unknown as number;
const data: DataStruct = { time: [0, 1, 2], values: [[2], [blank], [6]], labels: ["a"], units: [""], metadata: {} };

describe("a blank cell off the wire", () => {
  it("stays blank in a formula column", () => {
    const out = applyFormulas(data, [{ name: "b", expr: "A * 2 + 1" }]);
    expect(out.values.map((r) => r[1])).toEqual([5, Number.NaN, 13]);
  });

  it("is filled by Fill missing", () => {
    const out = computeClean({ op: "fillmissing", method: "linear", channels: [0] }, { name: "d", data });
    expect(out.data.values).toEqual([[2], [4], [6]]);
  });

  it("is left out of a standardization", () => {
    const out = computeClean({ op: "standardize", method: "zscore", channels: [0] }, { name: "d", data });
    expect(out.data.values[0][0]).toBeCloseTo(-Math.SQRT1_2, 12);
    expect(out.data.values[1][0]).toBeNaN();
    expect(out.data.values[2][0]).toBeCloseTo(Math.SQRT1_2, 12);
  });
});
