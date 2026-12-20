import { describe, expect, it } from "vitest";

import type { PeakTable } from "./peakTable";
import { analysisPeakTableCsv } from "./analysisPeakTable";

const table: PeakTable = {
  version: 1,
  peaks: [{
    id: "peak-1", center: 31.7, centerErr: 0.02, fwhm: 0.15, fwhmErr: null,
    height: 425, heightErr: 3, area: 81, areaErr: 2, bg: 4, eta: 0.5,
    etaErr: 0.04, model: "=HYPERLINK(\"bad\")", status: "+review", excluded: true,
  }],
  provenance: {
    datasetId: "xrd", datasetName: "film", method: "simultaneous", model: "Pseudo-Voigt",
    bgDegree: 1, linkMode: "None", constrain: false, bgCoeffs: [], R2: 0.99, rmse: 0.1,
    wavelengthA: 1.5406, xLabel: "2Theta", xUnit: "deg", fingerprint: "fp", fittedAt: "2026-10-08T00:00:00Z",
  },
};

describe("analysisPeakTableCsv", () => {
  it("exports uncertainty, exclusion, and spreadsheet-safe text", () => {
    const csv = analysisPeakTableCsv(table);
    // fwhm has no σ on any row, so no fwhm_1sigma column (UX audit 9 #3).
    expect(csv).toContain("included,center,center_1sigma,fwhm,height,height_1sigma,area,area_1sigma,background,eta,eta_1sigma,model");
    // Each value PDG-rounded to its σ: 31.7 ± 0.02 → 31.700 ± 0.020, η 0.5 ± 0.04 → 0.50 ± 0.04.
    expect(csv).toContain("false,31.700,0.020,0.15,425.0,3.0,81.0,2.0,4,0.50,0.04");
    expect(csv).toContain(`"'=HYPERLINK(""bad"")"`);
    expect(csv).toContain("'+review");
  });

  it("says in a column that the fit as a whole read poor, as the Fit quality row does (S18 A-7)", () => {
    const poor = { ...table, provenance: { ...table.provenance, solver: "nelder-mead+trf", rmse: 9, noiseSigma: 1 } };
    const lines = analysisPeakTableCsv(poor).trim().split("\n");
    expect(lines[0].endsWith(",model,status,fit_verdict")).toBe(true);
    expect(lines[1]).toContain("Poor fit (RMSE over 3x noise)");
    const lost = { ...table, provenance: { ...table.provenance, solver: "nelder-mead+trf", converged: false } };
    expect(analysisPeakTableCsv(lost)).toContain("Did not converge - no uncertainties");
  });

  it("has no verdict column for a fit that reads fine, or one the window does not judge", () => {
    const good = { ...table, provenance: { ...table.provenance, solver: "nelder-mead+trf", rmse: 1.2, noiseSigma: 1 } };
    expect(analysisPeakTableCsv(good)).not.toContain("fit_verdict");
    const unjudged = { ...table, provenance: { ...table.provenance, rmse: 9, noiseSigma: 1 } }; // no solver: not judged on screen either
    expect(analysisPeakTableCsv(unjudged)).not.toContain("fit_verdict");
  });
});
