// Saved results and the subset range of the statistics tools (decision 6): a result records the rows it read; a
// reopen replays them into the tool's OWN slot (whichever window owns the shared one) and refuses, with the reason,
// when the sheet no longer matches. A subset by SELECTED rows is not a window a result can record, so it is never saved.

import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { statsFitDistributions, statsHistogram, statsRegression, statsShapiro } from "../../../lib/api";
import { statsDescriptive } from "../../../lib/api/statsDescriptive";
import { runStatsTest } from "../../../lib/api/statsTests";
import type { Dataset } from "../../../lib/types";
import { rowRangeOn, seedAnalysisSelection, toolSelectionOf, useAnalysisSelection } from "../../../store/analysisSelection";
import { reopenOnRecordedRows } from "../../../store/recordedRangeNav";
import { useApp } from "../../../store/useApp";
import fixture from "../../../../../tests/fixtures/wire/range_stats.json";
import { openWorksheetRowRange } from "../../../store/worksheetAnalysisHandoff";
import DistributionPanel from "../distribution/DistributionPanel";
import StatsTestsPanel from "../statstests/StatsTestsPanel";
import { useStatsTests } from "../statstests/useStatsTests";
import { typeRowRange } from "./rangeTestkit";
import ToolInputSummary from "./ToolInputSummary";

vi.mock("../../../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api")>()),
  statsHistogram: vi.fn(), statsShapiro: vi.fn(), statsFitDistributions: vi.fn(), statsRegression: vi.fn(), reportEmit: vi.fn(),
}));
vi.mock("../../../lib/api/statsDescriptive", () => ({ statsDescriptive: vi.fn() }));
vi.mock("../../../lib/api/statsCi", () => ({ statsConfidenceIntervals: vi.fn(() => new Promise(() => undefined)) }));
vi.mock("../../../lib/api/statsTests", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api/statsTests")>()),
  runStatsTest: vi.fn(),
}));

const SHEET: Dataset = {
  id: "d1", name: "run.csv", excludedRows: fixture.excludedRows,
  data: {
    time: fixture.t, values: fixture.t.map((i) => [fixture.v[i], fixture.w[i]]),
    labels: ["v", "w"], units: ["", ""], metadata: { x_column_name: "t" },
  },
};
const lastBody = () => (vi.mocked(runStatsTest).mock.calls.at(-1)![0] as { body: { x: number[] } }).body;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(runStatsTest).mockResolvedValue({ id: "anderson", data: { A2: 0.3, N: 1, critical_values: [0.5, 0.6, 0.7, 0.8, 0.9], significance_levels_pct: [15, 10, 5, 2.5, 1], reject_at_5pct: false } } as never);
  vi.mocked(statsHistogram).mockResolvedValue({ counts: [1], centers: [1], edges: [0, 1], n_bins: 1, n: 1 } as never);
  vi.mocked(statsShapiro).mockResolvedValue({ W: 0.9, p: 0.5, N: 1 } as never);
  vi.mocked(statsFitDistributions).mockResolvedValue({ fits: [], best: null, skipped: [] } as never);
  vi.mocked(statsRegression).mockResolvedValue({ coeffs: [0, 1], R2: 1, yFit: [], residuals: [] } as never);
  vi.mocked(statsDescriptive).mockResolvedValue({ N: 1, mean: 0, median: 0, std: 0, min: 0, max: 0, q1: 0, q3: 0 } as never);
  useAnalysisSelection.setState({ toolId: null, selection: null, parked: {}, offeredRanges: {} });
  useApp.setState({ datasets: [SHEET], activeId: "d1", selection: null, status: "", reports: [], analysisResults: [], history: [], future: [] });
});

describe("a subset by selected rows", () => {
  it("is offered, narrows the run to exactly those rows, and the run is not saved as if it read every row", async () => {
    useApp.setState({ selection: { datasetId: "d1", rows: [2, 3, 4, 13] } }); // row 13 is excluded
    render(<StatsTestsPanel />);
    const header = await screen.findByTestId("stats-tests-range");
    fireEvent.click(header);
    fireEvent.click(await screen.findByRole("button", { name: "Use the 4 selected rows" }));
    fireEvent.click(screen.getByRole("button", { name: "Run test" }));
    expect((await screen.findAllByText(/cannot record/)).length).toBeGreaterThan(0);
    expect(lastBody().x).toEqual([2, 3, 4].map((r) => fixture.v[r]));
    expect(useApp.getState().analysisResults).toHaveLength(0);
  });
});

