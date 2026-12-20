import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { findPeaks, findXrdPeaks, fitMultiPeak, fitPeak } from "../../../lib/api/peaks";
import { fetchBookData } from "../../../lib/api";
import { xrdMatch } from "../../../lib/api/reductions";
import type { XrdMatchResult } from "../../../lib/xrdMatch";
import { askParams } from "../../overlays/ParamDialog";
import { peakDataFingerprint, peakTableFromFit, peakTableMatchesData } from "../../../lib/peakTableFit";
import type { Annotation, DataStruct, MultiFitResult, Peak, SinglePeakFit } from "../../../lib/types";
import { usePendingOps } from "../../../store/pendingOps";
import { useToasts } from "../../../store/toasts";
import { useApp } from "../../../store/useApp";
import { useAnalysisSelection } from "../../../store/analysisSelection";
import { captureAnalysisSelection } from "../../../lib/analysisSelection";
import { usePeaks } from "./usePeaks";

vi.mock("../../../lib/api", () => ({
  fetchBookData: vi.fn(),
}));
vi.mock("../../../lib/api/reductions", () => ({ xrdMatch: vi.fn() }));
vi.mock("../../../lib/api/peaks", () => ({
  findPeaks: vi.fn(),
  findXrdPeaks: vi.fn(),
  fitMultiPeak: vi.fn(),
  fitPeak: vi.fn(),
}));
vi.mock("../../overlays/ParamDialog", () => ({
  askParams: vi.fn(),
}));

const DATA: DataStruct = {
  time: [0, 1, 2, 3, 4, 5],
  values: [[1], [5], [2], [6], [2], [1]],
  labels: ["I"],
  units: ["cps"],
  metadata: {},
};

function pk(center: number, height: number, fwhm: number, bg = 0): Peak {
  return { center, height, fwhm, prominence: 1, localSNR: 10, area: null, bg };
}

function fitted(center: number): MultiFitResult {
  return {
    peaks: [
      { center, fwhm: 0.8, height: 5, bg: 1, eta: null, area: 4, status: "fitted(global)", model: "Lorentzian" },
    ],
    bgCoeffs: [1, 0],
    R2: 0.999,
    rmse: 0.01,
    nPeaks: 1,
    model: "Lorentzian",
  };
}

function single(center: number, success: boolean): SinglePeakFit {
  return {
    success,
    reason: success ? "" : "window-too-narrow",
    center,
    fwhm: 0.8,
    height: 5,
    bg: 1,
    eta: null,
    area: 4,
    params: [5, center, 0.8, 1],
    model: "Lorentzian",
    window: [center - 1, center + 1],
  };
}

const OPTS = { model: "Lorentzian", bgDegree: 1, linkMode: "None", constrain: false };

beforeEach(() => {
  vi.clearAllMocks();
  usePendingOps.setState({ ops: [] });
  useToasts.setState({ toasts: [] });
  useAnalysisSelection.setState({ toolId: null, selection: null });
  useApp.setState({
    datasets: [{ id: "d1", name: "x.dat", data: DATA }],
    activeId: "d1",
    xKey: null,
    yKeys: null,
    seriesOrder: null,
    peakOverlay: null,
    annotations: [],
    history: [],
    future: [],
    historySuppressed: false,
    xLim: null,
    yLim: null,
    yScale: "linear",
  });
  vi.mocked(findPeaks).mockResolvedValue({
    peaks: [pk(1, 5, 0.8), pk(3, 6, 0.9)],
    background: [],
  });
});

describe("usePeaks find", () => {
  it("auto-finds peaks on the active dataset and sets the overlay", async () => {
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(2));
    expect(findPeaks).toHaveBeenCalledOnce();
    expect(useApp.getState().peakOverlay?.datasetId).toBe("d1");
  });

  it("drops gapped pairs before automatic peak finding and tells the user", async () => {
    const gapped = { ...DATA, values: [[1], [5], [Number.NaN], [6], [2], [1]] };
    useApp.setState({ datasets: [{ id: "d1", name: "gapped.dat", data: gapped }], activeId: "d1" });
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(2));

    expect(findPeaks).toHaveBeenCalledWith({ x: [0, 1, 3, 4, 5], y: [1, 5, 6, 2, 1] });
    expect(useToasts.getState().toasts.at(-1)?.msg).toBe(
      "1 of 6 rows are gaps; they were excluded from peak analysis.",
    );
  });

  it("resolves a still-pending active dataset before auto-finding (#38)", async () => {
    const full: DataStruct = {
      time: [0, 1, 2, 3, 4, 5, 6],
      values: [[1], [5], [2], [6], [2], [1], [1]],
      labels: ["I"],
      units: ["cps"],
      metadata: {},
    };
    useApp.setState({
      datasets: [
        {
          id: "d1",
          name: "book.opj",
          data: { time: [0, 1], values: [[1], [5]], labels: ["I"], units: ["cps"], metadata: {} },
          pending: { kind: "path", path: "/p.opj", bookId: "Book2", rows: 7, cols: 1 },
        },
      ],
      activeId: "d1",
      peakOverlay: null,
    });
    vi.mocked(fetchBookData).mockResolvedValue(full);

    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(2));

    const body = vi.mocked(findPeaks).mock.calls[0][0];
    expect(body.x).toEqual(full.time); // ran against the RESOLVED data, not the 2-point preview
    expect(useApp.getState().datasets[0].pending).toBeUndefined();
  });

  it("a pending-resolve failure surfaces an error and never calls findPeaks", async () => {
    useApp.setState({
      datasets: [
        {
          id: "d1",
          name: "book.opj",
          data: { time: [0, 1], values: [[1], [5]], labels: ["I"], units: ["cps"], metadata: {} },
          pending: { kind: "path", path: "/p.opj", bookId: "Book2", rows: 7, cols: 1 },
        },
      ],
      activeId: "d1",
      peakOverlay: null,
    });
    vi.mocked(fetchBookData).mockRejectedValue(new Error("network down"));

    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.error).toBeTruthy());

    expect(findPeaks).not.toHaveBeenCalled();
    expect(result.current.peaks).toHaveLength(0);
  });
});

describe("usePeaks find — round-2 review L2: detected-peak marker overlay height+bg", () => {
  it("draws detected-peak markers at height + bg, not height alone (pre-existing bug this review surfaced)", async () => {
    // A large background, same repro shape as L1: apex is height+bg=530,
    // nowhere near height=30 or 0. `overlayFitted` (the FITTED-peak overlay)
    // already gets this right; the detected-peak overlay never did.
    vi.mocked(findPeaks).mockResolvedValue({
      peaks: [pk(1, 30, 0.8, 500), pk(3, 25, 0.9, 500)],
      background: [],
    });
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(2));

    const overlayY = useApp.getState().peakOverlay?.y ?? [];
    const markerValues = overlayY.filter((v): v is number => v != null);
    expect(markerValues).toHaveLength(2);
    for (const v of markerValues) {
      expect(v).toBeGreaterThan(400); // height+bg (~530/525), not height (~30) or bare bg
    }
  });
});

