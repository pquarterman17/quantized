// The marginal plot's X label under an Origin import (F-149): the dataset's own X column carries its
// Origin name where Origin draws it ("A"); any other dataset keeps the generic "x". Screen and export
// read the same `xLabel` of the draw, so one check covers both.
import { describe, expect, it, vi } from "vitest";

import type { DataStruct } from "../../lib/types";

vi.mock("../../lib/api/statsDist2", () => ({
  statsMarginal: vi.fn(async (x: number[], y: number[]) => ({ kind: "histogram", x, y })),
  statsRidgeline: vi.fn(),
}));

import { computeMarginalDraw } from "./statDist2Draw";

const data = (metadata: Record<string, unknown>): DataStruct => ({
  time: [1, 2, 3, 4],
  values: [[2], [1], [4], [3]],
  labels: ["B"],
  units: [""],
  metadata,
});
const picks = { kind: "histogram" as const, bins: "fd", histCols: [] as number[], yCol: 0, group: null, color: null, size: null };

describe("marginal X label", () => {
  it("an Origin import labels its own X column by name, Y by its column label", async () => {
    const d = await computeMarginalDraw(data({ origin_book: "Book1", x_column_name: "A", x_column_long: "A" }), picks as never);
    expect(d.xLabel).toBe("A");
    expect(d.yLabel).toBe("B");
  });

  it("any other dataset keeps the generic x", async () => {
    const d = await computeMarginalDraw(data({ x_column_name: "Temperature" }), picks as never);
    expect(d.xLabel).toBe("x");
  });
});
