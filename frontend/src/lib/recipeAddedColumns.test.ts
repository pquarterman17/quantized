// A recipe that adds columns finds them right after the recording input's width. A file of another width must be
// laid out like the recording first (or, for a recipe that never recorded its width, be refused).
import { describe, expect, it } from "vitest";

import { bindForBatch, conformForBatch } from "./recipeBatchBind";
import { deriveExpectations, type RecipeExpectations } from "./recipeExpect";
import { makeStep } from "./pipeline";
import type { Dataset } from "./types";

const sheet = (labels: string[], formulas: string[] = []): Dataset => ({
  id: "d",
  name: "d",
  data: { time: [0, 1], values: [labels.map((_, i) => i), labels.map((_, i) => i + 1)], labels, units: labels.map(() => ""), metadata: {} },
  ...(formulas.length ? { formulas: formulas.map((name) => ({ name, expr: "A" })) } : {}),
});

const STEPS = [
  makeStep("expression", "s", "", { name: "s", expr: "A+B" }),
  makeStep("fit", "fit", "", { model: "Linear", yKey: 2, p0: null }),
];
const bind = (expects: RecipeExpectations, ds: Dataset) => bindForBatch({ steps: STEPS, expects }, ds, new Set());

describe("a recipe that adds columns, on a file of another width", () => {
  const recorded = deriveExpectations(STEPS, sheet(["a", "b", "s"], ["s"]));

  it("records the whole width of its input", () => {
    expect(recorded.fullWidth).toBe(true);
    expect(recorded.columns.map((c) => c.name)).toEqual(["a", "b"]);
  });

  it("leaves an extra column out of the working copy", () => {
    const wide = sheet(["a", "b", "junk"]);
    const b = bind(recorded, wide);
    expect([b.refusal, b.conform]).toEqual([null, true]);
    expect(conformForBatch({ steps: STEPS, expects: recorded }, wide.data, b).data.labels).toEqual(["a", "b"]);
  });

  it("runs the recording sheet, which already holds the added column, as before", () => {
    const b = bind(recorded, sheet(["a", "b", "s"], ["s"]));
    expect([b.refusal, b.conform]).toEqual([null, false]);
  });

  it("refuses an older recipe's shifted position instead of reading the file's own column", () => {
    const { fullWidth: _, ...old } = recorded;
    expect(bind(old, sheet(["a", "b", "junk"])).refusal).toMatch(/column the recipe adds/);
    expect(bind(old, sheet(["a", "b"])).refusal).toBeNull();
  });

  it("refuses an older recipe's file one column wider, where another added column is at the position", () => {
    const steps = [makeStep("expression", "s", "", { name: "s", expr: "A+B" }), makeStep("expression", "t", "", { name: "t", expr: "E*2" }), makeStep("fit", "fit", "", { model: "Linear", yKey: 5, p0: null })];
    const expects = { columns: ["a", "b"].map((name) => ({ name, unit: "", required: true })), metadata: [] };
    const run = (labels: string[]) => bindForBatch({ steps, expects }, sheet(labels), new Set()).refusal;
    expect(run(["a", "b", "c", "d"])).toBeNull();
    expect(run(["a", "b", "c", "d", "e"])).toMatch(/column the recipe adds/);
    expect(run(["a", "b", "c"])).toMatch(/column the recipe adds/);
  });

  it("keeps a file's own columns when no step reads an added one", () => {
    const steps = [STEPS[0], makeStep("fit", "fit", "", { model: "Linear", yKey: 0, p0: null })];
    const expects = deriveExpectations(steps, sheet(["a", "b", "s"], ["s"]));
    expect(expects.fullWidth).toBeUndefined();
    const b = bindForBatch({ steps, expects }, sheet(["a", "b", "own"]), new Set());
    expect([b.refusal, b.conform]).toEqual([null, false]);
    const swapped = sheet(["b", "own", "a"]);
    const moved = bindForBatch({ steps, expects }, swapped, new Set());
    expect(conformForBatch({ steps, expects }, swapped.data, moved).data.labels).toEqual(["a", "b", "own"]);
  });

  it("follows columns through a resample: what a later step reads is required, in its place", () => {
    const resample = makeStep("transform", "r", "", { op: "resample", mode: "n_points", nPoints: 5, method: "linear" });
    const read = [resample, makeStep("fit", "fit", "", { model: "Linear", yKey: 1, p0: null })];
    expect(deriveExpectations(read, sheet(["a", "b"])).columns.map((c) => c.required)).toEqual([false, true]);
    const steps = [resample, ...STEPS];
    const expects = deriveExpectations(steps, sheet(["a", "b"]));
    const wide = sheet(["b", "a", "own"]);
    const b = bindForBatch({ steps, expects }, wide, new Set());
    expect([expects.fullWidth, b.refusal, b.conform]).toEqual([true, null, true]);
    expect(conformForBatch({ steps, expects }, wide.data, b).data.labels).toEqual(["a", "b"]);
  });

  it("does not take an older recipe's clean-data column for an added one", () => {
    const steps = [makeStep("expression", "d", "", { name: "d", expr: "A*2" }), makeStep("transform", "fill", "", { op: "fillmissing", method: "linear", channels: [1] })];
    const expects = { columns: [{ name: "a", unit: "", required: true }], metadata: [] };
    expect(bindForBatch({ steps, expects }, sheet(["a", "b", "c"]), new Set()).refusal).toBeNull();
  });

  it("counts a column once when an edit records its name again", () => {
    const add = makeStep("expression", "d", "", { name: "d", expr: "A" });
    const read = makeStep("fit", "fit", "", { model: "Linear", yKey: 2, p0: null });
    const e = deriveExpectations([add, { ...add, id: "2" }, read], sheet(["a", "b", "d"], ["d"]));
    expect(e.columns.map((c) => c.name)).toEqual(["a", "b"]);
  });

  it("binds a sheet the correction already ran on by the file's own units, and never stacks it", () => {
    const steps = [makeStep("correction", "c", "", { params: { isMag: true } }), makeStep("fit", "f", "", { model: "Linear", yKey: 0, p0: null })];
    const file = sheet(["a", "b"]).data;
    const corrected: Dataset = { id: "d", name: "d", raw: { ...file, units: ["emu", ""] }, data: { ...file, units: ["emu/g", ""] }, corrections: { isMag: true } };
    const expects = deriveExpectations(steps, corrected);
    expect(bindForBatch({ steps, expects }, corrected, new Set()).refusal).toBeNull();
    const reordered = { ...expects, columns: [{ name: "b", unit: "", required: false }, { name: "a", unit: "emu", required: true }] };
    expect(bindForBatch({ steps, expects: reordered }, corrected, new Set()).refusal).toMatch(/reset its corrections/);
  });
});
