// Fit model's X range on ONE chosen continuous predictor (docs/analysis_range_contract.md), driven through the real
// window: the range section's picker lists the model's continuous predictors, a typed X window applies to the rows whose
// chosen predictor lies in it, the saved result records the predictor, and "Edit / rerun" puts the window back on it.
//
// The data and subsets are tests/fixtures/wire/range_fit_model_x.json, shared with tests/test_range_fit_model_x.py: that
// test rebuilds every subset from the raw columns and checks the server's fit of exactly those rows against statsmodels OLS
// (to 1e-8), so here the request the window sends is compared with the fixture's subset rows, never with a value the
// code under test produced.

import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { statsFitModel, type FitModelResponse } from "../../../lib/api/statsModel";
import type { AnalysisResult } from "../../../lib/analysisResult";
import { fitModelRecipe } from "../../../lib/fitModelRecipe";
import { ROW_RANGE_PARAM } from "../../../lib/inputRowRange";
import { INPUTS_PARAM } from "../../../lib/resultInputsRecord";
import { readRecordedXRange, X_RANGE_PARAM } from "../../../lib/savedXRange";
import type { Dataset } from "../../../lib/types";
import { toolSelectionOf, useAnalysisSelection } from "../../../store/analysisSelection";
import { useFitModelStore } from "../../../store/fitModel";
import { reopenSnapshotOnWindow } from "../../../store/recordedFitModelRange";
import { useApp } from "../../../store/useApp";
import fixture from "../../../../../tests/fixtures/wire/range_fit_model_x.json";
import FitModelPanel from "../fitmodel/FitModelPanel";

vi.mock("../../../lib/api/statsModel", async (importOriginal) => ({ ...(await importOriginal<typeof import("../../../lib/api/statsModel")>()), statsFitModel: vi.fn() }));
vi.mock("../SmallUPlot", () => ({ default: ({ label }: { label: string }) => <div data-testid="plot">{label}</div> }));
class MockResizeObserver {
  observe(): void {}
  disconnect(): void {}
}

const N = fixture.t.length;
const VIEW = N - fixture.excludedRows.length;
const A_ROWS = fixture.aSubsetRows;
const B_ROWS = fixture.bSubsetRows;
const VIEW_ROWS = Array.from({ length: N }, (_v, i) => i).filter((r) => !fixture.excludedRows.includes(r));
const at = (column: readonly number[], rows: readonly number[]) => rows.map((row) => column[row]!);
const SHEET: Dataset = {
  id: "d1", name: "fm-x.csv", excludedRows: fixture.excludedRows,
  data: {
    time: fixture.t, values: fixture.t.map((_t, i) => [fixture.y[i]!, fixture.a[i]!, fixture.b[i]!]),
    labels: ["y", "a", "b"], units: ["", "", ""], metadata: { x_column_name: "t" },
  },
};

function fitFor(n: number): FitModelResponse {
  return {
    response: "y", n, n_dropped_missing: 0,
    summary: { r2: 0.9, adj_r2: 0.88, rmse: 0.3, mean_response: 5, n },
    anova: [
      { source: "Model", df: 2, ss: 9, ms: 4.5, f: 30, p: 0.001 },
      { source: "Error", df: n - 3, ss: 1, ms: 0.1, f: null, p: null },
      { source: "C. Total", df: n - 1, ss: 10, ms: null, f: null, p: null },
    ],
    parameter_estimates: [
      { term: "Intercept", estimate: 1, se: 0.1, t: 10, p: 0.001, lower: 0.5, upper: 1.5 },
      { term: "a", estimate: 2, se: 0.1, t: 20, p: 0.001, lower: 1.5, upper: 2.5 },
      { term: "b", estimate: -0.3, se: 0.1, t: -3, p: 0.01, lower: -0.5, upper: -0.1 },
    ],
    effect_tests: [{ effect: "a", nparm: 1, df: 1, ss: 8, f: 40, p: 0.001 }, { effect: "b", nparm: 1, df: 1, ss: 1, f: 4, p: 0.05 }],
    ls_means: [], predicted: Array.from({ length: n }, () => 5), residual: Array.from({ length: n }, () => 0.01),
    se_fit: Array.from({ length: n }, () => 0.1), t_crit: 2.1, leverage_plots: [],
    alpha: 0.05, center_polynomials: false,
    model: { response: "y", factors: [], terms: [["a"], ["b"]], center_polynomials: false, parameters: [], coefficients: [], covariance: [], df_error: n - 3, rmse: 0.3 },
  };
}

