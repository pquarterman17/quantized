// A bound Y uncertainty the fit would REFUSE (zeros, blanks) is not a default weighting. Claiming "yerr" ran the first fit
// unweighted, the fit recorded "none", and the mode flipping under the result read as "Inputs changed - refit" on a fit nothing
// had changed since (S6 sweep, MPMS_ZFC_dc.dat). The summary then offered a refit that could not weight anything.
import { renderHook } from "@testing-library/react";
import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fitModel } from "../../../lib/api";
import { listFitModels } from "../../../lib/api/curvefit";
import type { Dataset } from "../../../lib/types";
import { useAnalysisSelection } from "../../../store/analysisSelection";
import { useApp } from "../../../store/useApp";
import { useCurveFit } from "./useCurveFit";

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

describe("a bound uncertainty the fit cannot use", () => {
  it.each([["all zero", () => 0], ["one zero among positives", (i: number) => (i === 3 ? 0 : 0.4)]])(
    "(%s) defaults to None, so the first fit is not out of date",
    async (_name, err) => {
      setUp(ds(err));
      const { result } = renderHook(() => useCurveFit());
      expect(result.current.hasYErr).toBe(true);
      expect(result.current.yErrIssue).toMatch(/non-positive or invalid/);
      expect(result.current.weightMode).toBe("none");
      await act(async () => result.current.run("fit"));
      expect(result.current.fitData?.weightMode).toBe("none");
      expect(result.current.weightMode).toBe("none"); // unchanged by the fit
      expect(result.current.resultStale).toBe(false);
    },
  );

  it("an explicit Y error column pick still fits unweighted, with the reason", async () => {
    setUp(ds(() => 0));
    const { result } = renderHook(() => useCurveFit());
    await act(async () => result.current.weighByErr());
    expect(result.current.weightNote).toMatch(/non-positive or invalid/);
  });

  it("a usable column is unchanged: yerr by default, weighted, not out of date", async () => {
    setUp(ds(() => 0.5));
    const { result } = renderHook(() => useCurveFit());
    expect(result.current.yErrIssue).toBeNull();
    expect(result.current.weightMode).toBe("yerr");
    await act(async () => result.current.run("fit"));
    expect(result.current.resultStale).toBe(false);
    expect(result.current.fitData?.weightSummary).toBe("Weighted by Err");
  });
});
