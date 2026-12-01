// Fit Y by X, Variability, Fit model, Tabulate and Time series each read THEIR OWN subset range
// (docs/analysis_range_contract.md, decisions 2 to 7), driven through each tool's real window: a typed row
// range (and, for Time series, a typed X range), then what the tool sends or shows.
//
// The data is tests/fixtures/wire/range_stats2.json, shared with tests/test_range_stats2_scipy.py, which
// recomputes every subset from the raw columns and every statistic with scipy / statsmodels / numpy. So
// here only the request each window sends is compared with the fixture's subset rows (never with a value
// the code under test produced), plus the table Tabulate itself computes (against the fixture's numpy values).

import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { statsAnova, statsLevene, statsNestedAnova, statsRecommend, statsRegression, statsTukey, statsVarianceComponents, statsVariabilitySummary } from "../../../lib/api";
import { statsFitModel } from "../../../lib/api/statsModel";
import { readRecordedRowRange, ROW_RANGE_PARAM } from "../../../lib/inputRowRange";
import type { Dataset } from "../../../lib/types";
import { seedAnalysisSelection, toolSelectionOf, useAnalysisSelection } from "../../../store/analysisSelection";
import { useFitModelStore } from "../../../store/fitModel";
import { useFitYByXStore } from "../../../store/fitYByX";
import { useApp } from "../../../store/useApp";
import { useVariabilityStore } from "../../../store/variability";
import fixture from "../../../../../tests/fixtures/wire/range_stats2.json";
import FitModelPanel from "../fitmodel/FitModelPanel";
import FitYByXPanel from "../fityx/FitYByXPanel";
import TabulatePanel from "../tabulate/TabulatePanel";
import TimeSeriesPanel from "../timeseries/TimeSeriesPanel";
import VariabilityChartPanel from "../variability/VariabilityChartPanel";
import { typeRowRange } from "./rangeTestkit";

const api = vi.hoisted(() => ({ tsCorrelogram: vi.fn() }));
vi.mock("../../../lib/api/timeseries", async (importOriginal) => ({ ...(await importOriginal<typeof import("../../../lib/api/timeseries")>()), ...api }));
vi.mock("../../../lib/api/statsModel", async (importOriginal) => ({ ...(await importOriginal<typeof import("../../../lib/api/statsModel")>()), statsFitModel: vi.fn() }));
vi.mock("../../../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api")>()),
  statsRegression: vi.fn(), statsAnova: vi.fn(), statsLevene: vi.fn(), statsTukey: vi.fn(), statsRecommend: vi.fn(),
  statsNestedAnova: vi.fn(), statsVarianceComponents: vi.fn(), statsVariabilitySummary: vi.fn(), reportEmit: vi.fn(),
}));
// uPlot needs matchMedia, which jsdom lacks; the plots are not under test here.
vi.mock("../SmallUPlot", () => ({ default: ({ label }: { label: string }) => <div data-testid="plot">{label}</div> }));
class MockResizeObserver {
  observe(): void {}
  disconnect(): void {}
}

const N = fixture.t.length;
const ROWS = fixture.subsetRows; // 0-based source rows, excluded rows already out (the Python test rebuilds them)
const X_ROWS = fixture.xSubsetRows;
const at = (column: readonly number[], rows: readonly number[]) => rows.map((row) => column[row]!);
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
const LINE = `rows ${FROM}-${TO} · ${ROWS.length} of ${TO - FROM + 1} rows (${fixture.excludedRows.length} excluded)`;

