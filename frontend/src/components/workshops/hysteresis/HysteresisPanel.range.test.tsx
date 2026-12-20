// Hysteresis on a subset range (range-domain, owner decisions 2026-11-29). Through the window's own
// controls; the loop the backend receives is compared with the subset in the shared fixture, where
// tests/test_range_domain_numpy.py pins numpy's Hc / Mr on exactly those rows.

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import fixture from "../../../../../tests/fixtures/wire/range_domain.json";
import { hysteresisAnalysis, subtractHysteresisBackground } from "../../../lib/api/magnetometry";
import { seedAnalysisSelection, useAnalysisSelection } from "../../../store/analysisSelection";
import { useRangeEdges } from "../../../store/rangeEdges";
import { useApp } from "../../../store/useApp";
import HysteresisPanel from "./HysteresisPanel";

vi.mock("../../../lib/api", () => ({ fetchBookData: vi.fn(), reportEmit: vi.fn() }));
vi.mock("../../../lib/api/magnetometry", () => ({ hysteresisAnalysis: vi.fn(), hysteresisLoops: vi.fn(async () => ({ loops: [], notes: [] })), subtractHysteresisBackground: vi.fn() }));

const HY = fixture.hysteresis;
const header = () => screen.getByTestId("hysteresis-range");
const type = (name: string, value: string) => fireEvent.change(screen.getByLabelText(name), { target: { value } });
const sent = () => vi.mocked(hysteresisAnalysis).mock.calls.at(-1)![0] as { h: number[]; m: number[] };
const rows = (from: number, to: number) => ({ h: HY.h.slice(from, to + 1), m: HY.m.slice(from, to + 1) });

async function shown() {
  render(<HysteresisPanel />);
  await screen.findByTestId("hysteresis-range");
  await screen.findByText("Hc (mean)");
}

beforeEach(() => {
  vi.clearAllMocks();
  useAnalysisSelection.setState({ toolId: null, selection: null, parked: {}, offeredRanges: {} });
  useRangeEdges.setState({ focused: null, byTool: {} });
  useApp.setState({
    datasets: [{ id: "d1", name: "vsm.dat", data: { time: HY.h, values: HY.m.map((v) => [v]), labels: ["Moment"], units: ["emu"], metadata: { x_column_name: "Magnetic Field", x_column_unit: "Oe" } } }],
    activeId: "d1", xKey: null, yKeys: null, seriesOrder: null, xLim: null, plotTool: "pointer", regionPicked: null,
    qfitRoi: null, qfitRoiFor: null, integral: null, selection: null,
  });
  vi.mocked(hysteresisAnalysis).mockResolvedValue({ HcMean: 150, MrMean: 0.358, MsMean: 1, squareness: 0.3, loopArea: 1, SFD: { peakH: 1, fwhm: 1 }, warnings: [] });
  vi.mocked(subtractHysteresisBackground).mockResolvedValue({ corrected: [], slope: 0, offset: 0 } as never);
});

