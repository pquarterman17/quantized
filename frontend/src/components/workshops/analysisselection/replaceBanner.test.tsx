// The Replace / Add-as-new banner on Time series and Fit model (#1397's follow-up).
//
// "Open in tool" on a Time series or Fit model output starts the shared editing session, the panel shows the shared banner,
// and Replace commits INTO the old output (recording the X window), Add as a new output adds a second one and leaves the
// first untouched, and closing the tool without committing changes nothing. Driven through the real openers, real panels and
// real buttons. The numbers are the statsmodels values recorded in tests/fixtures/wire/range_stats2.json (xAcf) and
// range_fit_model_x.json (aColumns), which tests/test_range_stats2_scipy.py and tests/test_range_fit_model_x.py check against
// the real routes on exactly the window's rows; a request on any other rows gets a placeholder.

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AnalysisResult } from "../../../lib/analysisResult";
import { statsFitModel, type FitModelResponse } from "../../../lib/api/statsModel";
import { recordedRowsCurrent } from "../../../lib/recordedRangeNav";
import { planRecordedXRows } from "../../../lib/recordedXRangeReplay";
import { readRecordedXRange, X_RANGE_PARAM } from "../../../lib/savedXRange";
import type { Dataset } from "../../../lib/types";
import { useAnalysisExtras } from "../../../store/analysisExtras";
import { useAnalysisSelection } from "../../../store/analysisSelection";
import { useFitModelStore } from "../../../store/fitModel";
import { useToolReopen } from "../../../store/toolReopen";
import { openCommittedResultInTool } from "../../../store/toolReopenOpen";
import { useApp } from "../../../store/useApp";
import ts from "../../../../../tests/fixtures/wire/range_stats2.json";
import fm from "../../../../../tests/fixtures/wire/range_fit_model_x.json";
import RecordedXRangeLine from "../analysisresults/RecordedXRangeLine";
import FitModelPanel from "../fitmodel/FitModelPanel";
import TimeSeriesPanel from "../timeseries/TimeSeriesPanel";

const api = vi.hoisted(() => ({ tsCorrelogram: vi.fn() }));
vi.mock("../../../lib/api/timeseries", async (importOriginal) => ({ ...(await importOriginal<typeof import("../../../lib/api/timeseries")>()), ...api }));
vi.mock("../../../lib/api/statsModel", async (importOriginal) => ({ ...(await importOriginal<typeof import("../../../lib/api/statsModel")>()), statsFitModel: vi.fn() }));
vi.mock("../SmallUPlot", () => ({ default: ({ label }: { label: string }) => <div data-testid="plot">{label}</div> }));
class MockResizeObserver {
  observe(): void {}
  disconnect(): void {}
}

const same = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((v, i) => v === b[i]);
const at = (column: readonly number[], rows: readonly number[]) => rows.map((row) => column[row]!);
const GROUP = ts.grp.map((level) => (level === "B" ? 1 : 0));
const TS_SHEET: Dataset = {
  id: "d1", name: "range2.csv", excludedRows: ts.excludedRows,
  data: {
    time: ts.t, values: ts.t.map((_t, i) => [ts.val[i]!, ts.w[i]!, GROUP[i]!]),
    labels: ["val", "w", "g"], units: ["", "", ""], metadata: { x_column_name: "t", text_columns: { grp: ts.grp, sub: ts.sub } },
  },
};
const FM_SHEET: Dataset = {
  id: "d1", name: "fm-x.csv", excludedRows: fm.excludedRows,
  data: {
    time: fm.t, values: fm.t.map((_t, i) => [fm.y[i]!, fm.a[i]!, fm.b[i]!]),
    labels: ["y", "a", "b"], units: ["", "", ""], metadata: { x_column_name: "t" },
  },
};
const X_ROWS = ts.xSubsetRows;
const A_ROWS = fm.aColumns.rows;
const WHOLE_ACF = [1, 0.5, 0.25, 0.1, 0, 0];