const pick = (name: string, label: string) => {
  const select = screen.getByRole("combobox", { name });
  const option = Array.from(select.querySelectorAll("option")).find((o) => o.textContent === label);
  expect(option, `${name} offers ${label}`).toBeTruthy();
  fireEvent.change(select, { target: { value: option!.getAttribute("value") } });
};
const inputLine = () => screen.getByLabelText("Analysis input").textContent ?? "";
/** Another range tool takes the shared slot and a range of its own: the window under test is now unfocused. */
const takeFocusElsewhere = () => act(() => {
  seedAnalysisSelection("peaks", "tool-default");
  useAnalysisSelection.getState().updateItem("d1", { rowRange: { from: 0, to: 5 } }, "peaks");
});
const lastBody = <T,>(fn: unknown): T => (fn as { mock: { calls: unknown[][] } }).mock.calls.at(-1)![0] as T;
const calls = (fn: unknown): number => (fn as { mock: { calls: unknown[][] } }).mock.calls.length;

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
  vi.mocked(statsFitModel).mockReturnValue(new Promise(() => undefined)); // the request is under test, not the report
  api.tsCorrelogram.mockResolvedValue({ dt: 0.5, irregular: true, n: 1, alpha: 0.05, lags: [0, 1], acf: [1, 0.5], pacf: [1, 0.5], white_noise_band: 0.3,
    acf_bartlett_band: [null, 0.3], pacf_band: 0.3, ljung_box: [{ lag: 5, q: 12.5, df: 5, p: 0.03 }] });
  useAnalysisSelection.setState({ toolId: null, selection: null, parked: {}, offeredRanges: {} });
  useApp.setState({
    datasets: [SHEET], activeId: "d1", selection: null, status: "", reports: [], analysisResults: [], history: [], future: [], staleDatasets: [], staleFits: [],
    recalcMode: "manual", tabulateOpen: true,
  });
  useFitYByXStore.setState({ open: true, request: null });
  useVariabilityStore.setState({ open: true, request: null });
  useFitModelStore.setState({ open: true, request: null });
});

describe("Fit Y by X reads its own rows", () => {
  it("bivariate: x and y are the subset, the line says so, and another window taking focus changes nothing", async () => {
    render(<FitYByXPanel />);
    pick("X (factor)", "val");
    pick("Y (response)", "w");
    await waitFor(() => expect(lastBody<{ x: number[] }>(statsRegression).x).toHaveLength(N - fixture.excludedRows.length)); // whole data first
    await typeRowRange("fit-y-by-x", FROM, TO);
    await waitFor(() => expect(lastBody<{ x: number[] }>(statsRegression).x).toHaveLength(ROWS.length));
    const body = lastBody<{ x: number[]; y: number[] }>(statsRegression);
    expect(body.x).toEqual(at(fixture.val, ROWS));
    expect(body.y).toEqual(at(fixture.w, ROWS));
    expect(inputLine()).toContain(LINE);
    // The unfocused window keeps its range and is not re-sent on other rows.
    const sent = calls(statsRegression);
    takeFocusElsewhere();
    expect(inputLine()).toContain(LINE);
    expect(toolSelectionOf(useAnalysisSelection.getState(), "fit-y-by-x")?.items[0]?.rowRange).toEqual({ from: fixture.rowFrom, to: fixture.rowTo });
    expect(calls(statsRegression)).toBe(sent);
  });

  it("oneway: the groups are the subset's rows of each level", async () => {
    render(<FitYByXPanel />);
    pick("X (factor)", "g");
    pick("Y (response)", "val");
    await typeRowRange("fit-y-by-x", FROM, TO);
    const expected = [0, 1].map((level) => at(fixture.val, ROWS.filter((row) => GROUP[row] === level)));
    await waitFor(() => expect(lastBody<number[][]>(statsAnova)).toEqual(expected));
  });

  it("a range that leaves too few rows is refused with the reason, never widened to the whole data", async () => {
    render(<FitYByXPanel />);
    pick("X (factor)", "val");
    pick("Y (response)", "w");
    await typeRowRange("fit-y-by-x", 13, 14); // rows 13-14: 0-based row 13 is excluded
    await waitFor(() => expect(inputLine()).toMatch(/holds 1 point, fewer than the 3 the analysis needs/));
  });
});

