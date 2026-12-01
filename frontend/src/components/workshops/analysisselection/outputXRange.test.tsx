// "Add as worksheet" under an X window (Time series, and Fit model's Save columns): the output worksheet's result records
// the window it was read over (`parameters.xRange`, lib/savedXRange.ts), the replay reads exactly that window through the
// predicate the snapshot results use (lib/recordedXRangeReplay.ts), and a file holding one is v10.
//
// Driven through the real tool windows, the real commit store and the real result panel's line. The data are the shared
// fixtures tests/fixtures/wire/range_stats2.json and range_fit_model_x.json; the numbers the output carries (ACF, fitted
// values) are statsmodels values recorded in them, and tests/test_range_stats2_scipy.py and tests/test_range_fit_model_x.py
// check the real routes against the same values, so the worksheet is pinned to numbers the code under test did not produce.

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AnalysisResult } from "../../../lib/analysisResult";
import { statsFitModel, type FitModelResponse } from "../../../lib/api/statsModel";
import { readOutputRowRanges, ROW_RANGE_PARAM } from "../../../lib/inputRowRange";
import { recordedRowsCurrent } from "../../../lib/recordedRangeNav";
import { planRecordedXRange, planRecordedXRows } from "../../../lib/recordedXRangeReplay";
import { INPUTS_PARAM } from "../../../lib/resultInputsRecord";
import { readRecordedXRange, X_RANGE_PARAM } from "../../../lib/savedXRange";
import type { Dataset } from "../../../lib/types";
import { parseWorkspace, serializeWorkspace } from "../../../lib/workspace";
import { featuresV046WouldDrop } from "../../../lib/workspaceForwardCompat";
import { useAnalysisSelection } from "../../../store/analysisSelection";
import { useFitModelStore } from "../../../store/fitModel";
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
const VIEWPORT = { width: 1600, height: 900 };

const fresh = (sheet: Dataset) => {
  vi.clearAllMocks();
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  useAnalysisSelection.setState({ toolId: null, selection: null, parked: {}, offeredRanges: {} });
  useApp.setState({
    datasets: [sheet], activeId: "d1", selection: null, status: "", reports: [], analysisResults: [], history: [], future: [], staleDatasets: [], staleFits: [],
    xKey: null, exchangeXY: false, recalcMode: "manual",
  });
};
const outputOf = (result: AnalysisResult): Dataset => useApp.getState().datasets.find((d) => d.id === result.outputs[0]!.datasetId)!;
const col = (d: Dataset, label: string): number[] => d.data.values.map((row) => row[d.data.labels.indexOf(label)]!);
const correlogram = (n: number, acf: number[]) => ({
  dt: 0.5, irregular: true, n, alpha: 0.05, lags: [0, 1, 2, 3, 4, 5], acf, pacf: [1, 0, 0, 0, 0, 0], white_noise_band: 0.3,
  acf_bartlett_band: [null, 0.3, 0.3, 0.3, 0.3, 0.3], pacf_band: 0.3, ljung_box: [{ lag: 5, q: 12.5, df: 5, p: 0.03 }],
});
const typeTsWindow = async (hi: number = ts.xHi) => {
  const header = await screen.findByTestId("time-series-range");
  if (header.getAttribute("aria-expanded") !== "true") fireEvent.click(header);
  fireEvent.change(screen.getByLabelText("X from"), { target: { value: String(ts.xLo) } });
  fireEvent.change(screen.getByLabelText("X to"), { target: { value: String(hi) } });
};
const addTsWorksheet = async () => {
  const before = api.tsCorrelogram.mock.calls.length;
  await waitFor(() => expect(screen.getByRole("button", { name: "Run" })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: "Run" }));
  await waitFor(() => expect(api.tsCorrelogram.mock.calls.length).toBeGreaterThan(before));
  await screen.findByText("lag 5");
  const add = await screen.findByRole("button", { name: "Add as worksheet" });
  await waitFor(() => expect(add).toBeEnabled());
  fireEvent.click(add);
};

