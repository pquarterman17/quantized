import { describe, expect, it } from "vitest";

import { buildDense, denseAffine, denseGrid, denseMatchesRows, denseRuns, placeDense, placeDenseOverlay, DENSE_MAX_ROWS, DENSE_POINTS } from "./fitDense";

const model = (x: number): number => 3 * Math.exp(-x / 2.5) + 0.4; // Exponential Decay A=3, tau=2.5, C=0.4
const xs = Array.from({ length: 40 }, (_v, i) => 0.2 + i * 0.25);
const ys = xs.map(model);

async function fitted(rowX: (number | null)[] = xs, rowY: (number | null)[] = ys) {
  const d = await buildDense(rowX, rowY, undefined, async (g) => ({ y: g.map(model) }));
  if (!d) throw new Error("no dense");
  return d;
}

describe("denseGrid", () => {
  it("is ascending, spans the finite rows exactly, and holds the data X", () => {
    const g = denseGrid(xs, ys)!;
    expect(g[0]).toBe(xs[0]);
    expect(g[g.length - 1]).toBe(xs[xs.length - 1]);
    expect(g.every((v, i) => i === 0 || v > g[i - 1]!)).toBe(true);
    expect(g.length).toBeGreaterThan(DENSE_POINTS);
    for (const x of xs) expect(g).toContain(x);
  });
  it("adds log spacing only on a positive span", () => {
    const pos = denseGrid([1, 10], [1, 2])!;
    const mixed = denseGrid([-1, 10], [1, 2])!;
    expect(pos.filter((v) => v < 1.1).length).toBeGreaterThan(mixed.filter((v) => v < 0).length / 4);
    expect(pos.some((v) => Math.abs(v - Math.sqrt(10)) < 1e-12)).toBe(true); // the log midpoint
  });
  it("keeps the rows of a fit that is already dense, or has no span", () => {
    const n = DENSE_MAX_ROWS + 1;
    expect(denseGrid(Array.from({ length: n }, (_v, i) => i), Array.from({ length: n }, () => 1))).toBeNull();
    expect(denseGrid([1], [1])).toBeNull();
    expect(denseGrid([1, 1], [1, 2])).toBeNull();
  });
  it("covers only rows with a finite value", () => {
    const g = denseGrid([0, 1, 2, 3], [null, 1, 2, null])!;
    expect(g[0]).toBe(1);
    expect(g[g.length - 1]).toBe(2);
  });
});

describe("buildDense", () => {
  it("equals the model at every grid point (1e-9) and at the data rows exactly", async () => {
    const d = await fitted();
    d.x.forEach((x, i) => expect(Math.abs((d.y[i] as number) - model(x))).toBeLessThan(1e-9));
    xs.forEach((x, r) => expect(d.y[d.x.indexOf(x)]).toBe(ys[r]));
    expect(denseMatchesRows(d)).toBe(true);
  });
  it("refuses an evaluator that answers the wrong number of values", async () => {
    expect(await buildDense(xs, ys, undefined, async () => ({ y: [1] }))).toBeNull();
    expect(await buildDense(xs, ys, undefined, async () => null)).toBeNull();
  });
  it("does not match rows from another fit", async () => {
    const d = await fitted();
    expect(denseMatchesRows({ ...d, rowY: ys.map((v) => v + 1e-3) })).toBe(false);
  });
});

describe("denseAffine", () => {
  it("finds a decade offset and a rescale, and the identity", () => {
    expect(denseAffine(ys, ys)).toEqual([1, 0]);
    const a = denseAffine(ys, ys.map((v) => v * 100))!;
    expect(a[0]).toBeCloseTo(100, 9);
    const b = denseAffine(xs, xs.map((v) => -2 * v + 7))!;
    expect(b[0]).toBeCloseTo(-2, 9);
    expect(b[1]).toBeCloseTo(7, 9);
  });
  it("refuses a column that is not an affine copy", () => {
    expect(denseAffine(ys, ys.map((v, i) => (i === 5 ? v + 1 : v)))).toBeNull();
    expect(denseAffine(ys, ys.map((v) => v * v))).toBeNull();
    expect(denseAffine([1, null, 3], [1, 2, 3])).toBeNull(); // a value the curve never had
  });
  it("lets the plot hide rows", () => {
    expect(denseAffine(ys, ys.map((v, i) => (i % 2 ? null : v)))).toEqual([1, 0]);
  });
});

describe("denseRuns / placeDense", () => {
  it("breaks at a gap row and cuts to a window, as the rows are drawn", async () => {
    const d = await fitted();
    const hole = ys.map((v, i) => (i === 20 ? null : v));
    const runs = denseRuns(xs, hole, d.x)!;
    expect(runs).toHaveLength(2);
    const [[, end0], [start1]] = runs as [[number, number], [number, number]];
    expect(d.x[end0 - 1]).toBeLessThan(xs[20]!);
    expect(d.x[start1]).toBeGreaterThan(xs[20]!);
    const windowed = ys.map((v, i) => (i < 10 || i > 30 ? null : v));
    const [[a, b]] = denseRuns(xs, windowed, d.x)!;
    expect(d.x[a]).toBe(xs[10]);
    expect(d.x[b - 1]).toBe(xs[30]);
  });
  it("goes on across a dropped row (`undefined`), unlike a gap (`null`), and still ends where the rows end", async () => {
    const d = await fitted();
    const dropped = ys.map((v, i) => (i === 20 || i === 21 ? undefined : i === 0 ? null : v));
    const runs = denseRuns(xs, dropped as (number | null)[], d.x)!;
    expect(runs).toHaveLength(1); // one curve over the two dropped rows
    const [[a, b]] = runs as [[number, number]];
    expect(d.x[a]).toBe(xs[1]); // row 0 is a gap at the start: the curve begins at the first row that has a value
    expect(d.x[b - 1]).toBe(xs[39]);
    expect(d.x.slice(a, b).filter((x) => x > xs[20]! && x < xs[21]!).length).toBeGreaterThan(5); // and is drawn over them
  });
  it("maps through an offset, a reversed X, and refuses a foreign column", async () => {
    const d = await fitted();
    const p = placeDense(d, d.y, d.rowY, xs, ys.map((v) => v * 10))!;
    expect(p.y[3]).toBeCloseTo((d.y[3] as number) * 10, 9);
    const r = placeDense(d, d.y, d.rowY, xs.map((v) => 100 - v), ys)!;
    expect(r.x.every((v, i) => i === 0 || v > r.x[i - 1]!)).toBe(true);
    expect(placeDense(d, d.y, d.rowY, xs, ys.map((v) => v * v))).toBeNull();
  });
  it("places an overlay all-or-nothing", async () => {
    const d = { ...(await fitted()) };
    d.edges = [{ y: d.y.map((v) => (v as number) - 1), rowY: ys.map((v) => v - 1) }];
    expect(placeDenseOverlay(d, 1, (k) => (k < 0 ? ys : ys.map((v) => v - 1)), xs)?.size).toBe(2);
    expect(placeDenseOverlay(d, 1, (k) => (k < 0 ? ys : ys.map((v) => v * v)), xs)).toBeNull();
    expect(placeDenseOverlay(d, 2, () => ys, xs)).toBeNull();
  });
});
