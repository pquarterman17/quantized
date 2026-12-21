// The exported figure of a mixture carries BOTH stacks' SLD profiles and both key labels.

import { describe, expect, it } from "vitest";

import { curveDatasets, liveCurves, sldGroups } from "./reflFitCurves";
import { reflFitFigurePage } from "./reflFitFigure";
import { fitResponse } from "./reflFit.testkit";

const Z = [-50, 0, 100, 150];
const MIX = fitResponse({
  sld_profiles: [
    { spin: null, stack: "stack 1 · 92.2 %", z: Z, sld: [0, 1e-6, 4e-6, 2e-6] },
    { spin: null, stack: "stack 2 · 7.8 %", z: Z, sld: [0, 2e-6, 2e-6, 2e-6] }, // bare substrate: a step at z = 0
  ],
});

describe("a mixture's SLD profiles", () => {
  it("share one dataset with a column and a key label per stack", () => {
    const groups = sldGroups(liveCurves(MIX).sld);
    expect(groups).toHaveLength(1);
    expect(groups[0].cols.map((c) => c.label)).toEqual(["stack 1 · 92.2 %", "stack 2 · 7.8 %"]);
    const sld = curveDatasets(liveCurves(MIX), null, [], { weighting: "dr", radiation: "neutron" }).filter((d) => d.part === "sld");
    expect(sld).toHaveLength(1);
    expect(sld[0].data.labels).toEqual(["stack 1 · 92.2 %", "stack 2 · 7.8 %"]);
    expect(sld[0].data.values.map((r) => r[1])).toEqual([0, 2e-6, 2e-6, 2e-6]); // stack 2's step is in the data
  });

  it("are one figure with two curves and a legend naming both", () => {
    let n = 0;
    const { figures } = reflFitFigurePage(
      { ids: ["model-ds", "sld-ds"], curves: liveCurves(MIX), weighting: "dr", base: "nbau" },
      { figure: () => `f${++n}`, page: "p", now: "2026-12-20T00:00:00Z" },
    );
    const sld = figures.filter((f) => f.name.includes("SLD"));
    expect(sld).toHaveLength(1);
    expect(sld[0].bindings.yKeys).toEqual([0, 1]);
    expect(sld[0].plot.view.showLegend).toBe(true);
    expect(sld[0].plot.view.seriesLabels).toEqual({ 0: "stack 1 · 92.2 %", 1: "stack 2 · 7.8 %" });
  });

  it("an unmixed fit keeps one plain SLD column per profile", () => {
    const groups = sldGroups(liveCurves(fitResponse()).sld);
    expect(groups.map((g) => g.cols.map((c) => c.label))).toEqual([["SLD"]]);
  });
});
