// A text group's LEVEL NAMES in the results (pass 17 U1, U2). A plain CSV with a text season column and a text
// subgroup column is run through the real panel; the request is pandas' groupby on the same cells, and the
// result tables show the names (Seasons: p / q / r, X-bar and R points: G01 / G02), while every number the
// backend returned is shown unchanged.

import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { resetBookTransportForTests } from "../../../lib/bookData";
import type { Dataset } from "../../../lib/types";
import { useStatsTestsStore } from "../../../store/statsTests";
import { useApp } from "../../../store/useApp";
import StatsTestsPanel from "./StatsTestsPanel";

const { runMock } = vi.hoisted(() => ({ runMock: vi.fn() }));
vi.mock("../../../lib/api/statsTests", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api/statsTests")>()),
  runStatsTest: runMock,
}));
vi.mock("../../../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/api")>()),
  fetchBookData: vi.fn(() => new Promise(() => {})),
}));

const SEASON = ["Q2", "Q1", "Q3", "Q1", "Q2", "Q3", "Q1", "Q2", "Q3"];
const TIME = [1, 2, 3, 4, 5, 6, 7, 8, 9];
// Row 0 is a blank measurement: group G02 first appears there, but not among the rows the chart uses.
const MEAS = [Number.NaN, 11, 10.5, 9.5, 10.2, 10.8, 12, 13, 12.5];
const SG = ["G02", "G01", "G01", "G02", "G02", "G03", "G03", "G03", "G01"];
const DS: Dataset = {
  id: "tn", name: "tn.csv",
  data: {
    time: TIME.map((_, i) => i + 1),
    values: TIME.map((t, i) => [t, MEAS[i]]),
    labels: ["t", "meas"], units: ["", ""], metadata: { text_columns: { season: SEASON, sg: SG } },
  },
};

const choose = (label: string, text: string) => {
  const select = screen.getByLabelText(label);
  const at = Array.from(select.querySelectorAll("option")).find((o) => o.textContent === text);
  expect(at, `${label}: ${text}`).toBeTruthy();
  fireEvent.change(select, { target: { value: (at as HTMLOptionElement).value } });
};
const pickTest = (label: RegExp) => {
  const select = screen.getByLabelText("Test") as HTMLSelectElement;
  fireEvent.change(select, { target: { value: Array.from(select.options).find((o) => label.test(o.text))!.value } });
};
const run = async () => {
  fireEvent.click(screen.getByRole("button", { name: "Run test" }));
  await screen.findByText(/^p [=<]/, { exact: false }, { timeout: 4000 }).catch(() => undefined);
  expect(runMock).toHaveBeenCalledTimes(1);
  return runMock.mock.calls[0]![0].body as Record<string, unknown>;
};
const cells = (table: HTMLElement) => Array.from(table.querySelectorAll("tbody tr")).map((r) => Array.from(r.querySelectorAll("td")).map((c) => c.textContent));

beforeEach(() => {
  resetBookTransportForTests();
  vi.clearAllMocks();
  useApp.setState({
    datasets: [DS], activeId: "tn", status: "", reports: [], openReportId: null,
    analysisResults: [], openAnalysisResultId: null, history: [], future: [],
  });
  useStatsTestsStore.setState({ open: true, request: null });
});

describe("level names of a text group in the result tables", () => {
  it("seasonal Mann-Kendall: the Seasons table names the seasons, in the sheet's first-appearance order", async () => {
    // Codes by first appearance down the sheet: Q2 = 0, Q1 = 1, Q3 = 2 (the facet's order).
    runMock.mockResolvedValue({
      id: "seasonal-mann-kendall",
      data: {
        n: 9, n_seasons: 3, n_pairs: 9, S: 5, var_S: 12.5, Z: 1.1, p: 0.27, alpha: 0.05, significant: false, trend: "increasing",
        sen_slope: 0.5, sen_ci_low: -1, sen_ci_high: 2, sen_intercept: 1,
        seasons: [
          { season: 0, n: 3, S: 3, var_S: 3, tie_groups: 0, sen_slope: 0.25 },
          { season: 1, n: 3, S: 1, var_S: 3, tie_groups: 0, sen_slope: 0.5 },
          { season: 2, n: 3, S: 1, var_S: 3, tie_groups: 0, sen_slope: 0.75 },
        ],
        skipped_seasons: [],
      },
    });
    render(<StatsTestsPanel />);
    pickTest(/Seasonal/);
    choose("Season from", "A column of season labels");
    choose("Time (x)", "t");
    choose("Values (y)", "meas");
    choose("Season column", "season");
    const body = await run();
    // The request is unchanged: pandas' factorize of the season text, first appearance.
    expect(body["season"]).toEqual([0, 1, 2, 1, 0, 2, 1, 0, 2].filter((_, i) => Number.isFinite(MEAS[i])));
    const table = (await screen.findByText("Seasons")).closest("div,section,figure")!.querySelector("table") as HTMLElement;
    // Names, in code order; every number exactly the backend's.
    expect(cells(table)).toEqual([["Q2", "3", "3", "3", "0", "0.25"], ["Q1", "3", "1", "3", "0", "0.5"], ["Q3", "3", "1", "3", "0", "0.75"]]);
  });

  it("X-bar and R: the points table names the subgroups, in time order, with the numbers unchanged", async () => {
    runMock.mockResolvedValue({
      id: "control-chart",
      data: {
        chart: "xbar-r", n_subgroups: 3, subgroup_size: 2, sigma_within: 1, grand_mean: 10, dispersion_mean: 1, constants: null, out_of_control: 1,
        panels: [{
          name: "X-bar", values: [10.1, 9.9, 12], center: 10, ucl: [11, 11, 11], lcl: [9, 9, 9],
          beyond_limits: [2], violations: [], flagged: [],
        }],
      },
    });
    render(<StatsTestsPanel />);
    pickTest(/Control chart/);
    choose("Chart", "X-bar and R (subgroups)");
    choose("Subgroups from", "a subgroup column");
    choose("Measurement", "meas");
    choose("Subgroup column", "sg");
    const body = (await run()) as { subgroups: number[][] };
    // Subgroups in TIME order, first appearance among the rows used (G01, G02, G03), not the sheet's level order
    // (G02 first appears only on the blank row 0): the run rules read the chart's point sequence.
    expect(body.subgroups).toEqual([[11, 10.5, 12.5], [9.5, 10.2], [10.8, 12, 13]]);
    const table = (await screen.findByText("X-bar chart points")).closest("div,section,figure")!.querySelector("table") as HTMLElement;
    expect(cells(table)).toEqual([
      ["1", "G01", "10.1", "10", "9", "11", "no", ""], ["2", "G02", "9.9", "10", "9", "11", "no", ""], ["3", "G03", "12", "10", "9", "11", "yes", ""],
    ]);
    expect(within(table).getByText("subgroup")).toBeTruthy();
    expect(screen.getByText(/point 3 \(G03\)/)).toBeTruthy();
  });
});
