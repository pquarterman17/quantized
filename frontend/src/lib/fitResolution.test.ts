import { describe, expect, it } from "vitest";

import { fitResolution, isSansModel, replayResolution, smearingSentence } from "./fitResolution";
import type { Dataset } from "./types";

// The roles an import commits for a SANS file: Idev is I's error, the third column (when there is one) is Q's.
const ds = (labels: string[], rows: number[][]): Dataset => ({
  id: "d", name: "s", errorRoles: [{ channel: 1, target: 0, axis: "y", side: "both" }, ...(labels.length > 2 ? [{ channel: 2, target: -1, axis: "x" as const, side: "both" as const }] : [])], data: { time: rows.map((_, k) => 0.01 * (k + 1)), values: rows, labels, units: labels.map(() => ""), metadata: { x_column_name: "Q" } },
});

describe("fitResolution", () => {
  const sheet = ds(["I", "Idev", "Qdev"], [[10, 1, 0.001], [8, 1, 0.002], [6, 1, 0.003]]);

  it("reads the bound X uncertainty over the rows the fit used, as a pinhole resolution", () => {
    expect(fitResolution(sheet, "SANS", [0, 2])).toEqual({ resolution: [0.001, 0.003], resolution_kind: "pinhole", resolution_name: "Qdev" });
  });
  it("a slit-length column is the slit", () => {
    const u = ds(["I", "Idev", "dQl"], [[1, 1, 0.117], [1, 1, 0.117]]);
    expect(fitResolution(u, "SANS", [0, 1])).toMatchObject({ resolution_kind: "slit", resolution_name: "dQl" });
  });
  it("a column named dQl is the slit length even when no X uncertainty is bound (a USANS file)", () => {
    const u: Dataset = { ...ds(["I", "Idev", "dQl", "dQw"], [[1, 1, 0.117, 0], [2, 1, 0.117, 0]]), errorRoles: [{ channel: 1, target: 0, axis: "y", side: "both" }] };
    expect(fitResolution(u, "SANS", [0, 1])).toEqual({ resolution: [0.117, 0.117], resolution_kind: "slit", resolution_name: "dQl" });
  });
  it("is nothing for another model, with no X uncertainty bound, or with a gap in it", () => {
    expect(fitResolution(sheet, "Peak", [0, 1])).toBeNull();
    expect(fitResolution(ds(["I", "Idev"], [[1, 1], [2, 1]]), "SANS", [0, 1])).toBeNull();
    expect(fitResolution(ds(["I", "Idev", "Qdev"], [[1, 1, 0.1], [2, 1, Number.NaN]]), "SANS", [0, 1])).toBeNull();
  });
  it("names the small-angle models", () => {
    expect(isSansModel("SANS sphere")).toBe(true);
    expect(isSansModel("Gaussian")).toBe(false);
  });
});

describe("replayResolution", () => {
  const sheet = ds(["I", "Idev", "Qdev"], [[10, 1, 0.001], [8, 1, 0.002]]);
  it("smears a saved smeared fit by its recorded column again", () => {
    expect(replayResolution(sheet, { model: "SANS sphere", smearing: { kind: "pinhole", column: "Qdev" } }, [0, 1])).toMatchObject({ resolution: [0.001, 0.002], resolution_kind: "pinhole" });
  });
  it("is nothing for a fit that was not smeared", () => {
    expect(replayResolution(sheet, { model: "SANS sphere" }, [0, 1])).toEqual({});
  });
  it("refuses, rather than refitting unsmeared, when the recorded column is gone", () => {
    expect(() => replayResolution(ds(["I", "Idev"], [[1, 1]]), { model: "SANS sphere", smearing: { kind: "pinhole", column: "Qdev" } }, [0])).toThrow(/not refitted unsmeared/);
  });
});

describe("smearingSentence", () => {
  it("says what the fit was smeared by, or that it was not", () => {
    expect(smearingSentence("pinhole", "Qdev")).toMatch(/^Smeared by Qdev/);
    expect(smearingSentence("slit", "dQl")).toMatch(/^Smeared by dQl.*slit/);
    expect(smearingSentence("none", undefined)).toMatch(/^Not smeared/);
    expect(smearingSentence(undefined, undefined)).toBeNull();
  });
});

describe("a smeared fit is recorded so a replay smears it again", () => {
  it("the spec carries the column, a pipeline step round-trips it", async () => {
    const { fitSpecFrom } = await import("./fitselectionActions");
    const { fitStepParams } = await import("./fitStepParams");
    const { fitSpecFromStepParams } = await import("./fitStepDecode");
    const sel = { x: [1, 2, 3], y: [1, 2, 3], yKey: 0 };
    const spec = fitSpecFrom("SANS sphere", null, sel, { params: [1], errors: [0], smearing: "pinhole", smearedBy: "Qdev" });
    expect(spec.smearing).toEqual({ kind: "pinhole", column: "Qdev" });
    expect(fitSpecFromStepParams(fitStepParams("SANS sphere", spec)).smearing).toEqual({ kind: "pinhole", column: "Qdev" });
    expect(fitSpecFrom("SANS sphere", null, sel, { params: [1], errors: [0], smearing: "none" }).smearing).toBeUndefined();
  });
});
