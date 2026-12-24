import { beforeEach, describe, expect, it, vi } from "vitest";

import type { DataStruct } from "../../../lib/types";
import { runLeg } from "./runLeg";

const api = vi.hoisted(() => ({
  statsChiSquareIndependence: vi.fn(async (_table: number[][]) => ({})),
  statsFisherExact: vi.fn(async (_table: number[][]) => ({})),
}));
vi.mock("../../../lib/api", () => api);

beforeEach(() => vi.clearAllMocks());

describe("contingency leg", () => {
  it("leaves out a level that has no row with both values", async () => {
    // Level 2 of x appears only where y is missing.
    const data: DataStruct = {
      time: [0, 1, 2, 3, 4],
      values: [[0, 0], [0, 1], [1, 0], [1, 1], [2, NaN]],
      labels: ["x", "y"],
      units: ["", ""],
      metadata: {},
    };
    const leg = await runLeg(data, "contingency", 0, 1, 1);
    expect(leg.contingency?.table).toEqual([[1, 1], [1, 1]]);
    expect(leg.contingency?.rowLabels).toHaveLength(2);
    expect(api.statsChiSquareIndependence.mock.calls[0][0]).toEqual([[1, 1], [1, 1]]);
    expect(api.statsFisherExact).toHaveBeenCalled();
  });
});
