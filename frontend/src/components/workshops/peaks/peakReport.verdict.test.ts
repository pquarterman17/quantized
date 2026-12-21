import { describe, expect, it } from "vitest";

import type { MultiFitResult } from "../../../lib/peakTable";
import { peakReportResult } from "./peakReport";

const fit = (over: Record<string, unknown>) =>
  ({ peaks: [], bgCoeffs: [1, 0], R2: 0.54, rmse: 16.7, nPeaks: 1, model: "Lorentzian", solver: "nelder-mead+trf", converged: true, noiseSigma: 1, ...over }) as unknown as MultiFitResult;

describe("peakReportResult for a simultaneous fit", () => {
  it("sends the warning the window shows", () => {
    const out = peakReportResult(fit({}), null, "d1");
    expect(out.verdict).toMatch(/^Poor fit \(RMSE over 3x noise\)/);
  });

  it("sends no verdict for a good fit", () => {
    expect(peakReportResult(fit({ R2: 0.999, rmse: 1.2 }), null, "d1").verdict).toBeUndefined();
  });
});
