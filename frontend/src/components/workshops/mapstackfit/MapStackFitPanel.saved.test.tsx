// Map stack fit: Curve Fit's saved equations in the Model picker (read-only). Picking one fills
// the equation, seeds Start / bounds with what it was saved with, and runs like a typed equation.

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { buildAnalysisCommands } from "../../../commands/analysisCommands";
import type { StackFitResult } from "../../../lib/api/mapStackFit";
import { buildCustomFitModel, deleteCustomModel, loadCustomModels, saveCustomModel } from "../../../lib/fitmodels";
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
const SAVED = buildCustomFitModel({
  name: "my decay", equation: "y = a*exp(-x/tau)+c", params: ["a", "tau", "c"],
  guesses: [5, null, 0.25], lower: [0, 0.001, null], upper: [null, null, 1],
});
const OPTION = "Saved equation: my decay";

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  saveCustomModel(SAVED);
  modelsMock.mockResolvedValue({ models: [EXP] });
  submitMock.mockResolvedValue({ job_id: "j1" });
  pollMock.mockResolvedValue(RESULT);
  validateMock.mockImplementation(async (eq: string) => ({ ok: true, params: eq.includes("tau") ? ["a", "tau", "c"] : ["m", "b"] }));
  useAnalysisExtras.setState({ open: [] });
  useApp.setState({
    datasets: ["map_300K.dat", "map_350K.dat", "map_400K.dat"].map((name, i) => ({ id: `d${i}`, name, data: grid(i) })),
    activeId: "d0", analysisResults: [], staleDatasets: [], staleFits: [], recalcMode: "manual", status: "",
  });
});

async function open() {
  render(<AnalysisExtrasHost />);
  const cmd = buildAnalysisCommands(useApp.getState).find((c) => c.id === "map-stack-fit")!;
  act(() => cmd.run());
  await screen.findByLabelText("Maps of the stack");
  await screen.findByRole("option", { name: "Decay: Exponential Decay" });
}

describe("Map stack fit: Curve Fit's saved equations", () => {
  it("offers a saved equation, fills the equation and the rows, and runs it unchanged", async () => {
    await open();
    expect(screen.getByRole("option", { name: OPTION })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Model"), { target: { value: "__saved__:my decay" } });
    expect((screen.getByLabelText("Equation") as HTMLInputElement).value).toBe("y = a*exp(-x/tau)+c");
    expect((screen.getByLabelText("Model") as HTMLSelectElement).value).toBe("__saved__:my decay");
    await screen.findByLabelText("tau start");
    // starts and bounds as saved; a blank saved start stays blank (automatic)
    await waitFor(() => expect((screen.getByLabelText("a start") as HTMLInputElement).value).toBe("5"));
    expect((screen.getByLabelText("tau start") as HTMLInputElement).value).toBe("");
    expect((screen.getByLabelText("c start") as HTMLInputElement).value).toBe("0.25");
    expect((screen.getByLabelText("tau lower") as HTMLInputElement).value).toBe("0.001");
    expect((screen.getByLabelText("c upper") as HTMLInputElement).value).toBe("1");
    fireEvent.click(screen.getByRole("button", { name: /Fit every pixel/ }));
    await waitFor(() => expect(useApp.getState().analysisResults.length).toBe(1));
    const req = submitMock.mock.calls[0]![0] as { model: string; equation: string; p0: (number | null)[]; lower: (number | null)[]; upper: (number | null)[]; fixed: boolean[] };
    expect(req.model).toBe("");
    expect(req.equation).toBe("y = a*exp(-x/tau)+c");
    expect(req.p0).toEqual([5, null, 0.25]);
    expect(req.lower).toEqual([0, 0.001, null]);
    expect(req.upper).toEqual([null, null, 1]);
    expect(req.fixed).toEqual([false, false, false]);
  });

  it("is read-only: Curve Fit's saved list is untouched, and editing the text detaches the pick", async () => {
    await open();
    const before = JSON.stringify(loadCustomModels());
    fireEvent.change(screen.getByLabelText("Model"), { target: { value: "__saved__:my decay" } });
    await screen.findByLabelText("tau start");
    fireEvent.change(screen.getByLabelText("Equation"), { target: { value: "m*x+b" } });
    await screen.findByLabelText("m start");
    expect((screen.getByLabelText("Model") as HTMLSelectElement).value).toBe("__equation__");
    expect((screen.getByLabelText("m start") as HTMLInputElement).value).toBe("");
    expect(JSON.stringify(loadCustomModels())).toBe(before);
  });

  it("follows the library: a deleted equation is no longer offered", async () => {
    await open();
    expect(screen.getByRole("option", { name: OPTION })).toBeInTheDocument();
    act(() => { deleteCustomModel("my decay"); });
    await waitFor(() => expect(screen.queryByRole("option", { name: OPTION })).toBeNull());
  });
});
