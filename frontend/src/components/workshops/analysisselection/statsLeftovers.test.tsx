// Saved results of the statistics tools under a subset range record the rows they READ, and a Time series result read
// over X values is saved with its X window and reopens on it (docs/analysis_range_contract.md). Driven through each
// tool's real window (typed range, Run, Save result), then the saved envelope and the reopen path.
//
// The data and subsets are tests/fixtures/wire/range_stats2.json (shared with tests/test_range_stats2_scipy.py): the
// expected counts and spans are computed here from the raw columns, never from a value the code under test produced.

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { statsAnova, statsLevene, statsNestedAnova, statsRecommend, statsRegression, statsTukey, statsVarianceComponents, statsVariabilitySummary } from "../../../lib/api";
import { INPUTS_PARAM } from "../../../lib/resultInputsRecord";
import { X_RANGE_PARAM, readRecordedXRange } from "../../../lib/savedXRange";
import type { AnalysisResult } from "../../../lib/analysisResult";
import type { Dataset } from "../../../lib/types";
import { ROW_RANGE_PARAM } from "../../../lib/inputRowRange";
import { toolSelectionOf, useAnalysisSelection } from "../../../store/analysisSelection";
import { useFitYByXStore } from "../../../store/fitYByX";
import { reopenOnRecordedWindow } from "../../../store/recordedXRangeNav";
import { useApp } from "../../../store/useApp";
import { useVariabilityStore } from "../../../store/variability";
import fixture from "../../../../../tests/fixtures/wire/range_stats2.json";
import FitYByXPanel from "../fityx/FitYByXPanel";
import TabulatePanel from "../tabulate/TabulatePanel";
import TimeSeriesPanel from "../timeseries/TimeSeriesPanel";
import VariabilityChartPanel from "../variability/VariabilityChartPanel";
import { typeRowRange } from "./rangeTestkit";

const api = vi.hoisted(() => ({ tsCorrelogram: vi.fn() }));
vi.mock("../../../lib/api/timeseries", async (importOriginal) => ({ ...(await importOriginal<typeof import("../../../lib/api/timeseries")>()), ...api }));
vi.mock("../../../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api")>()),
  statsRegression: vi.fn(), statsAnova: vi.fn(), statsLevene: vi.fn(), statsTukey: vi.fn(), statsRecommend: vi.fn(),
  statsNestedAnova: vi.fn(), statsVarianceComponents: vi.fn(), statsVariabilitySummary: vi.fn(), reportEmit: vi.fn(),
}));
vi.mock("../SmallUPlot", () => ({ default: ({ label }: { label: string }) => <div data-testid="plot">{label}</div> }));
class MockResizeObserver {
  observe(): void {}
  disconnect(): void {}
}

const N = fixture.t.length;
const ROWS = fixture.subsetRows; // 0-based source rows inside the row window, excluded rows already out
const X_ROWS = fixture.xSubsetRows;
const at = (column: readonly number[], rows: readonly number[]) => rows.map((row) => column[row]!);
const span = (values: readonly number[]) => [Math.min(...values), Math.max(...values)];
const GROUP = fixture.grp.map((level) => (level === "B" ? 1 : 0));
const SHEET: Dataset = {
  id: "d1", name: "range2.csv", excludedRows: fixture.excludedRows,
  data: {
    time: fixture.t, values: fixture.t.map((_t, i) => [fixture.val[i]!, fixture.w[i]!, GROUP[i]!]),
    labels: ["val", "w", "g"], units: ["", "", ""], metadata: { x_column_name: "t", text_columns: { grp: fixture.grp, sub: fixture.sub } },
  },
};
const FROM = fixture.rowFrom + 1;
const TO = fixture.rowTo + 1;

