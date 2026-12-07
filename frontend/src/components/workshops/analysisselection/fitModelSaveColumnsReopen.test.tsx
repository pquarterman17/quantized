// Fit model's Save columns options (residuals, mean and individual intervals) come back when the saved output reopens its tool.
// Through the real panel: check the options and Save as worksheet, close the tool, reopen from the output through the store's
// Open in tool, and read the real checkboxes in the Save columns section. Fail closed: a record without the options keeps the
// defaults, and a later close resets them.

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { statsFitModel, type FitModelResponse } from "../../../lib/api/statsModel";
import { saveColumnsOfSettings } from "../../../lib/outputReopenRecipes";
import { useAnalysisSelection } from "../../../store/analysisSelection";
import { useFitModelStore } from "../../../store/fitModel";
import { useToolReopen } from "../../../store/toolReopen";
import { openCommittedResultInTool } from "../../../store/toolReopenOpen";
import { useApp } from "../../../store/useApp";
import fm from "../../../../../tests/fixtures/wire/range_fit_model_x.json";
import FitModelPanel from "../fitmodel/FitModelPanel";

vi.mock("../../../lib/api/statsModel", async (importOriginal) => ({ ...(await importOriginal<typeof import("../../../lib/api/statsModel")>()), statsFitModel: vi.fn() }));
vi.mock("../SmallUPlot", () => ({ default: ({ label }: { label: string }) => <div data-testid="plot">{label}</div> }));
class MockResizeObserver {
  observe(): void {}
  disconnect(): void {}
}

const SHEET = {
  id: "d1", name: "fm-x.csv", excludedRows: fm.excludedRows,
  data: {
    time: fm.t, values: fm.t.map((_t, i) => [fm.y[i]!, fm.a[i]!, fm.b[i]!]),
    labels: ["y", "a", "b"], units: ["", "", ""], metadata: { x_column_name: "t" },
  },
};
function fit(rows: number): FitModelResponse {
  return {
    response: "y", n: rows, n_dropped_missing: 0, summary: { r2: 0.9, adj_r2: 0.88, rmse: 0.3, mean_response: 5, n: rows },
    anova: [
      { source: "Model", df: 2, ss: 9, ms: 4.5, f: 30, p: 0.001 }, { source: "Error", df: rows - 3, ss: 1, ms: 0.1, f: null, p: null },
      { source: "C. Total", df: rows - 1, ss: 10, ms: null, f: null, p: null },
    ],
    parameter_estimates: [{ term: "Intercept", estimate: 1, se: 0.1, t: 10, p: 0.001, lower: 0.5, upper: 1.5 }],
    effect_tests: [], ls_means: [],
    predicted: Array.from({ length: rows }, () => 5), residual: Array.from({ length: rows }, () => 0.01),
    se_fit: Array.from({ length: rows }, () => 0.1), t_crit: 2.1, leverage_plots: [], alpha: 0.05, center_polynomials: false,
    model: { response: "y", factors: [], terms: [["a"], ["b"]], center_polynomials: false, parameters: [], coefficients: [], covariance: [], df_error: rows - 3, rmse: 0.3 },
  };
}
const CHECKS = ["Residuals", "Mean confidence interval (of the fitted mean)", "Individual confidence interval (prediction interval)"];
const box = (name: string) => screen.getByRole("checkbox", { name }) as HTMLInputElement;
const expandSave = () => {
  const region = screen.getByRole("region", { name: "Save columns" });
  const toggle = within(region).queryByRole("button", { expanded: false });
  if (toggle) fireEvent.click(toggle);
};

describe("Fit model: Save columns options restored on reopen", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("ResizeObserver", MockResizeObserver);
    vi.mocked(statsFitModel).mockImplementation(async (body) => fit(body.response.length));
    useAnalysisSelection.setState({ toolId: null, selection: null, parked: {}, offeredRanges: {} });
    useToolReopen.setState({ sessions: {} });
    useFitModelStore.setState({ open: true, request: null, pendingRangeColumn: null, saveColumns: null });
    useApp.setState({
      datasets: [SHEET], activeId: "d1", selection: null, status: "", reports: [], analysisResults: [], history: [], future: [], staleDatasets: [], staleFits: [],
      xKey: null, exchangeXY: false, recalcMode: "manual", openAnalysisResultId: null,
    });
  });
  async function saveWith(picks: string[]) {
    const view = render(<FitModelPanel />);
    fireEvent.change(screen.getByLabelText("Response (Y)"), { target: { value: "0" } });
    for (const name of ["a", "b"]) fireEvent.click(within(screen.getByRole("group", { name: "Model columns" })).getByLabelText(name));
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    await screen.findByText("Fit Model: standard least squares");
    expandSave();
    for (const name of picks) fireEvent.click(box(name));
    fireEvent.click(screen.getByRole("button", { name: "Save as worksheet" }));
    await waitFor(() => expect(useApp.getState().analysisResults).toHaveLength(1));
    view.unmount();
    return useApp.getState().analysisResults[0]!;
  }
  const reopen = async (id: string) => {
    useFitModelStore.setState({ open: false, request: null, pendingRangeColumn: null, saveColumns: null });
    expect(openCommittedResultInTool(id)).toBe(true);
    render(<FitModelPanel />);
    await screen.findByText("Fit Model: standard least squares");
    expandSave();
  };

  it("residuals and the mean interval come back checked, the individual interval unchecked, as saved", async () => {
    const result = await saveWith([CHECKS[0]!, CHECKS[1]!]);
    expect(saveColumnsOfSettings(result.parameters?.["settings"] as never)).toEqual({ residual: true, meanInterval: true, individualInterval: false });
    await reopen(result.id);
    expect(box(CHECKS[0]!).checked).toBe(true);
    expect(box(CHECKS[1]!).checked).toBe(true);
    expect(box(CHECKS[2]!).checked).toBe(false);
  });

  it("an output saved with the defaults reopens with the defaults, and the options can still be changed", async () => {
    const result = await saveWith([]);
    await reopen(result.id);
    for (const name of CHECKS) expect(box(name).checked).toBe(false);
    fireEvent.click(box(CHECKS[2]!));
    expect(box(CHECKS[2]!).checked).toBe(true);
  });

  it("closing the tool resets the options; a record without them keeps the defaults", () => {
    useFitModelStore.getState().setSaveColumns({ residual: true, meanInterval: false, individualInterval: false });
    useFitModelStore.getState().setOpen(false);
    expect(useFitModelStore.getState().saveColumns).toBeNull();
    expect(saveColumnsOfSettings({ residual: true })).toBeNull();
    expect(saveColumnsOfSettings(null)).toBeNull();
  });
});
