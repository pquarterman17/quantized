// Every reader of a SIMS element's values reads its measured depths, never the rows filled between them (lane data-leftovers).
// Same sheet as simsRowPolicies.test.ts: N measured at 7 depths, O at 7 others, merged on 14 rows, each filled on the line
// between its own neighbours. The numbers below are independent of the code under test: the measured values of N, written out.

import { describe, expect, it } from "vitest";

import { buildPieRequest } from "../components/workshops/pie/pieRequest";
import { buildTernaryRequest } from "../components/workshops/ternary/ternaryRequest";
import { blankFilledCells, filledPositions, measuredAnalysisData } from "./measuredCut";
import { buildPolarFigureSpec } from "./polarFigureSpec";
import { polarRadialRange } from "./polar";
import { polarView } from "./polarRows";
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
const sims = (own = true, excluded?: number[]): Dataset => ({
  id: "sims",
  name: "profile",
  ...(excluded ? { excludedRows: excluded } : {}),
  data: {
    time: GRID,
    values: GRID.map((x) => [lerp(NX, NY, x), lerp(OX, OY, x)]),
    labels: ["N", "O"],
    units: ["atoms/cc", "atoms/cc"],
    metadata: { parser_name: "import_sims", x_column_unit: "nm", ...(own ? { sims_own_depths: { N: NX, O: OX } } : {}) },
  },
});
const filledN = GRID.map((x) => lerp(NX, NY, x)).filter(Number.isFinite);

// Three elements measured at the same depths and a fourth elsewhere: the first three are filled at the fourth's depth.
const TX = [1, 2, 4, 5];
const tern = (): Dataset => {
  const grid = [1, 2, 3, 4, 5, 6];
  const at = (xs: number[], ys: number[], x: number) => lerp(xs, ys, x);
  const A = [10, 20, 40, 50], B = [30, 20, 10, 5], C = [60, 60, 50, 45], Q = [1, 2];
  return {
    id: "tern",
    name: "ternary profile",
    data: {
      time: grid,
      values: grid.map((x) => [at(TX, A, x), at(TX, B, x), at(TX, C, x), at([3, 6], Q, x)]),
      labels: ["A", "B", "C", "Q"],
      units: ["", "", "", ""],
      metadata: { parser_name: "import_sims", sims_own_depths: { A: TX, B: TX, C: TX, Q: [3, 6] } },
    },
  };
};

describe("the shared reading door", () => {
  it("leaves the cells an element never measured blank, and every measured cell as it was", () => {
    const view = measuredAnalysisData(sims())!;
    expect(view.values.map((row) => row[0]).filter(Number.isFinite)).toEqual(NY);
    expect(view.values.map((row) => row[1]).filter(Number.isFinite)).toEqual(OY);
    expect(view.time).toEqual(GRID); // the rows stay: O was measured at the depths N was filled at
  });

  it("follows the exclusions: a dropped row's source number still finds its mask", () => {
    const view = measuredAnalysisData(sims(true, [2]))!; // depth 1 (a measured point of N) is excluded
    expect(view.time).not.toContain(1);
    expect(view.values.map((row) => row[0]).filter(Number.isFinite)).toEqual(NY.filter((_, i) => NX[i] !== 1));
  });

  it("is the very same object as the analysis view on an ordinary sheet", () => {
    const plain = sims(false);
    expect(measuredAnalysisData(plain)).toBe(plain.data);
    expect(blankFilledCells(plain.data, plain.data, null)).toBe(plain.data);
  });

  it("names the filled rows of a channel by position in the view", () => {
    const filled = [...filledPositions(sims().data, null, 0)];
    expect(filled.map((i) => GRID[i])).toEqual(GRID.filter((x) => !NX.includes(x)));
    expect(filledPositions(sims().data, null, 5).size).toBe(0);
  });
});

describe("pie", () => {
  it("draws N's seven measured values, not the twelve rows the sheet has a number in", () => {
    const picks = { labels: -1, values: [0], hole: 0 };
    const opts = { title: "t", filename: "f", colors: null };
    const before = buildPieRequest(sims().data, picks, opts).spec!.rings[0]; // what the old read gave
    expect(before).toHaveLength(filledN.length);
    const built = buildPieRequest(measuredAnalysisData(sims())!, picks, opts);
    expect(built.spec!.rings[0]).toEqual(NY);
    expect(built.spec!.labels).toHaveLength(NY.length);
  });
});

describe("ternary", () => {
  const picks = { a: 0, b: 1, c: 2, colorBy: null };
  const opts = { title: "t", filename: "f" };
  it("draws the four depths all three were measured at, not the filled depth between them", () => {
    expect(buildTernaryRequest(tern().data, picks, opts).spec!.data).toHaveLength(5); // the old read: depth 3 counted
    const rows = buildTernaryRequest(measuredAnalysisData(tern())!, picks, opts).spec!.data;
    expect(rows).toEqual([[10, 30, 60], [20, 20, 60], [40, 10, 50], [50, 5, 45]]);
  });
  it("draws nothing for two elements measured at different depths, never the rows filled for one of them", () => {
    expect(buildTernaryRequest(measuredAnalysisData(sims())!, { a: 0, b: 1, c: 0, colorBy: null }, opts).spec).toBeNull();
  });
});

describe("polar", () => {
  const POLAR = { yKeys: [0], seriesStyles: {}, seriesLabels: {}, showGrid: true, pageSetup: null, rowRange: null, polar: undefined } as never;
  const opts = { fmt: "svg", style: "default", dpi: 100, title: "" } as never;
  it("finds N's filled rows and leaves them out of the radial range", () => {
    const view = polarView(sims(), null);
    expect([...view.filled.get(0)!].map((i) => GRID[i])).toEqual(GRID.filter((x) => !NX.includes(x)));
    const range = polarRadialRange(view.data!.values, [0], view.filled);
    expect(range).toEqual([Math.min(...NY), Math.max(...NY)]); // the filled rows sit between measured ones: no change here ...
    const high = sims();
    high.data.values[3][0] = 1e30; // ... but a filled cell outside the measured values would stretch the old range
    expect(polarRadialRange(high.data.values, [0])[1]).toBe(1e30);
    expect(polarRadialRange(high.data.values, [0], polarView(high, null).filled)[1]).toBe(Math.max(...NY));
  });
  it("exports N with the rows filled for it named in skip_rows, and an ordinary sheet unchanged", () => {
    const spec = buildPolarFigureSpec(POLAR, sims(), "p", opts);
    expect(spec.series_styles![0]!.skip_rows!.map((i: number) => GRID[i])).toEqual(GRID.filter((x) => !NX.includes(x)));
    const plain = buildPolarFigureSpec(POLAR, sims(false), "p", opts);
    expect(plain.series_styles![0]).not.toHaveProperty("skip_rows");
  });
});
