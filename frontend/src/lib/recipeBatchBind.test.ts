// A recipe run over many files binds EACH file's columns before any step runs (the Pipeline "Batch…" bug:
// the fit read a bare column index, so the wrong column, a column in other units, or a straight line were
// "fitted" with no flag).

import { describe, expect, it } from "vitest";

import { makeStep } from "./pipeline";
import { bindForBatch, UNRECORDED_NOTE } from "./recipeBatchBind";
import { deriveExpectations } from "./recipeExpect";
import type { Dataset } from "./types";

const file = (name: string, x: [string, string], cols: [string, string][]): Dataset => ({
  id: name,
  name,
  data: {
    time: [0, 1, 2],
    values: [0, 1, 2].map(() => cols.map(() => 1)),
    labels: cols.map((c) => c[0]),
    units: cols.map((c) => c[1]),
    metadata: { x_column_name: x[0], x_column_unit: x[1] },
  },
});

const STEPS = [
  makeStep("correction", "Corrections", "", { params: { yOff: 2 } }),
  makeStep("fit", "Fit Gaussian", "", { model: "Gaussian", yKey: 0, xKey: null }),
];
const A = file("A_peak.csv", ["x", "mm"], [["signal", "cts"]]);
const RECIPE = { steps: STEPS, expects: deriveExpectations(STEPS, A) };
const IDS = new Set<string>();

describe("what a recipe records", () => {
  it("records the channel the steps read and X (name and unit)", () => {
    expect(RECIPE.expects).toMatchObject({ columns: [{ name: "signal", unit: "cts", required: true }], x: { name: "x", unit: "mm" } });
  });

  it("a correction nothing else reads a channel after needs every recorded channel", () => {
    const two = file("two", ["x", "mm"], [["a", "cts"], ["b", "V"]]);
    const e = deriveExpectations([makeStep("correction", "c", "", { params: { yOff: 1 } })], two);
    expect(e.columns.map((c) => c.required)).toEqual([true, true]);
    expect(e.x).toBeUndefined(); // a y offset does not read X
  });
});

describe("bindForBatch, by name", () => {
  it("binds the right column when another one is in front, and lays the file out like the recording", () => {
    const b = bindForBatch(RECIPE, file("B", ["x", ""], [["noise", "cts"], ["signal", "cts"]]), IDS);
    expect(b.refusal).toBeNull();
    expect(b.bindings).toEqual([1]);
    expect(b.conform).toBe(true);
    expect(b.notes.join(" ")).toContain("x states no unit");
  });

  it("refuses a column in another unit, naming both, and X in another unit", () => {
    const b = bindForBatch(RECIPE, file("C", ["x", "cm"], [["signal", "kcts"]]), IDS);
    expect(b.refusal).toContain("needs signal (cts); this file has signal (kcts)");
    expect(b.refusal).toContain("needs X column x (mm); this file has X column x (cm)");
  });

  it("refuses a file without the column and lists what it has", () => {
    const b = bindForBatch(RECIPE, file("D", ["T", "K"], [["R", "ohm"]]), IDS);
    expect(b.refusal).toContain("needs signal (cts); this file has T (K), R (ohm)");
  });

  it("refuses a different X name", () => {
    expect(bindForBatch(RECIPE, file("E", ["T", "mm"], [["signal", "cts"]]), IDS).refusal).toContain("this file has X column T (mm)");
  });

  it("refuses a column present twice", () => {
    const b = bindForBatch(RECIPE, file("F", ["x", "mm"], [["signal", "cts"], ["Signal", "cts"]]), IDS);
    expect(b.refusal).toContain("“signal” 2 times (columns 1, 2)");
  });

  it("runs a matching file as it is", () => {
    const b = bindForBatch(RECIPE, file("G", ["x", "mm"], [["signal", "cts"]]), IDS);
    expect(b).toMatchObject({ refusal: null, conform: false, matching: "name" });
  });
});

describe("bindForBatch, by position", () => {
  it("uses the recorded position though the name differs, and still compares units", () => {
    const ok = bindForBatch(RECIPE, file("H", ["T", "mm"], [["R", "cts"]]), IDS, "position");
    expect(ok).toMatchObject({ refusal: null, matching: "position" });
    expect(ok.notes[0]).toContain("“R” as “signal”");
    expect(bindForBatch(RECIPE, file("I", ["T", "mm"], [["R", "kcts"]]), IDS, "position").refusal).toContain("signal (cts); this file has R (kcts)");
  });

  it("refuses a file with too few columns", () => {
    const two = { steps: STEPS, expects: { ...RECIPE.expects, columns: [{ name: "a", unit: "", required: false }, { name: "signal", unit: "cts", required: true }] } };
    expect(bindForBatch(two, file("J", ["x", "mm"], [["signal", "cts"]]), IDS, "position").refusal).toContain("needs at least 2 columns (matched by position); this file has 1");
  });
});

describe("a recipe saved before X was recorded", () => {
  it("says on the row that X was not compared", () => {
    const { x: _x, ...old } = RECIPE.expects!;
    const b = bindForBatch({ steps: STEPS, expects: old }, file("M", ["anything", "cm"], [["signal", "cts"]]), IDS);
    expect(b.refusal).toBeNull();
    expect(b.notes).toContain("X was not recorded, so it was not compared");
  });
});

describe("a recipe with no recorded input", () => {
  const bare = { steps: [makeStep("fit", "Fit", "", { model: "Gaussian", yKey: 1, xKey: null })] };

  it("runs by position and says so on every row", () => {
    const b = bindForBatch(bare, file("K", ["x", ""], [["a", ""], ["b", ""]]), IDS);
    expect(b).toMatchObject({ refusal: null, matching: "position (no recorded names)", notes: [UNRECORDED_NOTE] });
  });

  it("refuses a file with fewer columns than the steps address", () => {
    expect(bindForBatch(bare, file("L", ["x", ""], [["a", ""]]), IDS).refusal).toContain("needs at least 2 columns");
  });
});
