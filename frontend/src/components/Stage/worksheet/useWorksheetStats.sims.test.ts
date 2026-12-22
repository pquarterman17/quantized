// The stats footer of a SIMS sheet counts an element's measured depths only: the rows filled between them are blank cells.

import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { DataStruct } from "../../../lib/types";
import { useWorksheetStats } from "./useWorksheetStats";

const sent: number[][] = [];
vi.mock("../../../lib/api/statsDescriptive", () => ({
  statsDescriptive: vi.fn(async (xs: number[]) => {
    sent.push(xs);
    return { n: xs.length, mean: xs.reduce((a, b) => a + b, 0) / xs.length };
  }),
}));

const NX = [0, 2, 4];
const NY = [10, 20, 30];
const data: DataStruct = {
  time: [0, 1, 2, 3, 4],
  values: [[10], [15], [20], [25], [30]], // 15 and 25 are filled between N's own depths
  labels: ["N"],
  units: [""],
  metadata: { sims_own_depths: { N: NX } },
};

const ROWS = [0, 1, 2, 3, 4];

describe("worksheet stats footer on a SIMS sheet", () => {
  it("counts N's three measured values and two blank cells, not five values", async () => {
    const { result } = renderHook(() => useWorksheetStats(data, ROWS, true));
    await waitFor(() => expect(result.current.colStats).not.toBeNull());
    expect(sent[1]).toEqual(NY); // slot 1 is channel N
    expect(result.current.colStats![1]!.n).toBe(3);
    expect(result.current.colStats![1]!.missing).toBe(2); // the two filled rows count as blank cells
    expect(sent[0]).toEqual([0, 1, 2, 3, 4]); // the depth column itself is every row
  });
});
