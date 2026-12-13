// An imported marginal page's own axis titles name the marginal plot's axes (#1417); without them the columns' labels do.
import { describe, expect, it, vi } from "vitest";

import type { DataStruct } from "../../lib/types";
import { computeMarginalDraw } from "./statDist2Draw";

vi.mock("../../lib/api/statsDist2", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/api/statsDist2")>()),
  statsMarginal: vi.fn(async () => ({ kind: "histogram" })),
}));

const data: DataStruct = {
  time: [1, 2, 3, 4], values: [[1, 5], [2, 6], [3, 7], [4, 9]], labels: ["Width", "Height"], units: ["", ""], metadata: {},
};

describe("computeMarginalDraw titles", () => {
  it("uses the page's titles when it has them", async () => {
    const d = await computeMarginalDraw(data, { yCol: 1, histCols: [0], kind: "histogram", bins: "fd", extra: { xTitle: "A", yTitle: "B" } });
    expect(d).toMatchObject({ xLabel: "A", yLabel: "B" });
  });
  it("keeps the columns' labels otherwise", async () => {
    const d = await computeMarginalDraw(data, { yCol: 1, histCols: [0], kind: "histogram", bins: "fd" });
    expect(d).toMatchObject({ xLabel: "Width", yLabel: "Height" });
  });
});