const pick = (name: string, label: string) => {
  const select = screen.getByRole("combobox", { name });
  const option = Array.from(select.querySelectorAll("option")).find((o) => o.textContent === label);
  expect(option, `${name} offers ${label}`).toBeTruthy();
  fireEvent.change(select, { target: { value: option!.getAttribute("value") } });
};
const saved = (): AnalysisResult => useApp.getState().analysisResults[0]!;
/** The one recorded input of a saved result. */
const input = (result: AnalysisResult) => ((result.parameters?.[INPUTS_PARAM] as { items: { rows: number; includedRows: number; xRange: number[] | null }[] }).items[0])!;
const saveResult = async () => {
  const save = await screen.findByRole("button", { name: "Save result" });
  await waitFor(() => expect(save).toBeEnabled());
  fireEvent.click(save);
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  vi.mocked(statsRegression).mockResolvedValue({ coeffs: [0, 1], R2: 1, yFit: [], residuals: [] } as never);
  vi.mocked(statsAnova).mockResolvedValue({ fStat: 4, df1: 1, df2: 20, pValue: 0.05, reject: true } as never);
  vi.mocked(statsLevene).mockResolvedValue({ W: 0.1, p: 0.8, center: "median", n_groups: 2, method: "Brown-Forsythe" } as never);
  vi.mocked(statsTukey).mockResolvedValue({ pairs: [], n_groups: 2, alpha: 0.05 } as never);
  vi.mocked(statsRecommend).mockResolvedValue({ recommendation: "One-way ANOVA", endpoint: "/api/stats/anova", parametric: true, n_groups: 2, paired: false, checks: { alpha: 0.05, shapiro_p: [0.5, 0.6] }, reasons: [] } as never);
  vi.mocked(statsNestedAnova).mockResolvedValue({
    table: [{ source: "A", SS: 1, df: 1, MS: 1, F: 1, p: 0.5 }], a_levels: 2, b_per_a: [2, 2], n_per_cell: [[3, 3], [3, 3]], n_total: 1,
    grand_mean: 1, alpha: 0.05, a_tested_against: "B(A)", b_within_a_estimable: true, error_estimable: true, balanced: false,
  } as never);
  vi.mocked(statsVarianceComponents).mockResolvedValue({
    sigma2_A: 1, sigma2_B_within_A: 1, sigma2_error: 1, sigma2_A_raw: 1, sigma2_B_within_A_raw: 1, sigma2_error_raw: 1, pct_A: 33, pct_B_within_A: 33,
    pct_error: 34, clamped: { A: false, B_within_A: false, error: false }, n1_coefficient: 1, n2_coefficient: 1, ms_a: 1, ms_b: 1, ms_e: 1, balanced: false, method: "ANOVA/EMS method",
  } as never);
  vi.mocked(statsVariabilitySummary).mockResolvedValue({ cells: [], a_groups: [], grand_mean: 1, grand_n: 1, a_levels: 2, balanced: false } as never);
  api.tsCorrelogram.mockResolvedValue({ dt: 0.5, irregular: true, n: 1, alpha: 0.05, lags: [0, 1], acf: [1, 0.5], pacf: [1, 0.5], white_noise_band: 0.3,
    acf_bartlett_band: [null, 0.3], pacf_band: 0.3, ljung_box: [{ lag: 5, q: 12.5, df: 5, p: 0.03 }] });
  useAnalysisSelection.setState({ toolId: null, selection: null, parked: {}, offeredRanges: {} });
  useApp.setState({
    datasets: [SHEET], activeId: "d1", selection: null, status: "", reports: [], analysisResults: [], history: [], future: [], staleDatasets: [], staleFits: [],
    recalcMode: "manual", tabulateOpen: true,
  });
  useFitYByXStore.setState({ open: true, request: null });
  useVariabilityStore.setState({ open: true, request: null });
});

describe("a saved snapshot records the rows the tool read", () => {
  it("Variability: the rows inside the window with the excluded ones out, not the whole view", async () => {
    render(<VariabilityChartPanel />);
    pick("Response (Y)", "val");
    pick("Factor A (outer)", "grp");
    pick("Factor B (nested in A)", "sub");
    await typeRowRange("variability", FROM, TO);
    await saveResult();
    expect(input(saved())).toMatchObject({ rows: N, includedRows: ROWS.length });
    expect(ROWS.length).toBeLessThan(TO - FROM + 1); // the window holds excluded rows, so the count is not the window's width
  });

  it("Variability with no range still records the whole analysis view", async () => {
    render(<VariabilityChartPanel />);
    pick("Response (Y)", "val");
    pick("Factor A (outer)", "grp");
    pick("Factor B (nested in A)", "sub");
    await saveResult();
    expect(input(saved())).toMatchObject({ rows: N, includedRows: N - fixture.excludedRows.length });
    expect(saved().parameters?.[ROW_RANGE_PARAM]).toBeUndefined();
  });

  it("Fit Y by X: the count and the X span are those of the rows it read", async () => {
    render(<FitYByXPanel />);
    pick("X (factor)", "val");
    pick("Y (response)", "w");
    await typeRowRange("fit-y-by-x", FROM, TO);
    await waitFor(() => expect(vi.mocked(statsRegression).mock.calls.at(-1)![0].x).toHaveLength(ROWS.length));
    await saveResult();
    const [lo, hi] = span(at(fixture.val, ROWS));
    expect(input(saved())).toMatchObject({ rows: N, includedRows: ROWS.length, xRange: [lo, hi] });
  });

  it("Time series over rows: the count and the X span of the rows read", async () => {
    render(<TimeSeriesPanel />);
    fireEvent.click(await screen.findByTestId("time-series-range"));
    fireEvent.click(screen.getByRole("button", { name: "Rows" }));
    await typeRowRange("time-series", FROM, TO);
    fireEvent.click(screen.getByRole("button", { name: "Run" }));
    await screen.findByText("lag 5");
    await saveResult();
    expect(input(saved())).toMatchObject({ includedRows: ROWS.length, xRange: span(at(fixture.t, ROWS)) });
    expect(readRecordedXRange(saved().parameters?.[X_RANGE_PARAM])).toBeNull();
  });

  it("Tabulate: its committed output records the rows it summarized", async () => {
    render(<TabulatePanel />);
    await typeRowRange("tabulate", FROM, TO);
    await waitFor(() => expect(screen.getByLabelText("Analysis input").textContent).toContain(`${ROWS.length} of`));
    fireEvent.click(screen.getByRole("button", { name: /Export/ }));
    expect(input(saved())).toMatchObject({ rows: N, includedRows: ROWS.length });
  });
});

