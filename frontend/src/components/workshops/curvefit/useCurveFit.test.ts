import { renderHook, waitFor } from "@testing-library/react";
import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { autoGuess, bootstrapFit, listFitModels } from "../../../lib/api/curvefit";
import { exportCornerFigure } from "../../../lib/api/figures";
import { fetchBookData, fitModel } from "../../../lib/api";
import type { DataStruct } from "../../../lib/types";
import { usePendingOps } from "../../../store/pendingOps";
import { useToasts } from "../../../store/toasts";
import { useApp } from "../../../store/useApp";
import { useAnalysisSelection } from "../../../store/analysisSelection";
import { captureAnalysisSelection } from "../../../lib/analysisSelection";
import { useCurveFit } from "./useCurveFit";

vi.mock("../../../lib/api", () => ({
  fitModel: vi.fn(),
  fetchBookData: vi.fn(),
}));
vi.mock("../../../lib/api/curvefit", () => ({
  autoGuess: vi.fn(),
  listFitModels: vi.fn(),
  bootstrapFit: vi.fn(),
}));
vi.mock("../../../lib/api/figures", () => ({
  exportCornerFigure: vi.fn(),
}));

const DATA: DataStruct = {
  time: [0, 1, 2, 3],
  values: [[10], [20], [30], [40]],
  labels: ["y"],
  units: [""],
  metadata: {},
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(listFitModels).mockResolvedValue({ models: [] });
  useToasts.setState({ toasts: [] });
  useAnalysisSelection.setState({ toolId: null, selection: null });
  useApp.setState({
    datasets: [{ id: "d1", name: "run.dat", data: DATA }],
    activeId: "d1",
    xKey: null,
    yKeys: null,
    seriesOrder: null,
    errKeys: {}, // reset — setState merges, so a prior test's errKeys would leak
    analysisResults: [],
    fitOverlay: null,
  });
});

describe("useCurveFit saved recipe", () => {
  it("reopens the recorded model, weighting, starts, bounds, and held flags", async () => {
    vi.mocked(listFitModels).mockResolvedValue({ models: [{
      name: "Linear", category: "line", paramNames: ["slope", "intercept"], nParams: 2,
      p0: [1, 0], lb: [null, null], ub: [null, null],
    }] });
    useApp.setState({
      datasets: [{
        id: "d1", name: "run.dat", data: DATA,
        fitSpec: {
          model: "Linear", xKey: null, yKey: 0, weight: { mode: "manual", errKey: 0 },
          p0: [2, 3], lower: [0, null], upper: [10, 5], fixed: [false, true],
        },
      }],
    });
    const { result } = renderHook(() => useCurveFit());
    await waitFor(() => expect(result.current.paramRows).toHaveLength(2));
    expect(result.current.modelName).toBe("Linear");
    expect(result.current.weightMode).toBe("manual");
    expect(result.current.manualKey).toBe(0);
    expect(result.current.paramRows).toEqual([
      { name: "slope", start: "2", min: "0", max: "10", fixed: false },
      { name: "intercept", start: "3", min: "", max: "5", fixed: true },
    ]);
  });
});

describe("useCurveFit edited start table", () => {
  it("holding one parameter keeps the data-driven starts for the others", async () => {
    vi.mocked(listFitModels).mockResolvedValue({ models: [{
      name: "Linear", category: "line", paramNames: ["slope", "intercept"], nParams: 2,
      p0: [1, 0], lb: [null, null], ub: [null, null],
    }] });
    vi.mocked(autoGuess).mockResolvedValue({ p0: [10, 0.25] });
    vi.mocked(fitModel).mockResolvedValue({ params: [10, 0], yFit: [10, 20, 30, 40] });
    const { result } = renderHook(() => useCurveFit());
    await waitFor(() => expect(result.current.paramRows).toHaveLength(2));
    act(() => result.current.setParamRow(1, { start: "0", fixed: true }));
    await act(async () => result.current.run("fit"));
    // Before: p0 [1, 0] — the registry's slope 1, not the data's 10.
    expect(fitModel).toHaveBeenCalledWith(expect.objectContaining({ p0: [10, 0], fixed: [false, true] }));
    expect(autoGuess).toHaveBeenCalledWith("Linear", [0, 1, 2, 3], [10, 20, 30, 40]);
    // The held flags travel with the fit, so a results table can say "(fixed)".
    expect(result.current.fitData?.fixed).toEqual([false, true]);
  });
});

