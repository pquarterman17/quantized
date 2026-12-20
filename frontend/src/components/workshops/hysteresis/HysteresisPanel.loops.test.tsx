// The Hysteresis panel on a worksheet with several loops, and the raw-background offer.

import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { hysteresisAnalysis, hysteresisLoops } from "../../../lib/api/magnetometry";
import type { DataStruct } from "../../../lib/types";
import { useAnalysisSelection } from "../../../store/analysisSelection";
import { useApp } from "../../../store/useApp";
import HysteresisPanel from "./HysteresisPanel";

vi.mock("../../../lib/api/magnetometry", () => ({
  hysteresisAnalysis: vi.fn(), hysteresisLoops: vi.fn(), subtractHysteresisBackground: vi.fn(),
}));

const H = Array.from({ length: 60 }, (_, i) => (i % 30) - 15);
const LOOP: DataStruct = {
  time: H, values: H.map((_h, i) => [i / 100, i < 30 ? 2 : 4]), labels: ["Moment", "Temperature"], units: ["emu", "K"],
  metadata: { x_column_name: "Magnetic Field", x_column_unit: "Oe" },
};
const entry = (index: number, t: number, hc: number) => ({
  index, start: 0, stop: 30, n: 30, how: "held", held: { Temperature: t }, cycle: 0, error: null,
  summary: { HcMean: hc, MrMean: 0.1, MsMean: 1, squareness: 0.1, loopArea: 5, SFD: { peakH: 1, fwhm: 1 }, tailsOpen: false, backgroundSlope: null, warnings: [] },
});

beforeEach(() => {
  vi.clearAllMocks();
  useAnalysisSelection.getState().clear();
  useApp.setState({ datasets: [{ id: "d1", name: "mvsh.dat", data: LOOP }], activeId: "d1", xKey: null, yKeys: [0], seriesOrder: null });
});

describe("HysteresisPanel with several loops", () => {
  it("shows one row per loop with its temperature and no whole-file Hc", async () => {
    vi.mocked(hysteresisLoops).mockResolvedValue({ loops: [entry(0, 2, 10930), entry(1, 4, 10890)], notes: [] });
    render(<HysteresisPanel />);
    const table = await screen.findByTestId("hysteresis-loops");
    expect(within(table).getByText("Temperature = 2.00 K")).toBeInTheDocument();
    expect(within(table).getByText("Temperature = 4.00 K")).toBeInTheDocument();
    expect(within(table).getByText(/10930|1\.09e\+4|1\.093e\+4/)).toBeInTheDocument();
    expect(screen.queryByText("Hc (mean)")).toBeNull();
    expect(hysteresisAnalysis).not.toHaveBeenCalled();
  });
});

describe("HysteresisPanel raw loop with a linear background", () => {
  it("offers the subtraction right beside the warning", async () => {
    vi.mocked(hysteresisLoops).mockResolvedValue({ loops: [], notes: [] });
    vi.mocked(hysteresisAnalysis).mockResolvedValue({
      HcMean: 2000, MrMean: 1, MsMean: 1, squareness: 0.5, loopArea: 1, SFD: { peakH: 1, fwhm: 1 }, backgroundSlope: -1e-7,
      warnings: ["M keeps changing linearly at high field"],
    });
    render(<HysteresisPanel />);
    const offer = await screen.findByTestId("hysteresis-background-offer");
    expect(within(offer).getByRole("button", { name: /Subtract it now/ })).toBeInTheDocument();
  });
});
