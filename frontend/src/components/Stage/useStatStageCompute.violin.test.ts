// A violin ends at the group's smallest and largest value, on screen as in the exported figure (matplotlib's violinplot) and in
// Origin's own pages: the stage asks for a density grid with no tail beyond the data (cut 0), not seaborn's two bandwidths.
import { describe, expect, it, vi } from "vitest";

import { statsViolin } from "../../lib/api";
import { computeViolinDraw } from "./useStatStageCompute";

vi.mock("../../lib/api", async (orig) => ({
  ...(await orig<typeof import("../../lib/api")>()),
  statsViolin: vi.fn(async (data: number[]) => ({
    x: [Math.min(...data), Math.max(...data)], density: [1, 1], bandwidth: 1, quartiles: [1, 2, 3] as [number, number, number], n: data.length,
  })),
}));

describe("computeViolinDraw", () => {
  it("asks for the density over the data's own range (no tail beyond the smallest and largest value)", async () => {
    const draw = await computeViolinDraw([{ label: "A", values: [1, 2, 4, 8] }], "y", "g");
    expect(vi.mocked(statsViolin)).toHaveBeenCalledWith([1, 2, 4, 8], "scott", 128, 0);
    expect(draw.mode === "violin" && draw.violins[0].x).toEqual([1, 8]);
  });

  it("asks for the look's kernel bandwidth: a rule by name, a factor as a number (S30)", async () => {
    await computeViolinDraw([{ label: "A", values: [1, 2, 4, 8] }], "y", "g", undefined, "silverman");
    expect(vi.mocked(statsViolin)).toHaveBeenLastCalledWith([1, 2, 4, 8], "silverman", 128, 0);
    await computeViolinDraw([{ label: "A", values: [1, 2, 4, 8] }], "y", "g", undefined, "0.25");
    expect(vi.mocked(statsViolin)).toHaveBeenLastCalledWith([1, 2, 4, 8], 0.25, 128, 0);
  });
});
