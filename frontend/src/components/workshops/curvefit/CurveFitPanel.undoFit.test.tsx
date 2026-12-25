// A Curve Fit is one undo step. Without it Ctrl+Z straight after a fit stepped
// past the fit to the previous edit (an import, a sort): the scientist who
// wanted the fit gone lost the data instead, and the fit only left with it.

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fitModel } from "../../../lib/api";
import { listFitModels } from "../../../lib/api/curvefit";
import type { DataStruct } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import CurveFitPanel from "./CurveFitPanel";
import { retainFitted } from "../../../store/curveFitSession";

vi.mock("../../../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api")>()),
  fitModel: vi.fn(),
  reportEmit: vi.fn(),
}));
vi.mock("../../../lib/api/curvefit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api/curvefit")>()),
  autoGuess: vi.fn(),
  listFitModels: vi.fn(),
  bootstrapFit: vi.fn(),
}));

const DATA: DataStruct = { time: [0, 1, 2, 3, 4], values: [[1], [3], [5], [7], [9]], labels: ["y"], units: [""], metadata: {} };

beforeEach(() => {
  Object.defineProperty(window, "innerWidth", { configurable: true, value: 1280 });
  vi.clearAllMocks();
  retainFitted(null, null);
  vi.mocked(listFitModels).mockResolvedValue({
    models: [{ name: "Linear", category: "polynomial", paramNames: ["m", "b"], nParams: 2, p0: [1, 0], lb: [], ub: [] }],
  });
  vi.mocked(fitModel).mockResolvedValue({
    params: [2, 1], errors: [0.1, 0.2], R2: 0.98, RMSE: 0.5, chiSqRed: 0.3, nPoints: 5, nFree: 2,
    yFit: [1, 3, 5, 7, 9], residuals: [0, 0, 0, 0, 0],
  });
  useApp.setState({
    datasets: [{ id: "d1", name: "run.dat", data: DATA }],
    activeId: "d1", xKey: null, yKeys: [0], seriesOrder: null, errKeys: {}, fitOverlay: null,
    analysisResults: [], curveFitOpen: true, toolWindowLayout: {}, history: [], future: [],
  });
});

describe("Curve Fit — undo", () => {
  it("Undo right after a fit removes the fit and keeps the worksheet; Redo brings it back", async () => {
    render(<CurveFitPanel />);
    fireEvent.click(await screen.findByRole("button", { name: /^(Fit|Refit)$/ }));
    await screen.findByText("0.98000");
    expect(useApp.getState().history.map((h) => h.label)).toEqual(["fit Linear to run.dat"]);
    act(() => useApp.getState().undo());
    expect(useApp.getState().datasets).toHaveLength(1);
    expect(useApp.getState().datasets[0]!.fitSpec).toBeUndefined();
    expect(useApp.getState().fitOverlay).toBeNull();
    act(() => useApp.getState().redo());
    expect(useApp.getState().datasets[0]!.fitSpec?.model).toBe("Linear");
  });
  // The plot and the panel must agree: Undo took the curve away but the panel kept the old R² and parameters.
  it("Undo clears the panel's result with the curve, and Redo brings the result back", async () => {
    render(<CurveFitPanel />);
    fireEvent.click(await screen.findByRole("button", { name: /^(Fit|Refit)$/ }));
    await screen.findByText("0.98000");
    expect(useApp.getState().fitOverlay).not.toBeNull();
    act(() => useApp.getState().undo());
    await waitFor(() => expect(screen.queryByText("0.98000")).toBeNull());
    expect(screen.getByText("Not fitted yet")).toBeTruthy();
    expect(useApp.getState().fitOverlay).toBeNull();
    act(() => useApp.getState().redo());
    await screen.findByText("0.98000");
    expect(useApp.getState().fitOverlay).not.toBeNull();
    expect(screen.queryByText("Not fitted yet")).toBeNull();
  });

  it("Undo of a second fit clears the panel's result rather than keeping the replaced fit's numbers", async () => {
    render(<CurveFitPanel />);
    fireEvent.click(await screen.findByRole("button", { name: /^(Fit|Refit)$/ }));
    await screen.findByText("0.98000");
    vi.mocked(fitModel).mockResolvedValue({
      params: [2.5, 0.5], errors: [0.1, 0.2], R2: 0.91, RMSE: 0.5, chiSqRed: 0.3, nPoints: 5, nFree: 2,
      yFit: [0.5, 3, 5.5, 8, 10.5], residuals: [0, 0, 0, 0, 0],
    });
    fireEvent.click(screen.getByRole("button", { name: /^(Fit|Refit)$/ }));
    await screen.findByText("0.91000");
    act(() => useApp.getState().undo());
    await waitFor(() => expect(screen.queryByText("0.91000")).toBeNull());
    expect(useApp.getState().fitOverlay).toBeNull();
  });
});
