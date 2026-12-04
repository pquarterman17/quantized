// The connect kinds (spline, monotone, B-spline, segments), screen == export, pinned as a SHARED wire fixture
// (`tests/fixtures/wire/connect_paths.json`): per kind and per data shape, the refusal and the sampled curve
// `lib/connectCurve.ts` draws. The Python twin (`calc/figure_connect.py`, scipy for the fitted kinds) must
// produce the same points within a small tolerance (`tests/test_export_connect_paths.py`).
//
// Regenerate only after a DELIBERATE rule change:
//   CONNECT_FIXTURE_WRITE=1 npx vitest run src/lib/connectCurveFixture.test.ts

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { connectDense, connectRefusal, MAX_FITTED_ROWS, SUBSTEPS } from "./connectCurve";
import { CONNECT_KINDS } from "./connectKinds";

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "tests", "fixtures", "wire", "connect_paths.json");
const N = NaN;

interface Shape { name: string; x: number[]; y: number[] }
const SHAPES: Shape[] = [
  { name: "smooth ascending", x: [0, 1, 2, 3, 4, 5, 6], y: [0, 1, 0.5, 2, 1.5, 3, 2] },
  { name: "descending X", x: [6, 5, 4, 3, 2, 1, 0], y: [2, 3, 1.5, 2, 0.5, 1, 0] },
  { name: "a gap in the middle", x: [0, 1, 2, 3, 4, 5, 6, 7], y: [0, 1, 0.5, N, 1.5, 3, 2, 2.5] },
  { name: "a missing X", x: [0, 1, 2, N, 4, 5, 6, 7], y: [0, 1, 0.5, 2, 1.5, 3, 2, 2.5] },
  { name: "unsorted X (a loop)", x: [0, 2, 4, 3, 1, 0.5], y: [0, 1, 0, -1, -2, -0.5] },
  { name: "repeated X", x: [0, 1, 1, 2, 3], y: [0, 1, 2, 1, 0] },
  { name: "log-spaced X, strong curvature", x: [1, 10, 100, 1000, 10000], y: [1, 1.2, 5, 5.5, 20] },
  { name: "a step: flat, then a jump", x: [0, 1, 2, 3, 4, 5], y: [0, 0, 0, 10, 10, 10] },
  { name: "two rows", x: [0, 1], y: [0, 1] },
  { name: "three rows", x: [0, 1, 3], y: [0, 2, 1] },
  { name: "an isolated row between gaps", x: [0, 1, 2, 3, 4, 5, 6], y: [0, 1, 2, N, 5, N, 7] },
];

const num = (v: number) => (Number.isFinite(v) ? v : null);

function record(kind: (typeof CONNECT_KINDS)[number], s: Shape) {
  const refusal = connectRefusal(kind, s.x, s.y);
  const d = connectDense(kind, s.x, s.y);
  return {
    kind,
    shape: s.name,
    x: s.x.map(num),
    y: s.y.map(num),
    refusal,
    dense: d && { x: Array.from(d.x, num), y: Array.from(d.y, num), knots: d.knots },
  };
}

const cases = CONNECT_KINDS.flatMap((k) => SHAPES.map((s) => record(k, s)));
const want = {
  rule: "Each connect kind is computed in data space and sampled SUBSTEPS times a segment, runs split at rows with no finite X or Y, separated by one NaN row (null here). The canvas (lib/connectCurve.ts) and the export (calc/figure_connect.py) produce the same points; a refused curve (null dense) is drawn straight in row order.",
  substeps: SUBSTEPS,
  cases,
};

describe("connect kinds: the shared wire fixture", () => {
  it("matches the recorded fixture", () => {
    if (process.env.CONNECT_FIXTURE_WRITE) writeFileSync(FIXTURE, `${JSON.stringify(want, null, 2)}\n`);
    const have = JSON.parse(readFileSync(FIXTURE, "utf-8")) as typeof want;
    expect(JSON.parse(JSON.stringify(want))).toEqual(have);
  });

  it("refuses the way the export does", () => {
    const get = (k: string, n: string) => cases.find((c) => c.kind === k && c.shape === n)!;
    expect(get("spline", "unsorted X (a loop)").refusal).toBe("loop");
    expect(get("monotone", "repeated X").refusal).toBe("loop");
    expect(get("bspline", "unsorted X (a loop)").refusal).toBeNull(); // parametric: any X order
    expect(get("bspline", "repeated X").dense).not.toBeNull();
    expect(get("segments2", "unsorted X (a loop)").dense!.x.length).toBeGreaterThan(0);
    expect(get("spline", "descending X").refusal).toBeNull();
  });

  it("a gap breaks every kind with one NaN row", () => {
    for (const k of CONNECT_KINDS) {
      const c = cases.find((r) => r.kind === k && r.shape === "a gap in the middle")!;
      expect(c.dense!.x.filter((v) => v === null).length, k).toBeGreaterThanOrEqual(1);
    }
  });

  it("monotone never overshoots a step; a natural spline does", () => {
    const step = (k: string) => cases.find((c) => c.kind === k && c.shape === "a step: flat, then a jump")!.dense!.y as number[];
    expect(Math.min(...step("monotone"))).toBeGreaterThanOrEqual(-1e-12);
    expect(Math.max(...step("monotone"))).toBeLessThanOrEqual(10 + 1e-12);
    expect(Math.min(...step("spline"))).toBeLessThan(-0.1);
  });

  it("a B-spline starts and ends on the first and last row and passes no other", () => {
    const c = cases.find((r) => r.kind === "bspline" && r.shape === "smooth ascending")!.dense!;
    expect([c.x[0], c.y[0]]).toEqual([0, 0]);
    expect(c.x.at(-1)).toBeCloseTo(6, 12);
    expect(c.y.at(-1)).toBeCloseTo(2, 12);
    expect(c.knots).toEqual([]);
  });

  it("segments join rows only inside their group, by row index", () => {
    const d = connectDense("segments2", [0, 1, 2, 3, 4], [0, 1, 2, 3, 4])!;
    expect(Array.from(d.x)).toEqual([0, 1, NaN, 2, 3, NaN, 4]);
    const e = connectDense("segments3", [0, 1, 2, 3, 4, 5, 6], [0, 1, N, 3, 4, 5, 6])!; // a gap at row 2 removes only that row
    expect(Array.from(e.x)).toEqual([0, 1, NaN, 3, 4, 5, NaN, 6]);
  });

  it("refuses a fitted kind above the row cap and never a segment kind", () => {
    const n = MAX_FITTED_ROWS + 1;
    const x = Array.from({ length: n }, (_, i) => i);
    expect(connectRefusal("spline", x, x)).toBe("long");
    expect(connectRefusal("bspline", x, x)).toBe("long");
    expect(connectRefusal("segments2", x, x)).toBeNull();
  });
});
