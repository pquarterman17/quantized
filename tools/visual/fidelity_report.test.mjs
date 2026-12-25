import assert from "node:assert/strict";
import test from "node:test";

import { compareAxis, compareMarks } from "./fidelity_report.mjs";

const same = [[1, "1"], [10000, "10000"]];
const lines = (scale, lim) => {
  const out = [];
  compareAxis(out, "y", scale, lim, same, same);
  return out;
};

test("a log range is compared in decades", () => {
  assert.equal(lines({ min: 1, max: 10000, distr: 3 }, [40, 10000]).length, 1);
  assert.equal(lines({ min: 1, max: 10000, distr: 3 }, [1.001, 10000]).length, 0);
});

test("a reciprocal range is compared in 1/x", () => {
  const scale = { min: 1, max: 820, distr: 100, kind: "reciprocal", offset: 0 };
  assert.equal(lines(scale, [3, 820]).length, 1);
  assert.equal(lines(scale, [1, 8000]).length, 0);
});

test("a probability range is compared in probits", () => {
  const scale = { min: 0.01, max: 99.9, distr: 100, kind: "percent" };
  assert.equal(lines(scale, [0.3, 99.9]).length, 1);
  assert.equal(lines(scale, [0.01, 99.9]).length, 0);
});

test("a linear range keeps the 0.5 % rule and reads either order", () => {
  assert.equal(lines({ min: 0, max: 100, distr: 1 }, [100, 0.4]).length, 0);
  assert.equal(lines({ min: 0, max: 100, distr: 1 }, [1, 100]).length, 1);
});

test("a date axis compares tick marks, text where both label one, and which ticks are labelled", () => {
  const screen = [[1, "a"], [2, null], [3, "c"]];
  const run = (exported) => {
    const out = [];
    compareMarks(out, "x", screen, exported);
    return out;
  };
  assert.deepEqual(run([[1, "a"], [2, ""], [3, "c"]]), []);
  assert.equal(run([[1, "a"], [3, "c"]]).length, 1);
  assert.deepEqual(run([[1, "a"], [2, ""], [3, ""]]), ["x labels screen 2/3 export 1/3"]);
  assert.deepEqual(run([[1, "a"], [2, "b"], [3, "c"]]), ["x labels screen 2/3 export 3/3"]);
  assert.deepEqual(run([[1, ""], [2, "b"], [3, ""]]), ["x labels screen 2/3 export 1/3"]);
  assert.deepEqual(run([[1, ""], [2, ""], [3, ""]]), ["x labels screen 2/3 export 0/3"]);
  assert.equal(run([[1, "a"], [2, ""], [3, "d"]]).length, 1);
});
