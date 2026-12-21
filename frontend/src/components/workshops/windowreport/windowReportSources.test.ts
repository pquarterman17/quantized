// "Add to report" for the XRD and magnetometry windows: each window's source holds the numbers, errors, units,
// settings, warnings, worksheet and figure the window shows. The sheets (without the rendered figure) are pinned
// against tests/fixtures/window_reports/*.json, which tests/test_window_report_docx.py exports to Word and reads
// back. Rewrite them on purpose with UPDATE_WINDOW_REPORTS=1.

import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import type { FftThicknessResult, PawleyResult, WilliamsonHallResult } from "../../../lib/reductionTypes";
import type { TransitionResponse } from "../../../lib/api/magneticTransition";
import type { Dataset } from "../../../lib/types";
import { windowReportSheet, type WindowReportInput } from "../../../lib/windowReport";
import type { WindowReportSource } from "../../../store/windowReportSend";
import { fftThicknessReportSource, fftThicknessRows } from "../reductions/fftThicknessReport";
import { pawleyReportSource, pawleyRows } from "../reductions/pawleyReport";
import { williamsonHallReportSource } from "../reductions/williamsonHallReport";
import { scherrerReportSource } from "../calculators/thinfilm/scherrerReport";
import { hysteresisReportSource, hysteresisRows } from "../hysteresis/hysteresisReport";
import { curieWeissReportSource } from "../magtools/curieWeissReport";
import { transitionReportSource } from "../magtools/transitionReport";

const DIR = resolve(__dirname, "../../../../../tests/fixtures/window_reports");
const NOW = new Date("2026-12-20T10:00:00Z");

function pin(kind: string, src: WindowReportSource): void {
  const { draft: _d, datasetId: _i, figureCaption: _c, ...input } = src;
  const sheet = windowReportSheet({ ...(input as Omit<WindowReportInput, "figure">), figure: null }, NOW);
  const path = resolve(DIR, `${kind}.json`);
  if (process.env.UPDATE_WINDOW_REPORTS || !existsSync(path)) {
    mkdirSync(DIR, { recursive: true });
    writeFileSync(path, `${JSON.stringify(sheet, null, 2)}\n`);
  }
  expect(sheet).toEqual(JSON.parse(readFileSync(path, "utf8")));
}

const params = (src: WindowReportSource) => windowReportSheet({ ...src, figure: null }, NOW).sections[0]!.blocks.filter((b) => b.type === "params").flatMap((b) => (b.type === "params" ? b.params : []));
const sheetText = (src: WindowReportSource): string => JSON.stringify(windowReportSheet({ ...src, figure: null }, NOW));

const SOURCE = { id: "ds1", name: "film.xy", data: { time: [1, 2], values: [[1], [2]], labels: ["I"], units: [""], metadata: {} } } as unknown as Dataset;

describe("Scherrer", () => {
  const run = { fwhm: 0.5, wavelength: 1.5406, twoTheta: 33, D: 165.71, D_nm: 16.571, K: 0.9 };
  const src = scherrerReportSource(run);
  it("carries D in both units and every input, no figure, no error", () => {
    expect(params(src)).toEqual([{ name: "D", value: 165.71, unit: "Å" }, { name: "D", value: 16.571, unit: "nm" }]);
    expect(sheetText(src)).toContain("Wavelength λ (Å): 1.5406");
    expect(src.draft).toBeNull();
  });
  it("pins the sheet", () => pin("scherrer", src));
});

describe("Williamson-Hall", () => {
  const recipe = {
    rows: [{ twoTheta: 28.4, fwhm: 0.12 }, { twoTheta: 47.3, fwhm: 0.15 }, { twoTheta: 56.1, fwhm: 0.17 }],
    wavelengthA: 1.5406, kFactor: 0.9, instrumentalBroadeningDeg: 0.05, sourceKind: "manual" as const,
  };
  const result: WilliamsonHallResult = {
    grain_size_nm: 52.3, microstrain: 0.0012, r2: 0.97, plot_x: [1, 2, 3], plot_y: [0.001, 0.0015, 0.002], fit_line: [0.0005, 0.0005],
  };
  const src = williamsonHallReportSource(SOURCE, recipe, result, null);
  it("has the window's rows and the instrument note", () => {
    expect(params(src)).toEqual([
      { name: "Grain size", value: 52.3, unit: "nm" }, { name: "Microstrain", value: 0.0012 }, { name: "R²", value: 0.97 },
    ]);
    expect(src.notes?.[0]).toContain("quadrature");
    expect(src.draft?.data.labels).toEqual(["Observed β cos(θ)", "Linear fit"]);
  });
  it("says so when the size is undefined, and when no instrument width was removed", () => {
    const u = williamsonHallReportSource(SOURCE, { ...recipe, instrumentalBroadeningDeg: 0 }, { ...result, grain_size_nm: null }, null);
    expect(sheetText(u)).toContain("Grain size: undefined (intercept ≤ 0)");
    expect(u.notes?.[0]).toContain("lower limit");
    expect(u.warnings.join(" ")).toContain("undefined");
  });
  it("pins the sheet", () => pin("williamson_hall", src));
});

