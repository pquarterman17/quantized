// Frozen limits in the panel (plan SC3): the two measurements side by side, a confirmation, a conversion, a saved rerun.

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { resetBookTransportForTests } from "../../../lib/bookData";
import { statisticalTestRecipe } from "../../../lib/statisticalTestAnalysisResult";
import type { Dataset } from "../../../lib/types";
import { useStatsTestsStore } from "../../../store/statsTests";
import { useApp } from "../../../store/useApp";
import StatsTestsPanel from "./StatsTestsPanel";

const { runMock, convertMock } = vi.hoisted(() => ({ runMock: vi.fn(), convertMock: vi.fn() }));
vi.mock("../../../lib/api/statsTests", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api/statsTests")>()),
  runStatsTest: runMock,
}));
vi.mock("../../../lib/api/reference", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api/reference")>()),
  convertUnits: convertMock,
}));

const run = (id: string, name: string, label: string, unit: string, k = 1): Dataset => ({
  id, name, data: { time: Array.from({ length: 10 }, (_, i) => i + 1), values: [10, 11, 12, 10, 11, 12, 10, 13, 11, 12].map((v) => [v * k]), labels: [label], units: [unit], metadata: {} },
});
const LIMIT_SET = {
  version: 1, revision: 1, chart: "xbar-r", center: 11, sigma_hat: 1, dispersion_mean: 2.3, estimator: "e", limits: "l", constants: "c",
  baseline: { start: 0, stop: 2, n_subgroups: 2, subgroup_sizes: [5, 5] }, source: {},
};
const panel = (name: string) => ({ name, values: [11, 11.2], center: 11, ucl: [12.3, 12.3], lcl: [9.7, 9.7], beyond_limits: [], flagged: [], violations: [] });
const pick = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const go = () => fireEvent.click(screen.getByRole("button", { name: "Run test" }));

/** The backend's answer: a baseline run computes the set, a frozen run gives back the set it was sent. */
beforeEach(() => {
  resetBookTransportForTests();
  vi.clearAllMocks();
  runMock.mockImplementation(({ body }: { body: { frozen_limits?: object } }) => Promise.resolve({
    id: "control-chart",
    data: { chart: "xbar-r", n_subgroups: 2, subgroup_size: 5, panels: [panel("X-bar"), panel("R")], sigma_within: 1, grand_mean: 11, dispersion_mean: 2.3, constants: null, out_of_control: 0,
      limits_mode: body.frozen_limits ? "frozen" : "baseline", phases: body.frozen_limits ? ["II", "II"] : ["I", "I"], limit_set: body.frozen_limits ?? LIMIT_SET },
  }));
  useApp.setState({
    datasets: [run("d1", "Run A", "thickness", "nm"), run("d2", "Run B", "thickness", "µm", 1e-3), run("d3", "Run C", "roughness", "nm")],
    activeId: "d1", status: "", reports: [], openReportId: null, analysisResults: [], openAnalysisResultId: null, history: [], future: [],
  });
  useStatsTestsStore.setState({ open: true, request: null });
});

async function freezeOnA(): Promise<void> {
  render(<StatsTestsPanel />);
  pick("Test", "control-chart");
  pick("Chart", "xbar-r");
  pick("Baseline", "rows");
  pick("Baseline to subgroup", "2");
  fireEvent.blur(screen.getByLabelText("Baseline to subgroup"));
  go();
  await screen.findByTestId("spc-phase-legend");
  fireEvent.click(screen.getByRole("button", { name: "Freeze limits" }));
}
const sides = () => screen.getByRole("table", { name: "Frozen limits and current measurement" });
const openSheet = (id: string) => { useApp.setState({ activeId: id }); };

