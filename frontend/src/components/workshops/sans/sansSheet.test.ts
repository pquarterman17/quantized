// The worksheet, the report and the number formats of the small-angle window: the structure a figure needs.

import { describe, expect, it } from "vitest";

import type { GuinierResult, PowerLawResult } from "../../../lib/api/sans";
import { sansHeadline } from "./sansHeadline";
import { sansFigureDocument } from "./sansFigure";
import { modelPayload } from "./sansPlots";
import { detachedNote, emptiestCorner, sansSheet } from "./sansOutput";
import { sansReportSheet } from "./sansReport";
import { fmtPm, guinierRows, powerRows, rowsToText } from "./sansTable";
import type { SansRun } from "./useSans";

const Q = [0.002, 0.004, 0.006, 0.008, 0.01, 0.02, 0.03, 0.05, 0.08, 0.2];
const I = Q.map((q) => 100 * Math.exp(-((q * 30) ** 2) / 3));
const DI = I.map((v) => 0.02 * v);

const G = {
  form: "sphere", size_name: "Rg", intercept_name: "I(0)", size: 30, size_err: 0.5, size_err_scaled: 0.5, i0: 100, i0_err: 1, i0_err_scaled: 1,
  slope: -300, slope_err: 5, intercept: Math.log(100), intercept_err: 0.01, q_first: 0.004, q_last: 0.01, qsize_min: 0.12, qsize_max: 0.3, qsize_limit: 1.3,
  over_limit: false, n_points: 4, index_first: 1, index_last: 4, used_indices: [1, 2, 3, 4], chi2_red: 1, r2: 0.99, weighted: true, curvature_t: 0.5,
  upturn: false, auto: false, points_skipped_low_q: 0, x: [1.6e-5, 3.6e-5, 6.4e-5, 1e-4], y: [4.6, 4.6, 4.6, 4.6], y_err: [0.02, 0.02, 0.02, 0.02],
  residuals: [0, 0, 0, 0], warnings: [], notes: [], thickness: null, radius_uniform: 38.7, length_unit: "Å",
} as GuinierResult;

const P = {
  exponent: 3.2, exponent_err: 0.05, exponent_fixed: false, constant: 2e-4, constant_err: 1e-5, background: 0.05, background_err: 0.002, background_fitted: true,
  q_first: 0.02, q_last: 0.2, n_points: 4, decades: 1, chi2_red: 1.1, weighted: true, reading: "", used_indices: [5, 6, 7, 8], curve: [1, 1, 1, 1], warnings: [],
} as PowerLawResult;

const data = { q: Q, i: I, di: DI, slit: null, dq: null };
const gRun: SansRun = { mode: "guinier", res: G, data };
const pRun: SansRun = { mode: "power", res: P, data };

