import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { findPeaks, fitMultiPeak } from "../../../lib/api/peaks";
import type { DataStruct, MultiFitResult, Peak } from "../../../lib/types";
import { useAnalysisSelection } from "../../../store/analysisSelection";
import { usePendingOps } from "../../../store/pendingOps";
import { useApp } from "../../../store/useApp";
import { usePeakComponentsPref } from "../../../store/peakComponentsPref";
import { restorePeakFitCurve } from "./peakFitRestore";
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
  usePeakComponentsPref.setState({ show: false });
  usePendingOps.setState({ ops: [] });
  useAnalysisSelection.setState({ toolId: null, selection: null });
  useApp.setState({
    datasets: [{ id: "d1", name: "x.dat", data: DATA }], activeId: "d1", xKey: null, yKeys: null, seriesOrder: null,
    peakOverlay: null, fitOverlay: null, annotations: [], history: [], future: [], historySuppressed: false,
  });
  vi.mocked(findPeaks).mockResolvedValue({ peaks: [pk(2, 4), pk(6, 6)], background: [] });
  vi.mocked(fitMultiPeak).mockResolvedValue(FIT);
});

const parts = () => useApp.getState().fitOverlay?.parts;

describe("Fit all together: Show peak components", () => {
  it("is off by default: the composite alone", async () => {
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(2));
    await act(async () => result.current.fitTogether(OPTS));
    expect(useApp.getState().fitOverlay).not.toBeNull();
    expect(parts()).toBeUndefined();
  });

  it("on: each peak (on the baseline) and the baseline ride with the composite", async () => {
    usePeakComponentsPref.setState({ show: true });
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(2));
    await act(async () => result.current.fitTogether(OPTS));
    const o = useApp.getState().fitOverlay!;
    expect(o.parts!.map((p) => p.label)).toEqual(["peak 1", "peak 2", "fit baseline"]);
    // composite = baseline + the two profiles; each drawn peak = baseline + its profile
    const [p1, p2, base] = o.parts!.map((p) => p.y);
    expect(p1![2]! + p2![2]! - base![2]!).toBeCloseTo(o.y[2]!, 9);
  });

  it("flipping the option redraws in place; Undo / Redo take the components with the composite", async () => {
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(2));
    await act(async () => result.current.fitTogether(OPTS));
    act(() => usePeakComponentsPref.getState().setShow(true));
    expect(parts()).toHaveLength(3);
    const withParts = useApp.getState().fitOverlay;
    act(() => useApp.getState().undo());
    act(() => useApp.getState().undo());
    expect(useApp.getState().fitOverlay).toBeNull();
    act(() => useApp.getState().redo());
    act(() => useApp.getState().redo());
    expect(useApp.getState().fitOverlay).toBe(withParts);
    act(() => usePeakComponentsPref.getState().setShow(false));
    expect(parts()).toBeUndefined();
    expect(useApp.getState().fitOverlay!.name).toBe("fit: Lorentzian, 2 peaks");
  });

  it("reopening a project redraws the components only while the option is on", async () => {
    const { result } = renderHook(() => usePeaks());
    await waitFor(() => expect(result.current.peaks).toHaveLength(2));
    await act(async () => result.current.fitTogether(OPTS));
    for (const on of [false, true]) {
      usePeakComponentsPref.setState({ show: on });
      useApp.setState({ fitOverlay: null });
      expect(restorePeakFitCurve(useApp.getState(), "d1")).toBe(true);
      expect(parts() !== undefined).toBe(on);
    }
  });
});
