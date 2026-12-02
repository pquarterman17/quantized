// "Open in tool" for the X-window outputs (Time series' Add as worksheet, Fit model's Save as worksheet): the result
// panel's real button reopens the tool on the recorded window (and Fit model on the recorded predictor), the tool reads
// exactly the window's rows and no others, and a changed source or a moved column refuses with the reason and opens
// nothing. The numbers are the statsmodels values recorded in the shared fixtures tests/fixtures/wire/range_stats2.json
// and range_fit_model_x.json (tests/test_range_stats2_scipy.py and tests/test_range_fit_model_x.py check the real routes
// against the same values): a request on any other rows would get the placeholder, and the new worksheet is compared to them.

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AnalysisResult } from "../../../lib/analysisResult";
import { statsFitModel, type FitModelResponse } from "../../../lib/api/statsModel";
import { INPUTS_PARAM } from "../../../lib/resultInputsRecord";
import { planRecordedXRows } from "../../../lib/recordedXRangeReplay";
import { recordedRowsCurrent } from "../../../lib/recordedRangeNav";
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
import ReopenInToolButton from "../analysisresults/ReopenInToolButton";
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
const same = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((v, i) => v === b[i]);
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
const WHOLE = [1, 0, 0, 0, 0, 0];

const fresh = (sheet: Dataset) => {
  vi.clearAllMocks();
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  useAnalysisSelection.setState({ toolId: null, selection: null, parked: {}, offeredRanges: {} });
  useToolReopen.setState({ sessions: {} });
  useAnalysisExtras.setState({ open: [] });
  useFitModelStore.setState({ open: false, request: null, pendingRangeColumn: null });
  useApp.setState({
    datasets: [sheet], activeId: "d1", selection: null, status: "", reports: [], analysisResults: [], history: [], future: [], staleDatasets: [], staleFits: [],
    xKey: null, exchangeXY: false, recalcMode: "manual", openAnalysisResultId: null,
  });
};
const outputOf = (result: AnalysisResult): Dataset => useApp.getState().datasets.find((d) => d.id === result.outputs[0]!.datasetId)!;
const col = (d: Dataset, label: string): number[] => d.data.values.map((row) => row[d.data.labels.indexOf(label)]!);
const correlogram = (n: number, acf: number[]) => ({
  dt: 0.5, irregular: true, n, alpha: 0.05, lags: [0, 1, 2, 3, 4, 5], acf, pacf: [1, 0, 0, 0, 0, 0], white_noise_band: 0.3,
  acf_bartlett_band: [null, 0.3, 0.3, 0.3, 0.3, 0.3], pacf_band: 0.3, ljung_box: [{ lag: 5, q: 12.5, df: 5, p: 0.03 }],
});
/** What the result panel does: the real button, and the tool's window once the app has opened it. */
function Host({ result, tool }: { result: AnalysisResult; tool: "time-series" | "fit-model" }) {
  const extras = useAnalysisExtras((s) => s.open);
  const fitOpen = useFitModelStore((s) => s.open);
  return (
    <>
      <ReopenInToolButton result={result} disabled={false} />
      {tool === "time-series" && extras.includes("time-series") && <TimeSeriesPanel />}
      {tool === "fit-model" && fitOpen && <FitModelPanel />}
    </>
  );
}
/** The old output and its result are deleted AFTER the tool is reopened, so the next Add makes a fresh worksheet to read. */
const dropSaved = (result: AnalysisResult) => useApp.setState((s) => ({
  analysisResults: s.analysisResults.filter((r) => r.id !== result.id), datasets: s.datasets.filter((d) => d.id !== result.outputs[0]!.datasetId),
}));
const openRange = async (testId: string) => {
  const header = await screen.findByTestId(testId);
  if (header.getAttribute("aria-expanded") !== "true") fireEvent.click(header);
};
const statusHas = (text: string) => expect(useApp.getState().status).toContain(text);
const editSource = (row = 20) => useApp.setState((s) => ({
  datasets: s.datasets.map((d) => (d.id === "d1" ? { ...d, data: { ...d.data, values: d.data.values.map((r, i) => (i === row ? [r[0]! + 1, ...r.slice(1)] : r)) } } : d)),
}));
/** The result panel's button is DISABLED with the reason (pass 29 C1), and the store's own reopen, the backstop behind it,
 *  refuses with the same reason: one predicate, nothing opened. */
