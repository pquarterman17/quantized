// The worksheet and figure page of several data sets: the numbers are checked against a hand
// calculation (offsets 10^-k, the residual strip step), not against the code under test.

import { describe, expect, it } from "vitest";

import { sldGroups } from "../reflectivity/reflFitCurves";
import { reflFitFigurePage } from "../reflectivity/reflFitFigure";
import { offsetExport } from "./reflWsExport";

const curves = {
  channels: [
    { label: "a", spin: "+" as const, set: "S1", q: [0.01, 0.02, 0.03], r: [1, 0.5, 0.2], dr: [0.1, 0.05, 0.02], model: [0.9, 0.55, 0.21], residual: [-1, 0.5, -0.5] },
    { label: "b", spin: "-" as const, set: "S2", q: [0.02, 0.03, 0.04], r: [0.8, 0.3, 0.1], dr: [0.08, 0.03, 0.01], model: [0.7, 0.31, 0.12], residual: [1, -1.5, 1] },
  ],
  sld: [
    { spin: "+" as const, set: "S1", z: [0, 1], sld: [0, 1e-5] },
    { spin: "-" as const, set: "S1", z: [0, 1], sld: [0, 2e-5] },
  ],
};

describe("offsetExport", () => {
  const off = offsetExport(curves, "dr")!;
  const row = (q: number) => off.data.time.indexOf(q);

  it("puts every set on the union of the Q points, set k scaled by 10^-k", () => {
    expect(off.data.time).toEqual([0.01, 0.02, 0.03, 0.04]);
    const [a, b] = off.sets;
    expect(off.data.values[row(0.01)][a.dataKey]).toBe(1);
    expect(off.data.values[row(0.04)][a.dataKey]).toBeNaN(); // set a has no point there
    expect(off.data.values[row(0.02)][b.dataKey]).toBeCloseTo(0.08, 12); // 0.8 x 10^-1
    expect(off.data.values[row(0.03)][b.fitKey]).toBeCloseTo(0.031, 12); // 0.31 x 10^-1
    expect(off.data.values[row(0.04)][b.errKey as number]).toBeCloseTo(0.001, 12); // 0.01 x 10^-1
  });

  it("shifts set k's residuals down by k steps (largest |residual| 1.5 -> half range 2, step 4)", () => {
    expect(off.step).toBe(4);
    expect(off.zeros).toEqual([0, -4]);
    const b = off.sets[1];
    expect(off.data.values[row(0.02)][b.residualKey as number]).toBe(1 - 4);
    expect(off.data.values[row(0.03)][b.residualKey as number]).toBe(-1.5 - 4);
  });

  it("never offsets the cross sections of ONE data set from each other, and gives them one colour and different marks", () => {
    const one = offsetExport({ ...curves, channels: curves.channels.map((c) => ({ ...c, set: "S1" })) }, "dr")!;
    expect(one.sets.map((x) => x.exponent)).toEqual([0, 0]);
    expect(one.data.values[one.data.time.indexOf(0.02)][one.sets[1].dataKey]).toBeCloseTo(0.8, 12); // 0.8 x 10^0
    expect(one.sets[0].index).toBe(one.sets[1].index);
    expect(one.sets.map((x) => x.spin)).toEqual(["+", "-"]);
    expect(one.zeros).toEqual([0]);
  });

  it("is null for one data set", () => {
    expect(offsetExport({ channels: [curves.channels[0]], sld: [] }, "dr")).toBeNull();
  });
});

describe("the figure page of several data sets", () => {
  let n = 0;
  const mint = { figure: () => `fig-${++n}`, page: "page-1", now: "2026-12-21T00:00:00.000Z" };

  it("is one R(Q) panel, one residual strip and the SLD profiles, bound to the offset worksheet", () => {
    n = 0;
    const ids = ["m1", "m2", "s1", "s2", "offset"];
    expect(sldGroups(curves.sld)).toHaveLength(2);
    const { figures, page } = reflFitFigurePage({ ids, curves, weighting: "dr", base: "pnr" }, mint);
    expect(figures.map((f) => [f.name, f.bindings.datasetId])).toEqual([
      ["pnr R(Q)", "offset"],
      ["pnr residuals", "offset"],
      ["pnr SLD (+)", "s1"],
      ["pnr SLD (-)", "s2"],
    ]);
    const off = offsetExport(curves, "dr")!;
    const [r, res] = figures.map((f) => f.plot.view);
    expect(r.yScale).toBe("log");
    expect(figures[0].bindings.yKeys).toEqual(off.sets.flatMap((s) => [s.dataKey, s.fitKey]));
    expect(figures[0].bindings.errors?.map((e) => [e.channel, e.target])).toEqual(off.sets.map((s) => [s.errKey, s.dataKey]));
    expect(res.refLines).toEqual([{ id: "zero-0", axis: "y", value: 0 }, { id: "zero-1", axis: "y", value: -4 }]);
    expect(res.xLim).toEqual(r.xLim);
    expect([page.rows, page.cols]).toEqual([3, 2]);
    expect(page.panels.map((p) => p.figureId)).toEqual(["fig-1", null, "fig-2", null, "fig-3", "fig-4"]);
  });

  it("a fit with several samples names each sample's SLD profile apart", () => {
    const two = { ...curves, sld: curves.sld.map((p, i) => ({ ...p, set: i === 0 ? "S1" : "S2", spin: "+" as const })) };
    expect(sldGroups(two.sld).map((g) => g.tag)).toEqual([" (+, S1)", " (+, S2)"]);
  });
});