describe("useCurveFit exclusion honoring (#50/#53)", () => {
  it("fits an explicit shared-selection row/range subset and records its original rows", async () => {
    const dataset = { id: "d1", name: "run.dat", data: DATA };
    useApp.setState({ datasets: [dataset], activeId: "d1" });
    useAnalysisSelection.setState({
      toolId: "curvefit",
      selection: captureAnalysisSelection({
        datasets: [dataset], activeId: "d1", selectedIds: ["d1"], xKey: null, yKeys: [0],
        seriesOrder: null, errKeys: {}, selection: { datasetId: "d1", rows: [1, 3] },
        range: { lo: 1, hi: 3, source: "manual" },
      }, "analysis-center"),
    });
    vi.mocked(fitModel).mockResolvedValue({ params: [1], yFit: [21, 41] });
    const { result } = renderHook(() => useCurveFit());
    await act(async () => result.current.run("fit"));
    expect(fitModel).toHaveBeenCalledWith({ return_residuals: false, model: "Linear", x: [1, 3], y: [20, 40] });
    const saved = useApp.getState().datasets[0];
    expect(saved.fitSpec?.rowIds).toEqual([1, 3]);
    expect(saved.fitSpec?.rowIdentityFingerprint).toMatch(/^r1:2:[0-9a-f]{16}$/);
    // Opaque, random tokens (`mintRowId`): a counter would restart at r1:0 on a sheet whose identities were wiped.
    const ids = saved.data.metadata["__quantized_fit_row_ids"] as Record<string, string>;
    expect(Object.keys(ids)).toEqual(["1", "3"]);
    expect(ids["1"]).toMatch(/^r1:[0-9a-z]{6,8}$/);
    expect(ids["1"]).not.toBe(ids["3"]);
    expect(useApp.getState().fitOverlay?.y).toEqual([null, 21, null, 41]);
  });

  it("does not attach a late fit or row identities after the worksheet changes", async () => {
    let finish!: (value: { params: number[]; yFit: number[] }) => void;
    vi.mocked(fitModel).mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    const { result } = renderHook(() => useCurveFit());
    let pending!: Promise<void>;
    act(() => { pending = result.current.run("fit"); });
    await waitFor(() => expect(finish).toBeTypeOf("function"));
    act(() => useApp.setState((state) => ({
      datasets: state.datasets.map((dataset) => ({
        ...dataset,
        data: { ...dataset.data, values: [[11], [20], [30], [40]] },
      })),
    })));
    finish({ params: [1], yFit: [10, 20, 30, 40] });
    await act(async () => pending);
    expect(useApp.getState().datasets[0].fitSpec).toBeUndefined();
    expect(useApp.getState().datasets[0].data.metadata["__quantized_fit_row_ids"]).toBeUndefined();
    expect(result.current.error).toBe("worksheet changed while fitting; run the fit again");
  });

  it("fits the FULL data and overlays it 1:1 when nothing is excluded", async () => {
    vi.mocked(fitModel).mockResolvedValue({ params: [1], yFit: [11, 21, 31, 41] });
    const { result } = renderHook(() => useCurveFit());
    await act(async () => {
      await result.current.run("fit");
    });
    expect(fitModel).toHaveBeenCalledWith({ return_residuals: false, model: "Linear", x: [0, 1, 2, 3], y: [10, 20, 30, 40] });
    expect(useApp.getState().fitOverlay).toEqual({ datasetId: "d1", binding: { yKey: 0, xKey: null }, y: [11, 21, 31, 41], curveFit: true, name: "fit: Linear" });
  });

  it("excludes gap rows at the request boundary and restores their overlay positions", async () => {
    const gapped = { ...DATA, values: [[10], [Number.NaN], [30], [40]] };
    useApp.setState({ datasets: [{ id: "d1", name: "gapped.dat", data: gapped }], activeId: "d1" });
    vi.mocked(fitModel).mockResolvedValue({ params: [1], yFit: [11, 31, 41] });
    const { result } = renderHook(() => useCurveFit());
    await act(async () => result.current.run("fit"));

    expect(fitModel).toHaveBeenCalledWith({ return_residuals: false, model: "Linear", x: [0, 2, 3], y: [10, 30, 40] });
    expect(useApp.getState().fitOverlay?.y).toEqual([11, Number.NaN, 31, 41]);
    expect(useApp.getState().datasets[0]?.fitSpec?.nPoints).toBe(3);
    expect(useToasts.getState().toasts.at(-1)?.msg).toBe(
      "1 of 4 rows are gaps; they were excluded from the fit.",
    );
  });

  it("fits the primary plotted X/Y channels instead of time/values[0]", async () => {
    const multi: DataStruct = {
      time: [0, 1, 2, 3],
      values: [[100, 10, 5], [200, 20, 6], [300, 30, 7], [400, 40, 8]],
      labels: ["field", "moment", "aux"],
      units: ["Oe", "emu", ""],
      metadata: {},
    };
    useApp.setState({
      datasets: [{ id: "d1", name: "loop.dat", data: multi }],
      activeId: "d1",
      xKey: 0,
      yKeys: [2, 1],
      seriesOrder: [1, 2],
      fitOverlay: null,
    });
    vi.mocked(fitModel).mockResolvedValue({ params: [1], yFit: [11, 21, 31, 41] });
    const { result } = renderHook(() => useCurveFit());
    await act(async () => {
      await result.current.run("fit");
    });
    expect(fitModel).toHaveBeenCalledWith({
      return_residuals: false,
      model: "Linear",
      x: [100, 200, 300, 400],
      y: [10, 20, 30, 40],
    });
  });

  it("fits only the kept rows and expands the overlay back to full length (row 1 excluded)", async () => {
    useApp.setState({
      datasets: [{ id: "d1", name: "run.dat", data: DATA, excludedRows: [1] }],
      activeId: "d1",
      fitOverlay: null,
    });
    // fit receives the pruned x/y → returns a pruned-length yFit
    vi.mocked(fitModel).mockResolvedValue({ params: [1], yFit: [11, 31, 41] });
    const { result } = renderHook(() => useCurveFit());
    await act(async () => {
      await result.current.run("fit");
    });
    // excluded row 1 dropped from the fit inputs
    expect(fitModel).toHaveBeenCalledWith({ return_residuals: false, model: "Linear", x: [0, 2, 3], y: [10, 30, 40] });
    // overlay expanded to full length with a null gap at the excluded row
    expect(useApp.getState().fitOverlay).toEqual({ datasetId: "d1", binding: { yKey: 0, xKey: null }, y: [11, null, 31, 41], curveFit: true, name: "fit: Linear" });
  });

  it("also honors the local filter (#53) in the fit inputs", async () => {
    useApp.setState({
      datasets: [
        { id: "d1", name: "run.dat", data: DATA, filter: [{ col: 0, kind: "range", min: 25 }] },
      ],
      activeId: "d1",
      fitOverlay: null,
    });
    vi.mocked(fitModel).mockResolvedValue({ params: [1], yFit: [31, 41] });
    const { result } = renderHook(() => useCurveFit());
    await act(async () => {
      await result.current.run("fit");
    });
    // keep values ≥ 25 → rows 2,3 (x = 2,3; y = 30,40)
    expect(fitModel).toHaveBeenCalledWith({ return_residuals: false, model: "Linear", x: [2, 3], y: [30, 40] });
    expect(useApp.getState().fitOverlay).toEqual({ datasetId: "d1", binding: { yKey: 0, xKey: null }, y: [null, null, 31, 41], curveFit: true, name: "fit: Linear" });
  });

  it("auto-guess also runs on the analysis subset", async () => {
    useApp.setState({
      datasets: [{ id: "d1", name: "run.dat", data: DATA, excludedRows: [0] }],
      activeId: "d1",
    });
    vi.mocked(autoGuess).mockResolvedValue({ p0: [1] });
    const { result } = renderHook(() => useCurveFit());
    // No wait needed first: the guess uses the default model, and act flushes
    // the model-list fetch (same as the gap-rows test below).
    await act(async () => {
      await result.current.run("guess");
    });
    expect(autoGuess).toHaveBeenCalledWith("Linear", [1, 2, 3], [20, 30, 40]);
  });

  it("auto-guess excludes the same gap rows as a full fit", async () => {
    const gapped = { ...DATA, values: [[10], [20], [Number.NaN], [40]] };
    useApp.setState({ datasets: [{ id: "d1", name: "gapped.dat", data: gapped }], activeId: "d1" });
    vi.mocked(autoGuess).mockResolvedValue({ p0: [1] });
    const { result } = renderHook(() => useCurveFit());
    await act(async () => result.current.run("guess"));
    expect(autoGuess).toHaveBeenCalledWith("Linear", [0, 1, 3], [10, 20, 40]);
  });

  it("resolves a still-pending active dataset before fitting (#38)", async () => {
    const full: DataStruct = {
      time: [0, 1, 2, 3, 4],
      values: [[10], [20], [30], [40], [50]],
      labels: ["y"],
      units: [""],
      metadata: {},
    };
    useApp.setState({
      datasets: [
        {
          id: "d1",
          name: "book.opj",
          data: { time: [0, 1], values: [[10], [20]], labels: ["y"], units: [""], metadata: {} },
          pending: { kind: "path", path: "/p.opj", bookId: "Book2", rows: 5, cols: 1 },
        },
      ],
      activeId: "d1",
      fitOverlay: null,
    });
    vi.mocked(fetchBookData).mockResolvedValue(full);
    vi.mocked(fitModel).mockResolvedValue({ params: [1], yFit: [11, 21, 31, 41, 51] });
    const { result } = renderHook(() => useCurveFit());

    await act(async () => {
      await result.current.run("fit");
    });

    expect(fitModel).toHaveBeenCalledWith({ return_residuals: false, model: "Linear", x: full.time, y: [10, 20, 30, 40, 50] });
    expect(useApp.getState().datasets[0].pending).toBeUndefined();
    expect(useApp.getState().fitOverlay).toEqual({ datasetId: "d1", binding: { yKey: 0, xKey: null }, y: [11, 21, 31, 41, 51], curveFit: true, name: "fit: Linear" });
  });

  it("a pending-resolve failure aborts the fit without calling fitModel", async () => {
    useApp.setState({
      datasets: [
        {
          id: "d1",
          name: "book.opj",
          data: { time: [0, 1], values: [[10], [20]], labels: ["y"], units: [""], metadata: {} },
          pending: { kind: "path", path: "/p.opj", bookId: "Book2", rows: 5, cols: 1 },
        },
      ],
      activeId: "d1",
      fitOverlay: null,
    });
    vi.mocked(fetchBookData).mockRejectedValue(new Error("network down"));
    const { result } = renderHook(() => useCurveFit());

    await act(async () => {
      await result.current.run("fit");
    });

    expect(fitModel).not.toHaveBeenCalled();
    expect(result.current.error).toContain("network down");
    expect(useApp.getState().datasets[0].pending).toBeDefined(); // retryable
  });
});

