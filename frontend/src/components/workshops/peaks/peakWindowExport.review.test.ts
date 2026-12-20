import { describe, expect, it } from "vitest";

import type { PeakFlag } from "../../../lib/peakFitReview";
import { peakWindowCsv, peakWindowTable, peakWindowTsv } from "./peakWindowExport";

const peaks = [
  { center: 1, height: 2, fwhm: 0.1, area: 0.2 },
  { center: 3, height: 4, fwhm: 0.1, area: 0.4 },
];
const flags: PeakFlag[][] = [
  [],
  [{ kind: "width", text: "width is 3.1x the detected width" }, { kind: "unconverged", text: "the fit did not converge" }],
];

describe("the review column of the exported peak table", () => {
  it("says what the window says about each flagged row", () => {
    const t = peakWindowTable(peaks, "fitted", null, flags);
    expect(t.header.at(-1)).toBe("review");
    expect(t.rows.map((r) => r.at(-1))).toEqual(["", "width is 3.1x the detected width; the fit did not converge"]);
    expect(peakWindowTsv(t).split("\n")[2].split("\t")).toHaveLength(t.header.length);
    expect(peakWindowCsv(t).trim().split("\n")[2]).toContain("the fit did not converge");
  });

  it("is left out when no row is flagged", () => {
    expect(peakWindowTable(peaks, "fitted", null, [[], []]).header).not.toContain("review");
    expect(peakWindowTable(peaks, "fitted", null).header).not.toContain("review");
  });
});

describe("the fit verdict column of the exported peak table", () => {
  it("repeats the fit's own warning on every row of a fitted table", () => {
    const t = peakWindowTable(peaks, "fitted", null, null, "Poor fit (RMSE over 3x noise)");
    expect(t.header.at(-1)).toBe("fit_verdict");
    expect(t.rows.map((r) => r.at(-1))).toEqual(["Poor fit (RMSE over 3x noise)", "Poor fit (RMSE over 3x noise)"]);
    expect(peakWindowTsv(t).split("\n")[1].split("\t")).toHaveLength(t.header.length);
  });

  it("is absent when the fit reads fine, and for detected peaks (no fit)", () => {
    expect(peakWindowTable(peaks, "fitted", null, null, "").header).not.toContain("fit_verdict");
    expect(peakWindowTable(peaks, "detected", null, null, "Poor fit").header).not.toContain("fit_verdict");
  });
});
