// The subset range of the statistics tools, through each tool's own window (range-stats lane, owner decisions
// 2026-11-29). These tools have no X role, so their range section is ROWS ONLY (decision 5): there is no X switch and
// no drag on the plot to test, and the typed row range is the whole gesture. Every test types the range into the
// section's own boxes and compares what the tool SENDS with the subset worked out in
// tests/fixtures/wire/range_stats.json (the same file tests/test_range_stats_scipy.py rebuilds from the raw columns and
// pins every statistic of against scipy / numpy): the analysis view (3 excluded rows dropped) inside rows 11-36.

import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { statsCorrelation, statsFitDistributions, statsGrubbs, statsHistogram, statsPCA, statsRecommend, statsShapiro } from "../../../lib/api";
import { statsDescriptive } from "../../../lib/api/statsDescriptive";
import { runStatsTest } from "../../../lib/api/statsTests";
import type { Dataset } from "../../../lib/types";
import { useAnalysisSelection } from "../../../store/analysisSelection";
import { useApp } from "../../../store/useApp";
import fixture from "../../../../../tests/fixtures/wire/range_stats.json";
import DistributionPanel from "../distribution/DistributionPanel";
import MultivarPanel from "../multivar/MultivarPanel";
import OutlierScreeningPanel from "../outliers/OutlierScreeningPanel";
import StatsChooserPanel from "../statschooser/StatsChooserPanel";
import StatsTestsPanel from "../statstests/StatsTestsPanel";
import { typeRowRange } from "./rangeTestkit";

vi.mock("../../../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api")>()),
  statsHistogram: vi.fn(), statsShapiro: vi.fn(), statsFitDistributions: vi.fn(), statsRecommend: vi.fn(),
  statsGrubbs: vi.fn(), statsPCA: vi.fn(), statsCorrelation: vi.fn(), reportEmit: vi.fn(),
}));
vi.mock("../../../lib/api/statsDescriptive", () => ({ statsDescriptive: vi.fn() }));
vi.mock("../../../lib/api/statsCi", () => ({ statsConfidenceIntervals: vi.fn(() => new Promise(() => undefined)) }));
vi.mock("../../../lib/api/statsTests", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api/statsTests")>()),
  runStatsTest: vi.fn(),
}));

const FROM = fixture.rangeFrom + 1; // typed 1-based
const TO = fixture.rangeTo + 1;
const SUBSET_V = fixture.subset.v;
const SUBSET_W = fixture.subset.w;
const SHEET: Dataset = {
  id: "d1", name: "run.csv", excludedRows: fixture.excludedRows,
  data: {
    time: fixture.t, values: fixture.t.map((i) => [fixture.v[i], fixture.w[i]]),
    labels: ["v", "w"], units: ["", ""], metadata: { x_column_name: "t" },
  },
};
const lastArg = <T,>(fn: unknown): T => (fn as { mock: { calls: unknown[][] } }).mock.calls.at(-1)![0] as T;
const calls = (fn: unknown): number => (fn as { mock: { calls: unknown[][] } }).mock.calls.length;
const header = (toolId: string) => screen.getByTestId(`${toolId}-range`);

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(statsHistogram).mockResolvedValue({ counts: [1], centers: [1], edges: [0, 1], n_bins: 1, n: 1 } as never);
  vi.mocked(statsShapiro).mockResolvedValue({ W: 0.9, p: 0.5, N: 1 } as never);
  vi.mocked(statsFitDistributions).mockResolvedValue({ fits: [], best: null, skipped: [] } as never);
  vi.mocked(statsDescriptive).mockImplementation((async (values: number[]) => ({
    N: values.length, mean: values.reduce((a, b) => a + b, 0) / values.length, median: 0, std: 0, min: Math.min(...values), max: Math.max(...values), q1: 0, q3: 0,
  })) as never);
  vi.mocked(statsGrubbs).mockImplementation((async (values: number[]) => {
    const at = values.indexOf(Math.max(...values));
    return { G: 3.5, G_critical: 2.9, flagged: true, flagged_indices: [at], index: at, value: values[at], tail: "two-sided", alpha: 0.05, N: values.length, excluded_indices: [], method: "Grubbs" };
  }) as never);
  vi.mocked(statsCorrelation).mockResolvedValue(null as never);
  vi.mocked(statsPCA).mockResolvedValue(null as never);
  vi.mocked(statsRecommend).mockResolvedValue({ recommendation: "Welch", endpoint: "/api/stats/ttest", parametric: true, n_groups: 2, paired: false, checks: { alpha: 0.05, shapiro_p: [0.5, 0.5], levene_p: 0.5 }, reasons: [] } as never);
  vi.mocked(runStatsTest).mockResolvedValue({ id: "anderson", data: { A2: 0.3, N: 1, critical_values: [0.5, 0.6, 0.7, 0.8, 0.9], significance_levels_pct: [15, 10, 5, 2.5, 1], reject_at_5pct: false } } as never);
  useAnalysisSelection.setState({ toolId: null, selection: null, parked: {}, offeredRanges: {} });
  useApp.setState({
    datasets: [SHEET], activeId: "d1", selection: null, status: "", reports: [], distributionOpen: true,
    analysisResults: [], history: [], future: [],
  });
});

