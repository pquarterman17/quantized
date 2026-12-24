// A tie typed in the Curve Fit window reaches the fit request, with the tied parameter not held.

import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fitModel } from "../../../lib/api";
import { autoGuess, listFitModels } from "../../../lib/api/curvefit";
import type { DataStruct } from "../../../lib/types";
import { retainFitted } from "../../../store/curveFitSession";
import { useApp } from "../../../store/useApp";
import { modelsListed } from "../../../test/pickModel";
import CurveFitPanel from "./CurveFitPanel";

vi.mock("../../../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api")>()),
  fitModel: vi.fn(),
  reportEmit: vi.fn(),
}));
vi.mock("../../../lib/api/curvefit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api/curvefit")>()),
  autoGuess: vi.fn(),
  listFitModels: vi.fn(),
}));

const DATA: DataStruct = {
  time: [0, 1, 2, 3, 4], values: [[1], [3], [5], [7], [9]], labels: ["y"], units: [""], metadata: {},
};

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  retainFitted(null, null);
  vi.mocked(listFitModels).mockResolvedValue({
    models: [{ name: "Linear", category: "polynomial", paramNames: ["m", "b"], nParams: 2, p0: [1, 0], lb: [], ub: [] }],
  });
  vi.mocked(autoGuess).mockResolvedValue({ p0: [2, 1] } as Awaited<ReturnType<typeof autoGuess>>);
  vi.mocked(fitModel).mockResolvedValue({
    params: [2, 1], errors: [0.1, 0.05], R2: 0.98, RMSE: 0.5, chiSqRed: 0.3, nPoints: 5, nFree: 1,
    yFit: [1, 3, 5, 7, 9], residuals: [0, 0, 0, 0, 0],
  });
  useApp.setState({
    datasets: [{ id: "d1", name: "run.dat", data: DATA }], activeId: "d1",
    xKey: null, yKeys: [0], seriesOrder: null, errKeys: {}, fitOverlay: null, analysisResults: [],
    curveFitOpen: true, toolWindowLayout: {},
  });
});

describe("Curve Fit ties", () => {
  it("sends a typed tie as constraints, with fixed flags", async () => {
    render(<CurveFitPanel />);
    await modelsListed("Linear"); // the model picker lists the server models when opened
    fireEvent.click(screen.getByRole("tab", { name: /Setup/ }));
    fireEvent.click(screen.getByRole("button", { name: /Start values & bounds/ }));
    fireEvent.click(screen.getByRole("button", { name: /Ties/ }));
    fireEvent.change(screen.getByLabelText("Tie b"), { target: { value: "m/2" } });
    fireEvent.click(screen.getByRole("button", { name: "Fit" }));
    await screen.findByText("0.98000");
    expect(vi.mocked(fitModel).mock.calls[0]![0]).toMatchObject({ constraints: ["", "m/2"], fixed: [false, false] });
  });
});
