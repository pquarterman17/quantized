import { describe, expect, it } from "vitest";

import { heldOrTied } from "./fitIllDetermined";
import { parseFitParams, rowsAreDefault, rowsFromFitSpec, rowsFromModel, autoStartRows } from "./fitParams";
import { fitSpecFromStepParams } from "./fitStepDecode";
import { fitStepParams } from "./fitStepParams";
import { parseFitSpec } from "./fitSpecParse";
import { fitStartArgs } from "./pipelineFitArgs";
import type { FitModel } from "./types";

const model = { name: "Linear", paramNames: ["a", "b"], p0: [1, 0], lb: [null, null], ub: [null, null] } as unknown as FitModel;
const rows = () => rowsFromModel(model).map((r, i) => (i === 1 ? { ...r, tie: " 2*a ", min: "9", max: "1" } : r));

describe("tied parameters", () => {
  it("sends one expression per parameter and ignores the tied row's start and bounds", () => {
    const p = parseFitParams(rows(), model);
    expect(p.error).toBeUndefined();
    expect(p.constraints).toEqual(["", "2*a"]);
    expect(p.lower[1]).toBe(-Infinity);
    expect(rowsAreDefault(rows(), model)).toBe(false);
    expect(autoStartRows(rows(), model)).toEqual([0]);
    expect(parseFitParams(rowsFromModel(model), model).constraints).toBeUndefined();
  });

  it("survives the saved fit, the pipeline step and the exported script", () => {
    const spec = { model: "Linear", yKey: 0, xKey: null, p0: [1, 0], constraints: ["", "2*a"] };
    expect(parseFitSpec(spec)?.constraints).toEqual(["", "2*a"]);
    const step = fitStepParams("Linear", spec);
    expect(fitSpecFromStepParams(step).constraints).toEqual(["", "2*a"]);
    expect(fitStartArgs(step, (v) => JSON.stringify(v))).toContain('constraints=["","2*a"]');
    expect(rowsFromFitSpec(model, spec)[1]!.tie).toBe("2*a");
  });

  it("does not report a tie's exact correlation as the data's", () => {
    expect(heldOrTied([true, false, false], ["", "2*a", ""])).toEqual([true, true, false]);
    expect(heldOrTied(undefined, undefined)).toBeUndefined();
  });
});