describe("the range section of a statistics tool has no X role", () => {
  it("offers worksheet Rows only: no X switch and no drag on the plot, and starts on the whole data", async () => {
    render(<DistributionPanel />);
    const open = await screen.findByTestId("distribution-range");
    expect(open).toHaveTextContent("Distribution range: all data");
    fireEvent.click(open);
    expect(screen.queryByRole("button", { name: "X values" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Drag on plot" })).toBeNull();
    expect(screen.getByLabelText("Row from")).toBeInTheDocument();
  });
});

describe("Distribution over a typed row range", () => {
  it("sends exactly the subset to the descriptive and normality calls, and the line says which rows", async () => {
    render(<DistributionPanel />);
    await screen.findByLabelText("histogram");
    expect(lastArg<number[]>(statsDescriptive)).toHaveLength(fixture.t.length - fixture.excludedRows.length);
    await typeRowRange("distribution", FROM, TO);
    await waitFor(() => expect(lastArg<number[]>(statsDescriptive)).toHaveLength(SUBSET_V.length));
    expect(lastArg<number[]>(statsDescriptive)).toEqual(SUBSET_V);
    await waitFor(() => expect(lastArg<number[]>(statsShapiro)).toEqual(SUBSET_V));
    expect(lastArg<number[]>(statsHistogram)).toEqual(SUBSET_V);
    const line = screen.getByLabelText("Analysis input");
    expect(line.textContent).toContain(`rows ${FROM}-${TO}`);
    expect(line.textContent).toContain(`${SUBSET_V.length} of ${TO - FROM + 1} rows`);
  });

  it("refuses a range past the sheet, and one that leaves too few rows, with the reason: nothing is computed on them", async () => {
    render(<DistributionPanel />);
    await screen.findByLabelText("histogram");
    await typeRowRange("distribution", 30, 99);
    expect(screen.getAllByText(/beyond the worksheet's 40 rows/).length).toBeGreaterThan(0);
    const before = calls(statsDescriptive);
    await typeRowRange("distribution", 14, 14); // source row 13 (0-based) is excluded: the range holds nothing
    expect((await screen.findAllByText(/The distribution range holds 0 points, fewer than the 2 the analysis needs\./)).length).toBeGreaterThan(0);
    expect(calls(statsDescriptive)).toBe(before);
  });
});

describe("Outlier screening over a typed row range", () => {
  it("screens exactly the subset, and the flagged row is a SOURCE row", async () => {
    render(<OutlierScreeningPanel />);
    await typeRowRange("outlier-screening", FROM, TO);
    await waitFor(() => expect(lastArg<number[]>(statsGrubbs)).toHaveLength(SUBSET_V.length));
    expect(lastArg<number[]>(statsGrubbs)).toEqual(SUBSET_V);
    fireEvent.click(await screen.findByRole("button", { name: "Select flagged rows" }));
    expect(useApp.getState().selection?.rows).toEqual([31]); // the planted outlier, by source row (not by position 17 in the subset)
  });

  it("names its own minimum: the method needs 3 values, a 2-row range is refused", async () => {
    render(<OutlierScreeningPanel />);
    await typeRowRange("outlier-screening", 11, 12);
    expect((await screen.findAllByText(/The outlier range holds 2 points, fewer than the 3 the analysis needs\./)).length).toBeGreaterThan(0);
  });
});

describe("Statistical tests over a typed row range", () => {
  it("Run sends exactly the subset, and the saved result records the window it read", async () => {
    render(<StatsTestsPanel />);
    await typeRowRange("stats-tests", FROM, TO);
    fireEvent.click(screen.getByRole("button", { name: "Run test" }));
    await waitFor(() => expect(calls(runStatsTest)).toBe(1));
    expect(lastArg<{ body: { x: number[] } }>(runStatsTest).body.x).toEqual(SUBSET_V);
    await waitFor(() => expect(useApp.getState().analysisResults).toHaveLength(1));
    expect(useApp.getState().analysisResults[0]!.parameters?.["rowRange"]).toEqual({ from: fixture.rangeFrom, to: fixture.rangeTo, rows: fixture.t.length });
  });

  it("changing the range after a run marks the answer out of date", async () => {
    render(<StatsTestsPanel />);
    await typeRowRange("stats-tests", FROM, TO);
    fireEvent.click(screen.getByRole("button", { name: "Run test" }));
    await waitFor(() => expect(useApp.getState().analysisResults).toHaveLength(1));
    await typeRowRange("stats-tests", FROM, TO - 1);
    expect(await screen.findByText(/the data or rows changed after this test ran/i)).toBeInTheDocument();
  });
});

describe("Test chooser over a typed row range", () => {
  it("builds its groups from exactly the subset", async () => {
    render(<StatsChooserPanel />);
    fireEvent.click(screen.getByText("w"));
    await typeRowRange("statschooser", FROM, TO);
    fireEvent.click(screen.getByRole("button", { name: "Which test?" }));
    await waitFor(() => expect(calls(statsRecommend)).toBe(1));
    expect(lastArg<{ groups: number[][] }>(statsRecommend).groups).toEqual([SUBSET_V, SUBSET_W]);
  });
});

describe("Multivariate over a typed row range", () => {
  it("correlates and decomposes exactly the subset's complete rows", async () => {
    render(<MultivarPanel />);
    await typeRowRange("multivar", FROM, TO);
    await waitFor(() => expect(lastArg<number[][]>(statsCorrelation)).toEqual([SUBSET_V, SUBSET_W]));
    await waitFor(() => expect(lastArg<{ data: number[][] }>(statsPCA).data).toEqual(SUBSET_V.map((a, i) => [a, SUBSET_W[i]])));
  });
});

describe("each tool keeps its own range, and an unfocused window does not rerun", () => {
  it("a range set in Distribution is not Outlier screening's, and focusing the other window changes and reruns nothing", async () => {
    render(<><DistributionPanel /><OutlierScreeningPanel /></>);
    await screen.findByLabelText("histogram");
    await typeRowRange("distribution", FROM, TO);
    await waitFor(() => expect(lastArg<number[]>(statsDescriptive)).toEqual(SUBSET_V));
    // Outlier screening, opened later, is on the whole data (its own slot never took Distribution's range).
    await waitFor(() => expect(lastArg<number[]>(statsGrubbs)).toHaveLength(fixture.t.length - fixture.excludedRows.length));
    expect(screen.getByTestId("outlier-screening-range")).toHaveTextContent("Outlier range: all data");

    const descriptive = calls(statsDescriptive);
    const grubbs = calls(statsGrubbs);
    const lineBefore = within(screen.getByLabelText("Distribution")).getByLabelText("Analysis input").textContent;
    // Click in the Outlier window: it takes the shared slot; Distribution keeps its subset and recomputes nothing.
    fireEvent.mouseDown(within(screen.getByLabelText("Outlier screening")).getByTestId("outlier-screening-range"));
    await act(async () => { await Promise.resolve(); });
    expect(useAnalysisSelection.getState().toolId).toBe("outlier-screening");
    expect(header("distribution")).toHaveTextContent(`rows ${FROM} – ${TO}`);
    expect(within(screen.getByLabelText("Distribution")).getByLabelText("Analysis input").textContent).toBe(lineBefore);
    expect(calls(statsDescriptive)).toBe(descriptive);
    expect(calls(statsGrubbs)).toBe(grubbs);
  });
});