describe("the Guinier worksheet", () => {
  const sheet = sansSheet(gRun, "sample", "1/A", "1/cm");
  const v = sheet.data.values;
  it("carries the error next to the quantity and binds it as the Y error", () => {
    expect(sheet.data.labels.slice(0, 2)).toEqual(["ln I", "ln I error"]);
    expect(sheet.errorRoles).toEqual([{ channel: 1, target: 0, axis: "y", side: "both" }]);
    expect(v[1]![1]).toBeCloseTo(0.02, 12); // dI / I
  });
  it("has the fitted line only inside the range, and a separate extension down to Q² = 0", () => {
    const x = sheet.data.time;
    expect(x[0]).toBe(0);
    const line = v.map((r) => r[2]!);
    const inRange = x.map((_, k) => (k > 0 ? Math.sqrt(x[k]!) : 0)).map((q) => q >= 0.004 && q <= 0.01);
    x.forEach((_, k) => k > 0 && expect(Number.isNaN(line[k]!)).toBe(!inRange[k]));
    const ext = v.map((r) => r[3]!);
    expect(ext[0]).toBeCloseTo(G.intercept, 12);
    expect(ext.filter((e) => !Number.isNaN(e)).length).toBe(3); // Q² = 0, the point below the range and the first fitted point
  });
  it("keeps the points outside the range up to 2.2 times the last fitted Q, and no further", () => {
    const qs = sheet.data.time.slice(1).map(Math.sqrt);
    expect(Math.max(...qs)).toBeLessThanOrEqual(2.2 * 0.01 + 1e-12);
    expect(qs).toContain(0.002);
  });
  it("names the X and keeps units", () => {
    expect(sheet.data.metadata.x_column_name).toBe("Q²");
    expect(sheet.data.metadata.x_column_unit).toBe("Å⁻²");
    expect(sheet.look.styles[0]).toMatchObject({ marker: true, width: 0 });
    expect(sheet.look.xLim?.[0]).toBe(0);
  });
  it("drops the error column when the data have none", () => {
    const s = sansSheet({ ...gRun, data: { ...data, di: null } }, "x", "1/A", "");
    expect(s.errorRoles).toEqual([]);
    expect(s.data.labels).toEqual(["ln I", "ln I Guinier line", "ln I extrapolated to Q = 0"]);
  });
});

describe("the power-law worksheet", () => {
  const sheet = sansSheet(pRun, "sample", "1/A", "1/cm");
  it("binds I's error, draws the fit inside its range only, and goes log-log", () => {
    expect(sheet.errorRoles[0]).toMatchObject({ channel: 1, target: 0, axis: "y" });
    const line = sheet.data.values.map((r) => r[2]!);
    expect(line.filter((v) => !Number.isNaN(v)).length).toBe(4);
    expect(sheet.look).toMatchObject({ xScale: "log", yScale: "log" });
    expect(sheet.data.units[0]).toBe("1/cm");
  });
  it("states no unit when the file gave none", () => {
    expect(sansSheet(pRun, "s", "1/A", "").data.units).toEqual(["", "", ""]);
  });
});

describe("a smeared power-law worksheet", () => {
  // The slit-smeared curve the route returned, far from P·Q^-n + B of the same parameters.
  const res = { ...P, curve: [9, 8, 7, 6], smearing: "slit" as const };
  const sheet = sansSheet({ mode: "power", res, data: { ...data, slit: 0.117 } }, "usans", "1/A", "1/cm");
  it("draws the route's curve, not the unsmeared law rebuilt from the parameters", () => {
    expect(sheet.data.values.map((r) => r[2]!).filter((v) => Number.isFinite(v))).toEqual([9, 8, 7, 6]);
    expect(sheet.data.labels[2]).toBe("P·Q^-n + B, smeared");
    expect(sheet.look.seriesLabels[2]).toBe("smeared power-law fit");
  });
});

describe("a derived sheet", () => {
  it("binds the error column, not drawn as a curve of its own", () => {
    const run: SansRun = { mode: "derived", data, res: { kind: "kratky", name: "Kratky", x: [1, 2], y: [3, 4], y_err: [0.1, 0.2], x_label: "Q (Å⁻¹)", y_label: "Q²·I (1/cm·Å⁻²)", used_indices: [0, 1], slit_smeared: false } };
    const s = sansSheet(run, "s", "1/A", "1/cm");
    expect(s.errorRoles).toEqual([{ channel: 1, target: 0, axis: "y", side: "both" }]);
    expect(s.look.yKeys).toEqual([0]);
    expect(s.data.metadata).toMatchObject({ x_column_name: "Q", x_column_unit: "Å⁻¹" });
    expect(s.data.units[0]).toBe("1/cm·Å⁻²");
  });
});

