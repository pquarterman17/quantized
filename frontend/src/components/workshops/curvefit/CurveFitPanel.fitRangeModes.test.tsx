// The Fit range reaches every fit mode, not only the library-model fit: an own
// equation, a global (multi-series) fit with one shared X range and a per-series
// override, a batch over several worksheets, and a By (factor-level) run. Each test
// drives the Curve Fit window's own controls and compares the points that reach
// the fit with the subset worked out here.

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { captureAnalysisSelection } from "../../../lib/analysisSelection";
import { fitModel } from "../../../lib/api";
import { fitEquation, listFitModels, validateEquation } from "../../../lib/api/curvefit";
import { fitBands } from "../../../lib/api/fitStats";
import { globalFitJob, type GlobalFitResult } from "../../../lib/api/globalFit";
import { registerAnalysisResult } from "../../../store/analysisResultActions";
import { rowsFromModel } from "../../../lib/fitParams";
import { pollJob } from "../../../lib/jobs";
import type { Dataset } from "../../../lib/types";
import { useAnalysisSelection } from "../../../store/analysisSelection";
import { usePendingOps } from "../../../store/pendingOps";
import { useApp } from "../../../store/useApp";
import CurveFitBatchSection from "./CurveFitBatchSection";
import CurveFitPanel from "./CurveFitPanel";
import { useExtendCurve } from "./useExtendFitCurve";

vi.mock("../../../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api")>()),
  fitModel: vi.fn(),
  fetchBookData: vi.fn(),
  reportEmit: vi.fn(),
}));
vi.mock("../../../lib/api/curvefit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api/curvefit")>()),
  autoGuess: vi.fn(),
  listFitModels: vi.fn(),
  validateEquation: vi.fn(),
  fitEquation: vi.fn(),
  bootstrapFit: vi.fn(),
}));
vi.mock("../../../lib/api/fitStats", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api/fitStats")>()),
  fitBands: vi.fn(async (req: { x: number[]; params: number[] }) => ({ yFit: req.x.map((x) => req.params[0]! * x + req.params[1]!) })),
}));
vi.mock("../../../lib/api/globalFit", () => ({ globalFitJob: vi.fn() }));
vi.mock("../../../lib/jobs", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/jobs")>()),
  pollJob: vi.fn(),
  cancelJob: vi.fn(),
}));
vi.mock("../../../store/analysisResultActions", () => ({ registerAnalysisResult: vi.fn() }));

const realResolve = useApp.getState().resolveDataset;
const T = Array.from({ length: 12 }, (_, i) => i); // X 0..11, rows 1..12
const sheet = (id: string, extra: Partial<Dataset> = {}): Dataset => ({
  id, name: `${id}.csv`, ...extra,
  data: { time: T, values: T.map((t) => [t < 6 ? 0 : 1, 2 * t + 1, 3 * t]), labels: ["grp", "A", "B"], units: ["", "", ""], metadata: {} },
});
const LINEAR = { name: "Linear", category: "polynomial", paramNames: ["m", "b"], nParams: 2, p0: [1, 0], lb: [], ub: [] };

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  vi.mocked(listFitModels).mockResolvedValue({ models: [LINEAR] });
  vi.mocked(fitModel).mockImplementation((async (req: { x: number[] }) => ({
    params: [2, 1], errors: [0.1, 0.2], R2: 0.98, RMSE: 0.5, nPoints: req.x.length, yFit: req.x.map(() => 0),
  })) as never);
  vi.mocked(validateEquation).mockResolvedValue({ ok: true, params: ["m", "b"] });
  vi.mocked(fitEquation).mockImplementation((async (req: { x: number[] }) => ({
    params: [2, 1], paramNames: ["m", "b"], yFit: req.x.map(() => 0), nPoints: req.x.length,
  })) as never);
  useAnalysisSelection.getState().clear();
  useApp.setState({
    datasets: [sheet("d1")], activeId: "d1", selectedIds: [], xKey: null, yKeys: [1], seriesOrder: null, errKeys: {},
    fitOverlay: null, curveFitOpen: true, xLim: null, plotTool: "pointer", regionPicked: null, selection: null,
    qfitRoi: null, qfitRoiFor: null, integral: null, analysisResults: [], history: [], future: [], resolveDataset: realResolve,
  });
  useExtendCurve.getState().set(false);
});

const calls = (fn: unknown): number => vi.mocked(fn as (...a: unknown[]) => unknown).mock.calls.length;
const header = () => screen.getByTestId("cf-fit-range");
const open = () => fireEvent.click(header());
const type = (name: string, value: string) => fireEvent.change(screen.getByLabelText(name), { target: { value } });