const expectOpenRefused = (result: AnalysisResult, label: string, reason: string) => {
  const button = screen.getByRole("button", { name: label });
  expect(button).toBeDisabled();
  expect(button.getAttribute("title")).toContain(reason);
  fireEvent.click(button);
  expect(openCommittedResultInTool(result.id)).toBe(false);
  statusHas(reason);
};

describe("Time series: Open in tool on the recorded X window", () => {
  const typeWindow = async () => {
    const header = await screen.findByTestId("time-series-range");
    if (header.getAttribute("aria-expanded") !== "true") fireEvent.click(header);
    fireEvent.change(screen.getByLabelText("X from"), { target: { value: String(ts.xLo) } });
    fireEvent.change(screen.getByLabelText("X to"), { target: { value: String(ts.xHi) } });
  };
  const runAndAdd = async () => {
    await waitFor(() => expect(screen.getByRole("button", { name: "Run" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Run" }));
    await screen.findByText("lag 5");
    const add = await screen.findByRole("button", { name: /^(Add as worksheet|Replace “)/ });
    await waitFor(() => expect(add).toBeEnabled());
    fireEvent.click(add);
  };
  async function saved(): Promise<AnalysisResult> {
    const view = render(<TimeSeriesPanel />);
    await typeWindow();
    await runAndAdd();
    await waitFor(() => expect(useApp.getState().analysisResults).toHaveLength(1));
    view.unmount();
    return useApp.getState().analysisResults[0]!;
  }
  beforeEach(() => {
    fresh(TS_SHEET);
    // The window's own ACF is statsmodels' (fixture); a request on any other rows gets a flat placeholder.
    api.tsCorrelogram.mockImplementation(async (body: { y: number[] }) => correlogram(body.y.length, same(body.y, at(ts.val, X_ROWS)) ? ts.xAcf : WHOLE));
  });

  it("the button reopens Time series on the recorded window and settings; a run reads exactly the window's rows", async () => {
    const result = await saved();
    expect(readRecordedXRange(result.parameters?.[X_RANGE_PARAM])).toEqual({ lo: ts.xLo, hi: ts.xHi, xName: "t" });
    // A fresh session: the tool is closed and its slot is gone.
    useAnalysisSelection.setState({ toolId: null, selection: null, parked: {}, offeredRanges: {} });
    useAnalysisExtras.setState({ open: [] });
    api.tsCorrelogram.mockClear();
    render(<Host result={result} tool="time-series" />);
    const button = screen.getByRole("button", { name: "Open in Time series" });
    expect(button).toBeEnabled();
    fireEvent.click(button);
    await openRange("time-series-range");
    await waitFor(() => expect((screen.getByLabelText("X from") as HTMLInputElement).value).toBe(String(ts.xLo)));
    expect((screen.getByLabelText("X to") as HTMLInputElement).value).toBe(String(ts.xHi));
    statusHas("reopened on the recorded X");
    expect(api.tsCorrelogram).not.toHaveBeenCalled(); // opening sends nothing
    fireEvent.click(screen.getByRole("button", { name: "Run" }));
    await screen.findByText("lag 5");
    // Every request read exactly the window's rows, and none read other points.
    expect(api.tsCorrelogram.mock.calls.length).toBeGreaterThan(0);
    for (const [body] of api.tsCorrelogram.mock.calls) expect(body).toMatchObject({ y: at(ts.val, X_ROWS), x: at(ts.t, X_ROWS) });
    // Once the old output is gone, Add makes a new worksheet carrying the statsmodels ACF of the window.
    dropSaved(result);
    fireEvent.click(await screen.findByRole("button", { name: /^(Add as worksheet|Replace “)/ }));
    await waitFor(() => expect(useApp.getState().analysisResults).toHaveLength(1));
    const again = useApp.getState().analysisResults[0]!;
    expect(readRecordedXRange(again.parameters?.[X_RANGE_PARAM])).toEqual({ lo: ts.xLo, hi: ts.xHi, xName: "t" });
    const got = col(outputOf(again), "ACF");
    expect(got).toHaveLength(ts.xAcf.length);
    got.forEach((v, i) => expect(v).toBeCloseTo(ts.xAcf[i]!, 12));
  });

  it("the same reopened run is already added while its output exists", async () => {
    const result = await saved();
    render(<Host result={result} tool="time-series" />);
    fireEvent.click(screen.getByRole("button", { name: "Open in Time series" }));
    await screen.findByTestId("time-series-range");
    await runAndAdd();
    expect(await screen.findByText(/already added/)).toBeTruthy();
    expect(useApp.getState().analysisResults).toHaveLength(1);
  });

  it("a changed source refuses with the reason, opens nothing and sends nothing", async () => {
    const result = await saved();
    editSource();
    api.tsCorrelogram.mockClear();
    render(<Host result={result} tool="time-series" />);
    expectOpenRefused(result, "Open in Time series", "are not the ones this result read");
    expect(useAnalysisExtras.getState().open).not.toContain("time-series");
    expect(screen.queryByTestId("time-series-range")).toBeNull();
    expect(useAnalysisSelection.getState().selection).toBeNull();
    expect(api.tsCorrelogram).not.toHaveBeenCalled();
  });

  it("a worksheet X column that is no longer the one it read refuses and opens nothing", async () => {
    const result = await saved();
    useApp.setState((s) => ({ datasets: s.datasets.map((d) => (d.id === "d1" ? { ...d, data: { ...d.data, metadata: { ...d.data.metadata, x_column_name: "time" } } } : d)) }));
    render(<Host result={result} tool="time-series" />);
    expectOpenRefused(result, "Open in Time series", "X column of “range2.csv” is now “time”");
    expect(useAnalysisExtras.getState().open).not.toContain("time-series");
    expect(useToolReopen.getState().sessions).toEqual({});
  });
});

describe("an exclusion or filter change refuses the replay and the reopen (the window is read on the analysis view)", () => {
  const inWindowRow = ts.t.findIndex((t) => t >= ts.xLo && t <= ts.xHi && !ts.excludedRows.includes(ts.t.indexOf(t)));
  const excludedInWindow = ts.excludedRows.find((r) => ts.t[r]! >= ts.xLo && ts.t[r]! <= ts.xHi);
  async function saved(): Promise<AnalysisResult> {
    api.tsCorrelogram.mockImplementation(async (body: { y: number[] }) => correlogram(body.y.length, ts.xAcf));
    const view = render(<TimeSeriesPanel />);
    const header = await screen.findByTestId("time-series-range");
    if (header.getAttribute("aria-expanded") !== "true") fireEvent.click(header);
    fireEvent.change(screen.getByLabelText("X from"), { target: { value: String(ts.xLo) } });
    fireEvent.change(screen.getByLabelText("X to"), { target: { value: String(ts.xHi) } });
    await waitFor(() => expect(screen.getByRole("button", { name: "Run" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Run" }));
    await screen.findByText("lag 5");
    const add = await screen.findByRole("button", { name: /^(Add as worksheet|Replace “)/ });
    await waitFor(() => expect(add).toBeEnabled());
    fireEvent.click(add);
    await waitFor(() => expect(useApp.getState().analysisResults).toHaveLength(1));
    view.unmount();
    return useApp.getState().analysisResults[0]!;
  }
  beforeEach(() => fresh(TS_SHEET));

  /** Go to source rows (the result panel's line) and Open in tool (its button) both refuse, with one reason, selecting and opening nothing. */
  async function expectRefused(result: AnalysisResult) {
    const sheets = useApp.getState().datasets;
    const plan = planRecordedXRows(result, sheets, recordedRowsCurrent(result, sheets));
    expect(plan).toMatchObject({ ok: false, reason: expect.stringContaining("are not the ones this result read") });
    const line = render(<RecordedXRangeLine result={result} />);
    const go = screen.getByRole("button", { name: "Go to source rows" });
    expect(go).toBeDisabled();
    fireEvent.click(go);
    expect(useApp.getState().selection).toBeNull();
    line.unmount();
    api.tsCorrelogram.mockClear();
    render(<Host result={result} tool="time-series" />);
    expectOpenRefused(result, "Open in Time series", "are not the ones this result read");
    expect(useAnalysisExtras.getState().open).not.toContain("time-series");
    expect(api.tsCorrelogram).not.toHaveBeenCalled();
  }

  it("fresh: the replay selects the window's rows before anything changes", async () => {
    const result = await saved();
    const sheets = useApp.getState().datasets;
    expect(planRecordedXRows(result, sheets, recordedRowsCurrent(result, sheets))).toMatchObject({ ok: true, rows: X_ROWS });
  });

  it("excluding a row inside the window refuses", async () => {
    const result = await saved();
    expect(inWindowRow).toBeGreaterThanOrEqual(0);
    useApp.getState().toggleRowExcluded("d1", inWindowRow);
    await expectRefused(result);
  });

  it("un-excluding a row inside the window refuses", async () => {
    expect(excludedInWindow).toBeDefined();
    const result = await saved();
    useApp.getState().toggleRowExcluded("d1", excludedInWindow!);
    await expectRefused(result);
  });

  it("a Data Filter change refuses", async () => {
    const result = await saved();
    useApp.getState().setDatasetFilter("d1", [{ col: 0, kind: "range", min: [...ts.val].sort((a, b) => a - b)[Math.floor(ts.val.length / 3)]! }]);
    await expectRefused(result);
  });
});

function fitFor(rows: number): FitModelResponse {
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

describe("Fit model: Open in tool on the recorded window and predictor", () => {
  const picker = () => screen.getByRole("combobox", { name: "X range on" }) as HTMLSelectElement;
  const saveColumns = () => {
    const region = screen.getByRole("region", { name: "Save columns" });
    const toggle = within(region).queryByRole("button", { expanded: false });
    if (toggle) fireEvent.click(toggle);
    fireEvent.click(screen.getByRole("button", { name: /^(Save as worksheet|Replace “)/ }));
  };
  async function saved(): Promise<AnalysisResult> {
    useFitModelStore.setState({ open: true });
    const view = render(<FitModelPanel />);
    fireEvent.change(screen.getByLabelText("Response (Y)"), { target: { value: "0" } });
    for (const name of ["a", "b"]) fireEvent.click(within(screen.getByRole("group", { name: "Model columns" })).getByLabelText(name));
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    const header = await screen.findByTestId("fit-model-range");
    if (header.getAttribute("aria-expanded") !== "true") fireEvent.click(header);
    await waitFor(() => expect(picker()).toBeTruthy());
    const option = Array.from(picker().querySelectorAll("option")).find((o) => o.textContent === "a")!;
    fireEvent.change(picker(), { target: { value: option.getAttribute("value") } });
    fireEvent.change(screen.getByLabelText("X from"), { target: { value: String(fm.aLo) } });
    fireEvent.change(screen.getByLabelText("X to"), { target: { value: String(fm.aHi) } });
    await waitFor(() => expect(vi.mocked(statsFitModel).mock.calls.at(-1)![0].response.length).toBe(A_ROWS.length));
    await screen.findByText("Fit Model: standard least squares");
    saveColumns();
    await waitFor(() => expect(useApp.getState().analysisResults).toHaveLength(1));
    view.unmount();
    useFitModelStore.setState({ open: false, request: null, pendingRangeColumn: null });
    return useApp.getState().analysisResults[0]!;
  }
  beforeEach(() => {
    fresh(FM_SHEET);
    vi.mocked(statsFitModel).mockImplementation(async (body) => fitFor(body.response.length));
  });

  it("the button reopens Fit model on the recorded model, window and predictor; every request reads the window's rows only", async () => {
    const result = await saved();
    expect(readRecordedXRange(result.parameters?.[X_RANGE_PARAM])).toEqual({ lo: fm.aLo, hi: fm.aHi, xName: "a", col: 1 });
    useFitModelStore.setState({ open: false, request: null, pendingRangeColumn: null });
    useAnalysisSelection.setState({ toolId: null, selection: null, parked: {}, offeredRanges: {} });
    vi.mocked(statsFitModel).mockClear();
    render(<Host result={result} tool="fit-model" />);
    const button = screen.getByRole("button", { name: "Open in Fit model" });
    expect(button).toBeEnabled();
    fireEvent.click(button);
    await openRange("fit-model-range");
    await waitFor(() => expect(picker()).toBeTruthy());
    await waitFor(() => expect(vi.mocked(statsFitModel).mock.calls.length).toBeGreaterThan(0));
    await screen.findByText("Fit Model: standard least squares");
    // The recorded predictor and window are back, and the model is the recorded one (response y).
    expect(picker().selectedOptions[0]!.textContent).toBe("a");
    expect((screen.getByLabelText("X from") as HTMLInputElement).value).toBe(String(fm.aLo));
    expect((screen.getByLabelText("X to") as HTMLInputElement).value).toBe(String(fm.aHi));
    expect((screen.getByLabelText("Response (Y)") as HTMLSelectElement).value).toBe("0");
    // No request, at any point while it opened, read other rows.
    const calls = vi.mocked(statsFitModel).mock.calls;
    expect(calls.length).toBeGreaterThan(0);
    for (const [body] of calls) expect(body.response).toEqual(at(fm.y, A_ROWS));
    statusHas("reopened on the recorded X");
    // Save columns again, once the old output is gone: a new worksheet with statsmodels' values on the window's rows.
    dropSaved(result);
    saveColumns();
    await waitFor(() => expect(useApp.getState().analysisResults).toHaveLength(1));
    const again = useApp.getState().analysisResults[0]!;
    expect(readRecordedXRange(again.parameters?.[X_RANGE_PARAM])).toEqual({ lo: fm.aLo, hi: fm.aHi, xName: "a", col: 1 });
    expect(outputOf(again).data.time).toEqual(A_ROWS.map((r) => r + 1));
    col(outputOf(again), "y predicted").forEach((v, i) => expect(v).toBeCloseTo(fm.aColumns.predicted[i]!, 12));
  });

  it("Save as worksheet under the window records the rows it read as its inputs", async () => {
    const result = await saved();
    const items = (result.parameters?.[INPUTS_PARAM] as { items: Record<string, unknown>[] }).items;
    expect(outputOf(result).data.time).toHaveLength(A_ROWS.length);
    expect(items[0]).toMatchObject({ includedRows: A_ROWS.length });
  });

  it("a renamed predictor column refuses with the reason, opens nothing and fits nothing", async () => {
    const result = await saved();
    useApp.setState((s) => ({ datasets: s.datasets.map((d) => (d.id === "d1" ? { ...d, data: { ...d.data, labels: ["y", "aa", "b"] } } : d)) }));
    vi.mocked(statsFitModel).mockClear();
    render(<Host result={result} tool="fit-model" />);
    expectOpenRefused(result, "Open in Fit model", "no longer column 2");
    expect(useFitModelStore.getState().open).toBe(false);
    expect(useFitModelStore.getState().request).toBeNull();
    expect(useFitModelStore.getState().pendingRangeColumn).toBeNull();
    expect(statsFitModel).not.toHaveBeenCalled();
  });

  it("a changed row inside the window refuses with the reason and opens nothing", async () => {
    const result = await saved();
    expect(A_ROWS).toContain(21);
    editSource(21);
    vi.mocked(statsFitModel).mockClear();
    render(<Host result={result} tool="fit-model" />);
    expectOpenRefused(result, "Open in Fit model", "are not the ones this result read");
    expect(useFitModelStore.getState().open).toBe(false);
    expect(statsFitModel).not.toHaveBeenCalled();
  });
});