describe("a Time series result read over X values", () => {
  const typeX = async () => {
    fireEvent.click(await screen.findByTestId("time-series-range"));
    fireEvent.change(screen.getByLabelText("X from"), { target: { value: String(fixture.xLo) } });
    fireEvent.change(screen.getByLabelText("X to"), { target: { value: String(fixture.xHi) } });
    await waitFor(() => expect(screen.getByLabelText("Analysis input").textContent).toContain(`${X_ROWS.length} of`));
    fireEvent.click(screen.getByRole("button", { name: "Run" }));
    await screen.findByText("lag 5");
  };

  it("is saved with its X window and the rows inside it, and no row range", async () => {
    render(<TimeSeriesPanel />);
    await typeX();
    await saveResult();
    const result = saved();
    expect(readRecordedXRange(result.parameters?.[X_RANGE_PARAM])).toEqual({ lo: fixture.xLo, hi: fixture.xHi, xName: "t" });
    expect(result.parameters?.[ROW_RANGE_PARAM]).toBeUndefined();
    expect(input(result)).toMatchObject({ includedRows: X_ROWS.length, xRange: span(at(fixture.t, X_ROWS)) });
    // The saved question is keyed by the window: the same run reads as saved, and another window is a new result.
    await waitFor(() => expect(screen.getByRole("button", { name: "Save result" })).toBeDisabled());
    fireEvent.change(screen.getByLabelText("X to"), { target: { value: String(fixture.xHi + 1) } });
    fireEvent.click(screen.getByRole("button", { name: "Run" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Save result" })).toBeEnabled());
  });

  it("reopens on the recorded window, and refuses when the source changed or the X column is another", async () => {
    render(<TimeSeriesPanel />);
    await typeX();
    await saveResult();
    const result = saved();
    const slotRange = () => toolSelectionOf(useAnalysisSelection.getState(), "time-series")?.items[0]?.range;
    // The live window moves on; the reopen puts the recorded one back through the real slot.
    useAnalysisSelection.getState().updateItem("d1", { range: { lo: 0, hi: 100, source: "typed" } }, "time-series");
    const open = vi.fn(() => true);
    expect(reopenOnRecordedWindow(result, open, () => true)).toBe(true);
    expect(open).toHaveBeenCalledTimes(1);
    expect(slotRange()).toMatchObject({ lo: fixture.xLo, hi: fixture.xHi });
    expect(useApp.getState().status).toContain("recorded X 7 to 18");

    // An open tool's picked rows do not survive: the tool reads exactly the recorded window, as the status says.
    useAnalysisSelection.getState().updateItem("d1", { rowIds: [8, 9, 10], range: { lo: 0, hi: 100, source: "typed" } }, "time-series");
    expect(reopenOnRecordedWindow(result, open, () => true)).toBe(true);
    expect(toolSelectionOf(useAnalysisSelection.getState(), "time-series")?.items[0]).toMatchObject({ range: { lo: fixture.xLo, hi: fixture.xHi }, rowIds: null });

    // Another X column on the worksheet: nothing opens, and the window is not touched.
    useAnalysisSelection.getState().updateItem("d1", { range: { lo: 0, hi: 100, source: "typed" } }, "time-series");
    useApp.setState({ datasets: [{ ...SHEET, data: { ...SHEET.data, metadata: { ...SHEET.data.metadata, x_column_name: "time" } } }] });
    const refused = vi.fn(() => true);
    expect(reopenOnRecordedWindow(result, refused, () => true)).toBe(false);
    expect(refused).not.toHaveBeenCalled();
    expect(useApp.getState().status).toMatch(/Reopen in tool:.*time.*not .t. as when/);
    expect(slotRange()).toMatchObject({ lo: 0, hi: 100 });

    // The data changed since the save: the span may now be other points.
    useApp.setState({ datasets: [{ ...SHEET, data: { ...SHEET.data, values: SHEET.data.values.map((row, i) => (i === 5 ? [row[0]! + 1, row[1]!, row[2]!] : row)) } }] });
    expect(reopenOnRecordedWindow(result, refused, () => true)).toBe(false);
    expect(refused).not.toHaveBeenCalled();
    expect(useApp.getState().status).toMatch(/has changed since this result was saved/);
  });
});