async function customEquation() {
  render(<CurveFitPanel />);
  await screen.findAllByRole("option", { name: "Linear" });
  fireEvent.change(screen.getByRole("combobox", { name: /model/i }), { target: { value: "custom:" } });
  fireEvent.change(await screen.findByPlaceholderText("y = a*exp(-x/t) + c"), { target: { value: "m*x + b" } });
  await screen.findByLabelText("guess m");
}
const equationX = (): number[] => (vi.mocked(fitEquation).mock.calls.at(-1)![0] as { x: number[] }).x;

describe("own equation fit", () => {
  it("fits the typed X range only", async () => {
    await customEquation();
    open();
    type("X from", "3");
    type("X to", "7");
    fireEvent.click(screen.getByRole("button", { name: "Fit" }));
    await waitFor(() => expect(calls(fitEquation)).toBeGreaterThan(0));
    expect(equationX()).toEqual([3, 4, 5, 6, 7]);
  });

  it("fits the typed rows only; an excluded row inside the rows stays out", async () => {
    act(() => useApp.setState({ datasets: [sheet("d1", { excludedRows: [4] })] }));
    await customEquation();
    open();
    fireEvent.click(screen.getByRole("button", { name: "Rows" }));
    type("Row from", "3");
    type("Row to", "7");
    fireEvent.click(screen.getByRole("button", { name: "Fit" }));
    await waitFor(() => expect(calls(fitEquation)).toBeGreaterThan(0));
    expect(equationX()).toEqual([2, 3, 5, 6]); // rows 3..7 are X 2..6; row 5 (X 4) is excluded
  });

  it("refuses a range with too few points for the free parameters, and says why", async () => {
    await customEquation();
    open();
    type("X from", "3");
    type("X to", "3.5"); // one point
    fireEvent.click(screen.getByRole("button", { name: "Fit" }));
    expect(await screen.findByText(/fewer than the model's 2 free parameters/)).toBeInTheDocument();
    expect(vi.mocked(fitEquation)).not.toHaveBeenCalled();
  });
});

const FIT: GlobalFitResult = {
  paramNames: ["m", "b"], params: [[2, 1], [3, 0]], errors: [[0, 0], [0, 0]], shared: [], yFit: [[], []],
  R2: [1, 1], RMSE: [0, 0], chiSqRed: 1, nTotal: 0, nFree: 4, exitFlag: 1,
};

describe("global fit", () => {
  it("one shared X range, and a series given its own rows", async () => {
    vi.mocked(globalFitJob).mockResolvedValue({ job_id: "j1" });
    vi.mocked(pollJob).mockResolvedValue(FIT);
    act(() => useApp.setState({ yKeys: [1, 2] }));
    render(<CurveFitPanel />);
    await screen.findAllByRole("option", { name: "Linear" });
    open();
    type("X from", "2");
    type("X to", "6");
    fireEvent.click(screen.getByRole("button", { name: "Global fit" }));
    open(); // the section is rebuilt for this mode, closed
    // the Rows form is on in Global fit: a row window is shared by position (a separate test drives it)
    expect(screen.getByRole("button", { name: "Rows" })).toBeEnabled();
    fireEvent.change(await screen.findByLabelText("Own range for B"), { target: { value: "rows" } });
    type("B from", "9");
    type("B to", "12");
    fireEvent.click(screen.getByRole("button", { name: "Fit globally" }));
    await waitFor(() => expect(calls(globalFitJob)).toBeGreaterThan(0));
    const sets = vi.mocked(globalFitJob).mock.calls[0]![0].datasets;
    expect(sets[0]!.x).toEqual([2, 3, 4, 5, 6]); // A: the shared X range
    expect(sets[1]!.x).toEqual([8, 9, 10, 11]); // B: its own rows 9..12
    expect(sets[1]!.y).toEqual([24, 27, 30, 33]);
  });

  it("one shared row window: every series reads the same rows, the header says so, and the run goes stale when it moves", async () => {
    vi.mocked(globalFitJob).mockResolvedValue({ job_id: "j1" });
    vi.mocked(pollJob).mockResolvedValue(FIT);
    act(() => useApp.setState({ yKeys: [1, 2] }));
    render(<CurveFitPanel />);
    await screen.findAllByRole("option", { name: "Linear" });
    fireEvent.click(screen.getByRole("button", { name: "Global fit" }));
    open();
    fireEvent.click(screen.getByRole("button", { name: "Rows" }));
    type("Row from", "3");
    type("Row to", "7");
    expect(screen.getByText(/Fit range per series \(shared: rows 3 – 7\)/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Fit globally" }));
    await waitFor(() => expect(calls(globalFitJob)).toBeGreaterThan(0));
    const sets = vi.mocked(globalFitJob).mock.calls[0]![0].datasets;
    expect(sets[0]!.x).toEqual([2, 3, 4, 5, 6]); // rows 3..7 of A
    expect(sets[1]!.x).toEqual([2, 3, 4, 5, 6]); // and of B: the same rows, read as the header says
    expect(sets[1]!.y).toEqual([6, 9, 12, 15, 18]);
  });

  it("a shared row window past the end of a series' worksheet is refused by name, nothing is fitted", async () => {
    vi.mocked(globalFitJob).mockResolvedValue({ job_id: "j1" });
    act(() => useApp.setState({ yKeys: [1, 2] }));
    render(<CurveFitPanel />);
    await screen.findAllByRole("option", { name: "Linear" });
    fireEvent.click(screen.getByRole("button", { name: "Global fit" }));
    open();
    fireEvent.click(screen.getByRole("button", { name: "Rows" }));
    type("Row from", "10");
    type("Row to", "20");
    fireEvent.click(screen.getByRole("button", { name: "Fit globally" }));
    expect((await screen.findAllByText(/is beyond the worksheet's 12 rows/)).length).toBeGreaterThan(0);
    expect(vi.mocked(globalFitJob)).not.toHaveBeenCalled();
  });

  it("refuses a series override that is not a valid range", async () => {
    act(() => useApp.setState({ yKeys: [1, 2] }));
    render(<CurveFitPanel />);
    await screen.findAllByRole("option", { name: "Linear" });
    fireEvent.click(screen.getByRole("button", { name: "Global fit" }));
    fireEvent.change(await screen.findByLabelText("Own range for A"), { target: { value: "x" } });
    type("A from", "9");
    type("A to", "4");
    fireEvent.click(screen.getByRole("button", { name: "Fit globally" }));
    expect(await screen.findAllByText(/must be below its To/)).not.toHaveLength(0);
    expect(vi.mocked(globalFitJob)).not.toHaveBeenCalled();
  });
});

describe("batch over several worksheets", () => {
  async function run(setup: () => void) {
    const datasets = ["a", "b", "c"].map((id) => sheet(id));
    useApp.setState({
      datasets, activeId: "a", selectedIds: ["a", "b", "c"],
      resolveDataset: async (id: string) => datasets.find((d) => d.id === id),
    });
    const selection = captureAnalysisSelection({
      datasets, activeId: "a", selectedIds: ["a", "b", "c"], xKey: null, yKeys: [1], seriesOrder: null, errKeys: {}, selection: null, range: null,
    }, "library");
    useAnalysisSelection.setState({ toolId: "curvefit", selection });
    setup();
    usePendingOps.setState({ ops: [] });
    render(<CurveFitBatchSection modelName="Linear" model={LINEAR} paramRows={rowsFromModel(LINEAR)} weightMode="none" manualKey={null} />);
    fireEvent.click(screen.getByRole("button", { name: "Run Curve Fit (Linear) batch" }));
    await waitFor(() => expect(usePendingOps.getState().ops).toHaveLength(0));
  }
  const xs = () => vi.mocked(fitModel).mock.calls.map(([req]) => (req as unknown as { x: number[] }).x);

  it("every worksheet is fitted over the shared X range", async () => {
    await run(() => useAnalysisSelection.getState().updateItem("a", { range: { lo: 4, hi: 7, source: "typed" } }));
    expect(xs()).toEqual([[4, 5, 6, 7], [4, 5, 6, 7], [4, 5, 6, 7]]);
  });

  it("a row window is read on EVERY worksheet (rows 3 to 7 of each), and the saved record names them", async () => {
    await run(() => useAnalysisSelection.getState().updateItem("a", { rowRange: { from: 2, to: 6 } }));
    expect(xs()).toEqual([[2, 3, 4, 5, 6], [2, 3, 4, 5, 6], [2, 3, 4, 5, 6]]);
    const saved = vi.mocked(registerAnalysisResult).mock.calls.at(-1)![0] as unknown as { parameters: { selection: { items: { datasetId: string; rowRuns: string }[] } } };
    // The record claims exactly the rows read: every sheet, not only the one the section was edited on.
    expect(saved.parameters.selection.items.map((i) => [i.datasetId, i.rowRuns])).toEqual([["a", "2-6"], ["b", "2-6"], ["c", "2-6"]]);
  });

  it("a worksheet too short for the shared window is refused by name and nothing runs", async () => {
    const datasets = [sheet("a"), { ...sheet("b"), data: { ...sheet("b").data, time: T.slice(0, 5), values: sheet("b").data.values.slice(0, 5) } }];
    useApp.setState({ datasets, activeId: "a", selectedIds: ["a", "b"], resolveDataset: async (id: string) => datasets.find((d) => d.id === id) });
    useAnalysisSelection.setState({ toolId: "curvefit", selection: captureAnalysisSelection({
      datasets, activeId: "a", selectedIds: ["a", "b"], xKey: null, yKeys: [1], seriesOrder: null, errKeys: {}, selection: null, range: null,
    }, "library") });
    useAnalysisSelection.getState().updateItem("a", { rowRange: { from: 2, to: 8 } });
    render(<CurveFitBatchSection modelName="Linear" model={LINEAR} paramRows={rowsFromModel(LINEAR)} weightMode="none" manualKey={null} />);
    expect((await screen.findAllByText(/is beyond the worksheet's 5 rows/)).length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Run Curve Fit (Linear) batch" })).toBeDisabled();
    expect(vi.mocked(fitModel)).not.toHaveBeenCalled();
  });
});

describe("By (factor-level) fits", () => {
  const levelsX = () => vi.mocked(fitModel).mock.calls.map(([req]) => (req as unknown as { x: number[] }).x).sort((a, b) => a[0]! - b[0]!);

  it("fit every level over the typed X range", async () => {
    render(<CurveFitPanel />);
    fireEvent.change(await screen.findByLabelText("By (optional)"), { target: { value: "0" } });
    await waitFor(() => expect(calls(fitModel)).toBe(2));
    vi.mocked(fitModel).mockClear();
    open();
    type("X from", "4");
    type("X to", "7");
    // Changed on purpose: a lower limit alone is already a range (to the data's last X), so the first box refits too;
    // the fits that matter are the last two, over 4..7.
    await waitFor(() => expect(calls(fitModel)).toBeGreaterThanOrEqual(2));
    await waitFor(() => expect(levelsX()).toEqual(expect.arrayContaining([[4, 5], [6, 7]]))); // level 0 (X < 6) and level 1 (X >= 6), each cut to 4..7
  });

  it("fit every level over the typed rows", async () => {
    render(<CurveFitPanel />);
    fireEvent.change(await screen.findByLabelText("By (optional)"), { target: { value: "0" } });
    await waitFor(() => expect(calls(fitModel)).toBe(2));
    vi.mocked(fitModel).mockClear();
    open();
    fireEvent.click(screen.getByRole("button", { name: "Rows" }));
    type("Row from", "5");
    type("Row to", "8");
    await waitFor(() => expect(calls(fitModel)).toBe(2));
    expect(levelsX()).toEqual([[4, 5], [6, 7]]); // rows 5..8 are X 4..7
  });
});

describe("the curve extended across all the data", () => {
  const overlayY = () => useApp.getState().fitOverlay?.y;
  const FULL = T.map((t) => 2 * t + 1);

  it("own equation: drawn over the fitted range, then evaluated on every row by the equation's own evaluator", async () => {
    await customEquation();
    open();
    type("X from", "3");
    type("X to", "7");
    fireEvent.click(screen.getByRole("button", { name: "Fit" }));
    await waitFor(() => expect(calls(fitEquation)).toBeGreaterThan(0));
    await waitFor(() => expect(useApp.getState().fitOverlay).not.toBeNull());
    expect(overlayY()!.filter((v) => v !== null)).toHaveLength(5);
    fireEvent.click(screen.getByRole("checkbox", { name: /Extend the curve/ }));
    await waitFor(() => expect(overlayY()).toEqual(FULL));
    expect(vi.mocked(fitBands).mock.calls.at(-1)![0]).toMatchObject({ equation: "m*x + b", params: [2, 1], covar: null });
    fireEvent.click(screen.getByRole("checkbox", { name: /Extend the curve/ }));
    await waitFor(() => expect(overlayY()!.filter((v) => v !== null)).toHaveLength(5));
  });

  it("global fit: each series' curve is evaluated on all of its worksheet's rows", async () => {
    vi.mocked(globalFitJob).mockResolvedValue({ job_id: "j1" });
    vi.mocked(pollJob).mockResolvedValue({ ...FIT, yFit: [[1, 1, 1, 1, 1], [1, 1, 1, 1, 1]] });
    act(() => useApp.setState({ yKeys: [1, 2] }));
    render(<CurveFitPanel />);
    await screen.findAllByRole("option", { name: "Linear" });
    open();
    type("X from", "2");
    type("X to", "6");
    fireEvent.click(screen.getByRole("button", { name: "Global fit" }));
    open(); // the section is rebuilt for this mode, closed
    fireEvent.click(await screen.findByRole("button", { name: "Fit globally" }));
    await waitFor(() => expect(calls(pollJob)).toBeGreaterThan(0));
    await waitFor(() => expect(useApp.getState().fitOverlay).not.toBeNull());
    expect(overlayY()!.filter((v) => v !== null)).toHaveLength(5); // fitted range only
    fireEvent.click(screen.getByRole("checkbox", { name: /Extend the curve/ }));
    await waitFor(() => expect(overlayY()).toEqual(T.map((t) => 2 * t + 1))); // series A: params [2, 1]
  });
});
