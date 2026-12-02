// Replace-in-place keeps an X-window output's window (Time series' Add as worksheet, Fit model's Save as worksheet).
//
// The replace commit used to rebuild the result without `parameters.xRange`, so a replaced output read as "every point" (or
// kept a record of the old window). It now records the window exactly as the add commit does, and the replay and its refusal
// (lib/recordedXRangeReplay.ts: the window's OWN rows decide, owner decision 2026-12-01, #1372) apply to the replaced output.
//
// Driven through the real tool windows, the real commit store (a replace session started as the Open-in-tool session does),
// the real result panel's line and button, and a saved and reopened workspace. The numbers the replaced worksheet carries are
// the statsmodels values recorded in tests/fixtures/wire/range_stats2.json (xAcf) and range_fit_model_x.json (aColumns), which
// tests/test_range_stats2_scipy.py and tests/test_range_fit_model_x.py check against the real routes on exactly the window's
// rows; a request on any other rows gets a placeholder, so a wrong read could not match them.

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AnalysisResult } from "../../../lib/analysisResult";
import { statsFitModel, type FitModelResponse } from "../../../lib/api/statsModel";
import { recordedRowsCurrent } from "../../../lib/recordedRangeNav";
import { planRecordedXRange, planRecordedXRows } from "../../../lib/recordedXRangeReplay";
import { X_RANGE_ROWS_PARAM } from "../../../lib/recordedXWindowRows";
import { readRecordedXRange, X_RANGE_PARAM } from "../../../lib/savedXRange";
import type { Dataset } from "../../../lib/types";
import { parseWorkspace, serializeWorkspace } from "../../../lib/workspace";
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
const VIEWPORT = { width: 1600, height: 900 };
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
/** What "Open in <tool>" starts for a result whose commit may replace it. */
function startReplace(tool: string, result: AnalysisResult) {
  const output = outputOf(result);
  useToolReopen.getState().start(tool, {
    resultId: result.id, resultName: result.name, sourceId: "d1", sourceIds: ["d1"], outputId: output.id, outputName: output.name,
    seed: null, extra: null, notice: null, replaceBlocked: null,
  });
  expect(useToolReopen.getState().sessions[tool]?.mode).toBe("replace");
}
const editSource = (row: number) => useApp.setState((s) => ({
  datasets: s.datasets.map((d) => (d.id === "d1" ? { ...d, data: { ...d.data, values: d.data.values.map((r, i) => (i === row ? [r[0]! + 1, ...r.slice(1)] : r)) } } : d)),
}));
const plan = (result: AnalysisResult, sheets = useApp.getState().datasets) => planRecordedXRows(result, sheets, recordedRowsCurrent(result, sheets));
/** The workspace as saved and reopened: the result and its worksheets come back from the file text. */
function reopened(result: AnalysisResult) {
  const { datasets, analysisResults } = useApp.getState();
  const back = parseWorkspace(serializeWorkspace({ datasets, analysisResults }), VIEWPORT);
  return { result: back.analysisResults!.find((r) => r.id === result.id)!, datasets: back.datasets };
}
const correlogram = (n: number, acf: number[]) => ({
  dt: 0.5, irregular: true, n, alpha: 0.05, lags: [0, 1, 2, 3, 4, 5], acf, pacf: [1, 0, 0, 0, 0, 0], white_noise_band: 0.3,
  acf_bartlett_band: [null, 0.3, 0.3, 0.3, 0.3, 0.3], pacf_band: 0.3, ljung_box: [{ lag: 5, q: 12.5, df: 5, p: 0.03 }],
});

