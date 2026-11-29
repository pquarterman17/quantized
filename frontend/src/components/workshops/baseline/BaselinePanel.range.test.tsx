// Baseline over a chosen range (range-peaks, owner decisions 2026-11-29), through the window's own
// controls. The x / y the estimate sends is compared with the subset worked out from the data;
// tests/fixtures/wire/range_peaks.json holds numpy's polyfit on exactly that subset
// (tests/test_range_peaks_numpy.py recomputes it against the backend), and the subtracted column
// is numpy's y - fit on the subset rows and BLANK on every other row (decision 3).

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import fixture from "../../../../../tests/fixtures/wire/range_peaks.json";
import { baselineRegion } from "../../../lib/api/baseline";
import { regionPickOwner } from "../../../lib/regionPickOwner";
import type { DataStruct } from "../../../lib/types";
import { useAnalysisSelection } from "../../../store/analysisSelection";
import { useRangeEdges } from "../../../store/rangeEdges";
import { useToolReopen } from "../../../store/toolReopen";
import { openCommittedResultInTool } from "../../../store/toolReopenOpen";
import { useApp } from "../../../store/useApp";
import BaselinePanel from "./BaselinePanel";

vi.mock("../../../lib/api/baseline", () => ({
  baselineALS: vi.fn(), baselineAnchor: vi.fn(), baselineEstimate: vi.fn(), baselineModPoly: vi.fn(),
  baselineRegion: vi.fn(), baselineRollingBall: vi.fn(), baselineShirley: vi.fn(), baselineXrdLowAngle: vi.fn(),
}));

const T = fixture.x;
const DATA: DataStruct = { time: T, values: fixture.y.map((v) => [v]), labels: ["I"], units: ["cps"], metadata: {} };
const ROWS = fixture.subsetRows;
const VIEW = fixture.viewRows; // every row but the excluded one (owner decision: excluded rows are always left out)
const LO = T[fixture.rangeFrom]!;
const HI = T[fixture.rangeTo]!;
const sent = () => vi.mocked(baselineRegion).mock.calls.at(-1)![0] as { x: number[]; y: number[] };
const outputs = () => useApp.getState().datasets.filter((d) => d.id !== "d1");
const header = () => screen.getByTestId("baseline-range");
const type = (name: string, value: string) => fireEvent.change(screen.getByLabelText(name), { target: { value } });
const estimate = async () => { await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^estimate/i })); }); };
const subtract = async () => { await act(async () => { fireEvent.click(await screen.findByRole("button", { name: /Subtract/ })); }); };

beforeEach(() => {
  vi.clearAllMocks();
  useAnalysisSelection.setState({ toolId: null, selection: null, parked: {}, offeredRanges: {} });
  useRangeEdges.setState({ focused: null, byTool: {} });
  useToolReopen.setState({ sessions: {} });
  useApp.setState({
    datasets: [{ id: "d1", name: "scan.dat", data: DATA, excludedRows: fixture.excludedRows }],
    activeId: "d1", baselineOpen: true, baselineOverlay: null, baselineAnchorEdit: null, plotTool: "pointer", regionPicked: null,
    xKey: null, yKeys: null, seriesOrder: null, xLim: null, qfitRoi: null, qfitRoiFor: null, integral: null, selection: null,
    history: [], future: [], status: "", analysisResults: [], staleDatasets: [],
  });
  // The backend's answer is numpy's polyfit on the rows it is sent (tests/test_range_peaks_numpy.py).
  vi.mocked(baselineRegion).mockImplementation(async (body: { x: number[] }) => {
    const n = body.x.length;
    return { background: n === ROWS.length ? fixture.fit : n === VIEW.length ? fixture.viewFit : fixture.wholeFit, coeffs: [0, 0], n_points: n, mean: 0, std: 0, min: 0, max: 0, order: 1 } as never;
  });
});

async function shown() {
  render(<BaselinePanel />);
  await screen.findByTestId("baseline-range");
  fireEvent.change(screen.getByRole("combobox", { name: "Baseline method" }), { target: { value: "linear" } });
}