describe("usePeaks exclusion honoring (#50/#53)", () => {
  // Twelve rows: a chosen range must leave the finder's minimum of five points (lib/peakRangeReplay).
  const LONG: DataStruct = {
    ...DATA,
    time: Array.from({ length: 12 }, (_, i) => i),
    values: [1, 5, 2, 6, 2, 1, 2, 3, 2, 4, 2, 1].map((v) => [v]),
  };

  it("detects only the explicit shared-selection rows and range", async () => {
    const dataset = { id: "d1", name: "x.dat", data: LONG };
    useApp.setState({ datasets: [dataset], activeId: "d1" });
    useAnalysisSelection.setState({
      toolId: "peaks",
      selection: captureAnalysisSelection({
        datasets: [dataset], activeId: "d1", selectedIds: ["d1"], xKey: null, yKeys: [0],
        seriesOrder: null, errKeys: {}, selection: { datasetId: "d1", rows: [1, 3, 5, 7, 9, 11] },
        range: { lo: 2, hi: 11, source: "manual" },
      }, "analysis-center"),
    });
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(2));
    expect(findPeaks).toHaveBeenCalledWith({ x: [3, 5, 7, 9, 11], y: [6, 1, 3, 4, 1] });
  });

  it("records the exact original rows when fitting an explicit subset", async () => {
    const dataset = { id: "d1", name: "x.dat", data: LONG };
    useApp.setState({ datasets: [dataset], activeId: "d1" });
    useAnalysisSelection.setState({
      toolId: "peaks",
      selection: captureAnalysisSelection({
        datasets: [dataset], activeId: "d1", selectedIds: ["d1"], xKey: null, yKeys: [0],
        seriesOrder: null, errKeys: {}, selection: { datasetId: "d1", rows: [1, 3, 5, 7, 9, 11] },
        range: { lo: 2, hi: 11, source: "manual" },
      }, "analysis-center"),
    });
    vi.mocked(fitMultiPeak).mockResolvedValue(fitted(3.02));
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(2));
    await act(async () => result.current.fitTogether(OPTS));

    const table = useApp.getState().datasets[0].peakTable;
    expect(table?.provenance.rowIds).toEqual([3, 5, 7, 9, 11]);
    expect(table && peakTableMatchesData(table, useApp.getState().datasets[0])).toBe(true);
  });

  it("detects on the pruned analysis view but builds a full-length overlay", async () => {
    useApp.setState({
      datasets: [{ id: "d1", name: "x.dat", data: DATA, excludedRows: [1, 3] }],
      activeId: "d1",
      peakOverlay: null,
    });
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(2));
    // excluded rows 1, 3 dropped from the detection inputs
    const body = vi.mocked(findPeaks).mock.calls[0][0];
    expect(body.x).toEqual([0, 2, 4, 5]);
    expect(body.y).toEqual([1, 2, 2, 1]);
    // overlay stays full-length (6 points) so it aligns with the plot x
    expect(useApp.getState().peakOverlay?.y).toHaveLength(6);
  });

  it("fits (fitTogether) on the pruned analysis view", async () => {
    useApp.setState({
      datasets: [{ id: "d1", name: "x.dat", data: DATA, excludedRows: [0, 5] }],
      activeId: "d1",
      peakOverlay: null,
    });
    vi.mocked(fitMultiPeak).mockResolvedValue(fitted(1.02));
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(2));
    await act(async () => {
      await result.current.fitTogether(OPTS);
    });
    const body = vi.mocked(fitMultiPeak).mock.calls[0][0];
    expect(body.x).toEqual([1, 2, 3, 4]); // rows 0 and 5 dropped
    expect(body.y).toEqual([5, 2, 6, 2]);
  });
});

describe("usePeaks plotted-channel selection (audit P1 #1)", () => {
  it("finds + fits the plotted X/primary-Y, not time/values[0]", async () => {
    const multi: DataStruct = {
      time: [0, 1, 2, 3],
      values: [[100, 10], [200, 50], [300, 20], [400, 5]],
      labels: ["angle", "counts"],
      units: ["deg", "cps"],
      metadata: {},
    };
    vi.mocked(findPeaks).mockResolvedValue({ peaks: [pk(200, 50, 30)], background: [] });
    vi.mocked(fitMultiPeak).mockResolvedValue(fitted(200));
    useApp.setState({
      datasets: [{ id: "d1", name: "xrd.dat", data: multi }],
      activeId: "d1",
      xKey: 0, // angle
      yKeys: [1], // counts
      seriesOrder: null,
      peakOverlay: null,
    });
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(1));
    const found = vi.mocked(findPeaks).mock.calls[0][0];
    expect(found.x).toEqual([100, 200, 300, 400]); // angle channel, not time
    expect(found.y).toEqual([10, 50, 20, 5]); // counts channel, not values[0]
    // overlay aligns to the FULL plotted x (angle), length 4
    expect(useApp.getState().peakOverlay?.y).toHaveLength(4);

    await act(async () => {
      await result.current.fitTogether(OPTS);
    });
    const fitBody = vi.mocked(fitMultiPeak).mock.calls[0][0];
    expect(fitBody.x).toEqual([100, 200, 300, 400]);
    expect(fitBody.y).toEqual([10, 50, 20, 5]);
  });
});

describe("usePeaks fitTogether", () => {
  it("sends detected peaks as seeds to /fit-multi and stores the result", async () => {
    vi.mocked(fitMultiPeak).mockResolvedValue(fitted(1.02));
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(2));

    await act(async () => {
      await result.current.fitTogether(OPTS);
    });

    expect(fitMultiPeak).toHaveBeenCalledOnce();
    const body = vi.mocked(fitMultiPeak).mock.calls[0][0];
    expect(body.peaks).toEqual([
      { center: 1, fwhm: 0.8, height: 5 },
      { center: 3, fwhm: 0.9, height: 6 },
    ]);
    expect(body.model).toBe("Lorentzian");
    expect(body.bg_degree).toBe(1);
    expect(result.current.fitResult?.R2).toBe(0.999);
  });

  it("reports a fit error without throwing", async () => {
    vi.mocked(fitMultiPeak).mockRejectedValue(new Error("boom"));
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(2));
    await act(async () => {
      await result.current.fitTogether(OPTS);
    });
    expect(result.current.fitError).toBe("boom");
    expect(result.current.fitResult).toBeNull();
  });
});