describe("Time series: a replaced output keeps its X window", () => {
  beforeEach(() => {
    fresh(TS_SHEET);
    // The window's own ACF is statsmodels' (fixture); a request on any other rows gets a placeholder.
    api.tsCorrelogram.mockImplementation(async (body: { y: number[] }) => correlogram(body.y.length, same(body.y, at(ts.val, X_ROWS)) ? ts.xAcf : WHOLE_ACF));
  });
  const setWindow = async (lo: string, hi: string) => {
    const header = await screen.findByTestId("time-series-range");
    if (header.getAttribute("aria-expanded") !== "true") fireEvent.click(header);
    fireEvent.change(screen.getByLabelText("X from"), { target: { value: lo } });
    fireEvent.change(screen.getByLabelText("X to"), { target: { value: hi } });
  };
  const runAndAdd = async () => {
    await waitFor(() => expect(screen.getByRole("button", { name: "Run" })).toBeEnabled());
    const before = api.tsCorrelogram.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: "Run" }));
    await waitFor(() => expect(api.tsCorrelogram.mock.calls.length).toBeGreaterThan(before));
    await screen.findByText("lag 5");
    const add = await screen.findByRole("button", { name: /^(Add as worksheet|Replace “)/ });
    await waitFor(() => expect(add).toBeEnabled());
    fireEvent.click(add);
  };
  /** Add on the whole data, then replace it with the window typed in the tool. */
  async function replacedWithWindow(): Promise<{ added: AnalysisResult; replaced: AnalysisResult }> {
    const view = render(<TimeSeriesPanel />);
    await runAndAdd();
    await waitFor(() => expect(useApp.getState().analysisResults).toHaveLength(1));
    const added = only();
    expect(added.parameters?.[X_RANGE_PARAM]).toBeUndefined();
    startReplace("time-series", added);
    await setWindow(String(ts.xLo), String(ts.xHi));
    await runAndAdd();
    await waitFor(() => expect(useApp.getState().status).toContain("replaced"));
    view.unmount();
    return { added, replaced: only() };
  }

  it("the replace commit records the window and writes the window's statsmodels ACF in the SAME result and worksheet", async () => {
    const { added, replaced } = await replacedWithWindow();
    expect(replaced.id).toBe(added.id);
    expect(replaced.outputs[0]!.datasetId).toBe(added.outputs[0]!.datasetId);
    expect(useApp.getState().datasets.filter((d) => d.id === replaced.outputs[0]!.datasetId)).toHaveLength(1);
    expect(readRecordedXRange(replaced.parameters?.[X_RANGE_PARAM])).toEqual({ lo: ts.xLo, hi: ts.xHi, xName: "t" });
    expect(replaced.parameters?.[X_RANGE_ROWS_PARAM]).toBeDefined(); // the window's own rows, for the #1372 rule
    const got = col(outputOf(replaced), "ACF");
    expect(got).toHaveLength(ts.xAcf.length);
    got.forEach((v, i) => expect(v).toBeCloseTo(ts.xAcf[i]!, 12));
    expect(api.tsCorrelogram.mock.calls.at(-1)![0]).toMatchObject({ y: at(ts.val, X_ROWS), x: at(ts.t, X_ROWS) });
    expect(plan(replaced)).toMatchObject({ ok: true, rows: X_ROWS });
  });

  it("Go to source rows on the replaced output selects exactly the window's rows", async () => {
    const { replaced } = await replacedWithWindow();
    render(<RecordedXRangeLine result={replaced} />);
    expect(screen.getByText(/X 7 to 18 \(t\) \(when saved\)/)).toBeTruthy();
    const button = screen.getByRole("button", { name: "Go to source rows" });
    expect(button).toBeEnabled();
    fireEvent.click(button);
    await waitFor(() => expect(useApp.getState().selection?.rows).toEqual(X_ROWS));
    expect(useApp.getState().status).toContain(`${X_ROWS.length} rows`);
  });

  it("saved and reopened, the replaced output replays; a change INSIDE the window refuses, one OUTSIDE does not", async () => {
    const { replaced } = await replacedWithWindow();
    const back = reopened(replaced);
    expect(readRecordedXRange(back.result.parameters?.[X_RANGE_PARAM])).toEqual({ lo: ts.xLo, hi: ts.xHi, xName: "t" });
    expect(plan(back.result, back.datasets)).toMatchObject({ ok: true, rows: X_ROWS });
    const outside = ts.t.findIndex((t, i) => t > ts.xHi + 2 && !ts.excludedRows.includes(i));
    expect(outside).toBeGreaterThan(-1);
    editSource(outside);
    expect(plan(only())).toMatchObject({ ok: true, rows: X_ROWS }); // the window's own rows are unchanged
    editSource(X_ROWS[3]!);
    expect(plan(only())).toMatchObject({ ok: false, reason: expect.stringContaining("are not the ones this result read") });
    expect(planRecordedXRange(only(), useApp.getState().datasets, false)).toMatchObject({ ok: false });
  });

  it("Open in tool on the replaced output reopens on the recorded window, and refuses once its rows changed", async () => {
    const { replaced } = await replacedWithWindow();
    useToolReopen.setState({ sessions: {} });
    useAnalysisSelection.setState({ toolId: null, selection: null, parked: {}, offeredRanges: {} });
    expect(openCommittedResultInTool(replaced.id)).toBe(true);
    render(<TimeSeriesPanel />);
    const header = await screen.findByTestId("time-series-range");
    if (header.getAttribute("aria-expanded") !== "true") fireEvent.click(header);
    await waitFor(() => expect((screen.getByLabelText("X from") as HTMLInputElement).value).toBe(String(ts.xLo)));
    expect((screen.getByLabelText("X to") as HTMLInputElement).value).toBe(String(ts.xHi));
    expect(useApp.getState().status).toContain("reopened on the recorded X");
    editSource(X_ROWS[3]!);
    expect(openCommittedResultInTool(replaced.id)).toBe(false);
    expect(useApp.getState().status).toContain("are not the ones this result read");
  });

  it("replacing a windowed output with a whole-data run drops the old record (it no longer claims a window)", async () => {
    const view = render(<TimeSeriesPanel />);
    await setWindow(String(ts.xLo), String(ts.xHi));
    await runAndAdd();
    await waitFor(() => expect(useApp.getState().analysisResults).toHaveLength(1));
    const added = only();
    expect(added.parameters?.[X_RANGE_PARAM]).toBeDefined();
    startReplace("time-series", added);
    await setWindow("", "");
    await runAndAdd();
    await waitFor(() => expect(useApp.getState().status).toContain("replaced"));
    view.unmount();
    const replaced = only();
    expect(replaced.id).toBe(added.id);
    expect(replaced.parameters?.[X_RANGE_PARAM]).toBeUndefined();
    expect(replaced.parameters?.[X_RANGE_ROWS_PARAM]).toBeUndefined();
    col(outputOf(replaced), "ACF").forEach((v, i) => expect(v).toBeCloseTo(WHOLE_ACF[i]!, 12));
    render(<RecordedXRangeLine result={replaced} />);
    expect(screen.queryByRole("button", { name: "Go to source rows" })).toBeNull();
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

describe("Fit model: a replaced Save as worksheet output keeps its X window and predictor", () => {
  beforeEach(() => {
    fresh(FM_SHEET);
    vi.mocked(statsFitModel).mockImplementation(async (body) => fitFor(body.response.length));
    useFitModelStore.setState({ open: true, request: null, pendingRangeColumn: null });
  });
  const picker = () => screen.getByRole("combobox", { name: "X range on" }) as HTMLSelectElement;
  const lastRows = () => vi.mocked(statsFitModel).mock.calls.at(-1)![0].response.length;
  async function build() {
    fireEvent.change(screen.getByLabelText("Response (Y)"), { target: { value: "0" } });
    for (const name of ["a", "b"]) fireEvent.click(within(screen.getByRole("group", { name: "Model columns" })).getByLabelText(name));
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    const header = await screen.findByTestId("fit-model-range");
    if (header.getAttribute("aria-expanded") !== "true") fireEvent.click(header);
    await waitFor(() => expect(picker()).toBeTruthy());
    await screen.findByText("Fit Model: standard least squares");
  }
  function setWindowOnA() {
    const option = Array.from(picker().querySelectorAll("option")).find((o) => o.textContent === "a")!;
    fireEvent.change(picker(), { target: { value: option.getAttribute("value") } });
    fireEvent.change(screen.getByLabelText("X from"), { target: { value: String(fm.aLo) } });
    fireEvent.change(screen.getByLabelText("X to"), { target: { value: String(fm.aHi) } });
  }
  const save = () => {
    const region = screen.getByRole("region", { name: "Save columns" });
    const toggle = within(region).queryByRole("button", { expanded: false });
    if (toggle) fireEvent.click(toggle);
    fireEvent.click(screen.getByRole("button", { name: /^(Save as worksheet|Replace “)/ }));
  };
  async function replacedWithWindow(): Promise<{ added: AnalysisResult; replaced: AnalysisResult }> {
    render(<FitModelPanel />);
    await build();
    save();
    const added = only();
    expect(added.parameters?.[X_RANGE_PARAM]).toBeUndefined();
    startReplace("fit-model-columns", added);
    setWindowOnA();
    await waitFor(() => expect(lastRows()).toBe(A_ROWS.length));
    await screen.findByText("Fit Model: standard least squares");
    save();
    await waitFor(() => expect(useApp.getState().status).toContain("replaced"));
    return { added, replaced: only() };
  }

  it("records window and predictor, and the SAME worksheet now carries statsmodels' fitted values on the window's rows", async () => {
    const { added, replaced } = await replacedWithWindow();
    expect(replaced.id).toBe(added.id);
    expect(replaced.outputs[0]!.datasetId).toBe(added.outputs[0]!.datasetId);
    expect(readRecordedXRange(replaced.parameters?.[X_RANGE_PARAM])).toEqual({ lo: fm.aLo, hi: fm.aHi, xName: "a", col: 1 });
    const out = outputOf(replaced);
    expect(out.data.time).toEqual(A_ROWS.map((r) => r + 1)); // exactly the window's source rows, 1-based
    col(out, "y predicted").forEach((v, i) => expect(v).toBeCloseTo(fm.aColumns.predicted[i]!, 12));
    expect(vi.mocked(statsFitModel).mock.calls.at(-1)![0].response).toEqual(at(fm.y, A_ROWS));
    expect(plan(replaced)).toMatchObject({ ok: true, rows: A_ROWS });
  });

  it("saved and reopened it replays on the window's rows; a changed row inside refuses, a renamed predictor refuses", async () => {
    const { replaced } = await replacedWithWindow();
    const back = reopened(replaced);
    expect(plan(back.result, back.datasets)).toMatchObject({ ok: true, rows: A_ROWS });
    const relabel = (labels: string[]) => back.datasets.map((d) => (d.id === "d1" ? { ...d, data: { ...d.data, labels } } : d));
    expect(planRecordedXRange(back.result, relabel(["y", "aa", "b"]), true)).toMatchObject({ ok: false, reason: expect.stringContaining("no longer column 2") });
    editSource(A_ROWS[4]!);
    expect(plan(only())).toMatchObject({ ok: false, reason: expect.stringContaining("are not the ones this result read") });
  });

  it("the result panel's Go to source rows selects the window's rows, and Open in tool reopens on window and predictor", async () => {
    const { replaced } = await replacedWithWindow();
    const view = render(<RecordedXRangeLine result={replaced} />);
    fireEvent.click(screen.getByRole("button", { name: "Go to source rows" }));
    await waitFor(() => expect(useApp.getState().selection?.rows).toEqual(A_ROWS));
    view.unmount();
    useToolReopen.setState({ sessions: {} });
    expect(openCommittedResultInTool(replaced.id)).toBe(true);
    expect(useFitModelStore.getState().request).toMatchObject({ responseCol: 0, terms: [[1], [2]] });
    editSource(A_ROWS[4]!);
    expect(openCommittedResultInTool(replaced.id)).toBe(false);
  });
});
