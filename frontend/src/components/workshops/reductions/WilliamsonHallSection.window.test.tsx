// The 2θ window of a Williamson-Hall fit (owner decision 2026-12-13): of the three fitted peaks (30.1, 43.2, 50.5 deg) only
// those inside From..To enter the fit; the saved result records the window and every loaded peak, reopens on exactly that,
// and a window that leaves fewer than 2 peaks is refused with the reason. Rendered through the real ReductionsPanel and the
// real store; only the HTTP wrapper is mocked.

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { williamsonHall } from "../../../lib/api/reductions";
import type { AnalysisResult } from "../../../lib/analysisResult";
import type { MultiFitResult, PeakTable } from "../../../lib/peakTable";
import { peakTableFromFit } from "../../../lib/peakTableFit";
import type { Dataset } from "../../../lib/types";
import { williamsonHallRecipe } from "../../../lib/williamsonHallRecipe";
import { useApp } from "../../../store/useApp";
import { useWilliamsonHallRequestStore } from "../../../store/williamsonHall";
import ReductionsPanel from "./ReductionsPanel";

vi.mock("../../../lib/api/reductions", () => ({ williamsonHall: vi.fn() }));

const FIT: MultiFitResult = {
  peaks: ([[30.1, 0.2], [43.2, 0.25], [50.5, 0.3]] as const).map(([c, w], i) => ({
    center: c, fwhm: w, height: 100 - i, bg: 5, eta: null, area: 20, status: "fitted(global)", model: "Gaussian",
  })),
  bgCoeffs: [5, 0], R2: 0.99, rmse: 0.5, nPeaks: 3, model: "Gaussian",
};
const table = (): PeakTable => peakTableFromFit(FIT, {
  datasetId: "d1", datasetName: "film.xrdml", method: "simultaneous", bgDegree: 1, linkMode: "None", constrain: false,
  wavelengthA: 1.5406, xLabel: "2-Theta", xUnit: "deg",
});
const film = (): Dataset => ({
  id: "d1", name: "film.xrdml", peakTable: table(),
  data: { time: [10, 20, 30], values: [[1], [2], [3]], labels: ["Intensity"], units: ["cps"], metadata: { wavelength_a: 1.5406 } },
});

const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const status = () => screen.getByTestId("wh-window-status");
const sentPeaks = () => vi.mocked(williamsonHall).mock.calls.at(-1)![0] as { two_theta_deg: number[]; fwhm_deg: number[] };
const saved = (): AnalysisResult => useApp.getState().analysisResults.at(-1)!;

function mountLoaded(): void {
  useApp.setState({ datasets: [film()], activeId: "d1", reductionsOpen: true, reductionsMethod: "williamson-hall", analysisResults: [], history: [], future: [] });
  render(<ReductionsPanel />);
  fireEvent.click(screen.getByRole("button", { name: "Use fitted peaks (3)" }));
}

beforeEach(() => {
  vi.clearAllMocks();
  useWilliamsonHallRequestStore.setState({ request: null });
  vi.mocked(williamsonHall).mockResolvedValue({ grain_size_nm: 42, microstrain: 0.001, r2: 0.98, plot_x: [1, 2], plot_y: [0.01, 0.02], fit_line: [0.001, 0.05] });
});

