// Every reader of a SIMS element's column reads its measured depths, never the rows filled between them, whatever its row policy
// (lane p58-simsrows). Same sheet as simsGeneralTools.test.ts: N measured at 7 depths, O at 7 others, merged on 14 rows.
// On main, a tool with the "ignore" row policies (Signal Processing, Pie, Ternary, the Mag Background fit with all rows) read
// all 14 rows of N: the mean of the filled column below is MEAN_FILLED, not MEAN_MEASURED.

import { describe, expect, it } from "vitest";

import { resolveAnalysisInputs, ROW_POLICY } from "./analysisInputs";
import { batchSegment } from "../components/workshops/peakwizard/peakBatchPrep";
import { seriesFor } from "../components/workshops/peaks/batchIntegrate";
import { memberData } from "../components/workshops/curvefit/globalFitData";
import { peakInputs } from "../components/workshops/peaks/peakInputs";
import { measuredViewPositions, wholeColumnsRefusal } from "./measuredRows";
import { rangedInput } from "./signalRange";
import { statsBatchData } from "./statsBatchColumns";
import type { Dataset } from "./types";

const NX = [0.5, 1, 2.5, 4, 6, 8, 9];
const NY = [2e17, 1e18, 6e18, 9e18, 4e18, 1e18, 5e17];
const OX = [0, 1.7, 3.1, 5.2, 7.4, 8.6, 10];
const OY = [5e20, 4e20, 8e20, 1e20, 2e20, 3e20, 2e20];
const GRID = [0, 0.5, 1, 1.7, 2.5, 3.1, 4, 5.2, 6, 7.4, 8, 8.6, 9, 10];
const lerp = (xs: number[], ys: number[], x: number): number => {
  if (x < xs[0] || x > xs[xs.length - 1]) return NaN;
  const k = xs.findIndex((v) => v >= x);
  return xs[k] === x ? ys[k] : ys[k - 1] + ((ys[k] - ys[k - 1]) * (x - xs[k - 1])) / (xs[k] - xs[k - 1]);
};
const mean = (v: number[]): number => v.reduce((a, b) => a + b, 0) / v.length;
const sims = (own = true): Dataset => ({
  id: "sims",
  name: "profile",
  data: {
    time: GRID,
    values: GRID.map((x) => [lerp(NX, NY, x), lerp(OX, OY, x)]),
    labels: ["N", "O"],
    units: ["atoms/cc", "atoms/cc"],
    metadata: { parser_name: "import_sims", x_column_unit: "nm", ...(own ? { sims_own_depths: { N: NX, O: OX } } : {}) },
  },
});
const MEAN_MEASURED = mean(NY); // 3.5e18 ... an independent calculation from the measured points
const filledN = GRID.map((x) => lerp(NX, NY, x)).filter(Number.isFinite);
const MEAN_FILLED = mean(filledN);

describe("the measured-rows rule holds under every row policy", () => {
  it("the numbers differ, so a wrong read is visible", () => {
    expect(MEAN_FILLED).not.toBeCloseTo(MEAN_MEASURED, -15);
  });

  it.each(["analysisView", "selection", "fullWorksheet", "analysisViewAllRows", "analysisSubset"] as const)("resolver, %s: N's own rows", (name) => {
    const r = resolveAnalysisInputs({ datasets: [sims()], activeId: "sims", xKey: null, yKeys: [0], policy: ROW_POLICY[name], curveRows: null });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.time).toEqual(NX);
    expect(mean(r.data.values.map((row) => row[0]))).toBeCloseTo(MEAN_MEASURED, -15);
    expect(r.measuredOnly).toBe(true);
  });

  it("resolver, ignore policy: two elements on different depths are refused", () => {
    const r = resolveAnalysisInputs({ datasets: [sims()], activeId: "sims", xKey: null, yKeys: [0, 1], policy: ROW_POLICY.fullWorksheet, curveRows: null });
    expect(!r.ok && r.reason).toMatch(/N and O were measured at different depths/);
  });

  it("the batch readers (peak wizard, integration batch) read N's measured rows", () => {
    const ch = { xLabel: null, yLabel: "N", xIndex: null, yIndex: 0 };
    expect(seriesFor(sims(), ch).x).toEqual(NX);
    const seg = batchSegment(sims(), ch, { lo: null, hi: null });
    expect(seg.x).toEqual(NX);
    expect(seg.y).toEqual(NY);
    expect(seg.kept.map((i) => GRID[i])).toEqual(NX); // analysis rows of the measured points
  });

  it("the peak tools' fallback column reads N's measured rows", () => {
    const p = peakInputs(sims(), null, null, null);
    expect(p.x).toEqual(NX);
  });

  it("a global fit member reads N's measured rows", () => {
    const m = memberData(sims(), { datasetId: "sims", xKey: null, yKey: 0, label: "N" });
    expect(m?.x).toEqual(NX);
    expect(m?.y).toEqual(NY);
  });

  it("measuredViewPositions maps through a view's row ids", () => {
    const ids = GRID.map((_, i) => i).filter((i) => i !== 2); // row 2 (depth 1) excluded
    const want = ids.flatMap((row, pos) => (NX.includes(GRID[row]) ? [pos] : []));
    expect(want).toHaveLength(6);
    expect(measuredViewPositions(sims().data, ids, [null, 0]).positions).toEqual(want);
    expect(measuredViewPositions(sims(false).data, ids, [null, 0])).toEqual({ positions: null, refusal: null });
  });
});

describe("a tool that reads whole columns refuses a SIMS element, in one sentence", () => {
  it("Signal Processing's input, Resample and the batch columns", () => {
    expect(() => rangedInput(sims(), undefined, 2)).toThrow(/N, O were measured at depths of their own/);
    expect(() => rangedInput(sims(), undefined, 2, "signal range", [0])).toThrow(/N was measured at depths of its own/);
    expect(() => statsBatchData(sims())).toThrow(/profile: N, O were measured/);
    expect(wholeColumnsRefusal(sims().data, [])).toBeNull();
  });
});

describe("an ordinary sheet is read exactly as before, under every policy", () => {
  const plain = sims(false);
  const everything = GRID.map((_, i) => i);
  it.each(["analysisView", "selection", "fullWorksheet", "analysisViewAllRows"] as const)("resolver, %s: every row", (name) => {
    const r = resolveAnalysisInputs({ datasets: [plain], activeId: "sims", xKey: null, yKeys: [0, 1], policy: ROW_POLICY[name], curveRows: null });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data).toBe(plain.data); // the very same object: nothing sliced
    expect(r.rowIds).toEqual(everything);
    expect(r.measuredOnly).toBe(false);
  });
  it("the whole-column readers and batch readers keep every row", () => {
    expect(rangedInput(plain, undefined, 2).input).toBe(plain.data);
    expect(statsBatchData(plain)).toBe(plain.data);
    const ch = { xLabel: null, yLabel: "N", xIndex: null, yIndex: 0 };
    expect(seriesFor(plain, ch).x).toHaveLength(filledN.length);
    expect(batchSegment(plain, ch, { lo: null, hi: null }).x).toHaveLength(filledN.length);
    expect(memberData(plain, { datasetId: "sims", xKey: null, yKey: 0, label: "N" })?.x).toHaveLength(filledN.length);
    expect(peakInputs(plain, null, null, null).x).toHaveLength(filledN.length);
  });
});
