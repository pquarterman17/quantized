// The Transition tab: from the plotted M(T) to a result, marks on the plot and a table in the Library;
// and its batch. The maths is the backend's (tests/test_transition_temperature.py); this is the wiring.

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { magneticTransitionTemperature, type TransitionResponse } from "../../../lib/api/magneticTransition";
import type { AnalysisResult } from "../../../lib/analysisResult";
import type { DataStruct, Dataset } from "../../../lib/types";
import { useAnalysisSelection } from "../../../store/analysisSelection";
import { usePendingOps } from "../../../store/pendingOps";
import { useApp } from "../../../store/useApp";
import TransitionPane from "./TransitionPane";

const { register } = vi.hoisted(() => ({ register: vi.fn() }));
vi.mock("../../../store/analysisResultActions", () => ({ registerAnalysisResult: register }));
vi.mock("../../../lib/reportFigurePreview", () => ({ attachSpecPreview: async () => true }));
vi.mock("../../../lib/api/magneticTransition", () => ({ magneticTransitionTemperature: vi.fn() }));

const mt = (n = 40, meta: Record<string, unknown> = {}): DataStruct => ({
  time: Array.from({ length: n }, (_, i) => 5 + i * 5),
  values: Array.from({ length: n }, (_, i) => [1 / (1 + Math.exp((5 + i * 5 - 120) / 8))]),
  labels: ["Moment"], units: ["emu"], metadata: { x_column_name: "Temperature", x_column_unit: "K", ...meta },
});
const sheet = (id: string, data: DataStruct): Dataset => ({ id, name: `${id}.dat`, data });

const result = (ok = true): TransitionResponse => ({
  branches: [{
    label: "warming", direction: "warming", n_points: 40, n_rows: 40, t_min: 5, t_max: 200, window_k: 12, window_auto: true, spacing_k: 5,
    noise: 0.01, noise_relative: 0.01, suggested_method: "steepest", suggestion_reason: "M falls through one steep step.",
    results: [ok
      ? { method: "steepest", label: "Steepest slope (extreme of dM/dT)", ok: true, chosen_automatically: true, t: 119.8, err: 2.1, code: "ok", reason: "", notes: [] }
      : { method: "steepest", label: "Steepest slope (extreme of dM/dT)", ok: false, t: null, err: null, code: "none", reason: "No steepest change stands out of the noise.", notes: [] }],
    curve: { t: [5, 10], m: [1, 0.9], dmdt: [-0.02, -0.02] },
  }],
  hysteresis: [], notes: ["The error combines the noise."], suggested_method: "steepest", suggestion_reason: "",
} as unknown as TransitionResponse);

function setup(datasets: Dataset[]) {
  useApp.setState({
    datasets, activeId: datasets[0]!.id, selectedIds: datasets.map((d) => d.id), xKey: null, yKeys: null, seriesOrder: null,
    errKeys: {}, selection: null, analysisResults: [], history: [], future: [], status: "", refLines: [], regionShades: [],
    resolveDataset: async (id: string) => useApp.getState().datasets.find((d) => d.id === id),
  });
}
beforeEach(() => {
  vi.clearAllMocks();
  useAnalysisSelection.setState({ toolId: null, selection: null });
  usePendingOps.setState({ ops: [] });
  vi.mocked(magneticTransitionTemperature).mockResolvedValue(result());
});