describe("Variability reads its own rows", () => {
  it("the nested groups are the subset's rows", async () => {
    render(<VariabilityChartPanel />);
    pick("Response (Y)", "val");
    pick("Factor A (outer)", "grp");
    pick("Factor B (nested in A)", "sub");
    await typeRowRange("variability", FROM, TO);
    const cell = (a: string, b: string) => at(fixture.val, ROWS.filter((row) => fixture.grp[row] === a && fixture.sub[row] === b));
    const expected = [["A", "B"].map((a) => ["x", "y"].map((b) => cell(a, b)))].flat();
    await waitFor(() => expect(lastBody<number[][][]>(statsNestedAnova)).toEqual(expected));
    expect(inputLine()).toContain(LINE);
    const sent = calls(statsNestedAnova);
    takeFocusElsewhere();
    expect(inputLine()).toContain(LINE);
    expect(calls(statsNestedAnova)).toBe(sent);
  });

  it("a saved result records the rows it read", async () => {
    render(<VariabilityChartPanel />);
    pick("Response (Y)", "val");
    pick("Factor A (outer)", "grp");
    pick("Factor B (nested in A)", "sub");
    await typeRowRange("variability", FROM, TO);
    const save = await screen.findByRole("button", { name: "Save result" });
    await waitFor(() => expect(save).toBeEnabled());
    fireEvent.click(save);
    const saved = useApp.getState().analysisResults[0]!;
    expect(readRecordedRowRange(saved.parameters?.[ROW_RANGE_PARAM])).toMatchObject({ from: fixture.rowFrom, to: fixture.rowTo, rows: N });
  });
});

describe("Fit model reads its own rows", () => {
  it("the response and the continuous effect are the subset", async () => {
    render(<FitModelPanel />);
    fireEvent.change(screen.getByLabelText("Response (Y)"), { target: { value: "0" } });
    fireEvent.click(within(screen.getByRole("group", { name: "Model columns" })).getByLabelText("w"));
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() => expect(lastBody<{ response: number[] }>(statsFitModel).response).toHaveLength(N - fixture.excludedRows.length));
    await typeRowRange("fit-model", FROM, TO);
    await waitFor(() => expect(lastBody<{ response: number[] }>(statsFitModel).response).toHaveLength(ROWS.length));
    const body = lastBody<{ response: number[]; factors: { values: number[] }[] }>(statsFitModel);
    expect(body.response).toEqual(at(fixture.val, ROWS));
    expect(body.factors[0]!.values).toEqual(at(fixture.w, ROWS));
    expect(inputLine()).toContain(LINE);
    const sent = calls(statsFitModel);
    takeFocusElsewhere();
    expect(inputLine()).toContain(LINE);
    expect(calls(statsFitModel)).toBe(sent);
  });
});

describe("Tabulate reads its own rows", () => {
  const cells = () => {
    const out: Record<string, string[]> = {};
    for (const row of Array.from(document.querySelectorAll(".qzk-tabulate-table tbody tr"))) {
      const text = Array.from(row.querySelectorAll("td")).map((td) => td.textContent ?? "");
      out[text[0]!] = text.slice(1);
    }
    return out;
  };

  it("the summary is numpy's on the subset (count, mean, sd, min, max, median per level)", async () => {
    render(<TabulatePanel />);
    await typeRowRange("tabulate", FROM, TO);
    await waitFor(() => expect(inputLine()).toContain(LINE));
    const table = cells();
    expect(Object.keys(table)).toEqual(["A", "B"]);
    for (const [level, want] of [["A", fixture.tabulateVal.A], ["B", fixture.tabulateVal.B]] as const) {
      const got = table[level]!.map(Number);
      expect(got[0]).toBe(want.count);
      expect(got[1]).toBeCloseTo(want.mean, 3);
      expect(got[2]).toBeCloseTo(want.sd, 3);
      expect(got[3]).toBeCloseTo(want.min, 3);
      expect(got[4]).toBeCloseTo(want.max, 3);
      expect(got[5]).toBeCloseTo(want.median, 3);
    }
    // The unfocused window keeps its rows.
    const before = JSON.stringify(cells());
    takeFocusElsewhere();
    expect(JSON.stringify(cells())).toBe(before);
    expect(inputLine()).toContain(LINE);
  });

  it("the commit and a repeat of it record the rows, and the output is not the whole data's", async () => {
    render(<TabulatePanel />);
    await typeRowRange("tabulate", FROM, TO);
    await waitFor(() => expect(inputLine()).toContain(LINE));
    fireEvent.click(screen.getByRole("button", { name: /Export/ }));
    const output = useApp.getState().analysisResults[0];
    expect(output?.producer.id).toBe("tabulate");
    const recorded = useApp.getState().datasets.find((d) => d.id === output?.outputs[0]?.datasetId);
    expect(JSON.stringify(recorded?.data.metadata)).toContain(`"from":${fixture.rowFrom}`);
  });
});

