// The spline connect of main, pinned: for an ascending X (with or without gaps, and for a descending one's refusal and
// run structure) the curve now drawn is the SAME NUMBERS, to the last digit, as the code on main produced. The connect kinds'
// refactor must not move a spline of an existing figure.
import { describe, expect, it } from "vitest";

import { splineDense as legacy, splineRefusal as legacyRefusal } from "./cubicSpline.legacyMain.testkit";
import { connectDense, functionRefusal } from "./connectCurve";

const N = NaN;
const same = (a: Float64Array, b: Float64Array) => {
  expect(a.length).toBe(b.length);
  for (let i = 0; i < a.length; i++) expect(Object.is(a[i], b[i]), `row ${i}: ${a[i]} vs ${b[i]}`).toBe(true);
};

describe("connect: spline is main's spline", () => {
  const xs = Array.from({ length: 40 }, (_, i) => i * 0.37 + (i % 3) * 0.01);
  const ys = xs.map((x) => Math.sin(x) * 3 + x / 7);
  it("ascending, no gaps: identical to the last digit", () => {
    const a = legacy(xs, ys)!;
    const b = connectDense("spline", xs, ys)!;
    same(a.x, b.x);
    same(a.y, b.y);
    expect(b.knots).toEqual(a.knots);
  });

  it("ascending with gaps (a gap already split the fit on main, screen and export): identical", () => {
    const y = ys.map((v, i) => (i === 10 || i === 11 || i === 25 ? N : v));
    const a = legacy(xs, y)!;
    const b = connectDense("spline", xs, y)!;
    same(a.x, b.x);
    same(a.y, b.y);
    expect(b.knots).toEqual(a.knots);
    expect(Array.from(b.x).filter(Number.isNaN)).toHaveLength(2); // two gaps, two NaN rows
  });

  it("refuses exactly what main refused", () => {
    for (const [x, y] of [[[0, 2, 1, 3], [0, 1, 2, 3]], [[0, 1, 1, 2], [0, 1, 2, 3]], [[3, 2, 1, 0], [0, 1, 2, 3]], [[0, 1], [0, 1]]] as [number[], number[]][]) {
      expect(functionRefusal(x, y)).toBe(legacyRefusal(x, y));
    }
  });

  it("a descending X was already fitted on main: same curve, sampled at the export's positions now", () => {
    const x = [...xs].reverse();
    const y = [...ys].reverse();
    const a = legacy(x, y)!;
    const b = connectDense("spline", x, y)!;
    expect(b.x.length).toBe(a.x.length);
    expect(b.knots).toEqual(a.knots); // the rows sit at the same places
    // the curve is the same function of X: every new sample lies on the old polyline within the sampling error
    let worst = 0;
    for (let i = 0; i < b.x.length; i++) {
      let j = 0;
      while (j < a.x.length - 2 && a.x[j + 1] > b.x[i]) j++;
      const t = (b.x[i] - a.x[j]) / (a.x[j + 1] - a.x[j]);
      worst = Math.max(worst, Math.abs(b.y[i] - (a.y[j] + t * (a.y[j + 1] - a.y[j]))));
    }
    expect(worst).toBeLessThan(0.02);
  });
});