const fresh = (sheet: Dataset) => {
  vi.clearAllMocks();
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  useAnalysisSelection.setState({ toolId: null, selection: null, parked: {}, offeredRanges: {} });
  useToolReopen.setState({ sessions: {} });
  useFitModelStore.setState({ open: false, request: null, pendingRangeColumn: null });
  useApp.setState({
    datasets: [sheet], activeId: "d1", selection: null, status: "", reports: [], analysisResults: [], history: [], future: [], staleDatasets: [], staleFits: [],
    xKey: null, exchangeXY: false, recalcMode: "manual", openAnalysisResultId: null,
  });
};
const outputOf = (result: AnalysisResult): Dataset => useApp.getState().datasets.find((d) => d.id === result.outputs[0]!.datasetId)!;
const col = (d: Dataset, label: string): number[] => d.data.values.map((row) => row[d.data.labels.indexOf(label)]!);
const only = (): AnalysisResult => {
  expect(useApp.getState().analysisResults).toHaveLength(1);
  return useApp.getState().analysisResults[0]!;
};
const editSource = (row: number) => useApp.setState((s) => ({
  datasets: s.datasets.map((d) => (d.id === "d1" ? { ...d, data: { ...d.data, values: d.data.values.map((r, i) => (i === row ? [r[0]! + 1, ...r.slice(1)] : r)) } } : d)),
}));
const plan = (result: AnalysisResult, sheets = useApp.getState().datasets) => planRecordedXRows(result, sheets, recordedRowsCurrent(result, sheets));
const correlogram = (n: number, acf: number[]) => ({
  dt: 0.5, irregular: true, n, alpha: 0.05, lags: [0, 1, 2, 3, 4, 5], acf, pacf: [1, 0, 0, 0, 0, 0], white_noise_band: 0.3,
  acf_bartlett_band: [null, 0.3, 0.3, 0.3, 0.3, 0.3], pacf_band: 0.3, ljung_box: [{ lag: 5, q: 12.5, df: 5, p: 0.03 }],
});


const snapshot = (result: AnalysisResult) => JSON.stringify([result, outputOf(result).data]);
const radio = (name: RegExp) => screen.getByRole("radio", { name });

