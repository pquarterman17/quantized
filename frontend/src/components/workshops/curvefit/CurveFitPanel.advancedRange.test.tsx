// The Fit range reaches the Advanced tab's ODR, robust and model fits too, as it does the Fit
// button: they sent every row while the panel showed a range.

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { modelsListed } from "../../../test/pickModel";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { captureAnalysisSelection } from "../../../lib/analysisSelection";
import { listFitModels } from "../../../lib/api/curvefit";
import { piecewiseFit, type PiecewiseFitResult } from "../../../lib/api/fitModels";
import { robustFit, type RobustFitResult } from "../../../lib/api/fitRobust";
import { odrFit, type OdrResult } from "../../../lib/api/fitStats";
import type { Dataset } from "../../../lib/types";
import { useAnalysisSelection } from "../../../store/analysisSelection";
import { useApp } from "../../../store/useApp";
import CurveFitPanel from "./CurveFitPanel";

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

async function openAdvanced(): Promise<void> {
  render(<CurveFitPanel />);
  await modelsListed("Linear");
  fireEvent.click(await screen.findByRole("tab", { name: "Advanced" }));
}

const sent = { x: IN_X, y: IN_Y };

describe("Advanced-tab fits honour the Fit range", () => {
  it("ODR: the points, their own X errors and the line's rows", async () => {
    await openAdvanced();
    fireEvent.click(await screen.findByRole("button", { name: "Fit line (ODR)" }));
    await waitFor(() => expect(useApp.getState().fitOverlay).not.toBeNull());
    const req = vi.mocked(odrFit).mock.calls[0]![0];
    expect(req).toMatchObject(sent);
    expect(req.x_error).toEqual(IN_X.map((x) => 0.1 * (x + 1)));
    const drawn = useApp.getState().fitOverlay!.y;
    expect(drawn.map((v) => (Number.isFinite(v) ? v : null))).toEqual([null, null, 5, 7, 9, 11, null, null]);
  });

  it("robust and piecewise fits", async () => {
    await openAdvanced();
    fireEvent.click(await screen.findByRole("button", { name: "Run robust fit" }));
    await waitFor(() => expect(useApp.getState().fitOverlay).not.toBeNull());
    expect(vi.mocked(robustFit).mock.calls[0]![0]).toMatchObject(sent);
    useApp.setState({ fitOverlay: null });
    fireEvent.click(await screen.findByRole("button", { name: "Run model fit" }));
    await waitFor(() => expect(useApp.getState().fitOverlay).not.toBeNull());
    expect(vi.mocked(piecewiseFit).mock.calls[0]![0]).toMatchObject(sent);
  });
});

describe("Fixed breakpoints", () => {
  it("a trailing comma is not a breakpoint at x = 0", async () => {
    await openAdvanced();
    fireEvent.change(await screen.findByRole("textbox", { name: "Fixed breakpoints" }), { target: { value: "3, " } });
    fireEvent.click(screen.getByRole("button", { name: "Run model fit" }));
    await waitFor(() => expect(useApp.getState().fitOverlay).not.toBeNull());
    expect(vi.mocked(piecewiseFit).mock.calls[0]![0].fixed_breakpoints).toEqual([3]);
  });
});
