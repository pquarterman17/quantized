// Peaks on a subset range (range-core pilot, owner decisions 2026-11-29). Every test goes
// through the panel's own controls; the x / y the finder and the fit receive are compared with
// the subset worked out here from the data (tests/test_range_core_scipy.py pins the backend's
// numbers on exactly such a subset against scipy find_peaks / curve_fit).

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { findPeaks, fitMultiPeak, fitPeak } from "../../../lib/api/peaks";
import type { DataStruct, MultiFitResult, Peak } from "../../../lib/types";
import { askConfirm } from "../../../store/confirmDialog";
import { useAnalysisSelection } from "../../../store/analysisSelection";
import { seedPeaksRerun } from "../../../store/peakRerun";
import { useRangeEdges } from "../../../store/rangeEdges";
import { useApp } from "../../../store/useApp";
import PeaksPanel from "./PeaksPanel";

vi.mock("../../../lib/api", () => ({ fetchBookData: vi.fn(), reportEmit: vi.fn() }));
vi.mock("../../../lib/api/peaks", () => ({ findPeaks: vi.fn(), fitMultiPeak: vi.fn(), fitPeak: vi.fn() }));
vi.mock("../../overlays/ParamDialog", () => ({ askParams: vi.fn() }));
vi.mock("../../../store/confirmDialog", () => ({ askConfirm: vi.fn() }));

const N = 41;
const T = Array.from({ length: N }, (_, i) => i); // rows 1..41, X 0..40
const DATA: DataStruct = {
  time: T,
  values: T.map((x) => [Math.exp(-(((x - 12) / 2) ** 2)) + 0.5 * Math.exp(-(((x - 30) / 2) ** 2))]),
  labels: ["I"], units: ["cps"], metadata: {},
};
const Y = DATA.values.map((r) => r[0]);
const peak = (center: number): Peak => ({ center, height: 1, fwhm: 3, prominence: 1, localSNR: 10, area: null, bg: 0 });
const FIT: MultiFitResult = {
  peaks: [{ center: 30, fwhm: 3, height: 0.5, bg: 0, eta: null, area: 2, status: "fitted(global)", model: "Lorentzian" }],
  bgCoeffs: [0, 0], R2: 0.999, rmse: 0.01, nPoints: 0, nPeaks: 1, model: "Lorentzian",
} as MultiFitResult;

const header = () => screen.getByTestId("peaks-range");
const type = (name: string, value: string) => fireEvent.change(screen.getByLabelText(name), { target: { value } });
const open = () => fireEvent.click(header());
const found = () => vi.mocked(findPeaks).mock.calls.at(-1)![0] as { x: number[]; y: number[] };
const subset = (keep: (i: number) => boolean) => ({ x: T.filter((_, i) => keep(i)), y: Y.filter((_, i) => keep(i)) });

async function shown() {
  render(<PeaksPanel />);
  await screen.findByTestId("peaks-range");
  await waitFor(() => expect(screen.queryByText("Finding peaks…")).toBeNull());
}

beforeEach(() => {
  vi.clearAllMocks();
  useAnalysisSelection.setState({ toolId: null, selection: null, parked: {}, offeredRanges: {} });
  useRangeEdges.setState({ focused: null, byTool: {} });
  useApp.setState({
    datasets: [{ id: "d1", name: "x.dat", data: DATA }],
    activeId: "d1", xKey: null, yKeys: null, seriesOrder: null, xLim: null, plotTool: "pointer", regionPicked: null,
    qfitRoi: null, qfitRoiFor: null, integral: null, selection: null,
    peakOverlay: null, annotations: [], history: [], future: [], peaksOpen: true, reports: [],
  });
  vi.mocked(findPeaks).mockResolvedValue({ peaks: [peak(12), peak(30)], background: [] });
  vi.mocked(fitMultiPeak).mockResolvedValue(FIT);
  vi.mocked(fitPeak).mockResolvedValue({ success: false } as never);
  vi.mocked(askConfirm).mockResolvedValue(true);
});