describe("Time series: Open in tool offers Replace and Add as new", () => {
  beforeEach(() => {
    fresh(TS_SHEET);
    api.tsCorrelogram.mockImplementation(async (body: { y: number[] }) => correlogram(body.y.length, same(body.y, at(ts.val, X_ROWS)) ? ts.xAcf : WHOLE_ACF));
  });
  const setWindow = async (lo: string, hi: string) => {
    const header = await screen.findByTestId("time-series-range");
    if (header.getAttribute("aria-expanded") !== "true") fireEvent.click(header);
    fireEvent.change(screen.getByLabelText("X from"), { target: { value: lo } });
    fireEvent.change(screen.getByLabelText("X to"), { target: { value: hi } });
  };
  const run = async () => {
    await waitFor(() => expect(screen.getByRole("button", { name: "Run" })).toBeEnabled());
    const before = api.tsCorrelogram.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: "Run" }));
    await waitFor(() => expect(api.tsCorrelogram.mock.calls.length).toBeGreaterThan(before));
    await screen.findByText("lag 5");
  };
  const commit = async (name: string | RegExp) => {
    const button = await screen.findByRole("button", { name });
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
  };
  /** A whole-data output, then the tool reopened from it through the real opener. */
  async function reopenedWholeData() {
    const first = render(<TimeSeriesPanel />);
    await run();
    await commit("Add as worksheet");
    await waitFor(() => expect(useApp.getState().analysisResults).toHaveLength(1));
    first.unmount();
    useToolReopen.setState({ sessions: {} });
    useAnalysisSelection.setState({ toolId: null, selection: null, parked: {}, offeredRanges: {} });
    const added = only();
    expect(openCommittedResultInTool(added.id)).toBe(true);
    expect(useToolReopen.getState().sessions["time-series"]?.mode).toBe("replace");
    const view = render(<TimeSeriesPanel />);
    return { added, view };
  }

  it("reopen, change the window, Replace: the SAME worksheet holds statsmodels' ACF on the window's rows and its record holds the window", async () => {
    const { added } = await reopenedWholeData();
    expect(screen.getByRole("region", { name: "Editing a committed result" })).toBeTruthy();
    expect((radio(/^Replace/) as HTMLInputElement).checked).toBe(true);
    await setWindow(String(ts.xLo), String(ts.xHi));
    await run();
    await commit(/^Replace “/);
    await waitFor(() => expect(useApp.getState().status).toContain("replaced"));
    const replaced = only();
    expect(useApp.getState().analysisResults).toHaveLength(1);
    expect(replaced.id).toBe(added.id);
    expect(replaced.outputs[0]!.datasetId).toBe(added.outputs[0]!.datasetId);
    expect(readRecordedXRange(replaced.parameters?.[X_RANGE_PARAM])).toEqual({ lo: ts.xLo, hi: ts.xHi, xName: "t" });
    const got = col(outputOf(replaced), "ACF");
    expect(got).toHaveLength(ts.xAcf.length);
    got.forEach((v, i) => expect(v).toBeCloseTo(ts.xAcf[i]!, 12));
    expect(api.tsCorrelogram.mock.calls.at(-1)![0]).toMatchObject({ y: at(ts.val, X_ROWS), x: at(ts.t, X_ROWS) });
    expect(plan(replaced)).toMatchObject({ ok: true, rows: X_ROWS });
  });

  it("after the Replace, Go to source rows and Open in tool still work, and Open in tool starts a session again", async () => {
    const { view } = await reopenedWholeData();
    await setWindow(String(ts.xLo), String(ts.xHi));
    await run();
    await commit(/^Replace “/);
    await waitFor(() => expect(useApp.getState().status).toContain("replaced"));
    view.unmount();
    const replaced = only();
    const line = render(<RecordedXRangeLine result={replaced} />);
    fireEvent.click(screen.getByRole("button", { name: "Go to source rows" }));
    await waitFor(() => expect(useApp.getState().selection?.rows).toEqual(X_ROWS));
    line.unmount();
    useToolReopen.setState({ sessions: {} });
    expect(openCommittedResultInTool(replaced.id)).toBe(true);
    expect(useToolReopen.getState().sessions["time-series"]?.resultId).toBe(replaced.id);
    render(<TimeSeriesPanel />);
    const header = await screen.findByTestId("time-series-range");
    if (header.getAttribute("aria-expanded") !== "true") fireEvent.click(header);
    await waitFor(() => expect((screen.getByLabelText("X from") as HTMLInputElement).value).toBe(String(ts.xLo)));
    expect(radio(/^Replace/)).toBeTruthy();
  });

  it("Add as a new output adds a second output and leaves the first unchanged", async () => {
    const { added } = await reopenedWholeData();
    const before = snapshot(added);
    fireEvent.click(radio(/Add as a new output/));
    await setWindow(String(ts.xLo), String(ts.xHi));
    await run();
    await commit("Add as worksheet");
    await waitFor(() => expect(useApp.getState().analysisResults).toHaveLength(2));
    expect(snapshot(useApp.getState().analysisResults.find((r) => r.id === added.id)!)).toBe(before);
    const second = useApp.getState().analysisResults.find((r) => r.id !== added.id)!;
    expect(second.outputs[0]!.datasetId).not.toBe(added.outputs[0]!.datasetId);
    col(outputOf(second), "ACF").forEach((v, i) => expect(v).toBeCloseTo(ts.xAcf[i]!, 12));
  });

  it("Cancel (closing the tool without committing) changes nothing and ends the session", async () => {
    const { added, view } = await reopenedWholeData();
    const before = snapshot(added);
    await setWindow(String(ts.xLo), String(ts.xHi));
    await run();
    view.unmount();
    useAnalysisExtras.getState().hide("time-series");
    await waitFor(() => expect(useToolReopen.getState().sessions["time-series"]).toBeUndefined());
    expect(snapshot(only())).toBe(before);
    expect(useApp.getState().analysisResults).toHaveLength(1);
  });

  it("refuses to reopen once the rows of the recorded window changed (the replay rule), starting no session", async () => {
    const first = render(<TimeSeriesPanel />);
    await setWindow(String(ts.xLo), String(ts.xHi));
    await run();
    await commit("Add as worksheet");
    await waitFor(() => expect(useApp.getState().analysisResults).toHaveLength(1));
    first.unmount();
    useToolReopen.setState({ sessions: {} });
    editSource(X_ROWS[3]!);
    expect(openCommittedResultInTool(only().id)).toBe(false);
    expect(useToolReopen.getState().sessions["time-series"]).toBeUndefined();
    expect(useApp.getState().status).toContain("are not the ones this result read");
  });

  it("an output whose worksheet was edited cannot be replaced: Replace is disabled and Add as new is chosen", async () => {
    const { added } = await reopenedWholeData();
    useApp.setState((s) => ({
      datasets: s.datasets.map((d) => (d.id === added.outputs[0]!.datasetId ? { ...d, data: { ...d.data, values: d.data.values.map((r, i) => (i === 0 ? [r[0]! + 1, ...r.slice(1)] : r)) } } : d)),
    }));
    await waitFor(() => expect((radio(/^Replace/) as HTMLInputElement).disabled).toBe(true));
    expect((radio(/Add as a new output/) as HTMLInputElement).checked).toBe(true);
  });
});

