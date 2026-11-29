// Map stack fit: a user-defined equation and the by-name pairing of error maps, through the
// panel. The equation is validated by the Curve Fit route (mocked here) and sent as
// `equation` with no registry model; an invalid one cannot run.

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { buildAnalysisCommands } from "../../../commands/analysisCommands";
import type { StackFitResult } from "../../../lib/api/mapStackFit";
import type { DataStruct, FitModel } from "../../../lib/types";
import { useAnalysisExtras } from "../../../store/analysisExtras";
import { useApp } from "../../../store/useApp";
import AnalysisExtrasHost from "../analysisextras/AnalysisExtrasHost";

const { submitMock, pollMock, modelsMock, validateMock } = vi.hoisted(() => ({ submitMock: vi.fn(), pollMock: vi.fn(), modelsMock: vi.fn(), validateMock: vi.fn() }));
vi.mock("../../../lib/api/mapStackFit", () => ({ submitStackFit: submitMock }));
vi.mock("../../../lib/api/curvefit", () => ({ listFitModels: modelsMock, validateEquation: validateMock }));
vi.mock("../../../lib/jobs", async (orig) => ({ ...(await orig<typeof import("../../../lib/jobs")>()), pollJob: pollMock, cancelJob: vi.fn() }));

const grid = (z = 1): DataStruct => ({
  time: [0, 1, 0, 1], values: [[0, 0, z], [1, 0, 2], [0, 1, 3], [1, 1, 4]],
  labels: ["x", "y", "Intensity"], units: ["mm", "mm", "cts"],
  metadata: { is2D: true, map_shape: [2, 2], map_grid: "native" },
});
const EXP: FitModel = { name: "Exponential Decay", category: "Decay", paramNames: ["A", "τ", "C"], nParams: 3, p0: [1, 1, 0], lb: [null, 0, null], ub: [null, null, null] };
const RESULT: StackFitResult = {
  outputs: [{ name: "a", kind: "parameter", dataset: grid(10) }],
  summary: { n_pixels: 4, n_layers: 3, n_fitted: 4, n_failed: 0, n_no_data: 0, n_unconverged_kept: 0, failures: [] },
};
const layers = ["map_300K.dat", "map_350K.dat", "map_400K.dat"];
const extras = ["map_300K_err.dat", "map_350K_sigma.dat", "map_400K_err.dat", "map_400K_sigma.dat"];

function seed(extra: string[]) {
  useApp.setState({
    datasets: [...layers, ...extra].map((name, i) => ({ id: `d${i}`, name, data: grid(i) })),
    activeId: "d0", analysisResults: [], staleDatasets: [], staleFits: [], recalcMode: "manual", status: "",
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  modelsMock.mockResolvedValue({ models: [EXP] });
  submitMock.mockResolvedValue({ job_id: "j1" });
  pollMock.mockResolvedValue(RESULT);
  validateMock.mockImplementation(async (eq: string) => eq.endsWith("/")
    ? { ok: false, params: [], error: "unbalanced parenthesis" }
    : { ok: true, params: ["a", "tau", "c"] });
  useAnalysisExtras.setState({ open: [] });
});

async function open() {
  render(<AnalysisExtrasHost />);
  const cmd = buildAnalysisCommands(useApp.getState).find((c) => c.id === "map-stack-fit")!;
  act(() => cmd.run());
  await screen.findByLabelText("Maps of the stack");
  await screen.findByRole("option", { name: "Decay: Exponential Decay" });
}

describe("Map stack fit: your own equation", () => {
  it("validates, shows its parameters, and sends the equation with no registry model", async () => {
    seed([]);
    await open();
    fireEvent.change(screen.getByLabelText("Model"), { target: { value: "__equation__" } });
    expect(screen.getByRole("button", { name: /Fit every pixel/ })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Equation"), { target: { value: "a*exp(-x/tau)+c" } });
    await screen.findByLabelText("tau start");
    fireEvent.change(screen.getByLabelText("c start"), { target: { value: "0" } });
    fireEvent.click(screen.getByLabelText("Hold c"));
    fireEvent.click(screen.getByRole("button", { name: /Fit every pixel/ }));
    await waitFor(() => expect(useApp.getState().analysisResults.length).toBe(1));
    const req = submitMock.mock.calls[0]![0] as { model: string; equation: string; p0: (number | null)[]; fixed: boolean[] };
    expect(req.model).toBe("");
    expect(req.equation).toBe("a*exp(-x/tau)+c");
    expect(req.p0).toEqual([null, null, 0]);
    expect(req.fixed).toEqual([false, false, true]);
    await waitFor(() => expect(useApp.getState().analysisResults.length).toBe(1));
    expect(JSON.stringify(useApp.getState().analysisResults[0])).toContain("a*exp(-x/tau)+c");
  });

  it("refuses an invalid equation with the reason and sends nothing", async () => {
    seed([]);
    await open();
    fireEvent.change(screen.getByLabelText("Model"), { target: { value: "__equation__" } });
    fireEvent.change(screen.getByLabelText("Equation"), { target: { value: "a*exp(-x/" } });
    expect(await screen.findByRole("alert")).toHaveTextContent("unbalanced parenthesis");
    expect(screen.getByRole("button", { name: /Fit every pixel/ })).toBeDisabled();
    expect(submitMock).not.toHaveBeenCalled();
  });
});

describe("Map stack fit: error maps paired by name", () => {
  it("fills a unique match, leaves an ambiguous one empty, and a pick by hand wins", async () => {
    seed(extras);
    await open();
    // only the three layers form the stack: the 300K and 350K error maps pair, so they start
    // unticked; the two 400K candidates are ambiguous (pair with nothing) and start ticked
    for (const n of extras.slice(2)) fireEvent.click(screen.getByLabelText(n));
    fireEvent.change(screen.getByLabelText("Weighting"), { target: { value: "sigma" } });
    expect(screen.getByLabelText("Error map for map_300K.dat")).toHaveValue("d3");
    expect(screen.getByLabelText("Error map for map_350K.dat")).toHaveValue("d4");
    expect(screen.getByLabelText("Error map for map_400K.dat")).toHaveValue("");
    // a pick by hand (even "none") replaces the pairing
    fireEvent.change(screen.getByLabelText("Error map for map_300K.dat"), { target: { value: "" } });
    expect(screen.getByLabelText("Error map for map_300K.dat")).toHaveValue("");
    fireEvent.change(screen.getByLabelText("Error map for map_400K.dat"), { target: { value: "d6" } });
    fireEvent.click(screen.getByRole("button", { name: /Fit every pixel/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Pick the error map for map_300K.dat/);
    expect(submitMock).not.toHaveBeenCalled();
  });

  it("sends the paired maps in layer order", async () => {
    seed(extras.slice(0, 3));
    await open();
    fireEvent.change(screen.getByLabelText("Weighting"), { target: { value: "sigma" } });
    fireEvent.click(screen.getByRole("button", { name: /Fit every pixel/ }));
    await waitFor(() => expect(useApp.getState().analysisResults.length).toBe(1));
    const req = submitMock.mock.calls[0]![0] as { error_datasets: DataStruct[] };
    expect(req.error_datasets.map((d) => d.values[0]![2])).toEqual([3, 4, 5]);
  });
});
