// Every transform that addresses columns by position is checked for them: a batch requires them by name, and
// Repeat last action refuses a sheet that holds another quantity there.
import { describe, expect, it } from "vitest";

import { inputColumnRefs } from "./recipeExpect";
import { meaningRefusal } from "./repeatGuards";
import { makeStep } from "./pipeline";
import type { TransformParams } from "./transformRun";
import type { Dataset } from "./types";

const sheet = (id: string, labels: string[]): Dataset => ({
  id, name: id, data: { time: [0, 1], values: [[1, 2, 3], [4, 5, 6]], labels, units: ["", "", ""], metadata: {} },
});

const CASES: TransformParams[] = [
  { op: "fillmissing", method: "linear", channels: [1] },
  { op: "standardize", method: "zscore", channels: [1] },
  { op: "dedupe", keys: [1], keep: "first" },
  { op: "sigop", method: "ifft", channels: [], args: { magnitudeChannel: 1, phaseChannel: 2 } },
  { op: "stack", channels: [1] },
];

describe("the columns a recorded transform reads", () => {
  it.each(CASES)("$op", (p) => {
    const refs = inputColumnRefs([makeStep("transform", "t", "", { ...p })]);
    expect(refs.cols.has(1)).toBe(true);
    expect(meaningRefusal(p, sheet("a", ["u", "v", "w"]), sheet("b", ["v", "u", "w"]))).toMatch(/column B is u/);
  });
});