function fitFor(rows: number): FitModelResponse {
  // The window's own fit is statsmodels' (fixture); any other row count gets a flat placeholder.
  const own = rows === A_ROWS.length;
  return {
    response: "y", n: rows, n_dropped_missing: 0, summary: { r2: 0.9, adj_r2: 0.88, rmse: 0.3, mean_response: 5, n: rows },
    anova: [
      { source: "Model", df: 2, ss: 9, ms: 4.5, f: 30, p: 0.001 }, { source: "Error", df: rows - 3, ss: 1, ms: 0.1, f: null, p: null },
      { source: "C. Total", df: rows - 1, ss: 10, ms: null, f: null, p: null },
    ],
    parameter_estimates: [{ term: "Intercept", estimate: 1, se: 0.1, t: 10, p: 0.001, lower: 0.5, upper: 1.5 }],
    effect_tests: [], ls_means: [],
    predicted: own ? fm.aColumns.predicted : Array.from({ length: rows }, () => 5), residual: own ? fm.aColumns.residual : Array.from({ length: rows }, () => 0.01),
    se_fit: Array.from({ length: rows }, () => 0.1), t_crit: 2.1, leverage_plots: [], alpha: 0.05, center_polynomials: false,
    model: { response: "y", factors: [], terms: [["a"], ["b"]], center_polynomials: false, parameters: [], coefficients: [], covariance: [], df_error: rows - 3, rmse: 0.3 },
  };
}


