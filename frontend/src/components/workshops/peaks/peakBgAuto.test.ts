// "Choose background degree from the data": on by default, sent as `bg_auto`, recorded in the table, and a
// failed fit says what to change.

import { beforeEach, describe, expect, it } from "vitest";

import { peakFitStatus } from "../../../lib/peakFitStatus";
import { peakTableFromFit, peakTableToFitResult } from "../../../lib/peakTableFit";
import type { MultiFitResult } from "../../../lib/types";
import { usePeakBgPref } from "../../../store/peakBgPref";
import { multiFitBody } from "./peakFitTogetherReview";

const OPTS = { model: "Lorentzian", bgDegree: 1, linkMode: "None", constrain: false };
const DATA = { units: ["counts"], metadata: {} };
const FIT: MultiFitResult = {
  peaks: [{ center: 1, fwhm: 0.1, height: 5, bg: 1, eta: null, area: 1, status: "f", model: "Lorentzian" }],
  bgCoeffs: [1, 0, 0, 0, 0], R2: 0.99, rmse: 1, nPeaks: 1, model: "Lorentzian", solver: "nelder-mead+trf",
  converged: true, noiseSigma: 1, bgDegree: 4, bgAuto: true,
};

beforeEach(() => localStorage.clear());

describe("background degree option", () => {
  it("is on until the user turns it off, and survives a reload of the store", () => {
    expect(usePeakBgPref.getState().auto).toBe(true);
    usePeakBgPref.getState().setAuto(false);
    expect(localStorage.getItem("qz.peak-bg-auto.v1")).toBe("0");
  });

  it("goes on the wire only when on; the typed degree is still sent", () => {
    const on = multiFitBody([1], [2], [], OPTS, null, DATA, 0, false, true);
    expect(on).toMatchObject({ bg_auto: true, bg_degree: 1 });
    expect(multiFitBody([1], [2], [], OPTS, null, DATA, 0, false)).not.toHaveProperty("bg_auto");
  });

  it("is recorded in the saved table: the degree used, and that it was chosen", () => {
    const table = peakTableFromFit(FIT, {
      datasetId: "d", datasetName: "n", method: "simultaneous", bgDegree: 1, linkMode: "None",
      constrain: false, wavelengthA: null,
    });
    expect(table.provenance).toMatchObject({ bgDegree: 4, bgAuto: true });
    expect(peakTableToFitResult(table)).toMatchObject({ bgDegree: 4, bgAuto: true });
  });
});

describe("a failed fit says what to change", () => {
  const failed = { R2: 0.88, rmse: 100, converged: false, noiseSigma: 5 };
  it("for a typed degree: raise it or let the data choose", () => {
    const s = peakFitStatus({ ...failed, bgDegree: 1, bgAuto: false });
    expect(s.tone).toBe("warn");
    expect(s.text).toMatch(/^Did not converge — no uncertainties; background degree 1 may not follow this scan/);
    expect(s.text).toMatch(/try 3/);
  });
  it("for a chosen degree: the background is not the problem", () => {
    expect(peakFitStatus({ ...failed, bgDegree: 4, bgAuto: true }).text).toMatch(/chosen from the data and raising it further does not help/);
  });
});
