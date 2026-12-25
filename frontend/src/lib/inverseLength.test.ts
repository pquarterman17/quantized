import { describe, expect, it } from "vitest";

import { geometryDefaults } from "../components/workshops/combinescans/combineModel";
import { reflectivityFftBody, xIsQ } from "../components/workshops/reductions/reductionRequests";
import { detectFftXAxis } from "../components/workshops/reductions/xAxisKind";
import { defaultXKind } from "../components/workshops/reflectivity/reflFitData";
import { guessQUnit } from "../components/workshops/sans/sansInput";
import { inverseLength } from "./inverseLength";
import type { DataStruct, Dataset } from "./types";
import { techniqueSuggestions } from "./windowLayout/analysisGuide";
import { parseReferencePatternText } from "./xrdReferencePattern";

const NM = ["1/nm", "nm^-1", "nm-1", "nm⁻¹", "nm^{-1}", "nm^−1", "1/nanometre", "1/nanometer", "nanometre^-1", "1 / nm"];
const ANGSTROM = ["1/Å", "Å^-1", "Å⁻¹", "A^-1", "1/A", "1/angstrom", "ang^-1", "rad/Å", "[1/Å]", "1/Ang.", "1/Ångstrom"];
const NOT_Q = ["", "nm", "Å", "deg", "1/au", "1/s", "cm^-1", "1/nm^2", "nm^-2", "Oe", "counts/nm", "N m^-1", "N·m^-1", "N*m-1", "N.m^-1"];

const data = (unit: string, name = "x"): DataStruct => ({
  time: [1, 2],
  values: [[1], [2]],
  labels: ["R"],
  units: [""],
  metadata: { x_column_name: name, x_column_unit: unit },
});
const ds = (unit: string): Dataset => ({ id: "d", name: "d", data: data(unit) });

describe("inverseLength", () => {
  it.each(NM)("reads %j as 1/nm", (u) => expect(inverseLength(u)).toBe("nm"));
  it.each(ANGSTROM)("reads %j as 1/Å", (u) => expect(inverseLength(u)).toBe("angstrom"));
  it.each(NOT_Q)("does not read %j as a momentum transfer", (u) => expect(inverseLength(u)).toBeNull());
});

describe("every place that decides whether x is Q", () => {
  it.each([...NM, ...ANGSTROM])("combine scans: %j is Q", (u) => {
    expect(geometryDefaults(ds(u))).toMatchObject({ xMode: "q", angular: true });
  });
  it.each(["nm", "Å", "1/au"])("combine scans: %j is not guessed to be Q", (u) => {
    expect(geometryDefaults(ds(u))).toMatchObject({ xMode: "", angular: false });
  });
  it.each(NM)("reflectivity, FFT, SANS and the technique guess agree on %j", (u) => {
    expect(defaultXKind(data(u))).toBe("qnm");
    expect(xIsQ(data(u))).toBe(true);
    expect(detectFftXAxis({ xLabel: "Q", xUnit: u })).toBe("q_inv_nm");
    expect(guessQUnit(u, "Q")).toBe("1/nm");
    expect(JSON.stringify(techniqueSuggestions(ds(u)))).toContain("reflectometry");
  });
  it.each(NM)("the reflectivity FFT sends Q and its range in 1/Å for %j", (u) => {
    const body = reflectivityFftBody(data(u, "Q"), 0, {
      isNeutron: true, wavelength: 1.54, xMin: 1, xMax: 2, windowFn: "hann", preprocess: "none",
      maxThicknessNm: 100, peakProminence: 0.1, criticalQ: "off",
    } as Parameters<typeof reflectivityFftBody>[2]);
    expect(body.x).toEqual([0.1, 0.2]);
    expect([body.x_min, body.x_max]).toEqual([0.1, 0.2]);
  });
  it.each(NM)("a reference pattern headed Q (%s) is not read as 2θ", (u) => {
    expect(() => parseReferencePatternText(`Q (${u}),R\n1,100\n2,50\n`, "p.csv", "auto")).toThrow(/non-2θ axis/);
  });
});