describe("Fit model: Open in tool offers Replace and Add as new", () => {
  beforeEach(() => {
    fresh(FM_SHEET);
    vi.mocked(statsFitModel).mockImplementation(async (body) => fitFor(body.response.length));
    useFitModelStore.setState({ open: true, request: null, pendingRangeColumn: null, saveColumns: null });
  });
  const picker = () => screen.getByRole("combobox", { name: "X range on" }) as HTMLSelectElement;
  const lastRows = () => vi.mocked(statsFitModel).mock.calls.at(-1)![0].response.length;
  const openSave = () => {
    const region = screen.getByRole("region", { name: "Save columns" });
    const toggle = within(region).queryByRole("button", { expanded: false });
    if (toggle) fireEvent.click(toggle);
  };
  const openRange = async () => {
    const header = await screen.findByTestId("fit-model-range");
    if (header.getAttribute("aria-expanded") !== "true") fireEvent.click(header);
    await waitFor(() => expect(picker()).toBeTruthy());
  };
  function setWindowOnA() {
    const option = Array.from(picker().querySelectorAll("option")).find((o) => o.textContent === "a")!;
    fireEvent.change(picker(), { target: { value: option.getAttribute("value") } });
    fireEvent.change(screen.getByLabelText("X from"), { target: { value: String(fm.aLo) } });
    fireEvent.change(screen.getByLabelText("X to"), { target: { value: String(fm.aHi) } });
  }
  async function reopenedWholeData() {
    const first = render(<FitModelPanel />);
    fireEvent.change(screen.getByLabelText("Response (Y)"), { target: { value: "0" } });
    for (const name of ["a", "b"]) fireEvent.click(within(screen.getByRole("group", { name: "Model columns" })).getByLabelText(name));
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    await screen.findByText("Fit Model: standard least squares");
    openSave();
    fireEvent.click(screen.getByRole("button", { name: "Save as worksheet" }));
    await waitFor(() => expect(useApp.getState().analysisResults).toHaveLength(1));
    first.unmount();
    useToolReopen.setState({ sessions: {} });
    useFitModelStore.setState({ open: false, request: null, pendingRangeColumn: null, saveColumns: null });
    useAnalysisSelection.setState({ toolId: null, selection: null, parked: {}, offeredRanges: {} });
    const added = only();
    expect(openCommittedResultInTool(added.id)).toBe(true);
    expect(useToolReopen.getState().sessions["fit-model-columns"]?.mode).toBe("replace");
    const view = render(<FitModelPanel />);
    await screen.findByText("Fit Model: standard least squares");
    return { added, view };
  }

  it("reopen, change the window, Replace: the SAME worksheet carries statsmodels' fitted values on the window's rows, window and predictor recorded", async () => {
    const { added } = await reopenedWholeData();
    expect(screen.getByRole("region", { name: "Editing a committed result" })).toBeTruthy();
    await openRange();
    setWindowOnA();
    await waitFor(() => expect(lastRows()).toBe(A_ROWS.length));
    await screen.findByText("Fit Model: standard least squares");
    openSave();
    fireEvent.click(screen.getByRole("button", { name: /^Replace “/ }));
    await waitFor(() => expect(useApp.getState().status).toContain("replaced"));
    const replaced = only();
    expect(useApp.getState().analysisResults).toHaveLength(1);
    expect(replaced.id).toBe(added.id);
    expect(replaced.outputs[0]!.datasetId).toBe(added.outputs[0]!.datasetId);
    expect(readRecordedXRange(replaced.parameters?.[X_RANGE_PARAM])).toEqual({ lo: fm.aLo, hi: fm.aHi, xName: "a", col: 1 });
    const out = outputOf(replaced);
    expect(out.data.time).toEqual(A_ROWS.map((r) => r + 1));
    col(out, "y predicted").forEach((v, i) => expect(v).toBeCloseTo(fm.aColumns.predicted[i]!, 12));
    expect(vi.mocked(statsFitModel).mock.calls.at(-1)![0].response).toEqual(at(fm.y, A_ROWS));
    expect(plan(replaced)).toMatchObject({ ok: true, rows: A_ROWS });
    // Go to source rows and Open in tool still work on the replaced output.
    const line = render(<RecordedXRangeLine result={replaced} />);
    fireEvent.click(screen.getByRole("button", { name: "Go to source rows" }));
    await waitFor(() => expect(useApp.getState().selection?.rows).toEqual(A_ROWS));
    line.unmount();
    useToolReopen.setState({ sessions: {} });
    expect(openCommittedResultInTool(replaced.id)).toBe(true);
    expect(useToolReopen.getState().sessions["fit-model-columns"]?.resultId).toBe(replaced.id);
    expect(useFitModelStore.getState().request).toMatchObject({ responseCol: 0, terms: [[1], [2]] });
  });

  it("the line beside the button says what the last click did, whatever the banner is switched to afterwards", async () => {
    await reopenedWholeData();
    openSave();
    fireEvent.click(screen.getByRole("button", { name: /^Replace “/ }));
    expect(await screen.findByText("Replaced the worksheet.")).toBeTruthy();
    fireEvent.click(radio(/Add as a new output/));
    expect(screen.getByRole("button", { name: "Save as worksheet" })).toBeTruthy();
    expect(screen.getByText("Replaced the worksheet.")).toBeTruthy();
    expect(screen.queryByText("Saved as a new worksheet.")).toBeNull();
  });

  it("Add as a new output adds a second output and leaves the first unchanged; Cancel changes nothing", async () => {
    const { added, view } = await reopenedWholeData();
    const before = snapshot(added);
    await openRange();
    fireEvent.click(radio(/Add as a new output/));
    setWindowOnA();
    await waitFor(() => expect(lastRows()).toBe(A_ROWS.length));
    await screen.findByText("Fit Model: standard least squares");
    openSave();
    fireEvent.click(screen.getByRole("button", { name: "Save as worksheet" }));
    await waitFor(() => expect(useApp.getState().analysisResults).toHaveLength(2));
    expect(snapshot(useApp.getState().analysisResults.find((r) => r.id === added.id)!)).toBe(before);
    // Cancel: close the tool; the session ends and nothing else changes.
    const after = JSON.stringify(useApp.getState().analysisResults);
    view.unmount();
    useFitModelStore.getState().setOpen(false);
    await waitFor(() => expect(useToolReopen.getState().sessions["fit-model-columns"]).toBeUndefined());
    expect(JSON.stringify(useApp.getState().analysisResults)).toBe(after);
  });
});
