// Crossings and rise time over a chosen range (range-peaks, owner decisions 2026-11-29), through the window.
// The x / y a measurement sends is compared with the subset worked out from the data;
// tests/fixtures/wire/range_peaks.json holds numpy's level crossing on exactly that subset (the excluded
// row sits inside the crossing's segment, so the whole data's crossing differs), and
// tests/test_range_peaks_numpy.py recomputes it against the backend.

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import fixture from "../../../../../tests/fixtures/wire/range_peaks.json";
import type { DataStruct } from "../../../lib/types";
import { useAnalysisSelection } from "../../../store/analysisSelection";
import { useRangeEdges } from "../../../store/rangeEdges";
import { useToolReopen } from "../../../store/toolReopen";
import { openCommittedResultInTool } from "../../../store/toolReopenOpen";
import { useApp } from "../../../store/useApp";
import CurveMeasurePanel from "./CurveMeasurePanel";

const { level, step } = vi.hoisted(() => ({ level: vi.fn(), step: vi.fn() }));
vi.mock("../../../lib/api/curveMeasure", () => ({ measureIntersect: vi.fn(), measureLevelCrossings: level, measureStepTime: step }));

const T = fixture.x;
const DATA: DataStruct = { time: T, values: fixture.y.map((v) => [v]), labels: ["signal"], units: ["V"], metadata: { x_column_name: "X", x_column_unit: "mm" } };
const ROWS = fixture.subsetRows;
const LO = T[fixture.rangeFrom]!;
const HI = T[fixture.rangeTo]!;
const sent = () => level.mock.calls.at(-1)![0] as { x: number[]; y: number[]; level: number };
const header = () => screen.getByTestId("curve-measure-range");
const type = (name: string, value: string) => fireEvent.change(screen.getByLabelText(name), { target: { value } });
const measure = async () => { await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Measure" })); }); };
const st = () => useApp.getState();

beforeEach(() => {
  vi.clearAllMocks();
  useAnalysisSelection.setState({ toolId: null, selection: null, parked: {}, offeredRanges: {} });
  useRangeEdges.setState({ focused: null, byTool: {} });
  useToolReopen.setState({ sessions: {} });
  useApp.setState({
    datasets: [{ id: "a", name: "scope", data: DATA, excludedRows: fixture.excludedRows }],
    activeId: "a", xKey: null, yKeys: null, seriesOrder: null, xLim: null, plotTool: "pointer", regionPicked: null,
    qfitRoi: null, qfitRoiFor: null, integral: null, selection: null, status: "", analysisResults: [], history: [], future: [], staleDatasets: [],
  });
  level.mockResolvedValue({ level: fixture.level, hysteresis: 0, crossings: fixture.crossings, n_points: ROWS.length, dropped: 0, merged_duplicates: 0 });
});

async function shown() {
  render(<CurveMeasurePanel />);
  await screen.findByTestId("curve-measure-range");
  fireEvent.change(screen.getByLabelText("Measurement"), { target: { value: "level" } });
  fireEvent.change(screen.getByLabelText("Y level"), { target: { value: String(fixture.level) } });
}

describe("Crossings and rise time over a chosen range", () => {
  it("starts on the whole worksheet minus its excluded row, and says so", async () => {
    await shown();
    await measure();
    expect(sent().x).toEqual(T.filter((_, i) => !fixture.excludedRows.includes(i)));
    expect(header()).toHaveTextContent("Measurement range: all data");
  });

  it("a typed X range measures exactly the rows inside it", async () => {
    await shown();
    fireEvent.click(header());
    type("X from", String(LO));
    type("X to", String(HI));
    await measure();
    expect(sent().x).toEqual(ROWS.map((r) => T[r]));
    expect(sent().y).toEqual(ROWS.map((r) => fixture.y[r]));
    expect(header()).toHaveTextContent(`Measurement range: X ${LO} – ${HI} (typed)`);
  });

  it("a typed row range (1-based source rows) measures exactly those rows", async () => {
    await shown();
    fireEvent.click(header());
    fireEvent.click(screen.getByRole("button", { name: "Rows" }));
    type("Row from", String(fixture.rangeFrom + 1));
    type("Row to", String(fixture.rangeTo + 1));
    await measure();
    expect(sent().x).toEqual(ROWS.map((r) => T[r]));
    expect(sent().y).toEqual(ROWS.map((r) => fixture.y[r]));
  });

  it("a drag across the main plot is the range the measurement reads", async () => {
    await shown();
    fireEvent.click(header());
    fireEvent.click(screen.getByRole("button", { name: "Drag on plot" }));
    act(() => {
      st().setRegionPicked({ x: [HI, LO] });
      st().setPlotTool("zoom");
    });
    expect(screen.getByLabelText("X from")).toHaveValue(LO);
    await measure();
    expect(sent().x).toEqual(ROWS.map((r) => T[r]));
    expect(header()).toHaveTextContent("(dragged)");
  });

  it("refuses a range with too few points, never widening to the whole data", async () => {
    await shown();
    fireEvent.click(header());
    type("X from", "20");
    type("X to", "20.5");
    await measure();
    expect(level).not.toHaveBeenCalled();
    expect(await screen.findByRole("alert")).toHaveTextContent(/The measurement range holds 1 point, fewer than the 2 the analysis needs/);
  });

  it("a result made over one range is withheld when the range moves", async () => {
    await shown();
    fireEvent.click(header());
    type("X from", String(LO));
    type("X to", String(HI));
    await measure();
    await screen.findByText(/^1 crossing of 9 V/);
    type("X to", String(HI - 3));
    await waitFor(() => expect(screen.queryByText(/^1 crossing/)).toBeNull());
  });

  it("the saved result records the range, and Open in reopens on it; a range that no longer fits is refused", async () => {
    await shown();
    fireEvent.click(header());
    type("X from", String(LO));
    type("X to", String(HI));
    await measure();
    await screen.findByText(/^1 crossing of 9 V/);
    fireEvent.click(screen.getByRole("button", { name: "Add measurements as dataset" }));
    cleanup();
    const saved = st().analysisResults[0]!;
    expect(JSON.stringify(saved)).toContain(`"fitRange":{"x":[${LO},${HI}]}`);
    act(() => { expect(openCommittedResultInTool(saved.id)).toBe(true); });
    render(<CurveMeasurePanel />);
    await screen.findByTestId("curve-measure-range");
    await waitFor(() => expect(header()).toHaveTextContent(`Measurement range: X ${LO} – ${HI}`));
    level.mockClear();
    await measure();
    expect(sent().x).toEqual(ROWS.map((r) => T[r]));
    // The worksheet shrank: the recorded rows are gone. Refused, with the reason.
    cleanup();
    useToolReopen.setState({ sessions: {} });
    // (recorded in the result's settings and in its commit key)
    const moved = (text: string) => text.replace(`"x":[${LO},${HI}]`, '"rows":[30,90]').replace(`\\"x\\":[${LO},${HI}]`, '\\"rows\\":[30,90]');
    useApp.setState({ analysisResults: st().analysisResults.map((r) => JSON.parse(moved(JSON.stringify(r)))) });
    level.mockClear();
    act(() => { expect(openCommittedResultInTool(st().analysisResults[0]!.id)).toBe(true); });
    render(<CurveMeasurePanel />);
    await measure();
    expect(level).not.toHaveBeenCalled();
    expect(await screen.findByRole("alert")).toHaveTextContent(/The saved measurement range cannot be replayed: .*beyond the worksheet's 41 rows/);
    // "Whole data" answers the refusal on purpose: the section offers it (no range is set), and the tool then measures every row.
    fireEvent.click(header());
    expect(screen.getByRole("button", { name: "Whole data" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Whole data" }));
    await waitFor(() => expect(screen.queryByText(/cannot be replayed/)).toBeNull()); // the refusal line clears with the release, not at the next run
    await measure();
    expect(sent().x).toEqual(T.filter((_, i) => !fixture.excludedRows.includes(i)));
    expect(screen.getByRole("button", { name: "Whole data" })).toBeDisabled(); // nothing left to release
  });

  it("draws the range's edge lines for this window, and removes them on close", async () => {
    const view = render(<CurveMeasurePanel />);
    await screen.findByTestId("curve-measure-range");
    fireEvent.click(header());
    type("X from", "12");
    type("X to", "28");
    expect(useRangeEdges.getState().byTool["curve-measure"]?.lines.map((l) => l.value)).toEqual([12, 28]);
    view.unmount();
    expect(useRangeEdges.getState().byTool["curve-measure"]).toBeUndefined();
  });

  it("an unfocused window keeps its range and its result: another tool taking the slot reruns nothing", async () => {
    await shown();
    fireEvent.click(header());
    type("X from", String(LO));
    type("X to", String(HI));
    await measure();
    await screen.findByText(/^1 crossing of 9 V/);
    const item = { ...useAnalysisSelection.getState().selection!.items[0]!, range: { lo: 1, hi: 5, source: "typed" as const } };
    act(() => {
      useAnalysisSelection.getState().setSelection("peaks", { version: 1, source: "tool-default", createdAt: "", items: [item] } as never);
    });
    expect(useAnalysisSelection.getState().toolId).toBe("peaks");
    expect(header()).toHaveTextContent(`Measurement range: X ${LO} – ${HI}`);
    expect(screen.getByText(/^1 crossing of 9 V/)).toBeInTheDocument();
    expect(level).toHaveBeenCalledTimes(1);
  });
});