describe("Transition tab", () => {
  it("runs on the plotted M(T), shows value and error, marks the graph and creates the table", async () => {
    setup([sheet("a", mt())]);
    render(<TransitionPane />);
    fireEvent.click(screen.getByRole("button", { name: /Find the transition/ }));
    await screen.findByText(/Tc = 119\.8 ± 2\.1 K/);
    const call = vi.mocked(magneticTransitionTemperature).mock.calls[0]![0];
    expect(call.methods).toEqual(["auto"]);
    expect(call.temperature).toHaveLength(40);
    fireEvent.click(screen.getByRole("button", { name: "Mark on the graph" }));
    const s = useApp.getState();
    expect(s.refLines).toHaveLength(1);
    expect(s.refLines[0]).toMatchObject({ axis: "x", value: 119.8, groupId: "transition:a" });
    expect(s.refLines[0]!.label).toMatch(/Tc = 119\.8 ± 2\.1 K \(steepest slope\)/);
    expect(s.regionShades).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Mark on the graph" })); // again: replaced, not stacked
    expect(useApp.getState().refLines).toHaveLength(1);
    expect(useApp.getState().regionShades).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: /Create table worksheet/ }));
    await waitFor(() => expect(useApp.getState().datasets.some((d) => d.name.includes("transition table"))).toBe(true));
    const table = useApp.getState().datasets.find((d) => d.name.includes("transition table"))!;
    expect(table.data.values[0]![0]).toBeCloseTo(119.8);
    expect(useApp.getState().datasets.find((d) => d.id === "a")!.data.values).toHaveLength(40); // the raw data are untouched
  });

  it("gives no number and marks nothing when the backend refuses", async () => {
    vi.mocked(magneticTransitionTemperature).mockResolvedValue(result(false));
    setup([sheet("a", mt())]);
    render(<TransitionPane />);
    fireEvent.click(screen.getByRole("button", { name: /Find the transition/ }));
    await screen.findByText(/No steepest change stands out of the noise/);
    fireEvent.click(screen.getByRole("button", { name: "Mark on the graph" }));
    expect(useApp.getState().refLines).toHaveLength(0);
    expect(screen.getByText(/every method refused/)).toBeTruthy();
  });

  it("is blocked when the x axis is not a temperature in K", () => {
    setup([sheet("a", mt(40, { x_column_unit: "degC" }))]);
    render(<TransitionPane />);
    expect(screen.getByRole("button", { name: /Find the transition/ })).toBeDisabled();
    expect(screen.getAllByText(/kelvin/).length).toBeGreaterThan(0);
  });

  it("asks for every method side by side when told to, and passes a hand-set window", async () => {
    setup([sheet("a", mt())]);
    render(<TransitionPane />);
    fireEvent.click(screen.getByLabelText(/every method side by side/));
    fireEvent.click(screen.getByLabelText(/Choose the smoothing window/));
    fireEvent.change(screen.getByLabelText("Smoothing window ±"), { target: { value: "9" } });
    fireEvent.click(screen.getByRole("button", { name: /Find the transition/ }));
    await screen.findByText(/Tc = 119\.8/);
    expect(vi.mocked(magneticTransitionTemperature).mock.calls[0]![0]).toMatchObject({
      methods: ["steepest", "chi_peak", "fisher", "two_tangent", "sc_step"], window: 9,
    });
  });

  it("batches over worksheets: one row each, a worksheet with no number says why", async () => {
    vi.mocked(magneticTransitionTemperature).mockResolvedValueOnce(result()).mockResolvedValueOnce(result(false)).mockResolvedValue(result());
    setup([sheet("a", mt()), sheet("b", mt())]);
    render(<TransitionPane />);
    fireEvent.click(screen.getByRole("button", { name: /Batch over selected worksheets/ }));
    fireEvent.click(screen.getByRole("button", { name: /Run Transition batch/ }));
    await waitFor(() => expect(useApp.getState().status).toMatch(/batch finished/));
    const rows = (register.mock.calls[0]![0] as AnalysisResult).tables![0]!.rows as unknown[][];
    expect(rows).toHaveLength(2);
    const flat = JSON.stringify(rows);
    expect(flat).toContain("119.8");
    expect(flat).toContain("No steepest change stands out");
  });
});

describe("Transition tab: Add to report", () => {
  it("is not offered before a run, and a click adds one report with the value, its error, the settings and the marked figure", async () => {
    setup([sheet("a", mt())]);
    useApp.setState({ reports: [] });
    render(<TransitionPane />);
    expect(screen.queryByRole("button", { name: "Add to report" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Find the transition/ }));
    await screen.findByText(/Tc = 119\.8 ± 2\.1 K/);
    fireEvent.click(screen.getByRole("button", { name: "Add to report" }));
    await waitFor(() => expect(useApp.getState().reports).toHaveLength(1));
    const sheetOut = useApp.getState().reports[0]!.report;
    const params = sheetOut.sections[0]!.blocks.find((b) => b.type === "params");
    expect(params && params.type === "params" && params.params[0]).toEqual({ name: "Warming: Tc (Steepest slope (extreme of dM/dT))", value: 119.8, error: 2.1, unit: "K" });
    const text = JSON.stringify(sheetOut);
    expect(text).toContain("The error combines the noise.");
    expect(text).toContain("Smoothing window chosen from the noise and the point spacing.");
    const fig = sheetOut.sections.find((x) => x.title === "Figure")!.blocks[0]!;
    expect(fig.type === "figure" && JSON.stringify(fig.spec)).toContain("Tc = 119.8 ± 2.1 K (steepest slope)");
    // a changed setting makes the result stale: nothing left to send
    fireEvent.click(screen.getByRole("checkbox", { name: /Report every method side by side/ }));
    expect(screen.queryByRole("button", { name: "Add to report" })).not.toBeInTheDocument();
  });
});