describe("usePeaks fitEach", () => {
  it("fits each detected peak independently via /fit and keeps the successes", async () => {
    vi.mocked(fitPeak)
      .mockResolvedValueOnce(single(1.0, true))
      .mockResolvedValueOnce(single(3.0, false)); // second peak fails
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(2));

    await act(async () => {
      await result.current.fitEach(OPTS);
    });

    expect(fitPeak).toHaveBeenCalledTimes(2);
    // window derives from the seed FWHM (±3·FWHM around center), cut at the midpoint to the
    // neighbour (centre 3) so a fit cannot walk onto it, and the fit is bounded to it
    const firstCall = vi.mocked(fitPeak).mock.calls[0][0];
    expect(firstCall.x_lo).toBeCloseTo(1 - 2.4);
    expect(firstCall.x_hi).toBeCloseTo(2);
    expect(firstCall.bounded).toBe(true);
    expect(result.current.fitResult?.peaks).toHaveLength(1); // only the success
    // ...and the rejected peak is not dropped silently: it is kept with a reason
    expect(result.current.review?.skipped).toHaveLength(1);
    expect(result.current.review?.skipped[0].center).toBeCloseTo(3);
    expect(result.current.review?.needReview).toBeGreaterThanOrEqual(1);
    expect(result.current.fitResult?.R2).toBeNull(); // independent fits → no global R²
  });
});

describe("usePeaks fitEach — per-peak progress + cancel (P0.4 feedback/cancel tail)", () => {
  it("registers a pendingOps entry that ticks 'Fitting peak i/N…' per peak, then clears it", async () => {
    let resolve1!: (v: SinglePeakFit) => void;
    let resolve2!: (v: SinglePeakFit) => void;
    vi.mocked(fitPeak)
      .mockReturnValueOnce(new Promise((r) => (resolve1 = r)))
      .mockReturnValueOnce(new Promise((r) => (resolve2 = r)));
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(2));

    let p!: Promise<void>;
    act(() => {
      p = result.current.fitEach(OPTS);
    });
    expect(usePendingOps.getState().ops).toHaveLength(1);
    expect(usePendingOps.getState().ops[0].label).toBe("Fitting peak 1/2…");

    resolve1(single(1.0, true));
    await waitFor(() =>
      expect(usePendingOps.getState().ops[0].label).toBe("Fitting peak 2/2…"),
    );
    // Same op relabelled, not a second registration.
    expect(usePendingOps.getState().ops).toHaveLength(1);

    resolve2(single(3.0, true));
    await act(async () => {
      await p;
    });
    expect(usePendingOps.getState().ops).toHaveLength(0);
  });

  it("the registered op carries a cancel callback", async () => {
    vi.mocked(fitPeak).mockReturnValue(new Promise<SinglePeakFit>(() => {}));
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(2));

    act(() => {
      void result.current.fitEach(OPTS);
    });
    expect(typeof usePendingOps.getState().ops[0].cancel).toBe("function");
  });

  it("cancel stops the loop before the next peak, keeping already-fit results", async () => {
    let resolve1!: (v: SinglePeakFit) => void;
    // The first fit's request is the signal that it is in flight: the mock
    // settles `inFlight` the moment the loop reaches it and then holds the
    // fit open until `resolve1`. Nothing in the hook's state changes between
    // the resolveDataset() hop and this call (the pending op is registered
    // before the hop), so this deferred — not a poll on the mock — is the
    // deterministic wait (TEST_DETERMINISM_PLAN #5's standing rule).
    let firstFitStarted!: () => void;
    const inFlight = new Promise<void>((r) => (firstFitStarted = r));
    vi.mocked(fitPeak).mockImplementationOnce(() => {
      firstFitStarted();
      return new Promise((r) => (resolve1 = r));
    });
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(2));

    let p!: Promise<void>;
    act(() => {
      p = result.current.fitEach(OPTS);
    });
    // Cancelling any earlier would race the still-pending resolveDataset()
    // hop and stop the loop before it ever calls fitPeak.
    await inFlight;

    usePendingOps.getState().ops[0].cancel!();
    resolve1(single(1.0, true));
    await act(async () => {
      await p;
    });

    expect(fitPeak).toHaveBeenCalledTimes(1); // the second peak's fit never started
    expect(result.current.fitResult?.peaks).toHaveLength(1);
    expect(result.current.fitResult?.peaks[0].center).toBe(1.0);
    expect(result.current.fitError).toBeNull(); // a deliberate cancel is not a failure
    expect(usePendingOps.getState().ops).toHaveLength(0); // op cleaned up in `finally`
  });
});

function fitted2(c1: number, c2: number): MultiFitResult {
  return {
    peaks: [
      { center: c1, fwhm: 0.8, height: 5, bg: 1, eta: null, area: 4, status: "fitted(global)", model: "Lorentzian" },
      { center: c2, fwhm: 0.9, height: 6, bg: 1, eta: null, area: 5, status: "fitted(global)", model: "Lorentzian" },
    ],
    bgCoeffs: [1, 0],
    R2: 0.999,
    rmse: 0.01,
    nPeaks: 2,
    model: "Lorentzian",
  };
}

describe("usePeaks labelPeaks — RULING 7 (fitted-over-detected scope + empty guard)", () => {
  it("does nothing when there are no peaks to label — no dialog, no annotations", async () => {
    vi.mocked(findPeaks).mockResolvedValue({ peaks: [], background: [] });
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.busy).toBe(false));

    await act(async () => {
      await result.current.labelPeaks();
    });

    expect(askParams).not.toHaveBeenCalled();
    expect(useApp.getState().annotations).toHaveLength(0);
  });

  it("labels the FITTED peaks (not the detected ones) once a fit result exists", async () => {
    vi.mocked(fitMultiPeak).mockResolvedValue(fitted2(1.05, 3.05)); // deliberately != detected [1, 3]
    vi.mocked(askParams).mockResolvedValue({ template: "{center}", precision: 2 });
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(2));
    await act(async () => {
      await result.current.fitTogether(OPTS);
    });

    await act(async () => {
      await result.current.labelPeaks();
    });

    const anns = useApp.getState().annotations;
    expect(anns).toHaveLength(2);
    expect(anns.map((a) => a.x).sort()).toEqual([1.05, 3.05]);
    expect(anns.map((a) => a.text).sort()).toEqual(["1.05", "3.05"]);
  });

  it("a fitted peak that shrank to nothing is labelled only when the user selects it", async () => {
    const fit = fitted2(1.05, 3.05);
    fit.peaks[0]!.height = 3e-11;
    vi.mocked(fitMultiPeak).mockResolvedValue(fit);
    vi.mocked(askParams).mockResolvedValue({ template: "{index}:{center}", precision: 2 });
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(2));
    await act(async () => {
      await result.current.fitTogether(OPTS);
    });
    await act(async () => {
      await result.current.labelPeaks();
    });
    expect(useApp.getState().annotations.map((a) => a.text)).toEqual(["2:3.05"]); // keeps its own number
    await act(async () => {
      await result.current.labelPeaks(new Set([0]));
    });
    expect(useApp.getState().annotations.map((a) => a.text)).toEqual(["2:3.05", "1:1.05"]);
  });

  it("falls back to the DETECTED peaks when there is no fit result", async () => {
    vi.mocked(askParams).mockResolvedValue({ template: "{center}", precision: 2 });
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(2));

    await act(async () => {
      await result.current.labelPeaks();
    });

    const anns = useApp.getState().annotations;
    expect(anns).toHaveLength(2);
    expect(anns.map((a) => a.x).sort()).toEqual([1, 3]);
  });

  it("RULING 3 (red-first): a selection restricts labeling to only the selected detected peaks", async () => {
    vi.mocked(askParams).mockResolvedValue({ template: "{center}", precision: 2 });
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(2));

    await act(async () => {
      // Select only index 0 (center=1) of the two detected peaks — index 1
      // (center=3) must NOT be labeled.
      await result.current.labelPeaks(new Set([0]));
    });

    const anns = useApp.getState().annotations;
    expect(anns).toHaveLength(1);
    expect(anns[0].x).toBe(1);
  });

  it("RULING 3 (red-first): a selection restricts labeling to only the selected FITTED peaks", async () => {
    vi.mocked(fitMultiPeak).mockResolvedValue(fitted2(1.05, 3.05));
    vi.mocked(askParams).mockResolvedValue({ template: "{center}", precision: 2 });
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(2));
    await act(async () => {
      await result.current.fitTogether(OPTS);
    });

    await act(async () => {
      // Select only index 1 (center=3.05) of the two fitted peaks.
      await result.current.labelPeaks(new Set([1]));
    });

    const anns = useApp.getState().annotations;
    expect(anns).toHaveLength(1);
    expect(anns[0].x).toBe(3.05);
  });

  it("RULING 3: an empty selection (Set with size 0) still labels ALL peaks — the no-selection default", async () => {
    vi.mocked(askParams).mockResolvedValue({ template: "{center}", precision: 2 });
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(2));

    await act(async () => {
      await result.current.labelPeaks(new Set());
    });

    const anns = useApp.getState().annotations;
    expect(anns).toHaveLength(2);
  });

  it("a cancelled dialog creates zero annotations and no history entry", async () => {
    vi.mocked(askParams).mockResolvedValue(null);
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(2));
    const before = useApp.getState().history.length;

    await act(async () => {
      await result.current.labelPeaks();
    });

    expect(useApp.getState().annotations).toHaveLength(0);
    expect(useApp.getState().history.length).toBe(before);
  });
});

