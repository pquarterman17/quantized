// A saved fit reloads with its recorded numbers (item 9): ExpGrow2 gained Origin's
// t1, t2 > 0 as the table's pre-filled minimums, and Sine keeps the registry's
// positional parameter order, which every persisted list indexes.

import { describe, expect, it } from "vitest";

import { FIT_MODEL_EXPRS } from "./derivedFitModels";
import { rowsAreDefault, rowsFromFitSpec, rowsFromModel } from "./fitParams";
import type { FitModel, FitSpec } from "./types";

const expGrow2 = {
  name: "ExpGrow2",
  category: "Exponential",
  paramNames: ["y0", "x0", "A1", "t1", "A2", "t2"],
  nParams: 6,
  p0: [0, 0, 1, 1, 1, 2],
  lb: [null, null, null, 0, null, 0],
  ub: [null, null, null, null, null, null],
} as unknown as FitModel;

describe("a fit saved before ExpGrow2 had t > 0", () => {
  it("with no recorded recipe reopens as the untouched table (nothing is sent)", () => {
    const spec: FitSpec = { model: "ExpGrow2", params: [0.5, 1, 1, 2, 0.3, -1.5] };
    expect(rowsAreDefault(rowsFromFitSpec(expGrow2, spec), expGrow2)).toBe(true);
  });

  it("keeps recorded open bounds (a null is unbounded, not the new minimum)", () => {
    const spec: FitSpec = {
      model: "ExpGrow2", p0: [0.4, 1, 1.1, 2.1, 0.25, -1.4],
      lower: [null, null, null, null, null, null], upper: [null, null, null, null, null, null],
    };
    const rows = rowsFromFitSpec(expGrow2, spec);
    expect(rows.map((r) => r.min)).toEqual(["", "", "", "", "", ""]);
    expect(rows[5]!.start).toBe("-1.4");
  });

  it("a new fit's table pre-fills Origin's minimums", () => {
    expect(rowsFromModel(expGrow2).map((r) => r.min)).toEqual(["", "", "", "0", "", "0"]);
  });
});

describe("Sine's persisted positional order", () => {
  it("is xc, w, A, y0 in the transcription worksheet formulas index", () => {
    expect(FIT_MODEL_EXPRS.Sine!.params).toEqual(["xc", "w", "A", "y0"]);
    expect(FIT_MODEL_EXPRS.Sine!.expr).toBe("p3 + p2*sin(pi*(x - p0)/p1)");
  });
});