describe("Time series: Add as worksheet under an X window", () => {
  beforeEach(() => {
    fresh(TS_SHEET);
    api.tsCorrelogram.mockImplementation(async (body: { y: number[] }) => correlogram(body.y.length, body.y.length === X_ROWS.length ? ts.xAcf : [1, 0, 0, 0, 0, 0]));
  });

  it("adds the worksheet, records the window on its result, and writes the window's numbers", async () => {
    render(<TimeSeriesPanel />);
    await typeTsWindow();
    await addTsWorksheet();
    await waitFor(() => expect(useApp.getState().analysisResults).toHaveLength(1));
    const result = useApp.getState().analysisResults[0]!;
    expect(result.producer.id).toBe("time-series");
    expect(readRecordedXRange(result.parameters?.[X_RANGE_PARAM])).toEqual({ lo: ts.xLo, hi: ts.xHi, xName: "t" });
    expect(result.parameters?.[ROW_RANGE_PARAM]).toBeUndefined();
    expect(readOutputRowRanges(outputOf(result).data.metadata)).toEqual([]); // an X window is not a row record
    // The request read exactly the window's rows, and the worksheet carries the statsmodels ACF of them.
    expect(api.tsCorrelogram.mock.calls.at(-1)![0]).toMatchObject({ y: at(ts.val, X_ROWS), x: at(ts.t, X_ROWS) });
    const got = col(outputOf(result), "ACF");
    expect(got).toHaveLength(ts.xAcf.length);
    got.forEach((v, i) => expect(v).toBeCloseTo(ts.xAcf[i]!, 12));
    expect((result.parameters?.[INPUTS_PARAM] as { items: unknown[] }).items[0]).toMatchObject({ includedRows: X_ROWS.length });
  });

  it("a repeat is a duplicate, and another window is a new output", async () => {
    render(<TimeSeriesPanel />);
    await typeTsWindow();
    await addTsWorksheet();
    await waitFor(() => expect(useApp.getState().analysisResults).toHaveLength(1));
    fireEvent.click(screen.getByRole("button", { name: "Add as worksheet" }));
    expect(await screen.findByText(/already added/)).toBeTruthy();
    expect(useApp.getState().analysisResults).toHaveLength(1);
    await typeTsWindow(ts.xHi + 2);
    await addTsWorksheet();
    await waitFor(() => expect(useApp.getState().analysisResults).toHaveLength(2));
    expect(useApp.getState().analysisResults.map((r) => readRecordedXRange(r.parameters?.[X_RANGE_PARAM])?.hi)).toEqual([ts.xHi, ts.xHi + 2]);
  });

  it("a worksheet X column that is no longer the one it read refuses the replay with the reason", async () => {
    render(<TimeSeriesPanel />);
    await typeTsWindow();
    await addTsWorksheet();
    await waitFor(() => expect(useApp.getState().analysisResults).toHaveLength(1));
    const result = useApp.getState().analysisResults[0]!;
    const sheets = useApp.getState().datasets;
    expect(planRecordedXRows(result, sheets, recordedRowsCurrent(result, sheets))).toMatchObject({ ok: true, rows: X_ROWS });
    const renamed = sheets.map((d) => (d.id === "d1" ? { ...d, data: { ...d.data, metadata: { ...d.data.metadata, x_column_name: "time" } } } : d));
    expect(planRecordedXRows(result, renamed, true)).toMatchObject({ ok: false, reason: expect.stringContaining("X column of “range2.csv” is now “time”") });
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

describe("Fit model: Save as worksheet under an X window", () => {
  beforeEach(() => {
    fresh(FM_SHEET);
    vi.mocked(statsFitModel).mockImplementation(async (body) => fitFor(body.response.length));
    useFitModelStore.setState({ open: true, request: null, pendingRangeColumn: null });
  });
  const picker = () => screen.getByRole("combobox", { name: "X range on" }) as HTMLSelectElement;
  const lastRows = () => vi.mocked(statsFitModel).mock.calls.at(-1)![0].response.length;
  function setWindow(label: "a" | "b", lo: number, hi: number) {
    const option = Array.from(picker().querySelectorAll("option")).find((o) => o.textContent === label)!;
    fireEvent.change(picker(), { target: { value: option.getAttribute("value") } });
    fireEvent.change(screen.getByLabelText("X from"), { target: { value: String(lo) } });
    fireEvent.change(screen.getByLabelText("X to"), { target: { value: String(hi) } });
  }
  async function build() {
    fireEvent.change(screen.getByLabelText("Response (Y)"), { target: { value: "0" } });
    for (const name of ["a", "b"]) fireEvent.click(within(screen.getByRole("group", { name: "Model columns" })).getByLabelText(name));
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    const header = await screen.findByTestId("fit-model-range");
    if (header.getAttribute("aria-expanded") !== "true") fireEvent.click(header);
    await waitFor(() => expect(picker()).toBeTruthy());
  }
  async function windowOnA() {
    await build();
    setWindow("a", fm.aLo, fm.aHi);
    await waitFor(() => expect(lastRows()).toBe(A_ROWS.length));
    await screen.findByText("Fit Model: standard least squares");
  }
  const save = () => {
    const region = screen.getByRole("region", { name: "Save columns" });
    const toggle = within(region).queryByRole("button", { expanded: false });
    if (toggle) fireEvent.click(toggle);
    fireEvent.click(screen.getByRole("button", { name: "Save as worksheet" }));
  };

  it("writes the window's rows with statsmodels' fitted values, and records window and predictor", async () => {
    render(<FitModelPanel />);
    await windowOnA();
    save();
    const result = useApp.getState().analysisResults[0]!;
    expect(result.producer.id).toBe("fit-model-columns");
    expect(readRecordedXRange(result.parameters?.[X_RANGE_PARAM])).toEqual({ lo: fm.aLo, hi: fm.aHi, xName: "a", col: 1 });
    const out = outputOf(result);
    expect(out.data.time).toEqual(A_ROWS.map((r) => r + 1)); // exactly the window's source rows, 1-based
    col(out, "y predicted").forEach((v, i) => expect(v).toBeCloseTo(fm.aColumns.predicted[i]!, 12));
    expect(vi.mocked(statsFitModel).mock.calls.at(-1)![0].response).toEqual(at(fm.y, A_ROWS));
  });

  it("the same window twice is one output; the other predictor is another", async () => {
    render(<FitModelPanel />);
    await windowOnA();
    save();
    save();
    expect(useApp.getState().analysisResults).toHaveLength(1);
    setWindow("b", fm.bLo, fm.bHi);
    await waitFor(() => expect(lastRows()).toBe(fm.bSubsetRows.length));
    await screen.findByText("Fit Model: standard least squares");
    save();
    await waitFor(() => expect(useApp.getState().analysisResults).toHaveLength(2));
    expect(useApp.getState().analysisResults.map((r) => readRecordedXRange(r.parameters?.[X_RANGE_PARAM])?.col)).toEqual([1, 2]);
  });

  it("refuses the replay when the predictor column is renamed or gone", async () => {
    render(<FitModelPanel />);
    await windowOnA();
    save();
    const result = useApp.getState().analysisResults[0]!;
    const sheets = useApp.getState().datasets;
    expect(planRecordedXRows(result, sheets, recordedRowsCurrent(result, sheets))).toMatchObject({ ok: true, rows: A_ROWS });
    const relabel = (labels: string[]) => sheets.map((d) => (d.id === "d1" ? { ...d, data: { ...d.data, labels } } : d));
    expect(planRecordedXRange(result, relabel(["y", "aa", "b"]), true)).toMatchObject({ ok: false, reason: expect.stringContaining("no longer column 2") });
    expect(planRecordedXRange(result, relabel(["y"]), true)).toMatchObject({ ok: false });
  });
});

describe("the saved output: Go to source rows and the .dwk round trip", () => {
  beforeEach(() => {
    fresh(TS_SHEET);
    api.tsCorrelogram.mockResolvedValue(correlogram(X_ROWS.length, ts.xAcf));
  });
  async function saved(): Promise<AnalysisResult> {
    const view = render(<TimeSeriesPanel />);
    await typeTsWindow();
    await addTsWorksheet();
    await waitFor(() => expect(useApp.getState().analysisResults).toHaveLength(1));
    view.unmount();
    return useApp.getState().analysisResults[0]!;
  }

  it("the result panel's line selects exactly the rows read, and is disabled with the reason once the source changed", async () => {
    const result = await saved();
    const view = render(<RecordedXRangeLine result={result} />);
    expect(screen.getByText(/X 7 to 18 \(t\) \(when saved\)/)).toBeTruthy();
    const button = screen.getByRole("button", { name: "Go to source rows" });
    expect(button).toBeEnabled();
    fireEvent.click(button);
    await waitFor(() => expect(useApp.getState().selection?.rows).toEqual(X_ROWS));
    expect(useApp.getState().status).toContain(`${X_ROWS.length} rows`);
    view.unmount();
    // The source changes: the record may now be other points, so the replay refuses and says why.
    useApp.setState((s) => ({
      datasets: s.datasets.map((d) => (d.id === "d1" ? { ...d, data: { ...d.data, values: d.data.values.map((r, i) => (i === 20 ? [r[0]! + 1, ...r.slice(1)] : r)) } } : d)),
      selection: null,
    }));
    render(<RecordedXRangeLine result={useApp.getState().analysisResults[0]!} />);
    const stale = screen.getByRole("button", { name: "Go to source rows" });
    expect(stale).toBeDisabled();
    expect(stale.getAttribute("title")).toContain("has changed since this result was saved");
    fireEvent.click(stale);
    expect(useApp.getState().selection).toBeNull();
  });

  it("renders nothing for an output that read every row", async () => {
    render(<RecordedXRangeLine result={{ ...(await saved()), parameters: {} }} />);
    expect(screen.queryByText("Input X range")).toBeNull();
  });

  it("a saved .dwk is v10 (rc2 would replay it on every point), and the window replays after a reopen", async () => {
    const result = await saved();
    const { datasets, analysisResults } = useApp.getState();
    const text = serializeWorkspace({ datasets, analysisResults });
    expect(JSON.parse(text).version).toBe(10);
    expect(featuresV046WouldDrop(JSON.parse(text))).toEqual(["AnalysisResult.parameters.xRange"]);
    const back = parseWorkspace(text, VIEWPORT);
    const again = back.analysisResults!.find((r) => r.id === result.id)!;
    expect(readRecordedXRange(again.parameters?.[X_RANGE_PARAM])).toEqual({ lo: ts.xLo, hi: ts.xHi, xName: "t" });
    expect(planRecordedXRows(again, back.datasets, recordedRowsCurrent(again, back.datasets))).toMatchObject({ ok: true, rows: X_ROWS });
  });
});
