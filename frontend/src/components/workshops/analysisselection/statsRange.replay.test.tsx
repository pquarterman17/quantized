// Saved results and the subset range of the statistics tools (decision 6): a result records the rows it read; a
// reopen replays them into the tool's OWN slot (whichever window owns the shared one) and refuses, with the reason,
// when the sheet no longer matches. A subset by SELECTED rows is not a window a result can record, so it is never saved.

import { fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { runStatsTest } from "../../../lib/api/statsTests";
import type { Dataset } from "../../../lib/types";
import { seedAnalysisSelection, toolSelectionOf, useAnalysisSelection } from "../../../store/analysisSelection";
import { reopenOnRecordedRows } from "../../../store/recordedRangeNav";
import { useApp } from "../../../store/useApp";
import fixture from "../../../../../tests/fixtures/wire/range_stats.json";
import StatsTestsPanel from "../statstests/StatsTestsPanel";
import { useStatsTests } from "../statstests/useStatsTests";
import { typeRowRange } from "./rangeTestkit";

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
    await waitFor(() => expect(toolSelectionOf(useAnalysisSelection.getState(), "stats-tests")?.items[0]?.rowRange).toEqual({ from: fixture.rangeFrom, to: fixture.rangeTo }), { timeout: 4000 });
    expect(toolSelectionOf(useAnalysisSelection.getState(), "peaks")?.items[0]?.rowRange ?? null).toBeNull();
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
