// Dips (an absorption band of a transmittance): what each piece of the Peaks tools does with a negative height.

import { describe, expect, it } from "vitest";

import { placeLabels, TIER_STEP_FRAC } from "../../../lib/peakLabels";
import { reviewFit } from "../../../lib/peakFitReview";
import { seedPeakNear } from "../../../lib/peakSeed";
import { sanitizePeakTable, serializePeakTable } from "../../../lib/peakTable";
import { peakTableFromFit, peakTableToFitResult } from "../../../lib/peakTableFit";
import { buildSetup } from "../peakwizard/peakModelParams";
import { DEFAULT_RECIPE } from "../../../lib/peakwizard";
import { weakerThanStrongest } from "../peakwizard/peakDefaults";
import { manualPeakAt } from "./detectedPeakCuration";
import { planFind } from "./peakXrd";

// a transmittance: 90 % with one band 40 points deep at 50
const X = Array.from({ length: 101 }, (_, i) => i);
const T = X.map((x) => 90 - 40 * Math.exp(-4 * Math.LN2 * ((x - 50) / 6) ** 2));

describe("a peak added by hand on a dip", () => {
  it("snaps to the lowest point and is a dip: negative height, positive prominence", () => {
    const flat = X.map(() => 0);
    const p = manualPeakAt({ x: X, y: T, fullX: X, background: flat.map(() => 90), direction: "down" }, 51);
    expect(p).not.toBeNull();
    expect(p!.center).toBe(50);
    expect(p!.height).toBeCloseTo(-40, 6);
    expect(p!.prominence).toBeCloseTo(40, 6);
    expect(p!.bg + p!.height).toBeCloseTo(50, 6); // bg + height is its lowest point
  });
  it("but is the usual peak when the data say peaks", () => {
    const up = manualPeakAt({ x: X, y: T.map((v) => 100 - v), fullX: X, background: X.map(() => 10), direction: "up" }, 52);
    expect(up!.height).toBeGreaterThan(0);
  });
  it("seedPeakNear measures a dip's width like a peak's", () => {
    const seed = seedPeakNear(X, T.map((v) => v - 90), 51, "down")!;
    expect(seed.center).toBe(50);
    expect(seed.height).toBeCloseTo(-40, 6);
    expect(seed.fwhm).toBeCloseTo(6, 0);
  });
});

describe("the strongest dips come first", () => {
  it("by size, not by sign", () => {
    const cands = [
      { height: -3, included: true }, { height: -40, included: true }, { height: -10, included: true },
    ];
    expect(weakerThanStrongest(cands, 2)).toEqual([0]);
  });
});

describe("the review does not flag a dip for its sign", () => {
  it("a fit of a dip at its seed raises nothing", () => {
    const fitted = [{ center: 50, fwhm: 6, height: -40, bg: 90, eta: null, area: -250, status: "fitted", model: "Gaussian" }];
    const r = reviewFit([{ center: 50, fwhm: 6 }], fitted, { allConverged: true });
    expect(r.rows[0]).toEqual([]);
    expect(r.needReview).toBe(0);
  });
});

describe("labels of dips", () => {
  it("sit below the dip's lowest point, a whole box clear of it, and inside the view", () => {
    const [p] = placeLabels([{ x: 50, y: 50, below: true }], ["50"], [0, 100], [0, 100]);
    expect(p!.y).toBeLessThan(50);
    expect(p!.y + TIER_STEP_FRAC * 100).toBeLessThanOrEqual(50 + 1e-9); // the box (up from its anchor) ends under the tip
    expect(p!.y).toBeGreaterThan(0);
  });
  it("labels of peaks still go above", () => {
    const [p] = placeLabels([{ x: 50, y: 50 }], ["50"], [0, 100], [0, 100]);
    expect(p!.y).toBeGreaterThan(50);
  });
  it("a dip at the foot of the view flips up rather than leave the view", () => {
    const [p] = placeLabels([{ x: 50, y: 3, below: true }], ["50"], [0, 100], [0, 100]);
    expect(p!.y).toBeGreaterThanOrEqual(0);
  });
});

describe("planFind", () => {
  const xrd = { technique: "xrd.powder" };
  const prefs = { doublet: true, anode: "Cu" };
  it("sends Down to the plain find, never the powder search, and says so on the wire", () => {
    const plan = planFind(xrd, {}, prefs, "down");
    expect(plan.path).toBe("/api/peaks/find");
    expect(plan.extras).toMatchObject({ direction: "down" });
  });
  it("asks a spectrum for its own resolution, and nothing else for other data", () => {
    expect(planFind({ technique: "spectroscopy" }, {}, prefs).extras).toEqual({ close_neighbours: true });
    expect(planFind({ technique: "spectroscopy" }, {}, prefs, "down").extras).toEqual({ direction: "down", close_neighbours: true });
    expect(planFind({ technique: "magnetometry.mvsh" }, {}, prefs).extras).toEqual({});
  });
  it("leaves a search for peaks exactly as it was", () => {
    expect(planFind(xrd, {}, prefs).path).toBe("/api/peaks/find-xrd");
    expect(planFind({}, { max_peaks: 4 }, prefs).extras).toEqual({ max_peaks: 4 });
  });
});

describe("the model fit's table for dips", () => {
  const peaks = [{ center: 50, height: -40, bg: 90, fwhm: 6 }];
  const find = (d: "up" | "down") => buildSetup(peaks, DEFAULT_RECIPE.fit, DEFAULT_RECIPE.model, X, T, d);
  it("starts the height negative and bounds it above by 0", () => {
    const h = find("down").params.find((p) => p.name === "p0.height")!;
    expect(h.value).toBeLessThan(0);
    expect(h.value).toBeCloseTo(-40, -1);
    expect([h.min, h.max]).toEqual([null, 0]);
    expect(find("down").direction).toBe("down");
  });
  it("keeps the bound below by 0 for peaks", () => {
    const h = buildSetup([{ center: 50, height: 40, bg: 10, fwhm: 6 }], DEFAULT_RECIPE.fit, DEFAULT_RECIPE.model, X, T.map((v) => 100 - v))
      .params.find((p) => p.name === "p0.height")!;
    expect([h.min, h.max]).toEqual([0, null]);
  });
});

describe("a saved peak table keeps the direction and the signs", () => {
  const result = {
    peaks: [{ center: 50, fwhm: 6, height: -40, bg: 90, eta: null, area: -255, status: "fitted", model: "Gaussian" }],
    bgCoeffs: [90, 0], R2: 0.99, rmse: 0.2, nPeaks: 1, model: "Gaussian",
  };
  const source = { datasetId: "d", datasetName: "ir", method: "simultaneous" as const, bgDegree: 1, linkMode: "None", constrain: false, wavelengthA: null };
  it("round-trips through the file", () => {
    const table = peakTableFromFit(result, { ...source, direction: "down" });
    expect(table.provenance.direction).toBe("down");
    const back = sanitizePeakTable(JSON.parse(JSON.stringify(serializePeakTable(table))));
    expect(back?.provenance.direction).toBe("down");
    expect(back?.peaks[0]).toMatchObject({ height: -40, area: -255 });
    expect(peakTableToFitResult(back!).peaks[0]).toMatchObject({ height: -40, area: -255 });
  });
  it("leaves a table of peaks byte-identical (no direction key)", () => {
    const table = peakTableFromFit({ ...result, peaks: [{ ...result.peaks[0]!, height: 40, area: 255 }] }, source);
    expect("direction" in table.provenance).toBe(false);
  });
});