describe("useCurveFit weighting (Sol audit — connect fitting to error columns)", () => {
  it("sends no dy and records no weight in the default (none) mode", async () => {
    vi.mocked(fitModel).mockResolvedValue({ params: [1], yFit: [11, 21, 31, 41], exitFlag: 1 });
    const { result } = renderHook(() => useCurveFit());
    await act(async () => {
      await result.current.run("fit");
    });
    expect(fitModel).toHaveBeenCalledWith({ return_residuals: false, model: "Linear", x: [0, 1, 2, 3], y: [10, 20, 30, 40] });
    expect(useApp.getState().datasets[0].fitSpec?.weight).toBeUndefined();
  });

  it("threads the designated Y-error column into dy and records it in provenance", async () => {
    const multi: DataStruct = {
      time: [0, 1, 2, 3],
      values: [[10, 2], [20, 4], [30, 3], [40, 5]],
      labels: ["moment", "err"],
      units: ["emu", "emu"],
      metadata: {},
    };
    useApp.setState({
      datasets: [{ id: "d1", name: "run.dat", data: multi }],
      activeId: "d1",
      xKey: null,
      yKeys: [0],
      seriesOrder: null,
      errKeys: { 0: 1 }, // moment(0) -> err(1)
      fitOverlay: null,
    });
    vi.mocked(fitModel).mockResolvedValue({ params: [1], yFit: [11, 21, 31, 41], exitFlag: 1 });
    const { result } = renderHook(() => useCurveFit());
    expect(result.current.hasYErr).toBe(true);
    act(() => result.current.setWeightMode("yerr"));
    await act(async () => {
      await result.current.run("fit");
    });
    expect(fitModel).toHaveBeenCalledWith({
      return_residuals: false,
      model: "Linear",
      x: [0, 1, 2, 3],
      y: [10, 20, 30, 40],
      dy: [2, 4, 3, 5],
    });
    expect(useApp.getState().datasets[0].fitSpec?.weight).toEqual({ mode: "yerr", errKey: 1 });
  });

  it("a gap row's invalid error value does not refuse weighting — the fit drops that row", async () => {
    const gapped: DataStruct = {
      time: [0, 1, 2, 3],
      values: [[10, 2], [Number.NaN, 0], [30, 3], [40, 5]], // row 1: y gap, sigma 0
      labels: ["moment", "err"],
      units: ["emu", "emu"],
      metadata: {},
    };
    useApp.setState({
      datasets: [{ id: "d1", name: "run.dat", data: gapped }],
      activeId: "d1",
      yKeys: [0],
      errKeys: { 0: 1 },
    });
    vi.mocked(fitModel).mockResolvedValue({ params: [1], yFit: [11, 31, 41], exitFlag: 1 });
    const { result } = renderHook(() => useCurveFit());
    act(() => result.current.setWeightMode("yerr"));
    await act(async () => {
      await result.current.run("fit");
    });
    expect(fitModel).toHaveBeenCalledWith({ return_residuals: false, model: "Linear", x: [0, 2, 3], y: [10, 30, 40], dy: [2, 3, 5] });
    expect(result.current.weightNote).toBeNull();
  });

  it("poisson mode sends dy = sqrt(max(|y|,1))", async () => {
    vi.mocked(fitModel).mockResolvedValue({ params: [1], yFit: [11, 21, 31, 41] });
    const { result } = renderHook(() => useCurveFit());
    act(() => result.current.setWeightMode("poisson"));
    await act(async () => {
      await result.current.run("fit");
    });
    expect(fitModel).toHaveBeenCalledWith({
      return_residuals: false,
      model: "Linear",
      x: [0, 1, 2, 3],
      y: [10, 20, 30, 40],
      dy: [Math.sqrt(10), Math.sqrt(20), Math.sqrt(30), Math.sqrt(40)],
    });
    expect(useApp.getState().datasets[0].fitSpec?.weight).toEqual({ mode: "poisson" });
  });

  it("scale-errors off sends scale_errors: false and records it in provenance (finding 12)", async () => {
    vi.mocked(fitModel).mockResolvedValue({ params: [1], yFit: [11, 21, 31, 41] });
    const { result } = renderHook(() => useCurveFit());
    expect(result.current.scaleErrors).toBe(true); // Origin's default
    act(() => result.current.setWeightMode("poisson"));
    act(() => result.current.setScaleErrors(false));
    await act(async () => {
      await result.current.run("fit");
    });
    expect(fitModel).toHaveBeenCalledWith({
      return_residuals: false,
      model: "Linear",
      x: [0, 1, 2, 3],
      y: [10, 20, 30, 40],
      dy: [Math.sqrt(10), Math.sqrt(20), Math.sqrt(30), Math.sqrt(40)],
      scale_errors: false,
    });
    expect(useApp.getState().datasets[0].fitSpec?.weight).toEqual({ mode: "poisson", scaleErrors: false });
  });

  it("direct weighting sends the picked column as `weights` and records it (review item 11)", async () => {
    const multi: DataStruct = {
      time: [0, 1, 2, 3],
      values: [[10, 4], [20, 0], [30, 1], [40, 0.25]],
      labels: ["moment", "w"],
      units: ["emu", ""],
      metadata: {},
    };
    useApp.setState({
      datasets: [{ id: "d1", name: "run.dat", data: multi }],
      activeId: "d1", xKey: null, yKeys: [0], seriesOrder: null, errKeys: {}, fitOverlay: null,
    });
    vi.mocked(fitModel).mockResolvedValue({ params: [1], yFit: [11, 21, 31, 41], exitFlag: 1, statsVersion: 2 });
    const { result } = renderHook(() => useCurveFit());
    act(() => result.current.setWeightMode("direct"));
    act(() => result.current.setManualKey(1));
    await act(async () => {
      await result.current.run("fit");
    });
    expect(fitModel).toHaveBeenCalledWith({
      return_residuals: false,
      model: "Linear", x: [0, 1, 2, 3], y: [10, 20, 30, 40], weights: [4, 0, 1, 0.25],
    });
    const spec = useApp.getState().datasets[0].fitSpec;
    expect(spec?.weight).toEqual({ mode: "direct", errKey: 1 });
    expect(spec?.statsVersion).toBe(2); // the fitter declared the current statistics
    // The report/residuals/output read the weighting from fitData: the column
    // holds WEIGHTS, so it must not pose as 1-sigma errors (`dy`), which the
    // report would turn into 1/dy² — a zero weight there is a 422.
    expect(result.current.fitData).toMatchObject({ dy: null, weights: [4, 0, 1, 0.25] });
  });

  it("a weighted result goes stale when its σ column, weight mode or scale switch changes (review item 3)", async () => {
    const multi: DataStruct = {
      time: [0, 1, 2, 3], values: [[10, 1], [20, 2], [30, 1], [40, 2]], labels: ["moment", "dM"], units: ["emu", "emu"], metadata: {},
    };
    useApp.setState({
      datasets: [{ id: "d1", name: "run.dat", data: multi }],
      activeId: "d1", xKey: null, yKeys: [0], seriesOrder: null, errKeys: {}, fitOverlay: null,
    });
    vi.mocked(fitModel).mockResolvedValue({ params: [1], yFit: [11, 21, 31, 41], exitFlag: 1 });
    const { result } = renderHook(() => useCurveFit());
    act(() => result.current.setWeightMode("manual"));
    act(() => result.current.setManualKey(1));
    await act(async () => {
      await result.current.run("fit");
    });
    expect(result.current.resultStale).toBe(false);
    act(() => result.current.setScaleErrors(false));
    expect(result.current.resultStale).toBe(true);
    act(() => result.current.setScaleErrors(true));
    expect(result.current.resultStale).toBe(false);
    act(() => result.current.setWeightMode("none"));
    expect(result.current.resultStale).toBe(true);
    act(() => result.current.setWeightMode("manual"));
    expect(result.current.resultStale).toBe(false);
    // An edited σ value (x and y untouched).
    act(() => useApp.setState((st) => ({
      datasets: st.datasets.map((d) => ({ ...d, data: { ...d.data, values: [[10, 1], [20, 5], [30, 1], [40, 2]] } })),
    })));
    expect(result.current.resultStale).toBe(true);
  });

  it("direct weighting with no column picked fits unweighted and says so", async () => {
    vi.mocked(fitModel).mockResolvedValue({ params: [1], yFit: [11, 21, 31, 41] });
    const { result } = renderHook(() => useCurveFit());
    act(() => result.current.setWeightMode("direct"));
    await act(async () => {
      await result.current.run("fit");
    });
    expect(fitModel).toHaveBeenCalledWith({ return_residuals: false, model: "Linear", x: [0, 1, 2, 3], y: [10, 20, 30, 40] });
    expect(result.current.weightNote).toMatch(/pick a column of weights/);
  });

  it("scale-errors off is not sent for an unweighted fit (it always scales)", async () => {
    vi.mocked(fitModel).mockResolvedValue({ params: [1], yFit: [11, 21, 31, 41] });
    const { result } = renderHook(() => useCurveFit());
    act(() => result.current.setScaleErrors(false));
    await act(async () => {
      await result.current.run("fit");
    });
    expect(fitModel).toHaveBeenCalledWith({ return_residuals: false, model: "Linear", x: [0, 1, 2, 3], y: [10, 20, 30, 40] });
    expect(useApp.getState().datasets[0].fitSpec?.weight).toBeUndefined();
  });

  it("yerr with no designated column fits unweighted and surfaces a note", async () => {
    // default DATA has no error column and no errKeys -> hasYErr false
    vi.mocked(fitModel).mockResolvedValue({ params: [1], yFit: [11, 21, 31, 41] });
    const { result } = renderHook(() => useCurveFit());
    expect(result.current.hasYErr).toBe(false);
    act(() => result.current.setWeightMode("yerr"));
    await act(async () => {
      await result.current.run("fit");
    });
    // no dy key -> unweighted; a note explains why
    expect(fitModel).toHaveBeenCalledWith({ return_residuals: false, model: "Linear", x: [0, 1, 2, 3], y: [10, 20, 30, 40] });
    expect(result.current.weightNote).toMatch(/no error column/);
    // provenance honestly records that it ran unweighted
    expect(useApp.getState().datasets[0].fitSpec?.weight).toBeUndefined();
  });
});