describe("the dimensionless Kratky sheet", () => {
  it("has no unit: the parenthesis of I/I(0) is part of the name", () => {
    const run: SansRun = { mode: "derived", data, res: { kind: "kratky_dimensionless", name: "dimensionless Kratky", x: [1, 2], y: [3, 4], y_err: null, x_label: "Q·Rg", y_label: "(Q·Rg)²·I/I(0)", used_indices: [0, 1], slit_smeared: false } };
    const s = sansSheet(run, "s", "1/A", "1/cm");
    expect(s.data.units).toEqual([""]);
    expect(s.data.labels).toEqual(["(Q·Rg)²·I/I(0)"]);
    expect(s.data.metadata).toMatchObject({ x_column_name: "Q·Rg", x_column_unit: "" });
  });
});

describe("number formats and units", () => {
  it("shows a value to the precision its error supports", () => {
    expect(fmtPm(38.67411, 1.34484)).toBe("38.7 ± 1.3");
    expect(fmtPm(5.185462, 0.0401129)).toBe("5.185 ± 0.040");
    expect(fmtPm(38670, 1234)).toBe("38700 ± 1200");
    expect(fmtPm(2.39e-6, 2.1e-7)).toBe("(2.39 ± 0.21)e-6");
    expect(sansHeadline(gRun, "1/A", "Å")).toBe("Rg = 30.00 ± 0.50 Å, I(0) = 100.0 ± 1.0");
  });
  it("leaves the intensity unit blank when the file gave none, in the table and in the CSV", () => {
    expect(guinierRows(G, "1/A", "")[1]!.unit).toBe("");
    expect(powerRows(P, "1/A", "").map((r) => r.unit).filter((u) => u.includes("cm"))).toEqual([]);
    expect(powerRows(P, "1/A", "1/cm")[2]!.unit).toBe("1/cm");
    expect(rowsToText(powerRows(P, "1/A", ""), ",")).not.toContain("1/cm");
  });
});

describe("the report sheet", () => {
  it("holds the headline, the table with errors and units, the settings, the notes and the figure", () => {
    const rows = guinierRows(G, "1/A", "1/cm");
    const fig = { type: "figure" as const, name: "f", spec: {} };
    const r = sansReportSheet({ title: "T", headline: "Rg = 30", rows, settings: ["a"], notes: ["n"], figure: fig, refs: [] });
    expect(r.sections.map((s) => s.title)).toEqual(["Result", "Settings", "Notes", "Figure"]);
    const params = r.sections[0]!.blocks[1]!;
    expect(params).toMatchObject({ type: "params" });
    if (params.type === "params") expect(params.params[0]).toEqual({ name: "Rg (sphere)", value: 30, error: 0.5, unit: "Å" });
    expect(r.sections[3]!.blocks[0]).toBe(fig);
  });
});

