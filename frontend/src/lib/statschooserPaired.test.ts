import { describe, expect, it } from "vitest";

import { pairedGroups } from "./statschooser";
import type { DataStruct } from "./types";

const data = (values: number[][], labels: string[]): DataStruct => ({
  time: values.map((_, i) => i),
  values,
  labels,
  units: labels.map(() => ""),
  metadata: {},
});

describe("pairedGroups", () => {
  it("drops whole rows when the two columns have gaps in different rows", () => {
    const d = data([[1, 10], [NaN, 20], [3, NaN], [4, 40]], ["before", "after"]);
    expect(pairedGroups(d, "columns", [0, 1], 0, 0)).toEqual([
      { label: "before", values: [1, 4] },
      { label: "after", values: [10, 40] },
    ]);
  });

  it("pairs by position within each level and drops the pair with a gap", () => {
    const d = data([[1, 0], [NaN, 0], [3, 0], [10, 1], [20, 1], [30, 1]], ["v", "g"]);
    expect(pairedGroups(d, "groupby", [], 0, 1)?.map((g) => g.values)).toEqual([[1, 3], [10, 30]]);
  });

  it("refuses to pair levels with different row counts", () => {
    const d = data([[1, 0], [2, 0], [10, 1], [20, 1], [30, 1]], ["v", "g"]);
    expect(pairedGroups(d, "groupby", [], 0, 1)).toBeNull();
  });
});
