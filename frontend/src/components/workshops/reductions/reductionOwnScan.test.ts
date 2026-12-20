// A polarized reflectivity file stacks its spin states: each state's column is blank on the other states' rows.
import { describe, expect, it } from "vitest";

import type { DataStruct } from "../../../lib/types";
import { gapProblem, ownScan } from "./reductionRequests";

const NAN = Number.NaN;
const stacked = (metadata: DataStruct["metadata"] = { block_rows: [[0, 3], [3, 5]] }): DataStruct => ({
  time: [0.1, 0.2, 0.3, 0.1, 0.2],
  values: [[1, NAN], [2, NAN], [3, NAN], [NAN, 4], [NAN, 5]],
  labels: ["R++", "R--"],
  units: ["", ""],
  metadata,
});

describe("ownScan", () => {
  it("keeps only the rows of the chosen state", () => {
    expect(ownScan(stacked(), 0)).toMatchObject({ time: [0.1, 0.2, 0.3], values: [[1, NAN], [2, NAN], [3, NAN]] });
    const down = ownScan(stacked(), 1);
    expect(down.time).toEqual([0.1, 0.2]);
    expect(gapProblem(down, 1)).toBeNull();
  });

  it("leaves a blank inside the state for the refusal", () => {
    const d = stacked();
    d.values[1] = [NAN, NAN];
    expect(gapProblem(ownScan(d, 0), 0)).toContain("1 of 3 rows");
  });

  it("does not touch a file with one scan, or a column with no values", () => {
    for (const meta of [{}, { block_rows: [[0, 5]] }]) {
      const d = stacked(meta);
      expect(ownScan(d, 0)).toBe(d);
    }
    const empty = stacked();
    empty.values = empty.values.map((r) => [NAN, r[1]]);
    expect(ownScan(empty, 0)).toBe(empty);
  });
});