describe("usePeaks labelPeaks — MY RULING 1/2 (ordinary annotations, shared group identity)", () => {
  it("creates ordinary Annotation objects (no extra shape) sharing ONE groupId; editing one leaves the rest untouched", async () => {
    vi.mocked(askParams).mockResolvedValue({ template: "{center}", precision: 2 });
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(2));

    await act(async () => {
      await result.current.labelPeaks();
    });

    const anns = useApp.getState().annotations;
    expect(anns).toHaveLength(2);
    // Indistinguishable in SHAPE from a manually created annotation (MY RULING 1):
    // same keys as a plain addAnnotation() call, plus the optional groupId.
    const manualId = useApp.getState().addAnnotation(9, 9, "manual");
    const manual = useApp.getState().annotations.find((a) => a.id === manualId)!;
    for (const a of anns) {
      expect(Object.keys(a).sort()).toEqual(Object.keys({ ...manual, groupId: "x" }).sort());
    }
    const groupId = anns[0].groupId;
    expect(typeof groupId).toBe("string");
    expect(groupId).toBeTruthy();
    expect(anns[1].groupId).toBe(groupId);

    // Independent editability: patching one label never touches the other.
    const other = anns[1];
    useApp.getState().updateAnnotation(anns[0].id, { text: "edited by hand" });
    const after = useApp.getState().annotations.find((a) => a.id === other.id)!;
    expect(after).toEqual(other);
  });

  it("folds the whole run into exactly ONE undo entry — undo removes every label, redo restores them", async () => {
    vi.mocked(askParams).mockResolvedValue({ template: "{center}", precision: 2 });
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(2));
    const before = useApp.getState().history.length;

    await act(async () => {
      await result.current.labelPeaks();
    });

    expect(useApp.getState().annotations).toHaveLength(2); // N labels...
    expect(useApp.getState().history.length - before).toBe(1); // ...but ONE undo entry

    useApp.getState().undo();
    expect(useApp.getState().annotations).toHaveLength(0);

    useApp.getState().redo();
    expect(useApp.getState().annotations).toHaveLength(2);
  });
});

describe("usePeaks labelPeaks — MY RULING 4 (never mutates sources)", () => {
  it("never rewrites the dataset's DataStruct or the fit result — before labeling, and after editing/deleting a label", async () => {
    vi.mocked(fitMultiPeak).mockResolvedValue(fitted2(1.05, 3.05));
    vi.mocked(askParams).mockResolvedValue({ template: "{center}", precision: 2 });
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(2));
    await act(async () => {
      await result.current.fitTogether(OPTS);
    });

    const dataBefore = JSON.stringify(useApp.getState().datasets[0].data);
    const fitBefore = JSON.stringify(result.current.fitResult);

    await act(async () => {
      await result.current.labelPeaks();
    });

    expect(JSON.stringify(useApp.getState().datasets[0].data)).toBe(dataBefore);
    expect(JSON.stringify(result.current.fitResult)).toBe(fitBefore);

    const anns = useApp.getState().annotations;
    useApp.getState().updateAnnotation(anns[0].id, { text: "moved" });
    useApp.getState().removeAnnotation(anns[1].id);

    expect(JSON.stringify(useApp.getState().datasets[0].data)).toBe(dataBefore);
    expect(JSON.stringify(result.current.fitResult)).toBe(fitBefore);
  });
});

describe("usePeaks labelPeaks — MY RULING 5 (template tokens, unknown tokens, precision)", () => {
  it("renders a custom template, an unknown token literally, and honors precision", async () => {
    vi.mocked(askParams).mockResolvedValue({
      template: "peak {index}: {sigma} {center}",
      precision: 1,
    });
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(2));

    await act(async () => {
      await result.current.labelPeaks();
    });

    const anns = useApp.getState().annotations as Annotation[];
    const texts = anns.map((a) => a.text).sort();
    expect(texts).toEqual(["peak 1: {sigma} 1.0", "peak 2: {sigma} 3.0"]);
  });
});

// A dataset whose own y-channel actually spans the backgrounded peaks'
// apex (~500-530) — round 2's L1 tests originally reused the tiny (~1-6)
// default `DATA` fixture while mocking a peak apex around 530, a mismatch
// the M2 y-range backstop (round 3) now correctly clamps against; a
// REALISTIC yRange (matching what the plotted channel actually contains)
// is what these tests need to isolate the height+bg formula itself.
const BACKGROUNDED_DATA: DataStruct = {
  time: [0, 1, 2, 3, 4, 5],
  values: [[500], [530], [502], [525], [503], [500]],
  labels: ["I"],
  units: ["cps"],
  metadata: {},
};