describe("Pawley", () => {
  const n = 5;
  const r = {
    cell: [3.905, 3.905, 3.905, 90, 90, 90], cell_initial: [3.9, 3.9, 3.9, 90, 90, 90], scale: 1, peaks: [], tie: "abc", hkl_max: 4, n_peaks: 7,
    background: Array(n).fill(1), model: [1, 2, 9, 2, 1], residual: [0, 0, 1, 0, 0], rwp: 0.0832, rwp_initial: 0.31, rwp_background: 0.9, converged: true, iterations: 12,
  } as PawleyResult;
  const input = {
    x: [20, 21, 22, 23, 24], y: [1, 2, 8, 2, 1], range: { min: 20, max: 24 }, sourceId: "ds1", sourceName: "film.xy", col: 0, tie: "abc" as const,
    label: "Intensity", unit: "counts", xLabel: "2Theta", symmetry: "P" as const, wavelength: 1.5406, profileFwhm: 0.1, refineCell: true, startCellFrom: null, measured: {}, pick: {},
  };
  const src = pawleyReportSource(input, r, "ds1");
  it("states the cell in Å, Rwp in percent and the settings", () => {
    const p = params(src);
    expect(p.find((x) => x.name === "a")).toEqual({ name: "a", value: 3.905, unit: "Å" });
    expect(p.find((x) => x.name === "Rwp")?.value).toBeCloseTo(8.32, 10);
    expect(pawleyRows(r, input.range).map((x) => x.name)).toContain("Reflections");
    expect(sheetText(src)).toContain("Wavelength (Å): 1.5406");
    expect(src.draft?.data.labels).toEqual(["Intensity", "Pawley model", "Background", "Residual"]);
  });
  it("pins the sheet", () => pin("pawley", src));
});

describe("Film thickness (FFT)", () => {
  const result = {
    thickness_nm: 41.2, uncertainty_nm: 0.8, wavelength_a: 1.5406, two_theta_range: [20, 40], uncertainty_note: "", min_resolvable_nm: 5, max_resolvable_nm: 200,
    flanks: [{ side: "low", ok: true, thickness_nm: 41.0, error_nm: 1.1, periods: 6.2, f_stat: 9, why: "" }, { side: "high", ok: false, thickness_nm: null, error_nm: null, periods: 0, f_stat: 0, why: "too few fringes" }],
    fft_magnitude: [0, 1, 3, 1], thickness_axis: [0, 20, 40, 60], n_points: 1200,
  } as unknown as FftThicknessResult;
  const settings = { wavelength: 1.5406, twoThetaMin: 20, twoThetaMax: null, windowFn: "hann", maxThicknessNm: 200, xAxis: null };
  const src = fftThicknessReportSource({ result, sourceId: "ds1", sourceName: "film.xy", channel: "Intensity", xAxis: "two_theta_deg", settings });
  it("carries the thickness with its error and every flank", () => {
    expect(params(src)[0]).toEqual({ name: "Thickness", value: 41.2, error: 0.8, unit: "nm" });
    expect(fftThicknessRows(result).map((x) => x.name)).toEqual(["Thickness", "Resolvable range", "Fringes below the peaks", "Fringes above the peaks", "Points used"]);
    expect(sheetText(src)).toContain("Fringes above the peaks: not used: too few fringes");
    expect(src.draft?.data.time.slice(0, 4)).toEqual([0, 20, 40, 60]);
    // the window's result mark: the peak at the thickness, with a legend entry and a bar for the error
    const d = src.draft!;
    expect(d.data.labels.slice(1)).toEqual(["Thickness = 41.2 ± 0.8 nm", "Thickness = 41.2 ± 0.8 nm, error"]);
    expect(d.data.time[4]).toBe(41.2);
    expect(d.data.values[4]).toEqual([Number.NaN, 3, Number.NaN]);
    expect(d.view.showLegend).toBe(true);
  });
  it("pins the sheet", () => pin("fft_thickness", src));
});

