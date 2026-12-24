// A saved fit remembers which starts the data chose (`FitSpec.autoStart`), so Recalculate on the saved result, and the
// recalculation graph, guess them again on the data as it is NOW instead of re-sending the first guess (pass 20 residue).
// A typed start stays as typed, and a fit with none automatic re-sends its recorded `p0` exactly as before.

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { modelsListed } from "../../../test/pickModel";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fitModel } from "../../../lib/api";
import { autoGuess, listFitModels } from "../../../lib/api/curvefit";
import { parseFitSpec } from "../../../lib/fitSpecParse";
import type { DataStruct } from "../../../lib/types";
import { retainFitted } from "../../../store/curveFitSession";
import { useApp } from "../../../store/useApp";
import AnalysisResultPanel from "../analysisresults/AnalysisResultPanel";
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
const spec = () => useApp.getState().datasets[0]!.fitSpec!;
const lastP0 = () => vi.mocked(fitModel).mock.calls.at(-1)![0].p0;

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  retainFitted(null, null);
  vi.mocked(listFitModels).mockResolvedValue({
    models: [{ name: "Linear", category: "polynomial", paramNames: ["m", "b"], nParams: 2, p0: [1, 0], lb: [], ub: [] }],
  });
  // The guess is the slope of the data it is asked about.
  vi.mocked(autoGuess).mockImplementation(async (_m, x, y) => ({ p0: [(y[y.length - 1]! - y[0]!) / (x[x.length - 1]! - x[0]!), 0.5] }));
  vi.mocked(fitModel).mockResolvedValue({
    params: [2, 1], errors: [0.1, 0.2], R2: 0.98, RMSE: 0.5, chiSqRed: 0.3, nPoints: 5, nFree: 2,
    yFit: [1, 3, 5, 7, 9], residuals: [0, 0, 0, 0, 0],
  });
  useApp.setState({
    datasets: [{ id: "a", name: "a.csv", data: sheet(2) }], activeId: "a", xKey: null, yKeys: [0], seriesOrder: null, errKeys: {},
    fitOverlay: null, analysisResults: [], openAnalysisResultId: null, staleFits: [], curveFitOpen: true, toolWindowLayout: {},
    macroRecording: false, macroSteps: [], pipelineRunning: false,
  });
});

async function fitFromPanel(typed: Record<string, string>) {
  const view = render(<CurveFitPanel />);
  await modelsListed("Linear");
  fireEvent.click(screen.getByRole("tab", { name: /Setup/ }));
  fireEvent.click(screen.getByRole("button", { name: /Start values & bounds/ }));
  for (const [name, value] of Object.entries(typed)) fireEvent.change(screen.getByLabelText(`Start value of ${name}`), { target: { value } });
  fireEvent.click(screen.getByRole("button", { name: "Fit" }));
  await screen.findByText("0.98000");
  view.unmount();
}

/** The data changed under the saved fit: a new slope, the saved fit kept as it is. */
const changeData = (slope: number) => useApp.setState((s) => ({ datasets: s.datasets.map((d) => ({ ...d, data: sheet(slope) })) }));

describe("a saved fit and its automatic starts", () => {
  it("keeps the indices in the saved fit, and the typed start as typed", async () => {
    await fitFromPanel({ b: "0.25" }); // m stays automatic
    expect(spec()).toMatchObject({ p0: [2, 0.25], autoStart: [0] });
  });

  it("Recalculate (the result panel's button) guesses the automatic start again on the changed data", async () => {
    await fitFromPanel({ b: "0.25" });
    const id = useApp.getState().analysisResults[0]!.id;
    changeData(7);
    useApp.setState({ openAnalysisResultId: id });
    vi.mocked(fitModel).mockClear();
    render(<AnalysisResultPanel />);
    fireEvent.click(await screen.findByRole("button", { name: "Recalculate" }));
    await waitFor(() => expect(spec().recomputedAt).toBeDefined()); // the saved fit's own stamp: the recalculation landed
    expect(vi.mocked(fitModel)).toHaveBeenCalledTimes(1);
    expect(lastP0()).toEqual([7, 0.25]); // m: this data's guess; b: as typed
    expect(spec()).toMatchObject({ p0: [7, 0.25], autoStart: [0] }); // the recorded starts are the ones this fit used
  });

  it("the recalculation graph guesses it again too", async () => {
    await fitFromPanel({ b: "0.25" });
    changeData(5);
    vi.mocked(fitModel).mockClear();
    const { recomputeStaleFits } = await import("../../../store/recalcFits");
    useApp.setState({ staleFits: ["a"] });
    await recomputeStaleFits(useApp.setState, useApp.getState);
    expect(lastP0()).toEqual([5, 0.25]);
    expect(spec()).toMatchObject({ p0: [5, 0.25], autoStart: [0] });
  });

  it("a fully typed fit re-sends its recorded start and never asks for a guess", async () => {
    await fitFromPanel({ m: "3", b: "4" });
    expect(spec()).not.toHaveProperty("autoStart");
    changeData(7);
    vi.mocked(autoGuess).mockClear();
    vi.mocked(fitModel).mockClear();
    const { recalculateFitAnalysisResult } = await import("../../../store/analysisResultActions");
    expect(await recalculateFitAnalysisResult(useApp.getState().analysisResults[0]!.id)).toBe(true);
    expect(lastP0()).toEqual([3, 4]);
    expect(autoGuess).not.toHaveBeenCalled();
  });
});

describe("the saved fit's reader", () => {
  it("keeps valid indices, sorted and once, and drops anything else (the recorded p0 then stands)", () => {
    const base = { model: "Linear", p0: [1, 2, 3] };
    expect(parseFitSpec({ ...base, autoStart: [2, 0, 2] })?.autoStart).toEqual([0, 2]);
    for (const bad of [[3], [-1], [0.5], ["0"], "0", []]) expect(parseFitSpec({ ...base, autoStart: bad })).not.toHaveProperty("autoStart");
    expect(parseFitSpec({ model: "Linear", autoStart: [0] })).not.toHaveProperty("autoStart"); // no p0 to index
  });
});