describe("reopening a saved result on its recorded range", () => {
  async function savedRun() {
    render(<StatsTestsPanel />);
    await typeRowRange("stats-tests", fixture.rangeFrom + 1, fixture.rangeTo + 1);
    fireEvent.click(screen.getByRole("button", { name: "Run test" }));
    await waitFor(() => expect(useApp.getState().analysisResults).toHaveLength(1));
    return useApp.getState().analysisResults[0]!;
  }

  it("lands the recorded rows in the tool's own slot even while another window owns the shared one", async () => {
    const saved = await savedRun();
    // The range is cleared and another tool takes the shared slot.
    useAnalysisSelection.getState().updateItem("d1", { rowRange: null }, "stats-tests");
    seedAnalysisSelection("peaks", "tool-default");
    expect(useAnalysisSelection.getState().toolId).toBe("peaks");
    const opened = reopenOnRecordedRows(saved, undefined, () => true);
    expect(opened).toBe(true);
    // The tool is already open, so its slot is ready: the window lands at once, with no timer.
    expect(toolSelectionOf(useAnalysisSelection.getState(), "stats-tests")?.items[0]?.rowRange).toEqual({ from: fixture.rangeFrom, to: fixture.rangeTo });
    expect(toolSelectionOf(useAnalysisSelection.getState(), "peaks")?.items[0]?.rowRange ?? null).toBeNull();
  });

  it("replaces the open tool's X range and picked rows with the recorded rows (the tool reads exactly them)", async () => {
    const saved = await savedRun();
    useAnalysisSelection.getState().updateItem("d1", { rowRange: null, rowIds: [3, 4], range: { lo: 0, hi: 100, source: "typed" } }, "stats-tests");
    expect(reopenOnRecordedRows(saved, undefined, () => true, () => true)).toBe(true);
    const item = toolSelectionOf(useAnalysisSelection.getState(), "stats-tests")?.items[0];
    expect(item).toMatchObject({ rowRange: { from: fixture.rangeFrom, to: fixture.rangeTo }, rowIds: null, range: null });
  });

  it("refuses, with the reason, when the sheet changed since the save", async () => {
    const saved = await savedRun();
    useApp.setState({ datasets: [{ ...SHEET, data: { ...SHEET.data, time: SHEET.data.time.slice(0, 20), values: SHEET.data.values.slice(0, 20) } }] });
    expect(reopenOnRecordedRows(saved, undefined, () => true)).toBe(false);
    expect(useApp.getState().status).toMatch(/Reopen in tool/);
  });
});

describe("the tool's inputs", () => {
  it("never read another window's range (an owner that is a range tool is not the shared worksheet range)", () => {
    const { result } = renderHook(() => useStatsTests());
    seedAnalysisSelection("peaks", "tool-default");
    useAnalysisSelection.getState().updateItem("d1", { rowRange: { from: 0, to: 5 } }, "peaks");
    expect(result.current.inputs).toMatchObject({ ok: true, rowRange: null });
  });
});

describe("a tool that is still opening", () => {
  it("takes the recorded window the moment its slot is seeded, not after a timer", async () => {
    const saved = await (async () => {
      render(<StatsTestsPanel />);
      await typeRowRange("stats-tests", fixture.rangeFrom + 1, fixture.rangeTo + 1);
      fireEvent.click(screen.getByRole("button", { name: "Run test" }));
      await waitFor(() => expect(useApp.getState().analysisResults).toHaveLength(1));
      return useApp.getState().analysisResults[0]!;
    })();
    cleanup(); // the window closes
    useAnalysisSelection.setState({ toolId: null, selection: null, parked: {} });
    expect(reopenOnRecordedRows(saved, undefined, () => true)).toBe(true);
    expect(toolSelectionOf(useAnalysisSelection.getState(), "stats-tests")).toBeNull(); // nothing to fill yet
    render(<StatsTestsPanel />); // the tool mounts and seeds its slot
    await waitFor(() => expect(screen.getByTestId("stats-tests-range")).toHaveTextContent(`rows ${fixture.rangeFrom + 1} – ${fixture.rangeTo + 1}`));
  });
});

describe("a worksheet row range does not depend on which range tool is focused", () => {
  it("a tool without a range of its own keeps reading it, unchanged and without a rerun, while Distribution is focused with its own range", async () => {
    openWorksheetRowRange("d1", Array.from({ length: 16 }, (_v, i) => 5 + i)); // rows 6-21, held by the Analysis Center
    // The plain input line (what Surface fit, Ellipse fit, Pie and Ternary state): no range of its own.
    render(<><div data-testid="plain"><ToolInputSummary noX columns={[0]} /></div><DistributionPanel /></>);
    const fit = () => within(screen.getByTestId("plain")).getByLabelText("Analysis input").textContent;
    await waitFor(() => expect(fit()).toContain("rows 6-21"));
    const before = fit();
    const sheetRange = () => rowRangeOn("d1");
    expect(sheetRange()).toEqual({ from: 5, to: 20 });
    // Distribution takes the shared slot with a range of its own.
    fireEvent.mouseDown(await screen.findByTestId("distribution-range"));
    await typeRowRange("distribution", 11, 30);
    expect(useAnalysisSelection.getState().toolId).toBe("distribution");
    expect(fit()).toBe(before);
    expect(sheetRange()).toEqual({ from: 5, to: 20 });
    expect(within(screen.getByLabelText("Distribution")).getByLabelText("Analysis input").textContent).toContain("rows 11-30");
    // The worksheet range is offered inside Distribution's section as a button, never applied on its own.
    fireEvent.click(screen.getByRole("button", { name: "Use the worksheet row range (rows 6-21)" }));
    await waitFor(() => expect(screen.getByTestId("distribution-range")).toHaveTextContent("rows 6 – 21"));
    expect(fit()).toBe(before);
    void act;
  });
});