describe("the log figures (power law and model fit)", () => {
  // A beam-centre row at Q = 1.6e-6 far below the rest, as the USANS file has.
  const q = [1.6e-6, 4.5e-5, 1e-4, 2e-4, 4e-4, 8e-4, 1.2e-3];
  const i = [5e4, 800, 700, 500, 400, 300, 250];
  const data = { q, i, di: i.map((v) => v * 0.05), slit: 0.117, dq: null };
  const fit = {
    model: "SANS sphere", param_names: ["scale", "radius (Å)"], params: [1, 100], errors: [0.1, 5], fixed: [false, false], chi2_red: 1, r2: 0.9, weighted: true,
    n_points: 4, used_indices: [2, 3, 4, 5], curve: [690, 510, 390, 310], curve_unsmeared: [690, 510, 390, 310], residuals: [10, -10, 10, -10],
    smearing: "slit" as const, warnings: [],
  };

  it("carries the fit curve's points in the sheet and in the opened figure", () => {
    const sheet = sansSheet({ mode: "model", res: fit, data }, "usans", "1/A", "1/cm");
    const line = sheet.data.values.map((r) => r[2]!).filter((v) => Number.isFinite(v));
    expect(line).toEqual(fit.curve);
    const doc = sansFigureDocument("f1", "fig", "ds1", sheet.look, sheet.errorRoles);
    expect(doc.bindings.yKeys).toEqual([0, 2]);
    expect(doc.plot.view.seriesLabels?.[2]).toBe("smeared fit");
    expect(doc.plot.view.xScale).toBe("log");
  });

  it("fits the axes to the data, leaves the detached row off and says so, and keeps the row in the sheet", () => {
    const sheet = sansSheet({ mode: "model", res: fit, data }, "usans", "1/A", "1/cm");
    expect(sheet.data.time).toHaveLength(7);
    expect(sheet.look.xLim![0]).toBeGreaterThan(3e-5);
    expect(sheet.look.xLim![1]).toBeLessThan(2e-3);
    expect(sheet.look.yLim![1]).toBeLessThan(2000);
    expect(sheet.detached).toEqual([1.6e-6]);
    expect(detachedNote(q, i)[0]).toMatch(/1 point below Q = 4.5e-5 .*left off the figure's Q axis/);
    expect(detachedNote(q.slice(1), i.slice(1))).toEqual([]);
    const doc = sansFigureDocument("f1", "fig", "ds1", sheet.look, sheet.errorRoles);
    expect(doc.plot.view.xLim).toEqual(sheet.look.xLim);
    expect(doc.plot.view.yLim).toEqual(sheet.look.yLim);
  });

  it("draws no curve for a fit that does not describe the data (it would be a wrong value made visible)", () => {
    const off = { ...fit, curve: [1e-3, 2e-3, 1e-3, 2e-3], describes_data: false };
    const sheet = sansSheet({ mode: "model", res: off, data }, "usans", "1/A", "1/cm");
    expect(sheet.data.values.map((r) => r[2]!).every((v) => Number.isNaN(v))).toBe(true);
    const payload = modelPayload(off, q, i, "1/A");
    expect((payload.data[3] as (number | null)[]).every((v) => v === null)).toBe(true);
    const ok = modelPayload(fit, q, i, "1/A");
    expect((ok.data[3] as (number | null)[]).filter((v) => v !== null)).toEqual(fit.curve);
  });

  it("puts the legend in the corner the data leave empty", () => {
    const a = [0.01, 0.02, 0.04, 0.08, 0.16, 0.32];
    expect(emptiestCorner(a, [100, 80, 50, 20, 5, 1], [0, 1, 2, 3, 4, 5])).toBe("sw"); // a falling curve: low Q is high, high Q is low
    expect(["se", "nw"]).toContain(emptiestCorner(a, [1, 5, 20, 50, 80, 100], [0, 1, 2, 3, 4, 5])); // a rising one: both off-diagonal corners are empty
  });

  it("puts the unit in the axis titles", () => {
    const sheet = sansSheet({ mode: "model", res: fit, data }, "usans", "1/A", "1/cm");
    expect(sheet.look.yLabel).toBe("I (1/cm)");
    expect(sheet.look.xLabel).toBe("Q (Å⁻¹)");
  });
});

describe("a fit that does not describe the data", () => {
  it("is left out of the figure altogether, so no legend entry names a curve that is not there", () => {
    const base = {
      model: "SANS sphere", param_names: ["scale"], params: [1], errors: [0.1], fixed: [false], chi2_red: 1, r2: 0.9, weighted: true,
      n_points: 2, used_indices: [0, 1], curve: [1e-3, 1e-3], curve_unsmeared: [1e-3, 1e-3], residuals: [1, 1], smearing: "none" as const, warnings: [],
    };
    const data = { q: [0.01, 0.02], i: [5, 4], di: null, slit: null, dq: null };
    const bad = sansSheet({ mode: "model", res: { ...base, describes_data: false }, data }, "s", "1/A", "");
    expect(bad.look.yKeys).toEqual([0]);
    const good = sansSheet({ mode: "model", res: { ...base, describes_data: true }, data }, "s", "1/A", "");
    expect(good.look.yKeys).toEqual([0, 1]);
  });
});
