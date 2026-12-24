// Peaks point: the find, "Fit all together" and "Fit each" send the direction of THIS dataset's own Y column.

import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { findPeaks, fitMultiPeak, fitPeak } from "../../../lib/api/peaks";
import { askParams } from "../../overlays/ParamDialog";
import type { DataStruct, MultiFitResult, Peak } from "../../../lib/types";
import { useAnalysisSelection } from "../../../store/analysisSelection";
import { usePendingOps } from "../../../store/pendingOps";
import { useApp } from "../../../store/useApp";
import { DEFAULT_PEAK_FIND } from "./peakFindParams";
import { usePeaks } from "./usePeaks";

vi.mock("../../../lib/api", () => ({ fetchBookData: vi.fn() }));
vi.mock("../../../lib/api/reductions", () => ({ xrdMatch: vi.fn() }));
vi.mock("../../../lib/api/peaks", () => ({
  findPeaks: vi.fn(), findXrdPeaks: vi.fn(), fitMultiPeak: vi.fn(), fitPeak: vi.fn(),
}));
vi.mock("../../overlays/ParamDialog", () => ({ askParams: vi.fn() }));

const DATA: DataStruct = {
  time: [0, 1, 2, 3, 4, 5, 6, 7],
  values: [[1, 90], [5, 90], [2, 50], [6, 88], [2, 90], [1, 60], [1, 90], [1, 90]],
  labels: ["Absorbance", "Transmission"],
  units: ["", ""],
  metadata: { technique: "spectroscopy" },
};
const dip = (center: number, height: number): Peak => ({ center, height, fwhm: 0.8, prominence: -height, localSNR: 9, area: null, bg: 90 });
const OPTS = { model: "Lorentzian", bgDegree: 1, linkMode: "None", constrain: false };
const fitted: MultiFitResult = {
  peaks: [{ center: 2, fwhm: 0.8, height: -40, bg: 90, eta: null, area: -50, status: "fitted(global)", model: "Lorentzian" }],
  bgCoeffs: [90, 0], R2: 0.99, rmse: 0.1, nPeaks: 1, model: "Lorentzian",
};

const useColumn = (y: number) => useApp.setState({ datasets: [{ id: "d1", name: "ir.spc", data: DATA }], activeId: "d1", xKey: null, yKeys: [y] });

beforeEach(() => {
  vi.clearAllMocks();
  usePendingOps.setState({ ops: [] });
  useAnalysisSelection.setState({ toolId: null, selection: null });
  useApp.setState({ seriesOrder: null, peakOverlay: null, annotations: [], history: [], future: [], historySuppressed: false, xLim: null, yLim: null, yScale: "linear" });
  vi.mocked(findPeaks).mockResolvedValue({ peaks: [dip(2, -40)], background: [] });
  vi.mocked(fitMultiPeak).mockResolvedValue(fitted);
  vi.mocked(fitPeak).mockResolvedValue({
    success: true, reason: "", center: 2, fwhm: 0.8, height: -40, bg: 90, eta: null, area: -50, params: [], model: "Lorentzian", window: [0, 4],
  });
});