describe("Hysteresis over a chosen range", () => {
  it("starts on the whole loop, and says so", async () => {
    await shown();
    expect(sent().h).toEqual(HY.h);
    expect(header()).toHaveTextContent("Hysteresis range: all data");
  });

  it("a typed X range analyses exactly the fixture's subset", async () => {
    await shown();
    fireEvent.click(header());
    type("X from", "-1000");
    type("X to", "1000");
    await waitFor(() => expect(sent().h).toEqual(HY.subsetH));
    expect(sent().m).toEqual(HY.subsetM);
    expect(header()).toHaveTextContent("Hysteresis range: X -1000 – 1000 (typed)");
  });

  it("a typed row range holding both branches analyses exactly those rows", async () => {
    await shown();
    fireEvent.click(header());
    fireEvent.click(screen.getByRole("button", { name: "Rows" }));
    type("Row from", "11");
    type("Row to", "72");
    await waitFor(() => expect(sent()).toEqual(rows(10, 71)));
  });

  it("a drag across the main plot fills the X boxes and is what is analysed", async () => {
    await shown();
    fireEvent.click(header());
    fireEvent.click(screen.getByRole("button", { name: "Drag on plot" }));
    act(() => {
      useApp.getState().setRegionPicked({ x: [1000, -1000] });
      useApp.getState().setPlotTool("zoom");
    });
    expect(screen.getByLabelText("X from")).toHaveValue(-1000);
    await waitFor(() => expect(sent().h).toEqual(HY.subsetH));
  });

  it("refuses a range that leaves one branch, with the reason, and runs nothing", async () => {
    await shown();
    fireEvent.click(header());
    fireEvent.click(screen.getByRole("button", { name: "Rows" }));
    vi.mocked(hysteresisAnalysis).mockClear();
    type("Row from", "1");
    type("Row to", "41");
    await screen.findByText(/The hysteresis range leaves the descending branch of the loop/);
    expect(hysteresisAnalysis).not.toHaveBeenCalled();
    expect(screen.queryByText("Hc (mean)")).toBeNull();
  });

  it("refuses a range with too few points", async () => {
    await shown();
    fireEvent.click(header());
    type("X from", "0");
    type("X to", "300");
    await screen.findByText(/The hysteresis range holds 8 points, fewer than the 20 the analysis needs/);
  });

  it("Subtract linear background fits the subset and writes the column on its rows, blank outside", async () => {
    await shown();
    fireEvent.click(header());
    type("X from", "-1000");
    type("X to", "1000");
    await waitFor(() => expect(sent().h).toEqual(HY.subsetH));
    const corrected = HY.subsetM.map((v) => v - 0.25);
    vi.mocked(subtractHysteresisBackground).mockResolvedValue({ corrected, slope: 0.001, offset: 0.25 } as never);
    fireEvent.click(screen.getByRole("button", { name: "Subtract linear background" }));
    await waitFor(() => expect(useApp.getState().datasets).toHaveLength(2));
    const body = vi.mocked(subtractHysteresisBackground).mock.calls[0]![0] as { h: number[]; m: number[] };
    expect(body).toEqual({ h: HY.subsetH, m: HY.subsetM });
    const out = useApp.getState().datasets[1]!.data;
    expect(out.time).toEqual(HY.h);
    HY.subsetRows.forEach((row, i) => expect(out.values[row]![0]).toBeCloseTo(corrected[i]!, 12));
    const inside = new Set(HY.subsetRows);
    out.values.forEach((v, row) => { if (!inside.has(row)) expect(Number.isNaN(v[0]!)).toBe(true); });
    expect(JSON.stringify(useApp.getState().analysisResults.at(-1))).toContain('"fitRange"');
  });

  it("refuses the background, with the reason, when the backend finds no high-field tail in the subset", async () => {
    await shown();
    fireEvent.click(header());
    type("X from", "-1000");
    type("X to", "1000");
    await waitFor(() => expect(sent().h).toEqual(HY.subsetH));
    vi.mocked(subtractHysteresisBackground).mockResolvedValue({ corrected: [], slope: 0, offset: 0 } as never);
    fireEvent.click(screen.getByRole("button", { name: "Subtract linear background" }));
    await screen.findByText(/holds no high-field tail/);
    expect(useApp.getState().datasets).toHaveLength(1);
  });

  it("a drag is enabled while the plot's X is the loop's field", async () => {
    await shown();
    fireEvent.click(header());
    expect(screen.getByRole("button", { name: "Drag on plot" })).toBeEnabled();
  });

  it("an unfocused window keeps its range and result, and nothing reruns", async () => {
    await shown();
    fireEvent.click(header());
    type("X from", "-1000");
    type("X to", "1000");
    await waitFor(() => expect(sent().h).toEqual(HY.subsetH));
    const calls = vi.mocked(hysteresisAnalysis).mock.calls.length;
    act(() => { seedAnalysisSelection("curvefit", "tool-default"); }); // another tool takes the shared slot
    expect(header()).toHaveTextContent("Hysteresis range: X -1000 – 1000");
    expect(screen.getByText("Hc (mean)")).toBeInTheDocument();
    expect(vi.mocked(hysteresisAnalysis).mock.calls.length).toBe(calls);
  });
});
