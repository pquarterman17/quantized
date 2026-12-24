// Map stack fit weighting, through the panel: off by default (the request carries no
// weights), and when on, each ticked map needs an error map before anything is sent.

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { modelsListed } from "../../../test/pickModel";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { buildAnalysisCommands } from "../../../commands/analysisCommands";
import type { StackFitResult } from "../../../lib/api/mapStackFit";
import type { DataStruct, FitModel } from "../../../lib/types";
import { useAnalysisExtras } from "../../../store/analysisExtras";
import { useApp } from "../../../store/useApp";
import AnalysisExtrasHost from "../analysisextras/AnalysisExtrasHost";

const { submitMock, pollMock, modelsMock } = vi.hoisted(() => ({ submitMock: vi.fn(), pollMock: vi.fn(), modelsMock: vi.fn() }));
vi.mock("../../../lib/api/mapStackFit", () => ({ submitStackFit: submitMock }));
vi.mock("../../../lib/api/curvefit", () => ({ listFitModels: modelsMock }));
vi.mock("../../../lib/jobs", async (orig) => ({ ...(await orig<typeof import("../../../lib/jobs")>()), pollJob: pollMock, cancelJob: vi.fn() }));

const grid = (z = 1): DataStruct => ({
  time: [0, 1, 0, 1], values: [[0, 0, z], [1, 0, 2], [0, 1, 3], [1, 1, 4]],
  labels: ["x", "y", "Intensity"], units: ["mm", "mm", "cts"],
  metadata: { is2D: true, map_shape: [2, 2], map_grid: "native" },
});
const EXP: FitModel = { name: "Exponential Decay", category: "Decay", paramNames: ["A", "τ", "C"], nParams: 3, p0: [1, 1, 0], lb: [null, 0, null], ub: [null, null, null] };
const RESULT: StackFitResult = {
  outputs: [{ name: "A", kind: "parameter", dataset: grid(10) }],
  summary: { n_pixels: 4, n_layers: 3, n_fitted: 4, n_failed: 0, n_no_data: 0, n_unconverged_kept: 0, failures: [] },
};
const layers = ["map_300K.dat", "map_350K.dat", "map_400K.dat"];
const errs = ["err_300K.dat", "err_350K.dat", "err_400K.dat"];

beforeEach(() => {
  vi.clearAllMocks();
  modelsMock.mockResolvedValue({ models: [EXP] });
  submitMock.mockResolvedValue({ job_id: "j1" });
  pollMock.mockResolvedValue(RESULT);
  useAnalysisExtras.setState({ open: [] });
  useApp.setState({
    datasets: [
      ...layers.map((name, i) => ({ id: `m${i}`, name, data: grid() })),
      ...errs.map((name, i) => ({ id: `e${i}`, name, data: grid(0.5 + i) })),
    ],
    activeId: "m0", analysisResults: [], staleDatasets: [], staleFits: [], recalcMode: "manual", status: "",
  });
});

async function open() {
  render(<AnalysisExtrasHost />);
  const cmd = buildAnalysisCommands(useApp.getState).find((c) => c.id === "map-stack-fit")!;
  act(() => cmd.run());
  await screen.findByLabelText("Maps of the stack");
  await modelsListed("Exponential Decay");
  // the stack is the three maps ticked by hand (all six share one grid)
  for (const n of errs) fireEvent.click(screen.getByLabelText(n));
}

describe("Map stack fit weighting", () => {
  it("is off by default: the request has no weights", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: /Fit every pixel/ }));
    await waitFor(() => expect(submitMock.mock.calls.length).toBe(1));
    expect(submitMock.mock.calls[0]![0].weight_mode).toBeUndefined();
    expect(submitMock.mock.calls[0]![0].error_datasets).toBeUndefined();
  });

  it("refuses until every layer has an error map, then sends them in layer order", async () => {
    await open();
    fireEvent.change(screen.getByLabelText("Weighting"), { target: { value: "sigma" } });
    fireEvent.click(screen.getByRole("button", { name: /Fit every pixel/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Pick the error map for map_300K.dat/);
    expect(submitMock).not.toHaveBeenCalled();
    layers.forEach((n, i) => fireEvent.change(screen.getByLabelText(`Error map for ${n}`), { target: { value: `e${i}` } }));
    fireEvent.click(screen.getByRole("button", { name: /Fit every pixel/ }));
    await waitFor(() => expect(useApp.getState().analysisResults.length).toBe(1));
    const req = submitMock.mock.calls[0]![0] as { weight_mode: string; error_datasets: DataStruct[] };
    expect(req.weight_mode).toBe("sigma");
    expect(req.error_datasets.map((d) => d.values[0]![2])).toEqual([0.5, 1.5, 2.5]);
    const r = useApp.getState().analysisResults[0]!;
    expect(r.sources.map((s) => s.datasetId)).toEqual(["m0", "m1", "m2", "e0", "e1", "e2"]);
  });
});
