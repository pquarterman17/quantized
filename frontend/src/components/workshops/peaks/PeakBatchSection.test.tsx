// Find peaks batch: a settings change drops the finished table (rows run with
// other detector settings must not sit under the new ones).

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { findPeaks, fitPeak } from "../../../lib/api/peaks";
import { captureAnalysisSelection } from "../../../lib/analysisSelection";
import type { AnalysisResult } from "../../../lib/analysisResult";
import type { Dataset } from "../../../lib/types";
import { useAnalysisSelection } from "../../../store/analysisSelection";
import { usePendingOps } from "../../../store/pendingOps";
import { useApp } from "../../../store/useApp";
import PeakBatchSection from "./PeakBatchSection";
import { DEFAULT_PEAK_FIND } from "./peakFindParams";

const { register } = vi.hoisted(() => ({ register: vi.fn() }));
vi.mock("../../../store/analysisResultActions", () => ({ registerAnalysisResult: register }));
vi.mock("../../../lib/api/peaks", () => ({ findPeaks: vi.fn(), fitPeak: vi.fn() }));

const sheet = (id: string): Dataset => ({
  id, name: `${id}.csv`,
  data: { time: [0, 1, 2, 3, 4], values: [[1], [5], [1], [4], [1]], labels: ["Y"], units: [""], metadata: {} },
});

beforeEach(() => {
  vi.clearAllMocks();
  const datasets = [sheet("a"), sheet("b")];
  useApp.setState({
    datasets, activeId: "a", selectedIds: ["a", "b"], xKey: null, yKeys: [0], seriesOrder: null,
    analysisResults: [], history: [], future: [], resolveDataset: async (id: string) => datasets.find((d) => d.id === id),
  });
  useAnalysisSelection.setState({
    toolId: "peaks",
    selection: captureAnalysisSelection({
      datasets, activeId: "a", selectedIds: ["a", "b"], xKey: null, yKeys: [0],
      seriesOrder: null, errKeys: {}, selection: null, range: null,
    }, "library"),
  });
  usePendingOps.setState({ ops: [] });
  vi.mocked(findPeaks).mockResolvedValue({ peaks: [{ center: 1, prominence: 4, localSNR: 9 }], background: [] } as never);
  vi.mocked(fitPeak).mockResolvedValue({ success: true, reason: "", center: 1, fwhm: 0.0831, height: 5, bg: 1, eta: null, area: 1, params: [], model: "Lorentzian", window: [] });
});

describe("PeakBatchSection settings change", () => {
  it("drops the finished table when a detector setting changes, and keeps it when none does", async () => {
    const { rerender } = render(<PeakBatchSection params={{ ...DEFAULT_PEAK_FIND }} />);
    fireEvent.click(screen.getByRole("button", { name: /Batch/ }));
    fireEvent.click(screen.getByRole("button", { name: "Run Peak detection batch" }));
    await waitFor(() => expect(screen.getAllByText("Completed")).toHaveLength(2));
    rerender(<PeakBatchSection params={{ ...DEFAULT_PEAK_FIND }} />);
    expect(screen.getAllByText("Completed")).toHaveLength(2);
    rerender(<PeakBatchSection params={{ ...DEFAULT_PEAK_FIND, snr_threshold: 9 }} />);
    expect(screen.queryByText("Completed")).toBeNull();
    expect(screen.getAllByText("Ready")).toHaveLength(2);
    expect(register).toHaveBeenCalledOnce();
  });
});

describe("PeakBatchSection summary", () => {
  const run = async () => {
    render(<PeakBatchSection params={{ ...DEFAULT_PEAK_FIND }} />);
    fireEvent.click(screen.getByRole("button", { name: /Batch/ }));
    fireEvent.click(screen.getByRole("button", { name: "Run Peak detection batch" }));
    await waitFor(() => expect(screen.getAllByText("Completed")).toHaveLength(2));
    return (register.mock.calls[0]![0] as AnalysisResult).tables![0]!;
  };

  it("lists the strongest peak's estimated and fitted FWHM beside its centre (S19: a rocking-curve series)", async () => {
    vi.mocked(findPeaks).mockResolvedValue({ peaks: [{ center: 1, fwhm: 0.0719, prominence: 4, localSNR: 9 }], background: [] } as never);
    const saved = await run();
    expect(saved.columns).toEqual(["Worksheet", "Status", "Rows", "Peaks", "Strongest center", "Strongest FWHM (estimate)", "Strongest FWHM (Lorentzian fit)", "Strongest SNR", "Warnings"]);
    expect(saved.rows[0]!.slice(3, 8)).toEqual([1, 1, 0.0719, 0.0831, 9]); // the fit says 0.0831, the estimate 13 % less
    const body = vi.mocked(fitPeak).mock.calls[0]![0];
    expect(body).toMatchObject({ seed_center: 1, seed_fwhm: 0.0719, model: "Lorentzian", bounded: true });
    expect(body.x_lo).toBeLessThan(1);
    expect(body.x_hi).toBeGreaterThan(1);
  });

  it("leaves the fitted cell empty and says why when the fit does not hold, keeping the estimate", async () => {
    vi.mocked(findPeaks).mockResolvedValue({ peaks: [{ center: 1, fwhm: 0.0719, prominence: 4, localSNR: 9 }], background: [] } as never);
    vi.mocked(fitPeak).mockResolvedValue({ success: false, reason: "no-peak", center: 0, fwhm: 0, height: 0, bg: 0, eta: null, area: 0, params: [], model: "", window: [] });
    const saved = await run();
    expect(saved.rows[0]!.slice(3, 8)).toEqual([1, 1, 0.0719, null, 9]);
    expect(String(saved.rows[0]!.at(-1))).toMatch(/fit did not hold \(no-peak\)/);
  });

  it("fits nothing for a sheet with no peak", async () => {
    vi.mocked(findPeaks).mockResolvedValue({ peaks: [], background: [] } as never);
    await run();
    expect(fitPeak).not.toHaveBeenCalled();
  });
});