describe("Peaks over a chosen range", () => {
  it("starts on the whole data, and says so", async () => {
    await shown();
    expect(found().x).toEqual(T);
    expect(header()).toHaveTextContent("Peak range: all data");
  });

  it("a typed X range finds peaks on exactly the points inside it", async () => {
    await shown();
    open();
    type("X from", "20");
    type("X to", "38");
    await waitFor(() => expect(found().x).toEqual(subset((i) => i >= 20 && i <= 38).x));
    expect(found().y).toEqual(subset((i) => i >= 20 && i <= 38).y);
    expect(header()).toHaveTextContent("Peak range: X 20 – 38 (typed)");
  });

  it("a typed row range (1-based source rows) finds peaks on exactly those rows", async () => {
    await shown();
    open();
    fireEvent.click(screen.getByRole("button", { name: "Rows" }));
    type("Row from", "21");
    type("Row to", "39");
    await waitFor(() => expect(found().x).toEqual(subset((i) => i >= 20 && i <= 38).x));
    expect(header()).toHaveTextContent("Peak range: rows 21 – 39");
  });

  it("a drag across the main plot fills the X boxes and is what the finder reads", async () => {
    await shown();
    open();
    fireEvent.click(screen.getByRole("button", { name: "Drag on plot" }));
    act(() => {
      useApp.getState().setRegionPicked({ x: [36, 22] });
      useApp.getState().setPlotTool("zoom");
    });
    expect(screen.getByLabelText("X from")).toHaveValue(22);
    await waitFor(() => expect(found().x).toEqual(subset((i) => i >= 22 && i <= 36).x));
    expect(header()).toHaveTextContent("(dragged)");
  });

  it("a row range with an excluded row inside keeps the row out", async () => {
    useApp.setState({ datasets: [{ id: "d1", name: "x.dat", data: DATA, excludedRows: [25] }] });
    await shown();
    open();
    fireEvent.click(screen.getByRole("button", { name: "Rows" }));
    type("Row from", "21");
    type("Row to", "39");
    await waitFor(() => expect(found().x).toEqual(subset((i) => i >= 20 && i <= 38 && i !== 25).x));
  });

  it("refuses a range with too few points, never widening to the whole data", async () => {
    await shown();
    open();
    type("X from", "20");
    type("X to", "22");
    await screen.findByText(/The peak range holds 3 points, fewer than the 5 the analysis needs/);
  });

  it("the fit runs on the subset and the saved table records the range and the rows", async () => {
    await shown();
    open();
    type("X from", "20");
    type("X to", "38");
    await waitFor(() => expect(found().x.length).toBe(19));
    await screen.findByRole("table", { name: "detected peaks" });
    fireEvent.click(screen.getByRole("button", { name: "Fit all together" }));
    await screen.findByRole("table", { name: "fitted peaks" });
    const body = vi.mocked(fitMultiPeak).mock.calls[0]![0] as { x: number[]; y: number[] };
    expect(body.x).toEqual(subset((i) => i >= 20 && i <= 38).x);
    const prov = useApp.getState().datasets[0]!.peakTable!.provenance;
    expect(prov.fitRange).toEqual({ x: [20, 38] });
    expect(prov.rowIds).toEqual(T.filter((x) => x >= 20 && x <= 38));
  });

  it("a fit is kept without a Save button: the Library result is made by the fit and records the rows it read", async () => {
    await shown();
    open();
    type("X from", "20");
    type("X to", "38");
    await waitFor(() => expect(found().x.length).toBe(19));
    await screen.findByRole("table", { name: "detected peaks" });
    expect(screen.queryByRole("button", { name: "Save result" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Fit all together" }));
    await screen.findByRole("table", { name: "fitted peaks" });
    const kept = useApp.getState().analysisResults.filter((r) => r.settingsRef?.field === "peakTable");
    expect(kept).toHaveLength(1);
    const inputs = kept[0]!.parameters?.inputs as { items: { includedRows: number }[] };
    expect(inputs.items[0]!.includedRows).toBe(T.filter((x) => x >= 20 && x <= 38).length);
  });

  it("draws the range's edge lines for this window while it is open, and removes them on close", async () => {
    const view = render(<PeaksPanel />);
    await screen.findByTestId("peaks-range");
    open();
    type("X from", "20");
    type("X to", "38");
    expect(useRangeEdges.getState().byTool.peaks?.lines.map((l) => l.value)).toEqual([20, 38]);
    view.unmount();
    expect(useRangeEdges.getState().byTool.peaks).toBeUndefined();
  });
});

describe("Peaks reopened", () => {
  async function fitOn(lo: string, hi: string) {
    const view = render(<PeaksPanel />);
    await screen.findByTestId("peaks-range");
    open();
    type("X from", lo);
    type("X to", hi);
    await waitFor(() => expect(found().x.length).toBe(Number(hi) - Number(lo) + 1));
    await screen.findByRole("table", { name: "detected peaks" });
    fireEvent.click(screen.getByRole("button", { name: "Fit all together" }));
    await screen.findByRole("table", { name: "fitted peaks" });
    return view;
  }

  it("closing the window and opening it again starts on the whole data", async () => {
    const view = await fitOn("20", "38");
    fireEvent.click(screen.getByRole("button", { name: /close/i }));
    view.unmount();
    useApp.setState({ peaksOpen: true });
    vi.mocked(findPeaks).mockClear();
    render(<PeaksPanel />);
    await screen.findByTestId("peaks-range");
    await waitFor(() => expect(found().x).toEqual(T));
    expect(header()).toHaveTextContent("Peak range: all data");
  });

  it("Edit / Re-fit on the saved result reopens on its recorded range", async () => {
    const view = await fitOn("20", "38");
    fireEvent.click(screen.getByRole("button", { name: /close/i }));
    view.unmount();
    expect(seedPeaksRerun(useApp.getState().datasets[0]!)).toBeNull();
    vi.mocked(findPeaks).mockClear();
    render(<PeaksPanel />);
    await screen.findByTestId("peaks-range");
    expect(header()).toHaveTextContent("Peak range: X 20 – 38");
    await waitFor(() => expect(found().x).toEqual(subset((i) => i >= 20 && i <= 38).x));
    // The saved table still describes exactly this input, so it is shown beside it.
    expect(await screen.findByRole("table", { name: "fitted peaks" })).toBeTruthy();
  });

  it("a rerun is refused, with the reason, when the saved range no longer fits the worksheet", async () => {
    const view = await fitOn("20", "38");
    fireEvent.click(screen.getByRole("button", { name: /close/i }));
    view.unmount();
    const ds = useApp.getState().datasets[0]!;
    const rowsRange = { ...ds, peakTable: { ...ds.peakTable!, provenance: { ...ds.peakTable!.provenance, fitRange: { rows: [30, 60] as [number, number] } } } };
    const why = seedPeaksRerun(rowsRange);
    expect(why).toMatch(/The saved peak range cannot be replayed: .*beyond the worksheet's 41 rows/);
    expect(useApp.getState().status).toMatch(/cannot be replayed/);
    const tooShort = { ...ds, peakTable: { ...ds.peakTable!, provenance: { ...ds.peakTable!.provenance, fitRange: { x: [20, 21] as [number, number] } } } };
    expect(seedPeaksRerun(tooShort)).toMatch(/holds 2 points, fewer than the 5/);
  });
});
