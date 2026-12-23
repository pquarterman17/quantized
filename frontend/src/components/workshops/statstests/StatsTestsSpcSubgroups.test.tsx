// SC2 in the Statistical tests panel: the gaps are shown before the run, the request keeps each batch's members, the
// saved result remembers the rule, and a result saved before the rule says that its grouping changed when it is rerun.

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { resetBookTransportForTests } from "../../../lib/bookData";
import { statisticalTestRecipe } from "../../../lib/statisticalTestAnalysisResult";
import { DEFAULT_PARAMS, DEFAULT_SELECTION } from "../../../lib/statsTests";
import { DEFAULT_SPC } from "../../../lib/statsTestsSpc";
import type { Dataset } from "../../../lib/types";
import { useStatsTestsStore } from "../../../store/statsTests";
import { useApp } from "../../../store/useApp";
import StatsTestsPanel from "./StatsTestsPanel";

const { runMock } = vi.hoisted(() => ({ runMock: vi.fn() }));
vi.mock("../../../lib/api/statsTests", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api/statsTests")>()),
  runStatsTest: runMock,
}));

const ds: Dataset = {
  id: "d1", name: "line", excludedRows: [1, 4],
  data: { time: [1, 2, 3, 4, 5, 6, 7, 8, 9], values: [[10], [99], [12], [20], [99], [22], [30], [31], [32]], labels: ["thickness"], units: [""], metadata: {} },
};
const panel = (name: string) => ({ name, values: [11, 21, 31], center: 23, ucl: [30, 30, 29], lcl: [16, 16, 17], beyond_limits: [], flagged: [], violations: [] });
const answer = {
  id: "control-chart",
  data: { chart: "xbar-r", n_subgroups: 3, subgroup_size: 2.3, subgroup_sizes: [2, 2, 3], panels: [panel("X-bar"), panel("R")], sigma_within: 1.5, grand_mean: 23,
    dispersion_mean: 2, constants: null, out_of_control: 0, limits_mode: "computed", phases: null, missing_observations: 2 },
};
const pick = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

beforeEach(() => {
  resetBookTransportForTests();
  vi.clearAllMocks();
  runMock.mockResolvedValue(answer);
  useApp.setState({ datasets: [ds], activeId: "d1", status: "", reports: [], openReportId: null, analysisResults: [], openAnalysisResultId: null, history: [], future: [] });
  useStatsTestsStore.setState({ open: true, request: null });
});

describe("fixed-size subgroups with excluded rows", () => {
  it("previews the gaps, sends the batches whole and saves a result that reopens with its rule", async () => {
    render(<StatsTestsPanel />);
    pick("Test", "control-chart");
    pick("Chart", "xbar-r");
    pick("Subgroup size", "3");
    fireEvent.blur(screen.getByLabelText("Subgroup size"));
    expect(screen.getByRole("note", { name: "Subgroup gaps" })).toHaveTextContent(/counted from worksheet row 1.*Fewer values in subgroups 1-2 \(n = 2\)/);
    fireEvent.click(screen.getByRole("button", { name: "Run test" }));
    await waitFor(() => expect(useApp.getState().analysisResults).toHaveLength(1));
    expect(runMock.mock.calls[0][0].body.subgroups).toEqual([[10, null, 12], [20, null, 22], [30, 31, 32]]);
    const saved = useApp.getState().analysisResults[0];
    expect(statisticalTestRecipe(saved)?.params.spc).toMatchObject({ subgroupMode: "size", subgroupRows: "worksheet", subgroupSize: 3 });
    expect(saved.tables?.[1].rows[0].slice(0, 4)).toEqual([1, 1, "1, 3", 2]);
  });

  it("the old grouping is offered by name and is sent when chosen", async () => {
    render(<StatsTestsPanel />);
    pick("Test", "control-chart");
    pick("Chart", "xbar-r");
    pick("Subgroup size", "7");
    fireEvent.blur(screen.getByLabelText("Subgroup size"));
    expect(screen.getByRole("note", { name: "Subgroup gaps" })).toHaveTextContent(/do not divide into subgroups of 7/);
    pick("Subgroups from", "usable");
    expect(screen.getByRole("note", { name: "Subgroup gaps" })).toHaveTextContent(/Gaps are closed up/);
    fireEvent.click(screen.getByRole("button", { name: "Run test" }));
    await waitFor(() => expect(useApp.getState().analysisResults).toHaveLength(1));
    expect(runMock.mock.calls[0][0].body.subgroups).toEqual([[10, 12, 20, 22, 30, 31, 32]]);
  });

  it("rerunning settings saved before the rule says the grouping changed, and the new result states its rule", async () => {
    const { subgroupRows: _rule, ...old } = DEFAULT_SPC;
    void _rule;
    render(<StatsTestsPanel />);
    useStatsTestsStore.setState({
      request: { testId: "control-chart", selection: { ...DEFAULT_SELECTION, x: 0 }, params: { ...DEFAULT_PARAMS, spc: { ...old, chart: "xbar-r", subgroupSize: 3 } } } as never,
    });
    expect(await screen.findByRole("note", { name: "Subgroup gaps" })).toHaveTextContent(/grouping changed since this setup was saved/);
    fireEvent.click(screen.getByRole("button", { name: "Run test" }));
    await waitFor(() => expect(useApp.getState().analysisResults).toHaveLength(1));
    const saved = useApp.getState().analysisResults[0];
    expect(saved.scalarValues?.Interpretation).toMatch(/grouping changed/);
    expect(statisticalTestRecipe(saved)?.params.spc.subgroupRows).toBe("worksheet");
  });
});