describe("Hysteresis", () => {
  const result = { Mr: [0.8], Ms: [1.1], HcMean: 120.5, HcUncertainty: 3.2, HShift: -4, MrMean: 0.8, MShift: 0, MsMean: 1.1, squareness: 0.73, loopArea: 250, SFD: { peakH: 118, fwhm: 40 }, Hc: [-120, 121], warnings: [] };
  const src = hysteresisReportSource({
    sourceId: "ds1", sourceName: "loop.dat", result, warnings: ["Hc is only known to about 3 Oe."], gapWarning: null, rangeText: "Range: the whole worksheet.",
    loop: { h: [-1, 0, 1], m: [-1, 0, 1], fieldName: "Field", momentName: "Moment", hUnit: "Oe", mUnit: "emu" },
  });
  it("has the table the window shows, with the units", () => {
    const names = hysteresisRows(result, "Oe", "emu").map((x) => [x.name, x.unit]);
    expect(names).toContainEqual(["Loop area", "Oe·emu"]);
    expect(params(src).find((x) => x.name === "Hc")).toEqual({ name: "Hc", value: 120.5, unit: "Oe" });
    expect(src.warnings).toEqual(["Hc is only known to about 3 Oe."]);
    expect(src.draft?.view.xAxisLabel).toBe("Field (Oe)");
    // Hc where M = 0, Mr where H = 0, Ms at the field ends, one legend entry each
    const d = src.draft!;
    expect(d.data.labels).toEqual(["Moment", "Hc: -120, 121 Oe", "Mr: 0.8 emu", "Ms: 1.1 emu"]);
    const hc = d.data.labels.indexOf("Hc: -120, 121 Oe");
    const rows = d.data.time.map((x, k) => [x, d.data.values[k]![hc]!]).filter(([, y]) => Number.isFinite(y));
    expect(rows).toEqual([[-120, 0], [121, 0]]);
  });
  it("pins the sheet", () => pin("hysteresis", src));
});

describe("Curie-Weiss", () => {
  const run = { sourceId: "ds1", sourceName: "mvst.dat", response: "Chi", responseUnit: "cm3/mol", basis: "molar_susceptibility", fieldColumn: null, sampleMassG: null, molarMass: null, fitRange: [200, 300] as const, includeChi0: false, outputId: "out1" };
  const nums = { theta: -12.3, thetaErr: 0.9, curie: 0.375, curieErr: 0.004, chi0: null, moment: 1.73, r2: 0.9991, nFit: 40 };
  const src = curieWeissReportSource(run, nums, "The fitted Curie constant is non-positive.", "Response errors are shown but the linear fit is unweighted.", undefined);
  it("carries θ and C with their errors and units", () => {
    expect(params(src).slice(0, 2)).toEqual([
      { name: "θCW", value: -12.3, error: 0.9, unit: "K" }, { name: "C", value: 0.375, error: 0.004, unit: "cm³·K/mol" },
    ]);
    expect(src.warnings).toHaveLength(1);
    expect(sheetText(src)).toContain("Fit T range (K): 200 to 300");
  });
  it("pins the sheet", () => pin("curie_weiss", src));
});

describe("Transition", () => {
  const row = { method: "steepest", label: "Steepest slope", ok: true, t: 119.7, err: 2.3, reason: "", notes: ["Only 3 points rise."], chosen_automatically: true };
  const res = {
    branches: [{ label: "warming", t_min: 5, t_max: 300, spacing_k: 1, n_points: 295, n_rows: 300, window_k: 4, window_auto: true, noise_relative: 0.004, suggestion_reason: "the curve falls steeply", results: [row], curve: { t: [], m: [], dmdt: [] } }],
    hysteresis: [], notes: [],
  } as unknown as TransitionResponse;
  const src = transitionReportSource({ sourceId: "ds1", sourceName: "mvst.dat", response: "M", unit: "emu", series: { t: [100, 119, 140], v: [1, 0.5, 0.1] }, res, methodText: "Method: suggested for this curve.", windowText: "Smoothing window chosen from the noise and the point spacing." });
  it("carries Tc with its error and marks it on the figure with an x error bar", () => {
    expect(params(src)[0]).toEqual({ name: "Warming: Tc (Steepest slope)", value: 119.7, error: 2.3, unit: "K" });
    // the mark carries the window's own label, and the ± is a bar (a line series) from 117.4 to 122 K
    const d = src.draft!;
    expect(d.data.labels).toEqual(["M", "Tc = 119.7 ± 2.3 K (steepest slope)", "Tc = 119.7 ± 2.3 K (steepest slope), error"]);
    expect(d.data.time.slice(0, 3)).toEqual([100, 119, 140]);
    expect(d.data.time.slice(3)).toEqual([119.7, 117.4, 122, 122]);
    expect(d.data.values[3]).toEqual([Number.NaN, 0.5, Number.NaN]);
    expect(d.data.values[4]).toEqual([Number.NaN, Number.NaN, 0.5]);
    expect(d.view.seriesStyles[2]?.width).toBeGreaterThan(2);
  });
  it("pins the sheet", () => pin("transition", src));
});
