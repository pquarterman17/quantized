// Phase I / II in the Statistical tests panel (gap audit 3.2): choose baseline subgroups, run, freeze the limits,
// then apply the frozen set; the saved result keeps the set in its settings.

import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { resetBookTransportForTests } from "../../../lib/bookData";
import type { Dataset } from "../../../lib/types";
import { useStatsTestsStore } from "../../../store/statsTests";
import { useApp } from "../../../store/useApp";
import StatsTestsPanel from "./StatsTestsPanel";

const { runMock } = vi.hoisted(() => ({ runMock: vi.fn() }));
vi.mock("../../../lib/api/statsTests", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api/statsTests")>()),
  runStatsTest: runMock,
}));

const ds: Dataset = {
  id: "d1", name: "line",
  data: { time: Array.from({ length: 10 }, (_, i) => i + 1), values: [[10], [11], [12], [10], [11], [12], [10], [13], [11], [12]], labels: ["thickness"], units: [""], metadata: {} },
};
const LIMIT_SET = {
  version: 1, revision: 1, chart: "xbar-r", center: 11, sigma_hat: 1, dispersion_mean: 2.3, estimator: "e", limits: "l", constants: "c",
  baseline: { start: 0, stop: 1, n_subgroups: 1, subgroup_sizes: [5] }, source: {},
};
const panel = (name: string) => ({ name, values: [11, 11.2], center: 11, ucl: [12.3, 12.3], lcl: [9.7, 9.7], beyond_limits: [], flagged: [], violations: [] });

function pick(label: string, value: string): void {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

beforeEach(() => {
  resetBookTransportForTests();
  vi.clearAllMocks();
  useApp.setState({ datasets: [ds], activeId: "d1", status: "", reports: [], openReportId: null, analysisResults: [], openAnalysisResultId: null, history: [], future: [] });
  useStatsTestsStore.setState({ open: true, request: null });
});

describe("SPC baseline workflow", () => {
  it("computes on the baseline, freezes with its source, then applies the frozen set", async () => {
    runMock.mockResolvedValue({
      id: "control-chart",
      data: { chart: "xbar-r", n_subgroups: 2, subgroup_size: 5, panels: [panel("X-bar"), panel("R")], sigma_within: 1, grand_mean: 11, dispersion_mean: 2.3,
        constants: null, out_of_control: 0, limits_mode: "baseline", phases: ["I", "II"], limit_set: LIMIT_SET },
    });
    render(<StatsTestsPanel />);
    pick("Test", "control-chart");
    pick("Chart", "xbar-r");
    pick("Baseline", "rows");
    fireEvent.click(screen.getByRole("button", { name: "Run test" }));
    expect(await screen.findByTestId("spc-phase-legend")).toHaveTextContent("Phase II (baseline limits applied)");
    expect(runMock.mock.calls[0][0].body).toMatchObject({ chart: "xbar-r", baseline: [0, 20], limit_revision: 1 });

    fireEvent.click(screen.getByRole("button", { name: "Freeze limits" }));
    expect(screen.getByRole("note")).toHaveTextContent(/Frozen limit set r1.*from line \(subgroups 1-1\)/);
    expect((screen.getByLabelText("Baseline") as HTMLSelectElement).value).toBe("frozen");

    runMock.mockResolvedValue({
      id: "control-chart",
      data: { chart: "xbar-r", n_subgroups: 2, subgroup_size: 5, panels: [panel("X-bar"), panel("R")], sigma_within: 1, grand_mean: 11, dispersion_mean: 2.3,
        constants: null, out_of_control: 0, limits_mode: "frozen", phases: ["II", "II"], limit_set: LIMIT_SET },
    });
    fireEvent.click(screen.getByRole("button", { name: "Run test" }));
    expect(await screen.findByText(/Phase II \(frozen limits applied\)/)).toBeInTheDocument();
    const body = runMock.mock.calls[1][0].body;
    expect(body.frozen_limits).toMatchObject({ center: 11, sigma_hat: 1, source: { dataset_id: "d1", row_scope: "subgroups 1-1" } });
    expect(body.baseline).toBeUndefined();
    const saved = useApp.getState().analysisResults.at(-1)!.parameters as { params: { spc: { baseline: { mode: string; frozen: { sigma_hat: number } } } } };
    expect(saved.params.spc.baseline.mode).toBe("frozen");
    expect(saved.params.spc.baseline.frozen.sigma_hat).toBe(1);
  });
});
