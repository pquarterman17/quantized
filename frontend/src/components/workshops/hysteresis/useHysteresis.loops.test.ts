import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { hysteresisAnalysis, hysteresisLoops, subtractHysteresisBackground } from "../../../lib/api/magnetometry";
import type { DataStruct } from "../../../lib/types";
import { useAnalysisSelection } from "../../../store/analysisSelection";
import { useApp } from "../../../store/useApp";
import { useHysteresis } from "./useHysteresis";

vi.mock("../../../lib/api/magnetometry", () => ({
  hysteresisAnalysis: vi.fn(),
  hysteresisLoops: vi.fn(),
  subtractHysteresisBackground: vi.fn(),
}));

// Two stacked loops: 30 rows at 2 K then 30 rows at 4 K; columns M, Temperature.
const H = Array.from({ length: 60 }, (_, i) => (i % 30) - 15);
const DATA: DataStruct = {
  time: H,
  values: H.map((_h, i) => [i / 100, i < 30 ? 2 : 4]),
  labels: ["M", "Temperature"],
  units: ["emu", "K"],
  metadata: { x_column_name: "Magnetic Field", x_column_unit: "Oe" },
};
const loopEntry = (index: number, t: number) => ({
  index, start: index * 30, stop: index * 30 + 30, n: 30, how: "held", held: { Temperature: t }, cycle: 0, error: null,
  summary: { HcMean: 100 + index, MrMean: 0.1, MsMean: 1, squareness: 0.1, loopArea: 5, SFD: { peakH: 1, fwhm: 1 }, tailsOpen: false, backgroundSlope: null, warnings: [] },
});

beforeEach(() => {
  vi.clearAllMocks();
  useAnalysisSelection.getState().clear();
  useApp.setState({
    datasets: [{ id: "d1", name: "mvsh.dat", data: DATA }], activeId: "d1", selectedIds: [], xKey: null, yKeys: [0], seriesOrder: null,
    resolveDataset: async (id: string) => useApp.getState().datasets.find((dataset) => dataset.id === id),
  });
});

describe("useHysteresis with several loops", () => {
  it("sends the temperature column, shows one analysis per loop and never runs the whole-file analysis", async () => {
    vi.mocked(hysteresisLoops)
      .mockResolvedValueOnce({ loops: [loopEntry(0, 2), loopEntry(1, 4)].map(({ summary: _s, ...rest }) => ({ ...rest, summary: null })), notes: [] })
      .mockResolvedValue({ loops: [loopEntry(0, 2), loopEntry(1, 4)], notes: ["2 loops, told apart by steps in Temperature."] });
    const { result } = renderHook(() => useHysteresis());
    await waitFor(() => expect(result.current.loops).not.toBeNull());
    expect(result.current.result).toBeNull();
    expect(result.current.loops?.loops.map((l) => l.summary?.HcMean)).toEqual([100, 101]);
    expect(result.current.loops?.units).toEqual({ Temperature: "K" });
    expect(hysteresisAnalysis).not.toHaveBeenCalled();
    const body = vi.mocked(hysteresisLoops).mock.calls[0]![0];
    expect(body.held).toEqual([{ name: "Temperature", values: DATA.values.map((row) => row[1]) }]);
    expect(body.analyse).toBe(false);
  });

  it("re-runs the loops with each loop's own background when asked", async () => {
    vi.mocked(hysteresisLoops).mockResolvedValue({ loops: [loopEntry(0, 2), loopEntry(1, 4)], notes: [] });
    const { result } = renderHook(() => useHysteresis());
    await waitFor(() => expect(result.current.loops).not.toBeNull());
    act(() => result.current.setLoopBackground(true));
    await waitFor(() => expect(vi.mocked(hysteresisLoops).mock.calls.some(([b]) => b.subtract_background === true)).toBe(true));
  });

  it("one loop goes the ordinary single-loop way", async () => {
    vi.mocked(hysteresisLoops).mockResolvedValue({ loops: [], notes: [] });
    vi.mocked(hysteresisAnalysis).mockResolvedValue({ HcMean: 5 });
    const { result } = renderHook(() => useHysteresis());
    await waitFor(() => expect(result.current.result).not.toBeNull());
    expect(result.current.loops).toBeNull();
  });
});

describe("background subtraction on a loop that is still open", () => {
  it("is refused with the reason, and goes ahead only when forced", async () => {
    vi.mocked(hysteresisLoops).mockResolvedValue({ loops: [], notes: [] });
    vi.mocked(hysteresisAnalysis).mockResolvedValue({ HcMean: 5 });
    vi.mocked(subtractHysteresisBackground).mockResolvedValue({
      corrected: DATA.time.map(() => 0), slope: 1e-6, offset: 0, tails_open: true, tail_opening: 0.45, tail_message: "The loop is still open at the field ends.",
    });
    const { result } = renderHook(() => useHysteresis());
    await waitFor(() => expect(result.current.result).not.toBeNull());
    await act(async () => { await result.current.subtractBackground(); });
    expect(result.current.openTails).toMatch(/still open/);
    expect(useApp.getState().datasets).toHaveLength(1);
    await act(async () => { await result.current.subtractBackground(true); });
    await waitFor(() => expect(useApp.getState().datasets).toHaveLength(2));
    expect(useApp.getState().datasets[1]!.name).toMatch(/bg-sub/);
  });
});
