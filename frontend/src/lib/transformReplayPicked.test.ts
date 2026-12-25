import { describe, expect, it, vi } from "vitest";

import { replayTransform } from "./transformReplay";
import type { AppState } from "../store/useApp";

vi.mock("./transformRun", async (importOriginal) => ({ ...(await importOriginal<typeof import("./transformRun")>()), runTransform: vi.fn() }));

describe("a recorded transform over hand-picked rows", () => {
  it("is refused on a worksheet other than the one the rows were picked on", async () => {
    const resolveDataset = vi.fn();
    const store = () => ({ datasets: [], resolveDataset }) as unknown as AppState;
    const params = { op: "sigop", method: "median", channels: [0], args: {}, fitRange: { rowIds: [1, 2, 3, 4] }, input: { id: "first", name: "a" }, inputIsTarget: true };
    await expect(replayTransform(store, params, "second")).rejects.toThrow(/picked by hand/);
    expect(resolveDataset).not.toHaveBeenCalled();
  });

  it("runs on the remade output of the sheet they were recorded from, and only there", async () => {
    const { runTransform } = await import("./transformRun");
    const store = () => ({ datasets: [] }) as unknown as AppState;
    const first = { op: "resample", mode: "n_points", nPoints: 4, method: "linear", outOfRange: "nan", input: { id: "root", name: "a" }, inputIsTarget: true, outputs: [{ id: "old", key: "" }] };
    const second = { op: "sigop", method: "median", channels: [0], args: {}, fitRange: { rowIds: [1, 2] }, input: { id: "old", name: "b" }, inputIsTarget: true, outputs: [] };
    const run = async (target: string) => {
      vi.mocked(runTransform).mockResolvedValue({ id: "new", name: "b", warnings: [], outputs: [{ id: "new", key: "" }] });
      const map = new Map<string, string | null>();
      await replayTransform(store, first, target, map);
      return replayTransform(store, second, "new", map);
    };
    await expect(run("root")).resolves.toMatchObject({ id: "new" });
    await expect(run("another")).rejects.toThrow(/picked by hand/);
  });
});