describe("usePeaks labelPeaks — round-2 review: L1 CRITICAL apex y = height + bg", () => {
  it("detected peaks: label lands near the true apex (height + bg), not near height alone or zero", async () => {
    useApp.setState({ datasets: [{ id: "d1", name: "x.dat", data: BACKGROUNDED_DATA }], activeId: "d1" });
    // find_peaks_robust on a Gaussian riding a +500 DC offset: height=30, bg=500
    // (review's own repro) — true apex y is 530.
    vi.mocked(findPeaks).mockResolvedValue({
      peaks: [pk(1, 30, 0.8, 500), pk(3, 25, 0.9, 500)],
      background: [],
    });
    vi.mocked(askParams).mockResolvedValue({ template: "{center}", precision: 2 });
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(2));

    await act(async () => {
      await result.current.labelPeaks();
    });

    const anns = useApp.getState().annotations;
    expect(anns).toHaveLength(2);
    for (const a of anns) {
      expect(a.y).toBeGreaterThan(400); // near height+bg=530/525, nowhere near height (~30) or 0
    }
  });

  it("fitted peaks: label lands near the true apex (height + bg) too", async () => {
    useApp.setState({ datasets: [{ id: "d1", name: "x.dat", data: BACKGROUNDED_DATA }], activeId: "d1" });
    vi.mocked(fitMultiPeak).mockResolvedValue({
      peaks: [
        { center: 1, fwhm: 0.8, height: 30, bg: 500, eta: null, area: 4, status: "fitted(global)", model: "Lorentzian" },
        { center: 3, fwhm: 0.9, height: 25, bg: 500, eta: null, area: 5, status: "fitted(global)", model: "Lorentzian" },
      ],
      bgCoeffs: [500, 0],
      R2: 0.99,
      rmse: 0.5,
      nPeaks: 2,
      model: "Lorentzian",
    });
    vi.mocked(askParams).mockResolvedValue({ template: "{center}", precision: 2 });
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(2));
    await act(async () => {
      await result.current.fitTogether(OPTS);
    });

    await act(async () => {
      await result.current.labelPeaks();
    });

    const anns = useApp.getState().annotations;
    expect(anns).toHaveLength(2);
    for (const a of anns) {
      expect(a.y).toBeGreaterThan(400);
    }
  });
});

describe("usePeaks labelPeaks — round-2 review: L3 error handling", () => {
  it("a resolveDataset rejection surfaces as a toast and creates nothing, instead of failing silently", async () => {
    vi.mocked(askParams).mockResolvedValue({ template: "{center}", precision: 2 });
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(2));

    const original = useApp.getState().resolveDataset;
    useApp.setState({ resolveDataset: vi.fn().mockRejectedValue(new Error("network down")) });

    try {
      await act(async () => {
        await result.current.labelPeaks();
      });

      expect(useApp.getState().annotations).toHaveLength(0);
      expect(useToasts.getState().toasts.some((t) => t.kind === "danger")).toBe(true);
    } finally {
      useApp.setState({ resolveDataset: original }); // never leak the broken mock into later tests
    }
  });
});

describe("usePeaks labelPeaks — partial outcome (PRIMARY_SOFTWARE_AUDIT_PLAN 'labeling peaks failed')", () => {
  it("a failure mid-batch says how many labels landed before it and that Undo removes them — and Undo does", async () => {
    vi.mocked(askParams).mockResolvedValue({ template: "{center}", precision: 2 });
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(2));

    // The second annotation of the run throws inside withHistoryBatch, after
    // the first has already landed.
    const original = useApp.getState().addAnnotation;
    let calls = 0;
    useApp.setState({
      addAnnotation: (x, y, text, token) => {
        if (++calls === 2) throw new Error("store refused it");
        return original(x, y, text, token);
      },
    });
    try {
      await act(async () => {
        await result.current.labelPeaks();
      });
    } finally {
      useApp.setState({ addAnnotation: original });
    }

    expect(useApp.getState().annotations).toHaveLength(1);
    const msg = useToasts.getState().toasts.find((t) => t.kind === "danger")?.msg ?? "";
    expect(msg).toBe("labeling peaks failed after 1 of 2 labels: store refused it — Undo removes the 1 that landed");
    useApp.getState().undo();
    expect(useApp.getState().annotations).toHaveLength(0);
  });

  it("a failure before any label landed says nothing was added", async () => {
    vi.mocked(askParams).mockResolvedValue({ template: "{center}", precision: 2 });
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(2));

    const original = useApp.getState().resolveDataset;
    useApp.setState({ resolveDataset: vi.fn().mockRejectedValue(new Error("network down")) });
    try {
      await act(async () => {
        await result.current.labelPeaks();
      });
    } finally {
      useApp.setState({ resolveDataset: original });
    }

    expect(useApp.getState().annotations).toHaveLength(0);
    expect(useToasts.getState().toasts.find((t) => t.kind === "danger")?.msg).toBe(
      "labeling peaks failed: network down — nothing was added",
    );
  });
});

describe("usePeaks labelPeaks — round-3 review: M4 silent abort after the dialog", () => {
  it("a resolveDataset that resolves to nothing (dataset vanished mid-dialog) toasts instead of returning silently", async () => {
    vi.mocked(askParams).mockResolvedValue({ template: "{center}", precision: 2 });
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(2));

    const original = useApp.getState().resolveDataset;
    useApp.setState({ resolveDataset: vi.fn().mockResolvedValue(undefined) });

    try {
      await act(async () => {
        await result.current.labelPeaks();
      });

      expect(useApp.getState().annotations).toHaveLength(0);
      expect(useToasts.getState().toasts.some((t) => t.kind === "danger")).toBe(true);
    } finally {
      useApp.setState({ resolveDataset: original });
    }
  });
});

describe("usePeaks labelPeaks — round-2 review: L4 precision clamp", () => {
  it("an out-of-range precision (e.g. 999) is clamped to a sane value instead of throwing RangeError", async () => {
    vi.mocked(askParams).mockResolvedValue({ template: "{center}", precision: 999 });
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(2));

    await act(async () => {
      await result.current.labelPeaks();
    });

    const anns = useApp.getState().annotations;
    expect(anns).toHaveLength(2); // clamped, not aborted
    for (const a of anns) {
      const decimals = a.text.includes(".") ? a.text.split(".")[1].length : 0;
      expect(decimals).toBeLessThanOrEqual(10);
    }
  });
});

describe("usePeaks labelPeaks — round-2 review: L5 nested-batch undo hole", () => {
  it("refuses to run (creates nothing, no dialog) while another history batch is already in flight", async () => {
    vi.mocked(askParams).mockResolvedValue({ template: "{center}", precision: 2 });
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(2));

    useApp.setState({ historySuppressed: true }); // simulates e.g. an in-flight "import as new version"

    await act(async () => {
      await result.current.labelPeaks();
    });

    expect(askParams).not.toHaveBeenCalled();
    expect(useApp.getState().annotations).toHaveLength(0);
  });
});

describe("usePeaks labelPeaks — round-6 review: P4 the L5 re-check must guard the resolveDataset await window too", () => {
  it("refuses to run when another history batch starts WHILE resolveDataset is in flight, not just before it", async () => {
    vi.mocked(askParams).mockResolvedValue({ template: "{center}", precision: 2 });
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(2));

    // Both pre-flight checks (before the dialog, and right after it) pass
    // clean — historySuppressed only flips true DURING the resolveDataset
    // await itself, simulating an import batch (relink.ts's
    // importChangedAsNewVersion) starting in that exact window.
    const original = useApp.getState().resolveDataset;
    useApp.setState({
      resolveDataset: vi.fn().mockImplementation(async (id: string) => {
        const ds = await original(id);
        useApp.setState({ historySuppressed: true });
        return ds;
      }),
    });

    try {
      await act(async () => {
        await result.current.labelPeaks();
      });

      // The batch guard closest to withHistoryBatch must catch this — no
      // annotation may be created and folded into the import's undo entry.
      expect(useApp.getState().annotations).toHaveLength(0);
    } finally {
      useApp.setState({ resolveDataset: original, historySuppressed: false });
    }
  });
});

