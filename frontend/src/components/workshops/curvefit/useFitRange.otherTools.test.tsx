// The Fit range reaches Compare models, the model scan, the standard curve and the Bumps fit too:
// each sent every row while the panel showed a range.

import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { captureAnalysisSelection } from "../../../lib/analysisSelection";
import { listFitModels } from "../../../lib/api/curvefit";
import { piecewiseFit, type PiecewiseFitResult } from "../../../lib/api/fitModels";
import { robustFit, type RobustFitResult } from "../../../lib/api/fitRobust";
import { compareModels, odrFit, type OdrResult } from "../../../lib/api/fitStats";
import { scanFitModelsJob } from "../../../lib/fitscan";
import type { Dataset } from "../../../lib/types";
import { useAnalysisSelection } from "../../../store/analysisSelection";
import { useApp } from "../../../store/useApp";
import { fitBumps } from "../../../lib/fitbumps";
import { fitStandardCurve } from "../../../lib/api/standardCurve";
import { useBumpsFit } from "./useBumpsFit";
import { useCompareModels } from "./useCompareModels";
import { useModelScan } from "./useModelScan";
import { useStandardCurve } from "./useStandardCurve";

vi.mock("../../../lib/api/curvefit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api/curvefit")>()),
  autoGuess: vi.fn(),
  listFitModels: vi.fn(),
}));
vi.mock("../../../lib/api/fitStats", () => ({
  fitBands: vi.fn(async () => ({ yFit: null })), fitDiagnostics: vi.fn(), compareModels: vi.fn(), odrFit: vi.fn(), yorkFit: vi.fn(),
}));
vi.mock("../../../lib/api/fitRobust", () => ({ robustFit: vi.fn(), quantileFit: vi.fn() }));
vi.mock("../../../lib/api/fitModels", () => ({
  piecewiseFit: vi.fn(), convolutionFit: vi.fn(), convolutionGrid: vi.fn(), odeFit: vi.fn(), odeGrid: vi.fn(),
}));

// X = 0..7; the X error of each row is 0.1 * (row + 1), so a misread row shows.
const X = [0, 1, 2, 3, 4, 5, 6, 7];
const DS: Dataset = {
  id: "d1",
  name: "run.dat",
  data: {
    time: X,
    values: X.map((x) => [2 * x + 1, 0.1 * (x + 1)]),
    labels: ["y", "ex"],
    units: ["", ""],
    metadata: {},
  },
  errorRoles: [{ channel: 1, target: -1, axis: "x", side: "both" }],
};
const RANGE = { lo: 2, hi: 5, source: "manual" as const };
const IN_X = [2, 3, 4, 5];
const IN_Y = [5, 7, 9, 11];

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  vi.mocked(listFitModels).mockResolvedValue({
    models: [{ name: "Linear", category: "polynomial", paramNames: ["m", "b"], nParams: 2, p0: [1, 0], lb: [], ub: [] }],
  });
  const odr: OdrResult = { slope: 2, intercept: 1, slopeErr: 0.1, interceptErr: 0.2, lambda: 1, rss: 0, rmse: 0, n: 4 };
  vi.mocked(odrFit).mockResolvedValue(odr);
  vi.mocked(robustFit).mockResolvedValue({ params: [2, 1], errors: [0, 0], yFit: IN_Y, outliers: [], nPoints: 4 } as unknown as RobustFitResult);
  vi.mocked(piecewiseFit).mockResolvedValue({
    breakpoints: [], slopes: [], intercept: 1, interceptSe: 0, yFit: IN_Y, rss: 0, rSquared: 1, nPoints: 4,
  } as unknown as PiecewiseFitResult);
  useAnalysisSelection.getState().clear();
  useApp.setState({
    datasets: [DS], activeId: "d1", xKey: null, yKeys: [0], seriesOrder: null, errKeys: {},
    fitOverlay: null, analysisResults: [], curveFitOpen: true, toolWindowLayout: {},
  });
  useAnalysisSelection.setState({ toolId: "curvefit", selection: captureAnalysisSelection({
    datasets: [DS], activeId: "d1", selectedIds: [], xKey: null, yKeys: [0], seriesOrder: null, errKeys: {}, selection: null, range: null,
  }, "library") });
  useAnalysisSelection.getState().updateItem("d1", { range: RANGE }, "curvefit");
});

vi.mock("../../../lib/fitscan", () => ({ scanFitModelsJob: vi.fn() }));
const sent = { x: IN_X, y: IN_Y };

// Each request is refused after it is recorded: only what was sent matters here.
const stop = async (): Promise<never> => { throw new Error("stop"); };
vi.mock("../../../lib/api/standardCurve", () => ({ fitStandardCurve: vi.fn() }));
vi.mock("../../../lib/fitbumps", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/fitbumps")>()), fitBumps: vi.fn(),
}));

describe("the other Curve Fit tools honour the Fit range", () => {
  it("Compare models", async () => {
    vi.mocked(compareModels).mockImplementation(stop);
    const h = renderHook(() => useCompareModels(["Linear", "Quadratic"], []));
    await act(() => h.result.current.compare());
    expect(vi.mocked(compareModels).mock.calls[0]![0]).toMatchObject(sent);
  });

  it("model scan", async () => {
    vi.mocked(scanFitModelsJob).mockImplementation(stop);
    const h = renderHook(() => useModelScan());
    await act(() => h.result.current.scan());
    expect(vi.mocked(scanFitModelsJob).mock.calls[0]![0]).toMatchObject(sent);
  });

  it("standard curve", async () => {
    vi.mocked(fitStandardCurve).mockImplementation(stop);
    const h = renderHook(() => useStandardCurve());
    act(() => h.result.current.setResponses("6"));
    await act(() => h.result.current.run());
    expect(vi.mocked(fitStandardCurve).mock.calls[0]![0]).toMatchObject(sent);
  });

  it("Bumps", async () => {
    vi.mocked(fitBumps).mockImplementation(stop);
    const h = renderHook(() => useBumpsFit("Linear"));
    act(() => h.result.current.setEngine("amoeba"));
    await act(() => h.result.current.run("Linear"));
    expect(vi.mocked(fitBumps).mock.calls[0]![0]).toMatchObject(sent);
  });
});