type Body = { response: number[]; factors: { name: string; values: number[] }[] };
const lastBody = (): Body => vi.mocked(statsFitModel).mock.calls.at(-1)![0] as unknown as Body;
const sentSizes = (): number[] => vi.mocked(statsFitModel).mock.calls.map((c) => (c[0] as unknown as Body).response.length);
const inputLine = () => screen.getByLabelText("Analysis input").textContent ?? "";
const slot = () => toolSelectionOf(useAnalysisSelection.getState(), "fit-model")?.items[0];
const check = (name: string) => fireEvent.click(within(screen.getByRole("group", { name: "Model columns" })).getByLabelText(name));
const status = () => useApp.getState().status;
const picker = () => screen.getByRole("combobox", { name: "X range on" }) as HTMLSelectElement;

function buildModel() {
  fireEvent.change(screen.getByLabelText("Response (Y)"), { target: { value: "0" } });
  check("a");
  check("b");
  fireEvent.click(screen.getByRole("button", { name: "Add" }));
}
async function openRange() {
  const header = await screen.findByTestId("fit-model-range");
  if (header.getAttribute("aria-expanded") !== "true") fireEvent.click(header);
}
const typeX = (lo: number, hi: number) => {
  fireEvent.change(screen.getByLabelText("X from"), { target: { value: String(lo) } });
  fireEvent.change(screen.getByLabelText("X to"), { target: { value: String(hi) } });
};
const pickPredictor = (label: string) => {
  const option = Array.from(picker().querySelectorAll("option")).find((o) => o.textContent === label);
  expect(option, `the picker offers ${label}`).toBeTruthy();
  fireEvent.change(picker(), { target: { value: option!.getAttribute("value") } });
};
async function fitted(rows: readonly unknown[]) {
  await waitFor(() => expect(lastBody().response).toHaveLength(rows.length));
}
const savedResult = (): AnalysisResult => useApp.getState().analysisResults[0]!;
async function saveOne(): Promise<AnalysisResult> {
  await screen.findByText("Fit Model: standard least squares");
  fireEvent.click(screen.getByRole("button", { name: "Save result" }));
  return savedResult();
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  vi.mocked(statsFitModel).mockImplementation(async (body) => fitFor(body.response.length));
  useAnalysisSelection.setState({ toolId: null, selection: null, parked: {}, offeredRanges: {} });
  useApp.setState({
    datasets: [SHEET], activeId: "d1", selection: null, status: "", reports: [], analysisResults: [], history: [], future: [],
    staleDatasets: [], staleFits: [], xKey: null, exchangeXY: false,
  });
  useFitModelStore.setState({ open: true, request: null, pendingRangeColumn: null });
});

describe("Fit model's X range picker", () => {
  it("lists the continuous predictors of the model, and is rows only while there is none", async () => {
    render(<FitModelPanel />);
    await openRange();
    // No model yet: no predictor to read an X window on, so only worksheet rows.
    expect(screen.queryByLabelText("X from")).toBeNull();
    expect(screen.queryByRole("combobox", { name: "X range on" })).toBeNull();
    buildModel();
    await waitFor(() => expect(picker()).toBeTruthy());
    expect(Array.from(picker().querySelectorAll("option")).map((o) => o.textContent)).toEqual(["a", "b"]); // not the response, not the X column
    expect(screen.getByLabelText("X from")).toBeTruthy();
  });
});