describe("usePeaks labelPeaks — round-2 review: L7 blank labels", () => {
  it("a template that renders blank for every peak (e.g. {area} on detected peaks) creates nothing and toasts", async () => {
    vi.mocked(askParams).mockResolvedValue({ template: "{area}", precision: 2 });
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(2)); // area: null on every detected peak

    const before = useApp.getState().history.length;
    await act(async () => {
      await result.current.labelPeaks();
    });

    expect(useApp.getState().annotations).toHaveLength(0);
    expect(useApp.getState().history.length).toBe(before); // no empty undo entry
    expect(useToasts.getState().toasts.length).toBeGreaterThan(0);
  });

  it("skips only the blank-label peaks, keeping the rest", async () => {
    vi.mocked(findPeaks).mockResolvedValue({
      peaks: [
        { center: 1, height: 5, fwhm: 0.8, prominence: 1, localSNR: 10, area: 3, bg: 0 },
        { center: 3, height: 6, fwhm: 0.9, prominence: 1, localSNR: 10, area: null, bg: 0 },
      ],
      background: [],
    });
    vi.mocked(askParams).mockResolvedValue({ template: "{area}", precision: 2 });
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(2));

    await act(async () => {
      await result.current.labelPeaks();
    });

    const anns = useApp.getState().annotations;
    expect(anns).toHaveLength(1);
    expect(anns[0].text).toBe("3.00");
    expect(anns[0].x).toBe(1);
  });
});

describe("usePeaks labelPeaks — round-4 review: N3 placement uses the LIVE zoom (xLim/yLim), not the full data range", () => {
  it("with a narrow yLim set, the label lands inside it, not offset by a fraction of the full (much wider) data range", async () => {
    // The dataset's own y-channel spans a huge range (0-100000) — a 5%
    // offset of THAT would be ~5000, dwarfing any zoomed-in window and
    // landing the label off-canvas (annotationPlugin then silently skips
    // drawing it — the run "succeeds" with nothing visible).
    const WIDE_DATA: DataStruct = {
      time: [0, 1, 2, 3, 4, 5],
      values: [[0], [100000], [50000], [70000], [20000], [0]],
      labels: ["I"],
      units: ["cps"],
      metadata: {},
    };
    useApp.setState({
      datasets: [{ id: "d1", name: "x.dat", data: WIDE_DATA }],
      activeId: "d1",
      yLim: [500, 600], // the user has zoomed into a narrow window around the peak
    });
    vi.mocked(findPeaks).mockResolvedValue({
      peaks: [pk(1, 30, 0.8, 500)], // apex = height + bg = 530, inside yLim
      background: [],
    });
    vi.mocked(askParams).mockResolvedValue({ template: "{center}", precision: 2 });
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(1));

    await act(async () => {
      await result.current.labelPeaks();
    });

    const anns = useApp.getState().annotations;
    expect(anns).toHaveLength(1);
    expect(anns[0].y).toBeGreaterThanOrEqual(500);
    expect(anns[0].y).toBeLessThanOrEqual(600); // inside the zoomed yLim, not off in the full 0-100000 range
  });

  it("falls back to the full data range when xLim/yLim are null (autoscale, unchanged behavior)", async () => {
    useApp.setState({
      datasets: [{ id: "d1", name: "x.dat", data: BACKGROUNDED_DATA }],
      activeId: "d1",
      xLim: null,
      yLim: null,
    });
    vi.mocked(findPeaks).mockResolvedValue({
      peaks: [pk(1, 30, 0.8, 500)],
      background: [],
    });
    vi.mocked(askParams).mockResolvedValue({ template: "{center}", precision: 2 });
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(1));

    await act(async () => {
      await result.current.labelPeaks();
    });

    const anns = useApp.getState().annotations;
    expect(anns).toHaveLength(1);
    expect(anns[0].y).toBeGreaterThan(400); // same as the L1 test — autoscale unaffected
  });
});

describe("usePeaks labelPeaks — round-5 review: O3 passes the live yScale through to placement", () => {
  it("on a log-scaled view, a weak peak's label stays a sensible LOG-SPACE distance above it, not a huge linear offset", async () => {
    useApp.setState({
      datasets: [{ id: "d1", name: "x.dat", data: BACKGROUNDED_DATA }],
      activeId: "d1",
      yLim: [1, 100000], // a log-relevant range (matches the pure-fn O3 tests)
      yScale: "log",
    });
    vi.mocked(findPeaks).mockResolvedValue({
      peaks: [pk(1, 10, 0.8, 0)], // apex = 10, a weak peak near the log range's bottom
      background: [],
    });
    vi.mocked(askParams).mockResolvedValue({ template: "{center}", precision: 2 });
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(1));

    await act(async () => {
      await result.current.labelPeaks();
    });

    const anns = useApp.getState().annotations;
    expect(anns).toHaveLength(1);
    expect(anns[0].y).toBeGreaterThan(10); // above its own apex
    // A plain LINEAR 5%-of-range offset would be ~5010 (10 + 0.05*99999) —
    // the exact bug O3 describes. A log-aware offset stays close to 10.
    expect(anns[0].y).toBeLessThan(100);
  });
});

describe("usePeaks labelPeaks — round-6 review: P3 a non-positive sample no longer disables the log transform on autoscale", () => {
  it("a dataset with one non-positive sample still gets log-spaced offsets on autoscale (yLim: null)", async () => {
    // A routine XRD case: a slightly negative/zero background sample
    // alongside real (positive) intensities spanning several decades.
    const DATA_WITH_NEGATIVE_SAMPLE: DataStruct = {
      time: [0, 1, 2, 3, 4, 5],
      values: [[-5], [10], [100], [1000], [10000], [100000]],
      labels: ["I"],
      units: ["cps"],
      metadata: {},
    };
    useApp.setState({
      datasets: [{ id: "d1", name: "x.dat", data: DATA_WITH_NEGATIVE_SAMPLE }],
      activeId: "d1",
      yLim: null, // autoscale — finiteRange(y) must do the positive-only filtering itself
      yScale: "log",
    });
    vi.mocked(findPeaks).mockResolvedValue({
      peaks: [pk(1, 10, 0.8, 0)], // apex = 10, the smallest POSITIVE sample
      background: [],
    });
    vi.mocked(askParams).mockResolvedValue({ template: "{center}", precision: 2 });
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(1));

    await act(async () => {
      await result.current.labelPeaks();
    });

    const anns = useApp.getState().annotations;
    expect(anns).toHaveLength(1);
    expect(anns[0].y).toBeGreaterThan(10); // above its own apex
    // If the -5 sample had disabled the log transform (finiteRange(y)[0]
    // <= 0 -> the range fails to transform -> whole call reverts to
    // linear), the offset would be ~5000 (5% of a ~100005-wide range) —
    // the exact bug this finding describes. A log-aware offset, using the
    // smallest POSITIVE sample (10) as the floor instead of -5, stays
    // close to the apex.
    expect(anns[0].y).toBeLessThan(100);
  });
});