describe("frozen limits and the current measurement", () => {
  it("shows both sides and applies the limits to the same measurement", async () => {
    await freezeOnA();
    expect(sides()).toHaveTextContent("Measurementthicknessthickness");
    expect(sides()).toHaveTextContent("Subgroupsfixed size 5, by worksheet rowsfixed size 5, by worksheet rows");
    go();
    expect(await screen.findByTestId("spc-limits-caption")).toHaveTextContent("Frozen limits r1: thickness (nm), from Run A");
  });

  it("another measurement is refused until it is confirmed; the saved analysis keeps the confirmation", async () => {
    await freezeOnA();
    openSheet("d3");
    await waitFor(() => expect(sides()).toHaveTextContent("Measurementthicknessroughness"));
    const before = runMock.mock.calls.length;
    go();
    await waitFor(() => expect(screen.getAllByText(/this run measures roughness \(nm\)/)).toHaveLength(2)); // the panel's line and the refused run
    expect(runMock.mock.calls.length).toBe(before);
    fireEvent.click(screen.getByRole("button", { name: "Confirm same measurement" }));
    go();
    expect(await screen.findByTestId("spc-limits-caption")).toHaveTextContent("applied to roughness (nm) as confirmed");
    const saved = statisticalTestRecipe(useApp.getState().analysisResults.at(-1)!)!;
    expect(saved.params.spc.baseline.applied).toEqual({ name: "roughness", unit: "nm" });
    expect(saved.params.spc.baseline.frozen?.measured).toEqual({ name: "thickness", unit: "nm" });
  });

  it("µm asks for a conversion, which goes through the backend and keeps the frozen numbers", async () => {
    convertMock.mockResolvedValue({ result: [0, 1e-3, 0.011] });
    await freezeOnA();
    openSheet("d2");
    fireEvent.click(await screen.findByRole("button", { name: "Convert limits to µm" }));
    expect(await screen.findByText(/Converted to this unit/)).toBeInTheDocument();
    expect(convertMock.mock.calls[0]).toEqual([[0, 1, 11], "nm", "um"]);
    go();
    expect(await screen.findByTestId("spc-limits-caption")).toHaveTextContent("converted to µm");
    expect(runMock.mock.calls.at(-1)![0].body.frozen_limits).toMatchObject({ center: 0.011, sigma_hat: 1e-3, applied_to: { frozen_center: 11 } });
    expect(statisticalTestRecipe(useApp.getState().analysisResults.at(-1)!)!.params.spc.baseline.frozen?.center).toBe(11);
  });

  it("a failed conversion says so and applies nothing", async () => {
    convertMock.mockRejectedValue(new Error("no backend"));
    await freezeOnA();
    openSheet("d2");
    fireEvent.click(await screen.findByRole("button", { name: "Convert limits to µm" }));
    expect(await screen.findByText("no backend")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Convert limits to µm" })).toBeEnabled();
    openSheet("d1"); // back where the limits apply: the failure is not about this sheet
    expect(await screen.findByText("Same measurement and unit.")).toBeInTheDocument();
    expect(screen.queryByText("no backend")).toBeNull();
  });

  it("a mistaken confirmation can be withdrawn without losing the limits", async () => {
    await freezeOnA();
    openSheet("d3");
    fireEvent.click(await screen.findByRole("button", { name: "Confirm same measurement" }));
    fireEvent.click(await screen.findByRole("button", { name: "Withdraw confirmation" }));
    expect(await screen.findByRole("button", { name: "Confirm same measurement" })).toBeInTheDocument();
    expect(sides()).toHaveTextContent("Measurementthicknessroughness");
  });

  it("names a CSV text column that forms the subgroups", async () => {
    const csv = run("d4", "Run D", "thickness", "nm");
    csv.data.metadata = { text_columns: { batch: ["a", "a", "a", "a", "a", "b", "b", "b", "b", "b"] } };
    useApp.setState({ datasets: [csv], activeId: "d4" });
    render(<StatsTestsPanel />);
    pick("Test", "control-chart");
    pick("Chart", "xbar-r");
    pick("Subgroups from", "column");
    pick("Subgroup column", "1");
    pick("Baseline", "rows");
    pick("Baseline to subgroup", "2");
    fireEvent.blur(screen.getByLabelText("Baseline to subgroup"));
    go();
    await screen.findByTestId("spc-phase-legend");
    fireEvent.click(screen.getByRole("button", { name: "Freeze limits" }));
    expect(sides()).toHaveTextContent("Subgroupsby column batchby column batch");
  });
});