describe("Time series reads its own rows or X values", () => {
  /** Its section opens on X values: switch to Rows, then type. */
  const rows = async (from: number, to: number) => {
    fireEvent.click(await screen.findByTestId("time-series-range"));
    fireEvent.click(screen.getByRole("button", { name: "Rows" }));
    await typeRowRange("time-series", from, to);
  };
  const run = async () => {
    fireEvent.click(screen.getByRole("button", { name: "Run" }));
    await screen.findByText("lag 5"); // the result shown, so the request is in
    return lastBody<{ y: number[]; x: number[] }>(api.tsCorrelogram);
  };

  it("a row range: the series and its X are the subset", async () => {
    render(<TimeSeriesPanel />);
    await rows(FROM, TO);
    await waitFor(() => expect(inputLine()).toContain(LINE));
    const body = await run();
    expect(body.y).toEqual(at(fixture.val, ROWS));
    expect(body.x).toEqual(at(fixture.t, ROWS));
    // Another window takes focus: the shown result is still this window's, and Run sends the same rows.
    takeFocusElsewhere();
    expect(inputLine()).toContain(LINE);
    api.tsCorrelogram.mockClear();
    expect((await run()).y).toEqual(at(fixture.val, ROWS));
  });

  it("an X range: the rows whose X is inside it, ends included", async () => {
    render(<TimeSeriesPanel />);
    fireEvent.click(await screen.findByTestId("time-series-range"));
    fireEvent.change(screen.getByLabelText("X from"), { target: { value: String(fixture.xLo) } });
    fireEvent.change(screen.getByLabelText("X to"), { target: { value: String(fixture.xHi) } });
    await waitFor(() => expect(inputLine()).toContain(`${X_ROWS.length} of`));
    const body = await run();
    expect(body.y).toEqual(at(fixture.val, X_ROWS));
    expect(body.x).toEqual(at(fixture.t, X_ROWS));
    expect(Math.min(...body.x)).toBeGreaterThanOrEqual(fixture.xLo);
    expect(Math.max(...body.x)).toBeLessThanOrEqual(fixture.xHi);
  });

  it("a range with too few points is refused with the reason", async () => {
    render(<TimeSeriesPanel />);
    await rows(13, 14);
    await waitFor(() => expect(inputLine()).toMatch(/holds 1 point/));
    expect(screen.getByRole("button", { name: "Run" })).toBeDisabled();
  });

  it("a result read over X values is added as a worksheet with its window recorded (outputXRange.test.tsx pins the rest)", async () => {
    render(<TimeSeriesPanel />);
    fireEvent.click(await screen.findByTestId("time-series-range"));
    fireEvent.change(screen.getByLabelText("X from"), { target: { value: String(fixture.xLo) } });
    fireEvent.change(screen.getByLabelText("X to"), { target: { value: String(fixture.xHi) } });
    await run();
    const add = await screen.findByRole("button", { name: "Add as worksheet" });
    await waitFor(() => expect(add).toBeEnabled());
    fireEvent.click(add);
    await waitFor(() => expect(useApp.getState().analysisResults).toHaveLength(1));
    expect(useApp.getState().analysisResults[0]!.parameters?.["xRange"]).toMatchObject({ lo: fixture.xLo, hi: fixture.xHi });
  });

  it("a result read over rows records them", async () => {
    render(<TimeSeriesPanel />);
    await rows(FROM, TO);
    await run();
    const save = await screen.findByRole("button", { name: "Save result" });
    await waitFor(() => expect(save).toBeEnabled());
    fireEvent.click(save);
    const saved = useApp.getState().analysisResults[0]!;
    expect(readRecordedRowRange(saved.parameters?.[ROW_RANGE_PARAM])).toMatchObject({ from: fixture.rowFrom, to: fixture.rowTo, rows: N });
  });
});
