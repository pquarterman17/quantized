// The rules `qz run` keeps in Python as well (recipe_layout.py, recipe_range.py) give the same answers here:
// tests/test_recipe_rules_match.py reads the same table.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { makeStep, type StepKind } from "./pipelineStep";
import { widthBounds, widthNote, widthRefusal } from "./recipeWidth";
import { stepNeedsXUnit } from "./signalXUnit";

const rules = JSON.parse(readFileSync(join(__dirname, "__fixtures__", "recipeRules.json"), "utf8")) as {
  width: { name: string; steps: { kind: StepKind; params: Record<string, unknown> }[]; columns: number; bounds: unknown }[];
  xUnit: { params: Record<string, unknown>; needs: boolean }[];
};
const columns = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `c${i}`, unit: "", required: true }));

describe("rules shared with qz run", () => {
  it.each(rules.width.map((w) => [w.name, w] as const))("width: %s", (_name, w) => {
    const steps = w.steps.map((s) => makeStep(s.kind, s.kind, "", s.params));
    expect(widthBounds(steps, { columns: columns(w.columns), metadata: [] })).toEqual(w.bounds);
    expect(widthBounds(steps, { columns: columns(w.columns), metadata: [], fullWidth: true })).toBeNull();
  });

  it.each(rules.xUnit.map((x) => [JSON.stringify(x.params), x] as const))("X unit: %s", (_name, x) => {
    expect(stepNeedsXUnit(x.params)).toBe(x.needs);
  });

  it("refuses a width that cannot be right, and one that may not be unless matched by position", () => {
    expect(widthRefusal([4, 4, 4], 5, true)).toMatch(/another width/);
    expect(widthRefusal([4, 4, 4], 4, false)).toBeNull();
    expect(widthRefusal([4, 5, 5], 5, false)).toMatch(/match columns by position/);
    expect(widthRefusal([4, 5, 5], 5, true)).toBeNull();
    expect(widthNote([4, 5, 5], true)).toMatch(/does not say how many/);
    expect([widthRefusal([3, null, 3], 9, false), widthNote([3, null, 3], false)]).toEqual([null, expect.stringMatching(/may be a column the recipe adds/)]);
  });
});
