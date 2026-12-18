import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Peak } from "../../../lib/types";

const fitPeak = vi.fn();
vi.mock("../../../lib/api/peaks", () => ({ fitPeak: (b: unknown) => fitPeak(b) }));
vi.mock("../../../lib/fitSource", () => ({
  postBySource: (_p: string, _b: unknown, _s: unknown, _r: unknown, arrays: () => unknown) => arrays(),
}));

import { runFitEach } from "./peakFitEach";

const peak = (center: number, fwhm: number): Peak =>
  ({ center, fwhm, height: 10, prominence: 5, localSNR: 9, area: null, bg: 1 });
const ok = (center: number, fwhm: number, extra = {}) => ({
  success: true, reason: "", center, fwhm, height: 9, bg: 1, eta: null, area: 3,
  params: [], model: "Lorentzian", window: [], converged: true, center_at_bound: false, ...extra,
});
const args = (peaks: Peak[], next = () => true) =>
  ({ peaks, model: "Lorentzian", x: [1, 2], y: [3, 4], source: undefined, fitRows: [] as number[], next });

beforeEach(() => {
  fitPeak.mockReset(); // braces: a returned mock would be run as a teardown callback
});

describe("runFitEach", () => {
  it("sends each peak its own bounded, non-overlapping window", async () => {
    fitPeak.mockImplementation(async (b: { seed_center: number }) => ok(b.seed_center, 0.2));
    await runFitEach(args([peak(57.62, 0.265), peak(58.09, 0.133)]));
    const [a, b] = fitPeak.mock.calls.map((c) => c[0]);
    expect(a.bounded).toBe(true);
    expect(a.x_hi).toBeCloseTo(57.855, 3);
    expect(b.x_lo).toBeCloseTo(57.855, 3);
  });

  it("keeps a rejected peak as a skipped row with its reason, and flags the rest", async () => {
    fitPeak.mockImplementation(async (b: { seed_center: number }) =>
      b.seed_center === 20 ? { ...ok(NaN, NaN), success: false, reason: "center-drift" }
        : ok(b.seed_center + 0.01, 0.2, b.seed_center === 30 ? { center_at_bound: true } : {}));
    const run = await runFitEach(args([peak(10, 0.2), peak(20, 0.2), peak(30, 0.2)]));
    expect(run.fitted.map((f) => Math.round(f.center))).toEqual([10, 30]);
    expect(run.review.skipped).toEqual([{ index: 1, center: 20, reason: "the fit left its window" }]);
    expect(run.review.rows[1].map((f) => f.kind)).toEqual(["bound"]);
    expect(run.review.needReview).toBe(2); // the skipped peak + the one on its window edge
  });

  it("stops when asked (cancel) and keeps what was fit", async () => {
    fitPeak.mockImplementation(async (b: { seed_center: number }) => ok(b.seed_center, 0.2));
    const run = await runFitEach(args([peak(10, 0.2), peak(20, 0.2)], (() => { let n = 0; return () => n++ < 1; })()));
    expect(run.fitted).toHaveLength(1);
  });
});
