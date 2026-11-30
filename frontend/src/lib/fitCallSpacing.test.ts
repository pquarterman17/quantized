// The app's fit()/fitval() guards and the script exporter share ONE pattern (lib/fitCallPattern.ts), so a space
// before "(" cannot make the app apply a column the exported script then refuses (bug hunt 27, F2).

import { describe, expect, it } from "vitest";

import "./formulaRefs"; // the lazy formula extension
import { FIT_CALL_RE } from "./fitCallPattern";
import { FIT_REF, inlineFitConstants } from "./pipelineFitRefs";
import { evaluateFormula } from "./setColumnValues";
import type { Dataset } from "./types";

const sheet: Dataset = { id: "in", name: "z.csv", data: { time: [1, 2, 3], values: [[5], [6], [7]], labels: ["R"], units: ["Ω"], metadata: { xUnit: "Hz" } } };

const FORMS = [
  'if(1, 5, fit("Gauss").A)',
  'if(1, 5, fit ("Gauss").A)',
  'if(1, 5, fit\t("Gauss", "A"))',
  'if(1, 5, fitval ("Gauss", x))',
  'if(1, 5, fitval  ("Gauss", x))',
  'fitval ("Gauss", x)',
  'fit ("Gauss", "A")',
];

describe("a space before the call's parenthesis", () => {
  it("is one pattern for the app guards and the exporter", () => {
    expect(FIT_REF).toBe(FIT_CALL_RE);
  });

  it("is refused by the formula evaluator AND the script export, for every spaced form", () => {
    for (const e of FORMS) {
      expect(evaluateFormula(sheet, [sheet], e), e).toMatchObject({ argument: true, error: expect.stringContaining("no saved fit") });
      expect("problem" in inlineFitConstants(e, undefined), e).toBe(true);
    }
  });

  it("does not match a name that merely contains fit", () => {
    expect(FIT_CALL_RE.test("benefit (x)")).toBe(false);
    expect(FIT_CALL_RE.test("fit_x(1)")).toBe(false);
  });
});
