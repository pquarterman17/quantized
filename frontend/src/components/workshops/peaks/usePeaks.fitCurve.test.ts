import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { findPeaks, fitMultiPeak, fitPeak } from "../../../lib/api/peaks";
import type { DataStruct, MultiFitResult, Peak } from "../../../lib/types";
import { useAnalysisSelection } from "../../../store/analysisSelection";
import { usePendingOps } from "../../../store/pendingOps";
import { useApp } from "../../../store/useApp";
import { fittedMarkers } from "./peakFitCurve";
import { usePeaks } from "./usePeaks";

vi.mock("../../../lib/api", () => ({ fetchBookData: vi.fn() }));
vi.mock("../../../lib/api/reductions", () => ({ xrdMatch: vi.fn() }));
vi.mock("../../../lib/api/peaks", () => ({ findPeaks: vi.fn(), fitMultiPeak: vi.fn(), fitPeak: vi.fn() }));
vi.mock("../../overlays/ParamDialog", () => ({ askParams: vi.fn() }));

const DATA: DataStruct = {
  time: [0, 1, 2, 3, 4, 5, 6, 7, 8],
  values: [[1], [2], [5], [2], [1], [3], [7], [3], [1]],
  labels: ["I"], units: ["cps"], metadata: {},
};
const pk = (center: number, height: number): Peak => ({ center, height, fwhm: 1, prominence: 1, localSNR: 10, area: null, bg: 0 });
const FIT: MultiFitResult = {
  peaks: [
    { center: 2, fwhm: 1, height: 4, bg: 1, eta: null, area: 4, status: "fitted(global)", model: "Lorentzian" },
    { center: 6, fwhm: 1, height: 6, bg: 1, eta: null, area: 6, status: "fitted(global)", model: "Lorentzian" },
  ],
  bgCoeffs: [1, 0], R2: 0.99, rmse: 0.1, nPeaks: 2, model: "Lorentzian",
};
const OPTS = { model: "Lorentzian", bgDegree: 1, linkMode: "None", constrain: false };

beforeEach(() => {
  vi.clearAllMocks();
  usePendingOps.setState({ ops: [] });
  useAnalysisSelection.setState({ toolId: null, selection: null });
  useApp.setState({
    datasets: [{ id: "d1", name: "x.dat", data: DATA }], activeId: "d1", xKey: null, yKeys: null, seriesOrder: null,
    peakOverlay: null, fitOverlay: null, annotations: [], history: [], future: [], historySuppressed: false,
  });
  vi.mocked(findPeaks).mockResolvedValue({ peaks: [pk(2, 4), pk(6, 6)], background: [] });
  vi.mocked(fitMultiPeak).mockResolvedValue(FIT);
});

describe("Fit all together draws the model curve", () => {
  it("sets a named dashed fit overlay: the sum of the fitted peaks and the background", async () => {
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(2));
    await act(async () => result.current.fitTogether(OPTS));
    const o = useApp.getState().fitOverlay!;
    expect(o).toMatchObject({ datasetId: "d1", curveFit: true, name: "fit: Lorentzian, 2 peaks" });
    // apex of the first peak: height 4 + background 1; midway between the peaks the tails add to the baseline.
    expect(o.y[2]).toBeCloseTo(1 + 4 + 6 / (1 + 4 * 16), 9);
    expect(o.y).toHaveLength(9);
    expect(o.y.every((v) => typeof v === "number")).toBe(true);
  });

  it("puts every peak marker on the drawn curve, neighbours' tails included", async () => {
    // Broad overlapping peaks: own height + background is far below the curve there.
    vi.mocked(fitMultiPeak).mockResolvedValue({ ...FIT, peaks: FIT.peaks.map((p) => ({ ...p, fwhm: 6 })) });
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(2));
    await act(async () => result.current.fitTogether(OPTS));
    const { fitOverlay, peakOverlay } = useApp.getState();
    const at = peakOverlay!.y.flatMap((v, i) => (v == null ? [] : [i]));
    expect(at).toEqual([2, 6]);
    for (const i of at) expect(peakOverlay!.y[i]).toBeCloseTo(fitOverlay!.y[i] as number, 9);
    expect(peakOverlay!.y[2]).toBeGreaterThan(5 + 1); // 4 + 1 alone would be 5
  });

  it("peaks fitted one by one keep their own height + background", () => {
    const each: MultiFitResult = { ...FIT, bgCoeffs: [], R2: null, rmse: null };
    expect(fittedMarkers(each, DATA.time)).toEqual([{ center: 2, height: 5 }, { center: 6, height: 7 }]);
  });

  it("Undo removes it with the table, Redo brings it back; an exclude toggle leaves it", async () => {
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(2));
    await act(async () => result.current.fitTogether(OPTS));
    const drawn = useApp.getState().fitOverlay;
    expect(drawn).not.toBeNull();
    act(() => result.current.toggleExcluded(useApp.getState().datasets[0]!.peakTable!.peaks[0]!.id, true));
    expect(useApp.getState().fitOverlay).toBe(drawn);
    act(() => useApp.getState().undo());
    act(() => useApp.getState().undo());
    expect(useApp.getState().datasets[0]!.peakTable).toBeUndefined();
    expect(useApp.getState().fitOverlay).toBeNull();
    act(() => useApp.getState().redo());
    act(() => useApp.getState().redo());
    expect(useApp.getState().fitOverlay).toBe(drawn);
  });

  it("draws nothing for a per-peak (independent) fit", async () => {
    vi.mocked(fitPeak).mockResolvedValue({ success: true, reason: "", center: 2, fwhm: 1, height: 4, bg: 1, eta: null, area: 4, params: [], model: "Lorentzian", window: [0, 4] });
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(2));
    await act(async () => result.current.fitEach(OPTS));
    expect(useApp.getState().fitOverlay).toBeNull();
  });
});

describe("the doublet a fit used is recorded in its table", () => {
  const withLines = () => useApp.setState({
    datasets: [{ id: "d1", name: "x.dat", data: { ...DATA, metadata: { wavelength_a: 1.540598, alpha2: 1.544426 } } }],
  });

  it("Fit all together records the lines it tied, and Fit each does too", async () => {
    withLines();
    vi.mocked(fitPeak).mockResolvedValue({ success: true, reason: "", center: 2, fwhm: 1, height: 4, bg: 1, eta: null, area: 4, params: [], model: "Lorentzian", window: [0, 4] });
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(2));
    await act(async () => result.current.fitTogether(OPTS));
    expect(useApp.getState().datasets[0]!.peakTable!.provenance.ka2).toEqual({ ka1_a: 1.540598, ka2_a: 1.544426, ka2_ratio: 0.5 });
    await act(async () => result.current.fitEach(OPTS));
    expect(useApp.getState().datasets[0]!.peakTable!.provenance.ka2).toEqual({ ka1_a: 1.540598, ka2_a: 1.544426, ka2_ratio: 0.5 });
  });

  it("records nothing when no doublet was used", async () => {
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(2));
    await act(async () => result.current.fitTogether(OPTS));
    expect(useApp.getState().datasets[0]!.peakTable!.provenance).not.toHaveProperty("ka2");
  });
});
