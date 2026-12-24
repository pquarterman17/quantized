// Curve Fit -> Pipeline (pass 20, U3): a start the user did not type is recorded as automatic, so a
// Pipeline run on a second sheet guesses from THAT sheet's data instead of reusing the first one's.

import { fireEvent, render, screen } from "@testing-library/react";
import { modelsListed } from "../../../test/pickModel";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fitModel } from "../../../lib/api";
import { autoGuess, listFitModels } from "../../../lib/api/curvefit";
import type { DataStruct } from "../../../lib/types";
import { retainFitted } from "../../../store/curveFitSession";
import { useApp } from "../../../store/useApp";
import { executeSteps } from "../pipeline/executeSteps";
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
  bootstrapFit: vi.fn(),
}));

const sheet = (slope: number): DataStruct => ({
  time: [0, 1, 2, 3, 4], values: [0, 1, 2, 3, 4].map((x) => [slope * x]), labels: ["y"], units: [""], metadata: {},
});

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  retainFitted(null, null);
  vi.mocked(listFitModels).mockResolvedValue({
    models: [{ name: "Linear", category: "polynomial", paramNames: ["m", "b"], nParams: 2, p0: [1, 0], lb: [], ub: [] }],
  });
  // The guess depends on the data: the slope of the sheet it is asked about.
  vi.mocked(autoGuess).mockImplementation(async (_m, x, y) => ({ p0: [(y[y.length - 1]! - y[0]!) / (x[x.length - 1]! - x[0]!), 0.5] }));
  vi.mocked(fitModel).mockResolvedValue({
    params: [2, 1], errors: [0.1, 0.2], R2: 0.98, RMSE: 0.5, chiSqRed: 0.3, nPoints: 5, nFree: 2,
    yFit: [1, 3, 5, 7, 9], residuals: [0, 0, 0, 0, 0],
  });
  useApp.setState({
    datasets: [{ id: "a", name: "a.csv", data: sheet(2) }, { id: "b", name: "b.csv", data: sheet(7) }], activeId: "a",
    xKey: null, yKeys: [0], seriesOrder: null, errKeys: {}, fitOverlay: null, analysisResults: [],
    curveFitOpen: true, toolWindowLayout: {}, macroRecording: true, macroSteps: [], pipelineRunning: false,
  });
});

describe("a recorded fit step and its automatic starts", () => {
  it("records only the typed start as typed, and replays the other from each sheet's own guess", async () => {
    render(<CurveFitPanel />);
    await modelsListed("Linear");
    fireEvent.click(screen.getByRole("tab", { name: /Setup/ }));
    fireEvent.click(screen.getByRole("button", { name: /Start values & bounds/ }));
    fireEvent.change(screen.getByLabelText("Start value of b"), { target: { value: "0.25" } }); // m stays automatic
    fireEvent.click(screen.getByRole("button", { name: "Fit" }));
    await screen.findByText("0.98000");
    // The interactive fit guessed m = 2 on sheet a.
    expect(vi.mocked(fitModel).mock.calls[0]![0].p0).toEqual([2, 0.25]);
    const step = useApp.getState().macroSteps.find((s) => s.kind === "fit")!;
    expect(step.params.p0).toEqual([2, 0.25]);
    expect(step.params.autoStart).toEqual([0]);

    vi.mocked(fitModel).mockClear();
    useApp.setState({ macroRecording: false });
    await executeSteps([step], "b");
    // Sheet b's slope is 7: its own guess, not sheet a's 2. The typed b = 0.25 is untouched.
    expect(vi.mocked(fitModel).mock.calls[0]![0].p0).toEqual([7, 0.25]);
    await executeSteps([step], "a");
    expect(vi.mocked(fitModel).mock.calls[1]![0].p0).toEqual([2, 0.25]);
  });

  it("a fully typed table records no automatic start", async () => {
    render(<CurveFitPanel />);
    await modelsListed("Linear");
    fireEvent.click(screen.getByRole("tab", { name: /Setup/ }));
    fireEvent.click(screen.getByRole("button", { name: /Start values & bounds/ }));
    fireEvent.change(screen.getByLabelText("Start value of m"), { target: { value: "3" } });
    fireEvent.change(screen.getByLabelText("Start value of b"), { target: { value: "4" } });
    fireEvent.click(screen.getByRole("button", { name: "Fit" }));
    await screen.findByText("0.98000");
    const step = useApp.getState().macroSteps.find((s) => s.kind === "fit")!;
    expect(step.params.p0).toEqual([3, 4]);
    expect(step.params).not.toHaveProperty("autoStart");
  });
});