describe("Williamson-Hall 2θ window", () => {
  it("no window is every loaded peak, exactly as before, and the status line says so", async () => {
    mountLoaded();
    expect(status()).toHaveTextContent("3 peaks");
    fireEvent.click(screen.getByRole("button", { name: "Fit" }));
    await screen.findByText("Grain size");
    expect(sentPeaks()).toEqual({ two_theta_deg: [30.1, 43.2, 50.5], fwhm_deg: [0.2, 0.25, 0.3], wavelength_a: 1.5406, k_factor: 0.9, instrumental_broadening_deg: 0 });
    expect(screen.queryByText("Peaks used")).not.toBeInTheDocument();
  });

  it("From 40 To 55 sends only the peaks inside it, and says 'peaks with 2θ in [40, 55]°: 2 of 3'", async () => {
    mountLoaded();
    type("2θ window from", "40");
    type("2θ window to", "55");
    expect(status()).toHaveTextContent("peaks with 2θ in [40, 55]°: 2 of 3");
    fireEvent.click(screen.getByRole("button", { name: "Fit" }));
    await screen.findByText("Grain size");
    expect(sentPeaks().two_theta_deg).toEqual([43.2, 50.5]);
    expect(sentPeaks().fwhm_deg).toEqual([0.25, 0.3]);
    expect(screen.getAllByText("peaks with 2θ in [40, 55]°: 2 of 3")).toHaveLength(2); // the status line and the result block
  });

  it("one end alone is a window too (From 40 = every peak at or above 40)", async () => {
    mountLoaded();
    type("2θ window from", "40");
    expect(status()).toHaveTextContent("peaks with 2θ in ≥ 40°: 2 of 3");
    fireEvent.click(screen.getByRole("button", { name: "Fit" }));
    await screen.findByText("Grain size");
    expect(sentPeaks().two_theta_deg).toEqual([43.2, 50.5]);
  });

  it("a window that leaves fewer than 2 peaks is refused with the reason, and nothing is sent", () => {
    mountLoaded();
    type("2θ window to", "35");
    expect(status()).toHaveTextContent(/peaks with 2θ in ≤ 35°: 1 of 3: Williamson–Hall needs at least 2 peaks/);
    expect(screen.getByRole("button", { name: "Fit" })).toBeDisabled();
    expect(williamsonHall).not.toHaveBeenCalled();
  });

  it("a backwards window is refused, and 'All peaks' clears it", () => {
    mountLoaded();
    type("2θ window from", "50");
    type("2θ window to", "40");
    expect(status()).toHaveTextContent("From (50) must be below its To (40)");
    expect(screen.getByRole("button", { name: "Fit" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "All peaks" }));
    expect(status()).toHaveTextContent("3 peaks");
    expect(screen.getByRole("button", { name: "Fit" })).toBeEnabled();
  });

  it("editing the window drops a result that was computed on the other window", async () => {
    mountLoaded();
    fireEvent.click(screen.getByRole("button", { name: "Fit" }));
    await screen.findByText("Grain size");
    type("2θ window from", "40");
    expect(screen.queryByText("Grain size")).not.toBeInTheDocument();
  });
});