describe("usePeaks durable peak table (PRIMARY_SOFTWARE_AUDIT_PLAN P2.1)", () => {
  it("a simultaneous fit becomes the dataset's durable table, with provenance", async () => {
    useApp.setState({
      datasets: [{ id: "d1", name: "film.xrdml", data: { ...DATA, metadata: { wavelength_a: 1.5406 } } }],
      activeId: "d1",
      peakOverlay: null,
    });
    vi.mocked(fitMultiPeak).mockResolvedValue(fitted(1.02));
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(2));
    await act(async () => {
      await result.current.fitTogether(OPTS);
    });

    const table = useApp.getState().datasets[0].peakTable;
    expect(table?.peaks.map((p) => p.center)).toEqual([1.02]);
    expect(table?.peaks[0].model).toBe("Lorentzian");
    expect(table?.peaks[0].id).toBeTruthy();
    expect(table?.peaks[0].excluded).toBe(false);
    expect(table?.provenance).toMatchObject({
      datasetId: "d1",
      datasetName: "film.xrdml",
      method: "simultaneous",
      bgDegree: 1,
      linkMode: "None",
      constrain: false,
      wavelengthA: 1.5406,
    });
    // Same record the hook exposes to the panel.
    expect(result.current.peakTable).toEqual(table);
  });

  it("an independent (fitEach) run records method 'independent'", async () => {
    vi.mocked(fitPeak).mockResolvedValue(single(1.02, true));
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(2));
    await act(async () => {
      await result.current.fitEach(OPTS);
    });
    expect(useApp.getState().datasets[0].peakTable?.provenance.method).toBe("independent");
  });

  it("a fitEach that produced nothing leaves an earlier good table alone", async () => {
    vi.mocked(fitMultiPeak).mockResolvedValue(fitted(1.02));
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(2));
    await act(async () => {
      await result.current.fitTogether(OPTS);
    });
    const good = useApp.getState().datasets[0].peakTable;
    expect(good?.peaks).toHaveLength(1);

    vi.mocked(fitPeak).mockResolvedValue(single(1.02, false)); // every window fails
    await act(async () => {
      await result.current.fitEach(OPTS);
    });
    expect(useApp.getState().datasets[0].peakTable).toBe(good);
  });

  it("publishing the table does NOT re-run the peak search or clobber the fitted overlay", async () => {
    vi.mocked(fitMultiPeak).mockResolvedValue(fitted(1.02));
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(2));
    expect(findPeaks).toHaveBeenCalledTimes(1);
    await act(async () => {
      await result.current.fitTogether(OPTS);
    });
    // The publish replaces the dataset object; the detect effect must not
    // re-arm on it (it depends on the detection inputs, not on the whole
    // dataset), or the fitted markers would be replaced by detected ones.
    expect(findPeaks).toHaveBeenCalledTimes(1);
    expect(result.current.fitResult?.peaks[0].center).toBe(1.02);
  });

  it("re-detects when the DATA changes, as before", async () => {
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(2));
    expect(findPeaks).toHaveBeenCalledTimes(1);
    act(() => {
      useApp.setState({
        datasets: [{ id: "d1", name: "x.dat", data: { ...DATA, values: [[2], [6], [3], [7], [3], [2]] } }],
      });
    });
    await waitFor(() => expect(vi.mocked(findPeaks).mock.calls.length).toBe(2));
  });

  it("re-detects when rows are excluded, as before", async () => {
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(2));
    act(() => {
      useApp.setState({ datasets: [{ id: "d1", name: "x.dat", data: DATA, excludedRows: [1] }] });
    });
    await waitFor(() => expect(vi.mocked(findPeaks).mock.calls.length).toBe(2));
  });

  it("rehydrates the fitted table from a reopened project (no fit re-run)", async () => {
    const saved = peakTableFromFit(fitted(1.02), {
      datasetId: "d1",
      datasetName: "x.dat",
      method: "simultaneous",
      bgDegree: 1,
      linkMode: "None",
      constrain: false,
      wavelengthA: null,
    });
    useApp.setState({
      datasets: [{ id: "d1", name: "x.dat", data: DATA, peakTable: saved }],
      activeId: "d1",
      peakOverlay: null,
    });
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.fitResult).not.toBeNull());
    expect(result.current.fitResult).toEqual(fitted(1.02));
    expect(fitMultiPeak).not.toHaveBeenCalled();
  });

  it("does not present a saved full-view fit beside an explicit subset analysis", async () => {
    const dataset = { id: "d1", name: "x.dat", data: DATA };
    const saved = peakTableFromFit(fitted(1.02), {
      datasetId: "d1",
      datasetName: "x.dat",
      method: "simultaneous",
      bgDegree: 1,
      linkMode: "None",
      constrain: false,
      wavelengthA: null,
    });
    useApp.setState({ datasets: [{ ...dataset, peakTable: saved }], activeId: "d1", peakOverlay: null });
    useAnalysisSelection.setState({
      toolId: "peaks",
      selection: captureAnalysisSelection({
        datasets: [dataset], activeId: "d1", selectedIds: ["d1"], xKey: null, yKeys: [0],
        seriesOrder: null, errKeys: {}, selection: { datasetId: "d1", rows: [1, 3, 5] }, range: null,
      }, "analysis-center"),
    });
    expect(useAnalysisSelection.getState().selection?.items[0].rowIds).toEqual([1, 3, 5]);

    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(2));
    expect(useAnalysisSelection.getState().selection?.items[0].rowIds).toEqual([1, 3, 5]);
    expect(result.current.fitResult).toBeNull();
    expect(result.current.peakTable).toBe(saved);
    expect(findPeaks).toHaveBeenCalledWith({ x: [1, 3, 5], y: [5, 6, 1] });
  });

  it("does NOT rehydrate a table whose data moved under it (review round 2)", async () => {
    const saved = peakTableFromFit(fitted(1.02), {
      datasetId: "d1",
      datasetName: "x.dat",
      method: "simultaneous",
      bgDegree: 1,
      linkMode: "None",
      constrain: false,
      wavelengthA: null,
      fingerprint: peakDataFingerprint({
        id: "d1",
        name: "x.dat",
        data: { ...DATA, values: [[9], [9], [9], [9], [9], [9]] },
      }),
    });
    useApp.setState({
      datasets: [{ id: "d1", name: "x.dat", data: DATA, peakTable: saved }],
      activeId: "d1",
      peakOverlay: null,
    });
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(2));
    // Detection ran over the live data; the stale fit is NOT presented.
    expect(result.current.fitResult).toBeNull();
    // The record itself survives — it is the store's, not this hook's, to drop.
    expect(result.current.peakTable).toBe(saved);
  });

  it("does NOT re-present the fit once a ROW IS EXCLUDED (round 3 CONFIRMED 4)", async () => {
    // The fit ran on the analysis view; excluding a row changes that view
    // while `ds.data` is untouched. Detection re-runs on the new subset, and
    // the very same effect used to rehydrate the OLD subset's fit over it.
    vi.mocked(fitMultiPeak).mockResolvedValue(fitted(1.02));
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(2));
    await act(async () => {
      await result.current.fitTogether(OPTS);
    });
    expect(result.current.fitResult?.peaks[0].center).toBe(1.02);
    act(() => {
      useApp.setState({ datasets: [{ ...useApp.getState().datasets[0], excludedRows: [3] }] });
    });
    await waitFor(() => expect(vi.mocked(findPeaks).mock.calls.length).toBe(2));
    expect(result.current.fitResult).toBeNull();
    // The record itself survives — it is the store's, not this hook's, to drop.
    expect(result.current.peakTable).not.toBeNull();
  });

  it("stamps the x axis the fit RAN on, not the plotted one (round 3 NIT 2)", async () => {
    // With no effective y channel, `selectedFitData` returns null and
    // `peakInputs` fits on the TIME axis — so the provenance must name the
    // time column, never `labels[xKey]`/`units[xKey]` of a channel the fit
    // never touched.
    useApp.setState({
      datasets: [
        {
          id: "d1",
          name: "x.dat",
          data: {
            ...DATA,
            labels: ["q"],
            units: ["1/A"],
            metadata: { x_column_name: "2-Theta", x_column_unit: "deg" },
          },
        },
      ],
      xKey: 0,
      yKeys: [],
    });
    vi.mocked(fitMultiPeak).mockResolvedValue(fitted(1.02));
    // an x axis named 2-Theta (deg) takes the powder search by default
    vi.mocked(findXrdPeaks).mockResolvedValue({ peaks: [pk(1, 5, 0.8), pk(3, 6, 0.9)], background: [], rejected: [] });
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(2));
    await act(async () => {
      await result.current.fitTogether(OPTS);
    });
    const prov = useApp.getState().datasets[0].peakTable?.provenance;
    expect(prov?.xLabel).toBe("2-Theta");
    expect(prov?.xUnit).toBe("deg");
  });

  it("a cell edit re-runs detection and does not bring the pre-edit fit back", async () => {
    // Through the REAL store action, not a setState stub: `setCellValue` drops
    // the table, and even if it had not, the fingerprint no longer matches.
    vi.mocked(fitMultiPeak).mockResolvedValue(fitted(1.02));
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(2));
    await act(async () => {
      await result.current.fitTogether(OPTS);
    });
    expect(result.current.fitResult?.peaks[0].center).toBe(1.02);
    expect(findPeaks).toHaveBeenCalledTimes(1);

    act(() => useApp.getState().setCellValue("d1", 1, 0, 500));

    await waitFor(() => expect(vi.mocked(findPeaks).mock.calls.length).toBe(2));
    await waitFor(() => expect(result.current.fitResult).toBeNull());
    expect(useApp.getState().datasets[0].peakTable).toBeUndefined();
  });

  it("toggleExcluded marks the peak by its durable id and un-marks it again", async () => {
    vi.mocked(fitMultiPeak).mockResolvedValue(fitted(1.02));
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(2));
    await act(async () => {
      await result.current.fitTogether(OPTS);
    });
    const id = result.current.peakTable!.peaks[0].id;
    act(() => result.current.toggleExcluded(id, true));
    expect(useApp.getState().datasets[0].peakTable?.peaks[0].excluded).toBe(true);
    act(() => result.current.toggleExcluded(id, false));
    expect(useApp.getState().datasets[0].peakTable?.peaks[0].excluded).toBe(false);
  });
});