describe("Peaks point, per dataset", () => {
  it("searches a transmittance column for dips and says why", async () => {
    useColumn(1);
    const { result } = renderHook(() => usePeaks({ params: { ...DEFAULT_PEAK_FIND }, seq: 0 }));
    await waitFor(() => expect(result.current.peaks).toHaveLength(1));
    expect(vi.mocked(findPeaks).mock.calls[0]![0]).toMatchObject({ direction: "down" });
    expect(vi.mocked(findPeaks).mock.calls[0]![0]).not.toHaveProperty("point");
    expect(result.current.direction).toMatchObject({ direction: "down", reason: "the column is a transmittance" });
  });

  it("searches the absorbance column of the SAME dataset for peaks (a spectrum: with its own resolution)", async () => {
    useColumn(0);
    vi.mocked(findPeaks).mockResolvedValue({ peaks: [{ ...dip(1, 4), bg: 1, prominence: 4 }], background: [] });
    const { result } = renderHook(() => usePeaks({ params: { ...DEFAULT_PEAK_FIND }, seq: 0 }));
    await waitFor(() => expect(result.current.peaks).toHaveLength(1));
    expect(Object.keys(vi.mocked(findPeaks).mock.calls[0]![0]).sort()).toEqual(["close_neighbours", "x", "y"]);
    expect(result.current.direction?.direction).toBe("up");
  });

  it("obeys an explicit Up on a transmittance", async () => {
    useColumn(1);
    const { result } = renderHook(() => usePeaks({ params: { ...DEFAULT_PEAK_FIND, point: "up" }, seq: 0 }));
    await waitFor(() => expect(result.current.peaks).toHaveLength(1));
    expect(vi.mocked(findPeaks).mock.calls[0]![0]).not.toHaveProperty("direction");
  });

  it("drops the Automatic search's answer when it lands after the switch to Up (BUG-046)", async () => {
    useColumn(1);
    let answerAuto!: (r: Awaited<ReturnType<typeof findPeaks>>) => void;
    let asked!: () => void;
    const autoAsked = new Promise<void>((resolve) => (asked = resolve));
    vi.mocked(findPeaks)
      .mockImplementationOnce(() => (asked(), new Promise((resolve) => (answerAuto = resolve))))
      .mockResolvedValueOnce({ peaks: [{ ...dip(1, 4), bg: 1, prominence: 4 }], background: [] });
    const { result, rerender } = renderHook(
      ({ point, seq }: { point: "auto" | "up"; seq: number }) => usePeaks({ params: { ...DEFAULT_PEAK_FIND, point }, seq }),
      { initialProps: { point: "auto" as "auto" | "up", seq: 0 } },
    );
    await act(() => autoAsked);
    rerender({ point: "up", seq: 1 });
    await waitFor(() => expect(result.current.direction?.direction).toBe("up"));
    await act(async () => answerAuto({ peaks: [dip(2, -40), dip(5, -30)], background: [] }));
    expect(result.current.direction?.direction).toBe("up");
    expect(result.current.peaks).toMatchObject([{ center: 1, height: 4 }]);
    expect(result.current.busy).toBe(false);
  });

  it("fits together and each as dips, and records the direction on the table", async () => {
    useColumn(1);
    const { result } = renderHook(() => usePeaks({ params: { ...DEFAULT_PEAK_FIND }, seq: 0 }));
    await waitFor(() => expect(result.current.peaks).toHaveLength(1));
    await act(async () => { await result.current.fitTogether(OPTS); });
    expect(vi.mocked(fitMultiPeak).mock.calls[0]![0]).toMatchObject({ direction: "down", peaks: [{ height: -40 }] });
    await waitFor(() => expect(useApp.getState().datasets[0]!.peakTable?.provenance.direction).toBe("down"));
    expect(useApp.getState().datasets[0]!.peakTable?.peaks[0]).toMatchObject({ height: -40, area: -50 });
    await act(async () => { await result.current.fitEach(OPTS); });
    expect(vi.mocked(fitPeak).mock.calls[0]![0]).toMatchObject({ direction: "down" });
  });
});

describe("labels of dips", () => {
  it("go below the dip, clear of the data, and inside the view", async () => {
    // another band deeper than the one labelled leaves room under it
    useApp.setState({ datasets: [{ id: "d1", name: "ir.spc", data: { ...DATA, values: DATA.values.map((r, i) => (i === 5 ? [1, 10] : r)) } }], activeId: "d1", xKey: null, yKeys: [1] });
    vi.mocked(askParams).mockResolvedValue({ template: "{center}", precision: 0, tolerance: 0.5 });
    const { result } = renderHook(() => usePeaks({ params: { ...DEFAULT_PEAK_FIND }, seq: 0 }));
    await waitFor(() => expect(result.current.peaks).toHaveLength(1));
    await act(async () => { await result.current.labelPeaks(); });
    const note = useApp.getState().annotations.at(-1)!;
    expect(note.text).toBe("2");
    expect(note.y).toBeLessThan(50); // the lowest data point of the band is 50 %
    expect(note.y).toBeGreaterThanOrEqual(10); // and inside the data's own range
  });
});
