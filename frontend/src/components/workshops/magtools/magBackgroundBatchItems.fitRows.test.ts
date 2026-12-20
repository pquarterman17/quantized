import { beforeEach, describe, expect, it, vi } from "vitest";

import { subtractMagBackground } from "../../../lib/api/magnetometry";
import type { Dataset } from "../../../lib/types";
import { magBackgroundBatchItem } from "./magBackgroundBatchItems";

vi.mock("../../../lib/api/magnetometry", () => ({ subtractMagBackground: vi.fn(), subtractHysteresisBackground: vi.fn() }));

const sheet = (excludedRows?: number[]): Dataset => ({
  id: "d", name: "mt.csv", excludedRows,
  data: { time: [2, 100, 200, 250, 300], values: [[5], [2], [1.5], [90], [1]], labels: ["Moment"], units: ["emu"], metadata: { x_column_name: "Temperature", x_column_unit: "K" } },
}) as Dataset;

beforeEach(() => {
  vi.mocked(subtractMagBackground).mockResolvedValue({ corrected: [], slope: -0.01, intercept: 3, warning: "" });
});

describe("Background batch rows", () => {
  it("fits each worksheet on the same rows as the single fit: excluded rows left out unless asked", async () => {
    const out = await magBackgroundBatchItem(sheet([3]), "Moment", "auto", 0.1, 0.7);
    expect(vi.mocked(subtractMagBackground).mock.calls[0][0].fit_rows).toEqual([true, true, true, false, true]);
    expect(out.values[4]).toBe(4); // points used
    expect((out.warnings ?? []).join(" ")).toContain("Fitted on 4 of 5 rows (1 excluded row left out)");
    await magBackgroundBatchItem(sheet([3]), "Moment", "auto", 0.1, 0.7, "all");
    expect(vi.mocked(subtractMagBackground).mock.calls[1][0].fit_rows).toBeUndefined();
  });
});
