// Control-chart export / table / on-screen agreement (gap audit 3.2): one result, three surfaces.
// The FIXTURE is the Phase I / II case of tests/test_calc_spc_varying.py (baseline = subgroups 1-4 of
// n = 3,5,4,5, then five n = 4 follow-up subgroups; X-bar/R; rules we1 + we4 with run length 4), values
// rounded to 6 decimals (tolerance 1e-5 against the hand-checked limits there).

import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { ControlChartResult } from "./api/statsTestsSpc";
import { spcFigureSpec } from "./spcFigureSpec";
import { describeSpc } from "./statsTestsResultsSpc";
import { useApp } from "../store/useApp";
import SpcView from "../components/workshops/statstests/SpcView";

const exportMock = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock("./api/exportSpc", () => ({ exportSpcChartFigure: exportMock }));

const RESULT = JSON.parse(`{"chart": "xbar-r", "n_subgroups": 9, "subgroup_size": 4.111111, "subgroup_sizes": [3, 5, 4, 5, 4, 4, 4, 4, 4], "subgroup_index": [0, 1, 2, 3, 4, 5, 6, 7, 8], "panels": [{"name": "X-bar", "values": [12.0, 11.0, 13.0, 12.0, 12.5, 14.75, 13.0, 13.5, 13.25], "center": 11.941176, "ucl": [14.756988, 14.122295, 14.379741, 14.122295, 14.379741, 14.379741, 14.379741, 14.379741, 14.379741], "lcl": [9.125365, 9.760058, 9.502612, 9.760058, 9.502612, 9.502612, 9.502612, 9.502612, 9.502612], "beyond_limits": [5], "violations": [{"rule": "we1", "label": "1 point beyond 3 sigma", "indices": [5]}, {"rule": "we4", "label": "4 points in a row on one side of the center line", "indices": [7, 8]}], "flagged": [5, 7, 8]}, {"name": "R", "values": [4.0, 4.0, 3.0, 3.0, 2.0, 2.0, 2.0, 2.0, 2.0], "center": 3.377683, "ucl": [7.083217, 7.995241, 7.634333, 7.995241, 7.634333, 7.634333, 7.634333, 7.634333, 7.634333], "lcl": [0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0], "beyond_limits": [], "violations": [{"rule": "we1", "label": "1 point beyond 3 sigma", "indices": []}], "flagged": [], "center_line": [2.752327, 3.781401, 3.347336, 3.781401, 3.347336, 3.347336, 3.347336, 3.347336, 3.347336]}], "sigma_within": 1.62571, "grand_mean": 11.941176, "dispersion_mean": 3.5, "constants": null, "constants_by_n": {"3": {"n": 3.0, "d2": 1.693, "d3": 0.888, "c4": 0.8862, "A2": 1.023066, "A3": 1.954469, "B3": 0.0, "B4": 2.568392, "D3": 0.0, "D4": 2.573538}, "4": {"n": 4.0, "d2": 2.059, "d3": 0.879, "c4": 0.9213, "A2": 0.728509, "A3": 1.628134, "B3": 0.0, "B4": 2.266208, "D3": 0.0, "D4": 2.280719}, "5": {"n": 5.0, "d2": 2.326, "d3": 0.864, "c4": 0.94, "A2": 0.576802, "A3": 1.427277, "B3": 0.0, "B4": 2.088855, "D3": 0.0, "D4": 2.114359}}, "out_of_control": 3, "limits_mode": "baseline", "phases": ["I", "I", "I", "I", "II", "II", "II", "II", "II"], "limit_set": {"version": 1, "revision": 1, "chart": "xbar-r", "center": 11.941176, "sigma_hat": 1.62571, "dispersion_mean": 3.5, "estimator": "sigma_hat = sum (n_i-1) R_i/d2(n_i) / sum (n_i-1)", "limits": "X-bar: center +/- 3 sigma_hat/sqrt(n_i); R: d2(n_i) sigma_hat x D3/D4(n_i)", "constants": "calc.spc_constants, published table n=2..25", "baseline": {"start": 0, "stop": 4, "n_subgroups": 4, "subgroup_sizes": [3, 5, 4, 5]}, "source": {}}, "singleton_subgroups": [], "missing_observations": 0}`) as ControlChartResult;

describe("control chart: the table, the on-screen chart and the export carry the same limits", () => {
  const out = describeSpc({ id: "control-chart", data: RESULT } as never, 0.05);
  const tableOf = (name: string) => out.tables.find((t) => t.title === `${name} chart points`)!;

  it("table limit columns equal the figure request's arrays, point for point", () => {
    const spec = spcFigureSpec(RESULT);
    for (const panel of spec.panels) {
      const t = tableOf(panel.name);
      const col = (c: string) => t.rows.map((r) => r[t.columns.indexOf(c)]);
      expect(col("UCL")).toEqual(panel.ucl);
      expect(col("LCL")).toEqual(panel.lcl);
      expect(col("center")).toEqual(panel.center_line ?? panel.ucl.map(() => panel.center));
      expect(col("value")).toEqual(panel.values);
    }
    expect(spec.phases).toEqual(["I", "I", "I", "I", "II", "II", "II", "II", "II"]);
    expect(spec.limits_mode).toBe("baseline");
  });

  it("the table carries n and phase per point and the reading names the phases", () => {
    const t = tableOf("X-bar");
    expect(t.columns).toEqual(expect.arrayContaining(["n", "phase"]));
    expect(t.rows.map((r) => r[t.columns.indexOf("n")])).toEqual([3, 5, 4, 5, 4, 4, 4, 4, 4]);
    expect(out.sentence).toMatch(/Phase II is judged against the baseline limits; run rules restart/);
  });

  it("the on-screen chart draws stepped limits (horizontal runs, no slanted segment) and the phase legend", () => {
    render(<SpcView spc={out.spc!} />);
    expect(screen.getByTestId("spc-phase-legend")).toHaveTextContent("Phase I (limits computed)");
    expect(screen.getByTestId("spc-phase-legend")).toHaveTextContent("Phase II (baseline limits applied)");
    const ucl = document.querySelector('path[data-limit="ucl"]')!.getAttribute("d")!;
    expect(ucl).toMatch(/^M[\d.]+,[\d.]+H[\d.]+V[\d.]+H/); // a step: H then V then H
    expect(ucl).not.toMatch(/L/);
    expect(document.querySelectorAll("[data-phase-boundary]").length).toBe(2); // one per panel;
  });

  it("Export figure posts the result's own arrays", async () => {
    render(<SpcView spc={out.spc!} />);
    screen.getAllByRole("button", { name: "Export figure" })[0].click();
    await vi.waitFor(() => expect(useApp.getState().status).toBe("exported control chart figure"));
    const body = (exportMock.mock.calls[0] as unknown[])[0] as ReturnType<typeof spcFigureSpec>;
    expect(body.panels[0].ucl).toEqual(RESULT.panels[0].ucl);
    expect(body.phases).toEqual(RESULT.phases);
  });
});