describe("usePeaks labelPeaks — {hkl}/{phase} from XRD reference sticks (gap audit 2 #12)", () => {
  const stick = { intensity: 1, baseline: 0, height: 0.2, color: "#000", visible: true, showLabel: false };

  it("labels each peak with the nearest reference reflection within the tolerance", async () => {
    useApp.setState({
      refLines: [
        { id: "r1", axis: "x", value: 1.05, label: "(111)", groupId: "g", groupLabel: "Au · λ 1.54060 Å", stick },
        { id: "r2", axis: "x", value: 5, label: "(200)", groupId: "g", stick },
      ],
    });
    vi.mocked(askParams).mockResolvedValue({ template: "{phase} {hkl}", precision: 2, tolerance: 0.2 });
    // The backend (calc/phase_match.py) assigns peak 0 to the Au pattern's (111).
    vi.mocked(xrdMatch).mockResolvedValue({
      phases: [{ name: "Au", matches: [{ peak_index: 0, label: "(111)" }] }],
    } as unknown as XrdMatchResult);
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(2));
    await act(async () => {
      await result.current.labelPeaks();
    });
    // Peak 3 has no stick within 0.2° — its label renders blank and is skipped.
    expect(useApp.getState().annotations.map((a) => a.text)).toEqual(["Au (111)"]);
    // Request: peaks, the pattern's own λ (the file records none), sticks only, no chance guard.
    expect(vi.mocked(xrdMatch).mock.calls[0][0]).toMatchObject({
      wavelength: 1.5406, tolerance: 0.2, include_builtin: false, chance_guard: false, min_fom: 0,
      patterns: [{ name: "Au", wavelength: 1.5406, lines: [{ two_theta: 1.05, label: "(111)" }, { two_theta: 5, label: "(200)" }] }],
    });
    expect(useToasts.getState().toasts.at(-1)?.msg).toMatch(/1 peak has no reference reflection within 0.2°/);
  });

  it("refuses {hkl}/{phase} when no wavelength is known (fail closed)", async () => {
    useApp.setState({ refLines: [{ id: "r1", axis: "x", value: 1.05, label: "(111)", groupId: "g", groupLabel: "Au · λ unknown", stick }] });
    vi.mocked(askParams).mockResolvedValue({ template: "{hkl}", precision: 2, tolerance: 0.2 });
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(2));
    await act(async () => { await result.current.labelPeaks(); });
    expect(useApp.getState().annotations).toHaveLength(0);
    expect(useToasts.getState().toasts.at(-1)?.msg).toMatch(/need the X-ray wavelength/);
    expect(xrdMatch).not.toHaveBeenCalled();
  });

  it("asks for a reference pattern instead of labeling when none is on the plot", async () => {
    useApp.setState({ refLines: [] });
    vi.mocked(askParams).mockResolvedValue({ template: "{hkl}", precision: 2, tolerance: 0.2 });
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(2));
    await act(async () => {
      await result.current.labelPeaks();
    });
    expect(useApp.getState().annotations).toHaveLength(0);
    expect(useToasts.getState().toasts.at(-1)?.msg).toMatch(/XRD reference pattern/);
  });
});