describe("useCurveFit corner plot (gap #29 UI leg)", () => {
  it("is a no-op with no fit result yet", async () => {
    const { result } = renderHook(() => useCurveFit());
    await act(async () => {
      await result.current.runCornerPlot();
    });
    expect(bootstrapFit).not.toHaveBeenCalled();
  });

  it("is a no-op after an auto-guess (guessOnly) — no completed fit to bootstrap", async () => {
    vi.mocked(autoGuess).mockResolvedValue({ p0: [1] });
    const { result } = renderHook(() => useCurveFit());
    await act(async () => {
      await result.current.run("guess");
    });
    await act(async () => {
      await result.current.runCornerPlot();
    });
    expect(bootstrapFit).not.toHaveBeenCalled();
  });

  it("bootstraps with return_samples then exports the corner figure with the fit's params as truths", async () => {
    vi.mocked(fitModel).mockResolvedValue({ params: [2, 5], yFit: [10, 20, 30, 40] });
    vi.mocked(bootstrapFit).mockResolvedValue({
      params: [2, 5],
      boot_mean: [2, 5],
      boot_se: [0.1, 0.2],
      ciLow: [1.8, 4.6],
      ciHigh: [2.2, 5.4],
      n_boot: 500,
      n_failed: 0,
      boot_samples: [
        [1.9, 4.9],
        [2.1, 5.1],
      ],
    });
    const { result } = renderHook(() => useCurveFit());
    await act(async () => {
      await result.current.run("fit");
    });
    await act(async () => {
      await result.current.runCornerPlot();
    });
    expect(bootstrapFit).toHaveBeenCalledWith({
      model: "Linear",
      x: [0, 1, 2, 3],
      y: [10, 20, 30, 40],
      p0: [2, 5],
      return_samples: true,
    }, expect.any(AbortSignal), expect.any(Function));
    expect(exportCornerFigure).toHaveBeenCalledWith(
      expect.objectContaining({
        samples: [
          [1.9, 4.9],
          [2.1, 5.1],
        ],
        truths: [2, 5],
        filename: "run-corner",
      }),
      expect.any(AbortSignal),
    );
    expect(result.current.error).toBeNull();
  });

  it("surfaces a bootstrap failure as an error instead of throwing", async () => {
    vi.mocked(fitModel).mockResolvedValue({ params: [2, 5], yFit: [10, 20, 30, 40] });
    vi.mocked(bootstrapFit).mockRejectedValue(new Error("bootstrap unstable"));
    const { result } = renderHook(() => useCurveFit());
    await act(async () => {
      await result.current.run("fit");
    });
    await act(async () => {
      await result.current.runCornerPlot();
    });
    expect(exportCornerFigure).not.toHaveBeenCalled();
    expect(result.current.error).toBe("bootstrap unstable");
    expect(result.current.cornerBusy).toBe(false);
  });
});

