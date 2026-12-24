import { describe, expect, it } from "vitest";

import type { PeakTable, PeakTableEntry } from "../../../lib/peakTable";
import type { StructurePreset } from "../../../store/crystalStructures";
import {
  axisIsUnnamed, buildRequest, DEFAULT_SETTINGS, fittedProblem, fittedRows, foundRows, parseElements, settingsProblem, structureNote, structureOf, typedRows,
  type PhaseIdSettings,
} from "./phaseIdInputModel";

const peak = (center: number, over: Partial<PeakTableEntry> = {}): PeakTableEntry => ({
  id: `p${center}`, center, centerErr: 0.004, fwhm: 0.1, fwhmErr: null, height: 10, heightErr: null, area: 2, bg: 0, eta: null,
  model: "Gaussian", status: "", excluded: false, ...over,
});
const table = (peaks: PeakTableEntry[], xLabel = "2Theta", xUnit = "deg") => ({ version: 1, peaks, provenance: { xLabel, xUnit } }) as unknown as PeakTable;
const settings: PhaseIdSettings = { ...DEFAULT_SETTINGS, wavelength: "1.5406" };
const cif = (over: Partial<StructurePreset> = {}): StructurePreset => ({
  id: "c1", name: "sto", source_name: "sto.cif", formula: "Sr Ti O3", space_group: "Pm-3m",
  cell: { a: 3.905, b: 3.905, c: 3.905, alpha: 90, beta: 90, gamma: 90 }, atom_sites: [], ...over,
});

describe("peak rows", () => {
  it("reads the included fitted peaks with their position errors, and areas as intensities", () => {
    expect(fittedRows(table([peak(30), peak(40, { excluded: true }), peak(50, { centerErr: null })]))).toEqual([
      { twoTheta: 30, sigma: 0.004, intensity: 2 }, { twoTheta: 50, sigma: null, intensity: 2 },
    ]);
  });

  it("falls back to heights for the whole list when one area is unusable, never a mix", () => {
    expect(fittedRows(table([peak(30), peak(40, { area: Number.NaN })])).map((r) => r.intensity)).toEqual([10, 10]);
  });

  it("refuses a table that no longer matches the data, is on another axis or is all excluded", () => {
    expect(fittedProblem(null, true)).toMatch(/No fitted peaks/);
    expect(fittedProblem(table([peak(30)]), false)).toMatch(/fit them again/);
    expect(fittedProblem(table([peak(2)], "q", "1/A"), true)).toMatch(/not 2θ/);
    expect(fittedProblem(table([peak(30, { excluded: true })]), true)).toMatch(/excluded/);
    expect(fittedProblem(table([peak(30)]), true)).toBeNull();
  });

  it("lets the user name an axis the file left unnamed, never one it declared", () => {
    const range = { min: 10, max: 90 };
    expect(axisIsUnnamed({ xLabel: "Col1", xUnit: "" }, range)).toBe(true);
    expect(axisIsUnnamed({ xLabel: "Temperature", xUnit: "" }, range)).toBe(false);
    expect(axisIsUnnamed({ xLabel: "Col1", xUnit: "K" }, range)).toBe(false);
    expect(axisIsUnnamed({ xLabel: "Col1", xUnit: "" }, { min: 10, max: 400 })).toBe(false);
    expect(fittedProblem(table([peak(30)], "Col1", ""), true)).toMatch(/not 2θ/);
    expect(fittedProblem(table([peak(30)], "Col1", ""), true, true)).toBeNull();
  });

  it("keeps found peaks that stand up, in order, and parses typed ones", () => {
    const p = (center: number, height: number) => ({ center, height, fwhm: 0.1, bg: 0, area: null }) as never;
    expect(foundRows([p(50, 3), p(30, 9), p(40, -2)]).map((r) => r.twoTheta)).toEqual([30, 50]);
    expect(typedRows("28.4, 47.3").rows).toHaveLength(2);
    expect(typedRows("28.4, x").problem).toMatch(/"x"/);
  });
});

describe("settings", () => {
  it("names the first setting that cannot be sent", () => {
    expect(settingsProblem(settings)).toBeNull();
    expect(settingsProblem({ ...settings, wavelength: "" })).toMatch(/Wavelength/);
    expect(settingsProblem({ ...settings, tolerance: "" })).toMatch(/Tolerance/);
    expect(settingsProblem({ ...settings, shift: "zero", maxShift: "0" })).toMatch(/shift/);
    expect(settingsProblem({ ...settings, shift: "none", maxShift: "0" })).toBeNull();
    expect(settingsProblem({ ...settings, elements: "Sr, Ti3" })).toMatch(/Ti3/);
  });

  it("reads elements in any spelling, once each", () => {
    expect(parseElements("sr, TI o O").elements).toEqual(["Sr", "Ti", "O"]);
  });
});

describe("buildRequest", () => {
  const parts = {
    rows: [{ twoTheta: 30, sigma: 0.01, intensity: 5 }, { twoTheta: 40, sigma: null, intensity: 9 }],
    off: new Set([1]), settings, range: { min: -2, max: 190 }, ka2: 1.5444, patterns: [], structures: [],
  };

  it("sends errors, intensities, the excluded peak and a range clipped to 0-180°", () => {
    expect(buildRequest(parts)).toMatchObject({
      peaks: [30, 40], sigmas: [0.01, null], intensities: [5, 9], exclude_peaks: [1], two_theta_min: 0, two_theta_max: 180,
      ka2_wavelength: 1.5444, min_matched: 2, texture: "powder", shift: "none", substrates: [], elements: [],
    });
  });

  it("sends no intensities (and no Kα2 screen, which needs them) when one is unknown", () => {
    const body = buildRequest({ ...parts, rows: [parts.rows[0]!, { twoTheta: 40, sigma: null, intensity: null }] });
    expect(body).not.toHaveProperty("intensities");
    expect(body).not.toHaveProperty("ka2_wavelength");
  });

  it("passes the film settings through", () => {
    const s = { ...settings, texture: "single_family", substrate: "Si(100)", shift: "displacement", maxShift: "0.4", elements: "Au", builtin: false } as const;
    expect(buildRequest({ ...parts, settings: s })).toMatchObject({
      texture: "single_family", substrates: ["Si(100)"], shift: "displacement", max_shift: 0.4, elements: ["Au"], include_builtin: false,
    });
  });
});

describe("structureOf", () => {
  it("sends the full cell's atoms", () => {
    const made = structureOf(cif({ cell_atoms: [{ label: "Sr1", symbol: "Sr", x: 0, y: 0, z: 0, occupancy: null }] }));
    expect(made).toMatchObject({ structure: { name: "sto", centering: "P", atoms: [{ symbol: "Sr", x: 0, y: 0, z: 0 }] } });
  });

  it("keeps a CIF without atoms as positions only and says why; refuses one without a cell", () => {
    const bare = cif({ cell_atoms: null, cell_atoms_problem: "the CIF lists no symmetry operators" });
    expect(structureOf(bare)).toMatchObject({ structure: { atoms: [] } });
    expect(structureNote(bare)).toMatch(/positions only: the CIF lists no symmetry/);
    expect(structureOf(cif({ cell: { a: null, b: 1, c: 1, alpha: 90, beta: 90, gamma: 90 } }))).toHaveProperty("problem");
  });
});
