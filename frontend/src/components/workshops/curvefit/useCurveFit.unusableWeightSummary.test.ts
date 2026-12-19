// The Results summary of a fit whose bound uncertainty cannot weight it says why, and offers no "use it and refit" that
// could only run unweighted again (S6 sweep: "Use ... as weights and refit" did nothing for an all-zero column).
import { renderHook } from "@testing-library/react";
import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fitModel } from "../../../lib/api";
import { listFitModels } from "../../../lib/api/curvefit";
import type { Dataset } from "../../../lib/types";
import { useAnalysisSelection } from "../../../store/analysisSelection";
import { useApp } from "../../../store/useApp";
import { useCurveFit } from "./useCurveFit";
import { weightSummary } from "./fitWeightSummary";

vi.mock("../../../lib/api", () => ({ fitModel: vi.fn(), fetchBookData: vi.fn() }));
vi.mock("../../../lib/api/curvefit", () => ({ autoGuess: vi.fn(), listFitModels: vi.fn(), bootstrapFit: vi.fn() }));

const N = 12;
const ds = (err: (i: number) => number): Dataset => ({
  id: "d1", name: "s.csv",
  data: {
    time: Array.from({ length: N }, (_, i) => i),
    values: Array.from({ length: N }, (_, i) => [2 * i + 1, err(i)]),
    labels: ["Y", "Err"], units: ["", ""], metadata: {},
  },
});
function setUp(d: Dataset): void {
  useApp.setState({ datasets: [d], activeId: d.id, xKey: null, yKeys: [0], seriesOrder: null, errKeys: { 0: 1 }, analysisResults: [], fitOverlay: null });
  useAnalysisSelection.setState({ toolId: null, selection: null });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(listFitModels).mockResolvedValue({ models: [] });
  vi.mocked(fitModel).mockImplementation(async (req) => ({ params: [2, 1], yFit: req.x.map(() => 0) }));
});

describe("the weighting sentence for an unusable bound uncertainty", () => {
  it.each([["all zero", () => 0], ["one zero among positives", (i: number) => (i === 3 ? 0 : 0.4)]])(
    "(%s) names the reason and does not offer a refit",
    async (_name, err) => {
      setUp(ds(err));
      const { result } = renderHook(() => useCurveFit());
      await act(async () => result.current.run("fit"));
      expect(result.current.fitData?.weightSummary).toMatch(/^Unweighted: the bound uncertainty Err cannot weight this fit, the error column has non-positive/);
      expect(result.current.fitData?.weightSummary).not.toMatch(/was not used/); // CurveFitResults offers the refit only for "was not used"
    },
  );

  it("an explicit Y error column pick still fits unweighted, with the reason", async () => {
    setUp(ds(() => 0));
    const { result } = renderHook(() => useCurveFit());
    await act(async () => result.current.weighByErr());
    expect(result.current.fitData?.weightSummary).toMatch(/cannot weight this fit/);
  });

  it("keeps the old sentence, and its refit, when the usable column was left out by choice", async () => {
    expect(weightSummary(null, "Err", () => undefined)).toBe("Unweighted: the bound uncertainty Err was not used (Advanced ▸ Weighting)");
    setUp(ds(() => 0.5));
    const { result } = renderHook(() => useCurveFit());
    await act(async () => result.current.setWeightMode("none"));
    await act(async () => result.current.run("fit"));
    expect(result.current.fitData?.weightSummary).toMatch(/was not used/);
  });
});