// 12 rows: col0 "grp" (2-level nominal By column), col1 "y" (continuous,
// plotted). Nominal inference needs >=12 samples, <=8 distinct levels, each
// level used >=3x on average — grp (2 distinct / 12 rows) qualifies; y (12
// distinct values) does not, so it reads continuous and is what's plotted.
const BY_DATA: DataStruct = {
  time: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
  values: [
    [0, 10], [0, 20], [0, 30], [0, 40], [0, 50], [0, 60],
    [1, 15], [1, 25], [1, 35], [1, 45], [1, 55], [1, 65],
  ],
  labels: ["grp", "y"],
  units: ["", ""],
  metadata: {},
};

describe("useCurveFit — By grouping (JMP_GAP_PLAN J7 residual)", () => {
  beforeEach(() => {
    useApp.setState({
      datasets: [{ id: "d1", name: "run.dat", data: BY_DATA }],
      activeId: "d1",
      xKey: null,
      yKeys: [1],
      seriesOrder: null,
      errKeys: {},
      fitOverlay: null,
    });
  });

  it("offers the categorical column as By, excluding the plotted y channel", async () => {
    const { result } = renderHook(() => useCurveFit());
    await waitFor(() => expect(result.current.byOptions.length).toBeGreaterThan(0));
    expect(result.current.byOptions).toEqual([{ index: 0, label: "grp" }]);
  });

  it("fits each level independently on its own x/y slice, never touching the plot overlay", async () => {
    vi.mocked(fitModel).mockImplementation((body: { x: number[] }) =>
      Promise.resolve({ params: [body.x[0]], yFit: body.x.map(() => 0) }),
    );
    const { result } = renderHook(() => useCurveFit());
    await waitFor(() => expect(result.current.byOptions.length).toBeGreaterThan(0));
    act(() => result.current.setByCol(0));
    await waitFor(() => expect(result.current.byResults).toHaveLength(2));

    expect(fitModel).toHaveBeenCalledWith(
      expect.objectContaining({ model: "Linear", x: [0, 1, 2, 3, 4, 5], y: [10, 20, 30, 40, 50, 60] }),
      expect.any(AbortSignal),
    );
    expect(fitModel).toHaveBeenCalledWith(
      expect.objectContaining({ model: "Linear", x: [6, 7, 8, 9, 10, 11], y: [15, 25, 35, 45, 55, 65] }),
      expect.any(AbortSignal),
    );
    // Display-only: the singleton overlay/spec are untouched by By fetches.
    expect(useApp.getState().fitOverlay).toBeNull();
    expect(useApp.getState().datasets[0].fitSpec).toBeUndefined();
  });

  it("a level too small/invalid for the model surfaces an honest per-level error, not a crash", async () => {
    vi.mocked(fitModel).mockImplementation((body: { x: number[] }) =>
      body.x[0] === 0
        ? Promise.reject(new Error("singular"))
        : Promise.resolve({ params: [1], yFit: body.x.map(() => 0) }),
    );
    const { result } = renderHook(() => useCurveFit());
    await waitFor(() => expect(result.current.byOptions.length).toBeGreaterThan(0));
    act(() => result.current.setByCol(0));
    await waitFor(() => expect(result.current.byResults).toHaveLength(2));
    const [lvl0, lvl1] = result.current.byResults;
    expect(lvl0.error).toBe("singular");
    expect(lvl0.result).toBeNull();
    expect(lvl1.error).toBeNull();
    expect(lvl1.result).not.toBeNull();
  });

  it("re-fits every level when the model changes", async () => {
    vi.mocked(fitModel).mockResolvedValue({ params: [1], yFit: [0] });
    const { result } = renderHook(() => useCurveFit());
    await waitFor(() => expect(result.current.byOptions.length).toBeGreaterThan(0));
    act(() => result.current.setByCol(0));
    await waitFor(() => expect(result.current.byResults).toHaveLength(2));
    vi.mocked(fitModel).mockClear();
    // A distinguishable result, so the wait is on every level's re-fitted STATE.
    vi.mocked(fitModel).mockResolvedValue({ params: [7], yFit: [0] });
    act(() => result.current.setModelName("Quadratic"));
    await waitFor(() =>
      expect(result.current.byResults.map((r) => r.result)).toEqual([
        expect.objectContaining({ params: [7] }),
        expect.objectContaining({ params: [7] }),
      ]),
    );
    expect(fitModel).toHaveBeenCalledWith(expect.objectContaining({ model: "Quadratic" }), expect.any(AbortSignal));
  });

  it("clears byResults when By is set back to none", async () => {
    vi.mocked(fitModel).mockResolvedValue({ params: [1], yFit: [0] });
    const { result } = renderHook(() => useCurveFit());
    await waitFor(() => expect(result.current.byOptions.length).toBeGreaterThan(0));
    act(() => result.current.setByCol(0));
    await waitFor(() => expect(result.current.byResults).toHaveLength(2));
    act(() => result.current.setByCol(null));
    await waitFor(() => expect(result.current.byResults).toHaveLength(0));
  });
});