describe("Fit model reads the rows whose chosen predictor lies in the X window", () => {
  it("a typed window on a sends exactly the fixture's subset, and another predictor starts a new window", async () => {
    render(<FitModelPanel />);
    buildModel();
    await fitted(VIEW_ROWS);
    expect(lastBody().response).toEqual(at(fixture.y, VIEW_ROWS));
    await openRange();
    typeX(fixture.aLo, fixture.aHi);
    await fitted(A_ROWS);
    expect(lastBody().response).toEqual(at(fixture.y, A_ROWS));
    expect(lastBody().factors.map((f) => f.values)).toEqual([at(fixture.a, A_ROWS), at(fixture.b, A_ROWS)]);
    expect(inputLine()).toContain(`${A_ROWS.length} of ${N} rows`);
    expect(inputLine()).toContain(`X ${fixture.aLo}–${fixture.aHi}`);
    expect(slot()).toMatchObject({ rangeCol: 1, range: { lo: fixture.aLo, hi: fixture.aHi } });
    expect(screen.getByTestId("fit-model-range").textContent).toContain(`X ${fixture.aLo} – ${fixture.aHi}`);

    // Another predictor: the numbers were a's, so the window is cleared (the fit is on every row again) and b starts empty.
    pickPredictor("b");
    expect(slot()).toMatchObject({ rangeCol: 2, range: null });
    await fitted(VIEW_ROWS);
    typeX(fixture.bLo, fixture.bHi);
    await fitted(B_ROWS);
    expect(lastBody().response).toEqual(at(fixture.y, B_ROWS));
    expect(lastBody().factors.map((f) => f.values)).toEqual([at(fixture.a, B_ROWS), at(fixture.b, B_ROWS)]);
    expect(slot()).toMatchObject({ rangeCol: 2 });
  });

  it("a window that leaves too few rows is refused with the reason, and nothing is sent on other rows", async () => {
    render(<FitModelPanel />);
    buildModel();
    await fitted(VIEW_ROWS);
    await openRange();
    const before = sentSizes().length;
    typeX(1000, 2000);
    await waitFor(() => expect(inputLine()).toMatch(/Fit model range/i));
    expect(sentSizes().length).toBe(before);
    fireEvent.click(screen.getByRole("button", { name: "Whole data" }));
    await waitFor(() => expect(sentSizes().length).toBeGreaterThan(before));
    expect(lastBody().response).toHaveLength(VIEW);
  });

  it("removing the predictor from the model refuses the fit; it never widens or moves to another predictor", async () => {
    render(<FitModelPanel />);
    buildModel();
    await openRange();
    pickPredictor("b");
    typeX(fixture.bLo, fixture.bHi);
    await fitted(B_ROWS);
    const before = sentSizes().length;
    fireEvent.click(within(screen.getByRole("group", { name: "Model effects" })).getByLabelText("b"));
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(inputLine()).toMatch(/column this tool no longer reads/));
    expect(sentSizes().length).toBe(before);
    expect(slot()).toMatchObject({ rangeCol: 2, range: { lo: fixture.bLo, hi: fixture.bHi } }); // untouched
    expect(picker().selectedOptions[0]!.textContent).toMatch(/^b \(not a continuous predictor/);
  });

  it("the plot's drag fills the window only while the plot's X is the chosen predictor", async () => {
    render(<FitModelPanel />);
    buildModel();
    await openRange();
    const drag = screen.getByRole("button", { name: "Drag on plot" });
    expect(drag).toBeDisabled(); // the plot shows the worksheet X (t), the predictor is a
    expect(drag.getAttribute("title")).toMatch(/the plot's X is t, this tool reads a/);
    act(() => useApp.setState({ xKey: 1 })); // the plot's X is column a
    await waitFor(() => expect(screen.getByRole("button", { name: "Drag on plot" })).toBeEnabled());
    pickPredictor("b");
    await waitFor(() => expect(screen.getByRole("button", { name: "Drag on plot" })).toBeDisabled());
  });
});

describe("a saved Fit model result records the predictor", () => {
  it("is saved with its window, the column and the rows read, and is keyed by them", async () => {
    render(<FitModelPanel />);
    buildModel();
    await openRange();
    typeX(fixture.aLo, fixture.aHi);
    await fitted(A_ROWS);
    const result = await saveOne();
    expect(readRecordedXRange(result.parameters?.[X_RANGE_PARAM])).toEqual({ lo: fixture.aLo, hi: fixture.aHi, xName: "a", col: 1 });
    expect(result.parameters?.[ROW_RANGE_PARAM]).toBeUndefined();
    expect((result.parameters?.[INPUTS_PARAM] as { items: unknown[] }).items[0]).toMatchObject({ rows: N, includedRows: A_ROWS.length });
    // The same window reads as saved.
    await waitFor(() => expect(screen.getByRole("button", { name: "Save result" })).toBeDisabled());
  });

  it("the same numbers on the OTHER predictor are a different result", async () => {
    render(<FitModelPanel />);
    buildModel();
    await openRange();
    typeX(0, 10); // every a lies in 0..10: the window keeps all rows; on b it keeps only b >= 0
    await saveOne();
    await waitFor(() => expect(screen.getByRole("button", { name: "Save result" })).toBeDisabled());
    pickPredictor("b");
    typeX(0, 10);
    await waitFor(() => expect(screen.getByRole("button", { name: "Save result" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Save result" }));
    expect(useApp.getState().analysisResults).toHaveLength(2);
    expect(useApp.getState().analysisResults.map((r) => readRecordedXRange(r.parameters?.[X_RANGE_PARAM])?.col)).toEqual([1, 2]);
  });

  it("Save as worksheet refuses under an X window (an output records rows only), and says why", async () => {
    render(<FitModelPanel />);
    buildModel();
    await openRange();
    typeX(fixture.aLo, fixture.aHi);
    await fitted(A_ROWS);
    await screen.findByText("Fit Model: standard least squares");
    fireEvent.click(within(screen.getByRole("region", { name: "Save columns" })).getByRole("button", { expanded: false }));
    fireEvent.click(screen.getByRole("button", { name: "Save as worksheet" }));
    expect(useApp.getState().datasets).toHaveLength(1);
    expect(status()).toMatch(/X range/);
  });
});

describe("Edit / rerun puts the window back on the recorded predictor", () => {
  async function savedOnB(): Promise<AnalysisResult> {
    const view = render(<FitModelPanel />);
    buildModel();
    await openRange();
    pickPredictor("b");
    typeX(fixture.bLo, fixture.bHi);
    await fitted(B_ROWS);
    const result = await saveOne();
    view.unmount();
    return result;
  }
  const openTool = (result: AnalysisResult) => () => {
    useFitModelStore.getState().openWith(fitModelRecipe(result, SHEET)!);
    return true;
  };
  const resetSlot = () => useAnalysisSelection.setState({ toolId: null, selection: null, parked: {}, offeredRanges: {} });

  it("a tool that is open takes the recorded window on the recorded predictor, not the picker's first", async () => {
    const result = await savedOnB();
    resetSlot();
    render(<FitModelPanel />);
    buildModel(); // the picker defaults to a
    await fitted(VIEW_ROWS);
    await openRange();
    typeX(0, 3);
    vi.mocked(statsFitModel).mockClear();
    let opened = false;
    act(() => { opened = reopenSnapshotOnWindow(result, openTool(result), () => true); });
    expect(opened).toBe(true);
    await fitted(B_ROWS);
    expect(slot()).toMatchObject({ rangeCol: 2, range: { lo: fixture.bLo, hi: fixture.bHi } });
    expect(lastBody().response).toEqual(at(fixture.y, B_ROWS));
    expect(picker().selectedOptions[0]!.textContent).toBe("b");
    expect(status()).toContain("recorded X");
    expect(useFitModelStore.getState().pendingRangeColumn).toBeNull();
  });

  it("a tool that was closed never computes on other rows while it opens", async () => {
    const result = await savedOnB();
    resetSlot();
    vi.mocked(statsFitModel).mockClear();
    let opened = false;
    act(() => {
      opened = reopenSnapshotOnWindow(result, () => { openTool(result)(); render(<FitModelPanel />); return true; }, () => false);
    });
    expect(opened).toBe(true);
    await fitted(B_ROWS);
    expect(new Set(sentSizes())).toEqual(new Set([B_ROWS.length])); // never the whole data, never another column's rows
    expect(slot()).toMatchObject({ rangeCol: 2 });
  });

  it("refuses, opening nothing, when the predictor's column is gone, renamed, or the data changed", async () => {
    const result = await savedOnB();
    const open = vi.fn(() => true);
    // Renamed: column 3 is now another column.
    useApp.setState({ datasets: [{ ...SHEET, data: { ...SHEET.data, labels: ["y", "a", "c"] } }] });
    expect(reopenSnapshotOnWindow(result, open, () => true)).toBe(false);
    expect(status()).toMatch(/Reopen in tool:.*\(“b”\) is no longer column 3.*it is “c”/);
    // Gone: the sheet has fewer columns.
    useApp.setState({ datasets: [{ ...SHEET, data: { ...SHEET.data, labels: ["y", "a"], values: SHEET.data.values.map((r) => r.slice(0, 2)) } }] });
    expect(reopenSnapshotOnWindow(result, open, () => true)).toBe(false);
    expect(status()).toMatch(/Reopen in tool:.*\(“b”\) is no longer column 3/);
    // Changed rows: the span may now be other points.
    useApp.setState({ datasets: [{ ...SHEET, data: { ...SHEET.data, values: SHEET.data.values.map((r, i) => (i === 7 ? [r[0]! + 1, r[1]!, r[2]!] : r)) } }] });
    expect(reopenSnapshotOnWindow(result, open, () => true)).toBe(false);
    expect(status()).toMatch(/has changed since this result was saved/);
    expect(open).not.toHaveBeenCalled();
    expect(useFitModelStore.getState().pendingRangeColumn).toBeNull();
  });
});
