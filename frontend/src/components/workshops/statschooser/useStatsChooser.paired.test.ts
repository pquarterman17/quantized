// A paired test reads whole rows: a missing value drops its pair, never
// shifting the other column against it.

import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { useStatsChooser } from "./useStatsChooser";

const { recommendMock, runTestMock } = vi.hoisted(() => ({ recommendMock: vi.fn(), runTestMock: vi.fn() }));
vi.mock("../../../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api")>()),
  statsRecommend: recommendMock, statsRunTest: runTestMock,
}));

const A = [1, NaN, 3, 4, 6];
const B = [0.5, 2, NaN, 3, 4];
const PAIRS = { x: [1, 4, 6], y: [0.5, 3, 4] };
const dataset = (values: number[][], labels: string[]): Dataset => ({
  id: "d1", name: "pairs",
  data: { time: values.map((_, i) => i), values, labels, units: labels.map(() => ""), metadata: {} },
});

beforeEach(() => {
  vi.clearAllMocks();
  runTestMock.mockResolvedValue({ df: 2 });
  useApp.setState({ datasets: [dataset(A.map((a, i) => [a, B[i]]), ["A", "B"])], activeId: "d1" });
});

async function run(endpoint: string, pick: (s: ReturnType<typeof useStatsChooser>) => void) {
  recommendMock.mockResolvedValue({ recommendation: "paired", endpoint, parametric: true, n_groups: 2, paired: true, checks: { alpha: 0.05, shapiro_p: [] }, reasons: [] });
  const { result } = renderHook(() => useStatsChooser());
  act(() => pick(result.current));
  act(() => result.current.setPaired(true));
  await act(async () => { await result.current.recommend(); });
  await act(async () => { await result.current.runRecommended(); });
  return result;
}

describe("Test chooser paired rows", () => {
  it("posts the three complete pairs to the paired t-test", async () => {
    const result = await run("/api/stats/ttest", (s) => s.toggleCol(1));
    expect(recommendMock).toHaveBeenCalledWith({ groups: [PAIRS.x, PAIRS.y], paired: true });
    expect(runTestMock).toHaveBeenCalledWith("/api/stats/ttest", { ...PAIRS, paired: true });
    expect(result.current.groups.map((g) => g.values.length)).toEqual([3, 3]);
  });

  it("posts the same pairs to the signed-rank test", async () => {
    await run("/api/stats/wilcoxon", (s) => s.toggleCol(1));
    expect(runTestMock).toHaveBeenCalledWith("/api/stats/wilcoxon", PAIRS);
  });

  it("pairs by position within each level in group-by mode", async () => {
    useApp.setState({
      datasets: [dataset([...A.map((a) => [a, 0]), ...B.map((b) => [b, 1])], ["value", "arm"])],
      activeId: "d1",
    });
    await run("/api/stats/ttest", (s) => { s.setMode("groupby"); s.setByCol(1); s.setValueCol(0); });
    expect(runTestMock).toHaveBeenCalledWith("/api/stats/ttest", { ...PAIRS, paired: true });
  });
});