// P3.4 safe cancel: the corner plot (bootstrap + render) is one StatusBar op
// with a Cancel that aborts whichever request is in flight; a cancelled run
// saves no file, sets no error and raises no toast, and leaves a status line.
describe("useCurveFit corner plot cancel (P3.4)", () => {
  const BOOT = {
    params: [2, 5],
    boot_mean: [2, 5],
    boot_se: [0.1, 0.2],
    ciLow: [1.8, 4.6],
    ciHigh: [2.2, 5.4],
    n_boot: 500,
    n_failed: 0,
    boot_samples: [[1.9, 4.9]],
  };
  /** A request that settles only when its signal aborts (as fetch does). */
  function hangUntilAborted(signal?: AbortSignal): Promise<never> {
    return new Promise((_, reject) => signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError"))));
  }

  beforeEach(() => {
    usePendingOps.setState({ ops: [] });
    useApp.setState({ status: "" });
    vi.mocked(fitModel).mockResolvedValue({ params: [2, 5], yFit: [10, 20, 30, 40] });
  });

  async function startCorner() {
    const { result } = renderHook(() => useCurveFit());
    await act(async () => {
      await result.current.run("fit");
    });
    let p!: Promise<void>;
    act(() => {
      p = result.current.runCornerPlot();
    });
    return { result, done: () => act(async () => { await p; }) };
  }

  it("Cancel during the bootstrap aborts it and never renders the figure", async () => {
    let signal: AbortSignal | undefined;
    vi.mocked(bootstrapFit).mockImplementationOnce((_req, s) => {
      signal = s;
      return hangUntilAborted(s);
    });
    const { result, done } = await startCorner();
    await waitFor(() => expect(signal).toBeDefined());
    expect(usePendingOps.getState().ops.map((o) => o.label)).toEqual(["Exporting corner plot"]);
    expect(signal?.aborted).toBe(false);
    act(() => usePendingOps.getState().ops[0].cancel?.());
    await done();
    expect(signal?.aborted).toBe(true);
    expect(exportCornerFigure).not.toHaveBeenCalled();
    expect(result.current.error).toBeNull();
    expect(result.current.cornerBusy).toBe(false);
    expect(useApp.getState().status).toBe("corner plot cancelled");
    expect(useToasts.getState().toasts).toEqual([]);
    expect(usePendingOps.getState().ops).toEqual([]);
  });

  it("shows the bootstrap's replicate fraction on the same StatusBar entry", async () => {
    let report: ((f: number, m: string) => void) | undefined;
    let signal: AbortSignal | undefined;
    vi.mocked(bootstrapFit).mockImplementationOnce((_req, s, onProgress) => {
      signal = s;
      report = onProgress;
      return hangUntilAborted(s);
    });
    const { done } = await startCorner();
    await waitFor(() => expect(report).toBeDefined());
    act(() => report!(0.25, "replicate 15 of 60"));
    expect(usePendingOps.getState().ops.map((o) => o.label)).toEqual(["Exporting corner plot 25% · replicate 15 of 60"]);
    act(() => usePendingOps.getState().ops[0].cancel?.());
    await done();
    expect(signal?.aborted).toBe(true);
    expect(exportCornerFigure).not.toHaveBeenCalled();
  });

  it("Cancel during the render aborts the download with no error", async () => {
    vi.mocked(bootstrapFit).mockResolvedValueOnce(BOOT);
    let signal: AbortSignal | undefined;
    vi.mocked(exportCornerFigure).mockImplementationOnce((_body, s) => {
      signal = s;
      return hangUntilAborted(s);
    });
    const { result, done } = await startCorner();
    await waitFor(() => expect(signal).toBeDefined());
    act(() => usePendingOps.getState().ops[0].cancel?.());
    await done();
    expect(signal?.aborted).toBe(true);
    expect(result.current.error).toBeNull();
    expect(useApp.getState().status).toBe("corner plot cancelled");
    expect(useToasts.getState().toasts).toEqual([]);
    expect(usePendingOps.getState().ops).toEqual([]);
  });
});