describe("Baseline over a chosen range", () => {
  it("starts on the whole worksheet minus its excluded row, and says so", async () => {
    await shown();
    await estimate();
    expect(sent().x).toEqual(VIEW.map((r) => T[r]));
    expect(header()).toHaveTextContent("Baseline range: all data");
  });

  it("a typed X range estimates on exactly the rows inside it, the excluded row out", async () => {
    await shown();
    fireEvent.click(header());
    type("X from", String(LO));
    type("X to", String(HI));
    await estimate();
    expect(sent().x).toEqual(ROWS.map((r) => T[r]));
    expect(sent().y).toEqual(ROWS.map((r) => fixture.y[r]));
    expect(header()).toHaveTextContent(`Baseline range: X ${LO} – ${HI} (typed)`);
  });

  it("a typed row range (1-based source rows) estimates on exactly those rows", async () => {
    await shown();
    fireEvent.click(header());
    fireEvent.click(screen.getByRole("button", { name: "Rows" }));
    type("Row from", String(fixture.rangeFrom + 1));
    type("Row to", String(fixture.rangeTo + 1));
    await estimate();
    expect(sent().x).toEqual(ROWS.map((r) => T[r]));
    expect(header()).toHaveTextContent(`rows ${fixture.rangeFrom + 1} – ${fixture.rangeTo + 1}`);
  });

  it("a drag across the main plot is the range; the region box keeps its own drag", async () => {
    await shown();
    fireEvent.click(header());
    fireEvent.click(screen.getByRole("button", { name: "Drag on plot" }));
    expect(regionPickOwner()).toBe("baseline");
    act(() => {
      useApp.getState().setRegionPicked({ x: [HI, LO] });
      useApp.getState().setPlotTool("zoom");
    });
    expect(screen.getByLabelText("X from")).toHaveValue(LO);
    await estimate();
    expect(sent().x).toEqual(ROWS.map((r) => T[r]));
    // The region box (method "Fit from region") did not take the range's drag.
    fireEvent.change(screen.getByRole("combobox", { name: "Baseline method" }), { target: { value: "region" } });
    expect(screen.getByText("Box x-min").nextElementSibling).toHaveValue("");
    fireEvent.click(screen.getByRole("button", { name: /Pick range on plot/ }));
    expect(regionPickOwner()).toBe("baseline-region");
    act(() => { useApp.getState().setRegionPicked({ x: [20, 25] }); });
    expect(screen.getByText("Box x-min").nextElementSibling).toHaveValue("20");
    expect(screen.getByLabelText("X from")).toHaveValue(LO); // the range is untouched
  });

  it("refuses a range with too few points, never widening to the whole data", async () => {
    await shown();
    fireEvent.click(header());
    type("X from", "20");
    type("X to", "21");
    await estimate();
    expect(vi.mocked(baselineRegion)).not.toHaveBeenCalled();
    await screen.findByText(/The baseline range holds 2 points, fewer than the 3 the analysis needs/);
  });

  it("Subtract writes numpy's y - fit on the range's rows and leaves every other row blank", async () => {
    await shown();
    fireEvent.click(header());
    type("X from", String(LO));
    type("X to", String(HI));
    await estimate();
    await subtract();
    await waitFor(() => expect(outputs()).toHaveLength(1));
    const col = outputs()[0]!.data.values.map((r) => r[0]!);
    ROWS.forEach((row, i) => expect(col[row]).toBeCloseTo(fixture.subtracted[i]!, 9));
    col.forEach((v, row) => { if (!ROWS.includes(row)) expect(Number.isNaN(v)).toBe(true); });
    expect(JSON.stringify(useApp.getState().analysisResults)).toContain("fitRange");
  });

  it("without a range the excluded row stays out: numpy's y - fit on the other rows, blank on the excluded one", async () => {
    await shown();
    await estimate();
    await subtract();
    await waitFor(() => expect(outputs()).toHaveLength(1));
    const col = outputs()[0]!.data.values.map((r) => r[0]!);
    VIEW.forEach((row, i) => expect(col[row]).toBeCloseTo(fixture.viewSubtracted[i]!, 9));
    fixture.excludedRows.forEach((row) => expect(Number.isNaN(col[row])).toBe(true));
  });

  it("draws the range's edge lines for this window, and removes them on close", async () => {
    const view = render(<BaselinePanel />);
    await screen.findByTestId("baseline-range");
    fireEvent.click(header());
    type("X from", "12");
    type("X to", "28");
    expect(useRangeEdges.getState().byTool.baseline?.lines.map((l) => l.value)).toEqual([12, 28]);
    view.unmount();
    expect(useRangeEdges.getState().byTool.baseline).toBeUndefined();
  });

  it("an unfocused window keeps its range and its estimate: another tool taking the slot reruns nothing", async () => {
    await shown();
    fireEvent.click(header());
    type("X from", String(LO));
    type("X to", String(HI));
    await estimate();
    await waitFor(() => expect(screen.getByRole("button", { name: /Subtract/ })).toBeEnabled());
    const calls = vi.mocked(baselineRegion).mock.calls.length;
    const item = { ...useAnalysisSelection.getState().selection!.items[0]!, range: { lo: 1, hi: 5, source: "typed" as const } };
    act(() => {
      useAnalysisSelection.getState().setSelection("peaks", { version: 1, source: "tool-default", createdAt: "", items: [item] } as never);
    });
    expect(useAnalysisSelection.getState().toolId).toBe("peaks");
    expect(header()).toHaveTextContent(`Baseline range: X ${LO} – ${HI}`);
    expect(screen.getByRole("button", { name: /Subtract/ })).toBeEnabled();
    expect(vi.mocked(baselineRegion)).toHaveBeenCalledTimes(calls);
  });
  it("Open in Baseline reopens on the recorded range, and refuses it when it no longer fits", async () => {
    await shown();
    fireEvent.click(header());
    type("X from", String(LO));
    type("X to", String(HI));
    await estimate();
    await subtract();
    await waitFor(() => expect(outputs()).toHaveLength(1));
    const saved = useApp.getState().analysisResults[0]!;
    cleanup();
    useApp.setState({ activeId: "d1" });
    act(() => { expect(openCommittedResultInTool(saved.id)).toBe(true); });
    render(<BaselinePanel />);
    await screen.findByTestId("baseline-range");
    await waitFor(() => expect(header()).toHaveTextContent(`Baseline range: X ${LO} – ${HI}`));
    vi.mocked(baselineRegion).mockClear();
    await estimate();
    expect(sent().x).toEqual(ROWS.map((r) => T[r]));
    // A recorded range that no longer fits the worksheet is refused with the reason, never widened.
    cleanup();
    useToolReopen.setState({ sessions: {} });
    const moved = (text: string) => text.replace(`"x":[${LO},${HI}]`, '"rows":[30,90]');
    useApp.setState({ analysisResults: useApp.getState().analysisResults.map((r) => JSON.parse(moved(JSON.stringify(r)))) });
    vi.mocked(baselineRegion).mockClear();
    act(() => { expect(openCommittedResultInTool(saved.id)).toBe(true); });
    render(<BaselinePanel />);
    await screen.findByTestId("baseline-range");
    await estimate();
    expect(baselineRegion).not.toHaveBeenCalled();
    expect(await screen.findByText(/The saved baseline range cannot be replayed: .*beyond the worksheet's 41 rows/)).toBeTruthy();
    // "Whole data" answers it: the refusal line clears at once, and the next estimate reads every row.
    fireEvent.click(header());
    fireEvent.click(screen.getByRole("button", { name: "Whole data" }));
    await waitFor(() => expect(screen.queryByText(/cannot be replayed/)).toBeNull());
    await estimate();
    expect(sent().x).toEqual(T.filter((_, i) => !fixture.excludedRows.includes(i)));
  });
});
