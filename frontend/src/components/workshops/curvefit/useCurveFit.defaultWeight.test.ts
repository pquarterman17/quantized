// Default weighting: a bound Y uncertainty weights a NEW fit (Origin's Instrumental weighting);
// nothing bound stays unweighted; an explicit "None" sticks across refits; a dataset that
// already carries a fit keeps the weighting that fit was made with.
import { renderHook } from "@testing-library/react";
import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fitModel } from "../../../lib/api";
import { listFitModels } from "../../../lib/api/curvefit";
import type { Dataset, FitSpec } from "../../../lib/types";
import { useAnalysisSelection } from "../../../store/analysisSelection";
import { useApp } from "../../../store/useApp";
import { useCurveFit } from "./useCurveFit";

vi.mock("../../../lib/api", () => ({ fitModel: vi.fn(), fetchBookData: vi.fn() }));
vi.mock("../../../lib/api/curvefit", () => ({ autoGuess: vi.fn(), listFitModels: vi.fn(), bootstrapFit: vi.fn() }));

const N = 12;
const ds = (extra: Partial<Dataset> = {}): Dataset => ({
  id: "d1", name: "s.csv",
  data: {
    time: Array.from({ length: N }, (_, i) => i),
    values: Array.from({ length: N }, (_, i) => [2 * i + 1, 0.5 + (i % 3) * 0.1]),
    labels: ["Y", "Err"], units: ["", ""], metadata: {},
  },
  ...extra,
});

function setUp(d: Dataset, errKeys: Record<number, number>): void {
  useApp.setState({ datasets: [d], activeId: d.id, xKey: null, yKeys: [0], seriesOrder: null, errKeys, analysisResults: [], fitOverlay: null });
  useAnalysisSelection.setState({ toolId: null, selection: null });
}
const lastBody = () => vi.mocked(fitModel).mock.calls.at(-1)![0] as unknown as Record<string, unknown>;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(listFitModels).mockResolvedValue({ models: [] });
  vi.mocked(fitModel).mockImplementation(async (req) => ({ params: [2, 1], yFit: req.x.map(() => 0) }));
});

describe("useCurveFit default weighting", () => {
  it("weights by the bound Y uncertainty and says so", async () => {
    setUp(ds(), { 0: 1 });
    const { result } = renderHook(() => useCurveFit());
    expect(result.current.weightMode).toBe("yerr");
    await act(async () => result.current.run("fit"));
    expect(lastBody().dy).toHaveLength(N);
    expect(result.current.fitData?.weightSummary).toBe("Weighted by Err");
    expect(useApp.getState().datasets[0]!.fitSpec?.weight?.mode).toBe("yerr");
  });

  it("stays unweighted when nothing is bound", async () => {
    setUp(ds(), {});
    const { result } = renderHook(() => useCurveFit());
    expect(result.current.weightMode).toBe("none");
    await act(async () => result.current.run("fit"));
    expect(lastBody()).not.toHaveProperty("dy");
    expect(result.current.fitData?.weightSummary).toBeUndefined();
  });

  it("keeps an explicit unweighted choice across refits, and says the bound column was not used", async () => {
    setUp(ds(), { 0: 1 });
    const { result } = renderHook(() => useCurveFit());
    await act(async () => result.current.setWeightMode("none"));
    await act(async () => result.current.run("fit"));
    await act(async () => result.current.run("fit"));
    expect(lastBody()).not.toHaveProperty("dy");
    expect(result.current.weightMode).toBe("none");
    expect(result.current.fitData?.weightSummary).toBe("Unweighted: the bound uncertainty Err was not used (Advanced ▸ Weighting)");
  });

  it("the one-click action weights by the column and refits", async () => {
    setUp(ds(), { 0: 1 });
    const { result } = renderHook(() => useCurveFit());
    await act(async () => result.current.setWeightMode("none"));
    await act(async () => result.current.run("fit"));
    await act(async () => result.current.weighByErr());
    expect(lastBody().dy).toHaveLength(N);
    expect(result.current.fitData?.weightSummary).toBe("Weighted by Err");
  });

  it.each([
    ["an unweighted saved fit", { model: "Linear", weight: { mode: "none" as const } }],
    ["a saved fit that recorded no weighting", { model: "Linear" }],
  ])("%s reopens, and refits, with its original weighting", async (_n, spec) => {
    setUp(ds({ fitSpec: { ...spec, params: [2, 1], xKey: null, yKey: 0 } as unknown as FitSpec }), { 0: 1 });
    const { result } = renderHook(() => useCurveFit());
    expect(result.current.weightMode).toBe("none");
    expect(fitModel).not.toHaveBeenCalled(); // nothing is refit on open
    await act(async () => result.current.run("fit"));
    expect(lastBody()).not.toHaveProperty("dy");
  });

  it("a saved weighted fit stays weighted", () => {
    setUp(ds({ fitSpec: { model: "Linear", params: [2, 1], xKey: null, yKey: 0, weight: { mode: "yerr", errKey: 1 } } as unknown as FitSpec }), { 0: 1 });
    const { result } = renderHook(() => useCurveFit());
    expect(result.current.weightMode).toBe("yerr");
  });
});
