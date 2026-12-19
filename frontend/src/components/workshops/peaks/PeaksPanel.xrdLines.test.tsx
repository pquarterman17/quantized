// The Peaks panel on a powder pattern that declares Kα1 + Kα2: find goes to the XRD search
// with the lines, the removed candidates are listed, Fit each is a doublet fit, and
// switching the option off re-finds without the lines.

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { findPeaks, findXrdPeaks, fitPeak } from "../../../lib/api/peaks";
import type { DataStruct, Peak } from "../../../lib/types";
import { usePeakKa2Pref } from "../../../store/peakKa2Pref";
import { usePendingOps } from "../../../store/pendingOps";
import { useApp } from "../../../store/useApp";
import PeaksPanel from "./PeaksPanel";

vi.mock("../../../lib/api", () => ({ fetchBookData: vi.fn(), reportEmit: vi.fn() }));
vi.mock("../../../lib/api/peaks", () => ({
  findPeaks: vi.fn(), findXrdPeaks: vi.fn(), fitMultiPeak: vi.fn(), fitPeak: vi.fn(),
}));
vi.mock("../../overlays/ParamDialog", () => ({ askParams: vi.fn() }));

const DATA: DataStruct = {
  time: [0, 1, 2, 3, 4, 5], values: [[1], [5], [2], [6], [2], [1]], labels: ["I"], units: ["cps"],
  metadata: { technique: "xrd.powder", wavelength_a: 1.540598, alpha2: 1.544426, ka2_ratio: 0.5 },
};
const peak = (center: number): Peak => ({ center, height: 5, fwhm: 0.8, prominence: 1, localSNR: 10, area: null, bg: 0 });
const REJECT = { center: 4.5, fwhm: 0.8, height: 3, kind: "ka2" as const, parentCenter: 3, reason: "Kα2 copy of the peak at 3.000: +0.100 deg away, 0.50 of its height" };

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  usePeakKa2Pref.setState({ on: true });
  usePendingOps.setState({ ops: [] });
  useApp.setState({ datasets: [{ id: "d1", name: "x.xrdml", data: DATA }], activeId: "d1", xKey: null, yKeys: null, seriesOrder: null, peakOverlay: null, peaksOpen: true });
  vi.mocked(findXrdPeaks).mockResolvedValue({ peaks: [peak(1), peak(3)], background: [], rejected: [REJECT] });
  vi.mocked(fitPeak).mockResolvedValue({ success: true, reason: "", center: 1, fwhm: 0.5, height: 5, bg: 0, eta: 0.5, area: 3, params: [], model: "Pseudo-Voigt", window: [0, 2] } as never);
});

const rows = () => screen.getByRole("table", { name: "detected peaks" }).querySelectorAll("tbody tr");

describe("PeaksPanel on a Kα1+Kα2 powder pattern", () => {
  it("finds with the lines and lists what was removed", async () => {
    render(<PeaksPanel />);
    await waitFor(() => expect(rows()).toHaveLength(2));
    expect(vi.mocked(findXrdPeaks).mock.calls[0]![0]).toMatchObject({ ka1_a: 1.540598, ka2_a: 1.544426, ka2_ratio: 0.5 });
    expect(screen.getByText(/Kα2 copy of the peak at 3.000/)).toBeInTheDocument();
  });
  it("Fit each sends the lines and the sloped window", async () => {
    render(<PeaksPanel />);
    await waitFor(() => expect(rows()).toHaveLength(2));
    fireEvent.click(screen.getByRole("button", { name: "Fit each" }));
    await screen.findByRole("table", { name: "fitted peaks" });
    expect(fitPeak).toHaveBeenCalledTimes(2);
    expect(vi.mocked(fitPeak).mock.calls[0]![0]).toMatchObject({ bounded: true, sloped: true, ka1_a: 1.540598, ka2_a: 1.544426 });
  });
  it("switching the option off finds again without the lines", async () => {
    render(<PeaksPanel />);
    await waitFor(() => expect(rows()).toHaveLength(2));
    fireEvent.click(screen.getByRole("checkbox", { name: /Fit Kα1\/Kα2 doublets/ }));
    await screen.findByText("Finding peaks…");
    await waitFor(() => expect(screen.queryByText("Finding peaks…")).toBeNull());
    expect(findXrdPeaks).toHaveBeenCalledTimes(2);
    // the file's lines still go (the satellites need the wavelength); the doublet is off
    expect(vi.mocked(findXrdPeaks).mock.calls[1]![0]).toMatchObject({ doublet: false });
    expect(findPeaks).not.toHaveBeenCalled();
  });
});
