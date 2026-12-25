import { describe, expect, it, vi } from "vitest";

import { replayTransform } from "./transformReplay";
import type { AppState } from "../store/useApp";

describe("a recorded transform over hand-picked rows", () => {
  it("is refused on a worksheet other than the one the rows were picked on", async () => {
    const resolveDataset = vi.fn();
    const store = () => ({ datasets: [], resolveDataset }) as unknown as AppState;
    const params = { op: "sigop", method: "median", channels: [0], args: {}, fitRange: { rowIds: [1, 2, 3, 4] }, input: { id: "first", name: "a" }, inputIsTarget: true };
    await expect(replayTransform(store, params, "second")).rejects.toThrow(/picked by hand/);
    expect(resolveDataset).not.toHaveBeenCalled();
  });
});