describe("the saved result records the window and the peaks used, and reopens on them", () => {
  async function fitAndSave(): Promise<AnalysisResult> {
    mountLoaded();
    type("2θ window from", "40");
    type("2θ window to", "55");
    fireEvent.click(screen.getByRole("button", { name: "Fit" }));
    await screen.findByText("Grain size");
    fireEvent.click(screen.getByRole("button", { name: "Save result" }));
    return saved();
  }

  it("records the window, every loaded peak, which entered the fit, and the 'n of m' sentence", async () => {
    const r = await fitAndSave();
    const recipe = r.parameters?.recipe as { rows: { twoTheta: number }[]; twoThetaWindow: unknown };
    expect(recipe.twoThetaWindow).toEqual({ from: 40, to: 55 });
    expect(recipe.rows.map((x) => x.twoTheta)).toEqual([30.1, 43.2, 50.5]);
    expect(r.scalarValues?.["Peaks used"]).toBe("peaks with 2θ in [40, 55]°: 2 of 3");
    const summary = r.tables![0]!.rows;
    expect(summary).toContainEqual(["Included peaks", 2, ""]);
    expect(summary).toContainEqual(["2θ window", "[40, 55]°", ""]);
    expect(summary).toContainEqual(["Loaded peaks", 3, ""]);
    const inputs = r.tables![1]!;
    expect(inputs.columns).toEqual(["2θ", "FWHM", "2θ unit", "FWHM unit", "in fit"]);
    expect(inputs.rows.map((row) => row[4])).toEqual(["no", "yes", "yes"]);
  });

  it("reopening restores the window and the loaded peaks, and the next Fit sends the same two peaks", async () => {
    const r = await fitAndSave();
    const reopened = williamsonHallRecipe(r)!;
    expect(reopened.twoThetaWindow).toEqual({ from: 40, to: 55 });
    cleanup(); // the section that saved is gone; the reopened one is a fresh mount
    vi.mocked(williamsonHall).mockClear();
    useWilliamsonHallRequestStore.getState().openWith(reopened);
    useApp.setState({ datasets: [film()], activeId: "d1", reductionsOpen: true, reductionsMethod: "williamson-hall" });
    render(<ReductionsPanel />);
    expect((screen.getByLabelText("2θ window from") as HTMLInputElement).value).toBe("40");
    expect((screen.getByLabelText("2θ window to") as HTMLInputElement).value).toBe("55");
    expect(screen.getByLabelText("peak 3 2θ")).toBeInTheDocument(); // every loaded peak is back
    fireEvent.click(screen.getByRole("button", { name: "Fit" }));
    await screen.findByText("Grain size");
    expect(sentPeaks().two_theta_deg).toEqual([43.2, 50.5]);
  });

  it("a recorded window that leaves fewer than 2 peaks reopens refused, with the reason; a malformed one is not a recipe", () => {
    const base = { rows: [{ twoTheta: 30, fwhm: 0.2 }, { twoTheta: 45, fwhm: 0.25 }, { twoTheta: 60, fwhm: 0.3 }], wavelengthA: 1.5406, kFactor: 0.9, instrumentalBroadeningDeg: 0, sourceKind: "manual" };
    const result = (window: unknown): AnalysisResult => ({ version: 1, id: "x", name: "WH", producer: { id: "williamson-hall", label: "WH", version: 1 }, sources: [], outputs: [], warnings: [], createdAt: "t", parameters: { recipe: { ...base, twoThetaWindow: window } } } as unknown as AnalysisResult);
    expect(williamsonHallRecipe(result({ from: 40 }))?.twoThetaWindow).toEqual({ from: 40 });
    expect(williamsonHallRecipe(result({ from: 50, to: 40 }))).toBeNull(); // backwards: never read as "every peak"
    expect(williamsonHallRecipe(result({ from: "40" }))).toBeNull();
    expect(williamsonHallRecipe(result({}))).toBeNull();
    useWilliamsonHallRequestStore.getState().openWith(williamsonHallRecipe(result({ from: 55 }))!);
    useApp.setState({ datasets: [film()], activeId: "d1", reductionsOpen: true, reductionsMethod: "williamson-hall", analysisResults: [] });
    render(<ReductionsPanel />);
    expect(status()).toHaveTextContent(/peaks with 2θ in ≥ 55°: 1 of 3: Williamson–Hall needs at least 2 peaks/);
    expect(screen.getByRole("button", { name: "Fit" })).toBeDisabled();
  });

  it("the panel's 2θ window reaches the batch comparison through the real panel, and a backwards one blocks it", async () => {
    const second: Dataset = { ...film(), id: "d2", name: "film2.xrdml", peakTable: { ...table(), provenance: { ...table().provenance, datasetId: "d2", datasetName: "film2.xrdml" } } };
    const sheets = [film(), second];
    useApp.setState({ datasets: sheets, activeId: "d1", selectedIds: ["d1", "d2"], reductionsOpen: true, reductionsMethod: "williamson-hall", analysisResults: [], history: [], future: [],
      resolveDataset: async (id: string) => sheets.find((d) => d.id === id) });
    render(<ReductionsPanel />);
    type("2θ window from", "40");
    type("2θ window to", "55");
    fireEvent.click(await screen.findByRole("button", { name: /compare selected worksheets/i }));
    expect(screen.getAllByText(/peaks with 2θ in \[40, 55\]°: 2 of 3/)).toHaveLength(2);
    type("2θ window to", "35");
    expect(screen.getByRole("button", { name: "Run comparison" })).toBeDisabled();
    type("2θ window to", "55");
    fireEvent.click(screen.getByRole("button", { name: "Run comparison" }));
    await vi.waitFor(() => expect(saved().producer.id).toBe("williamson-hall-batch"));
    expect(vi.mocked(williamsonHall).mock.calls.map((c) => (c[0] as { two_theta_deg: number[] }).two_theta_deg)).toEqual([[43.2, 50.5], [43.2, 50.5]]);
  });
});
