import { describe, expect, it } from "vitest";

import type { Dataset } from "../../../lib/types";
import { memberErrKey, planGlobalWeighting, weightingLine } from "./globalWeighting";

function ds(id: string, errors: boolean, bad = false): Dataset {
  return {
    id, name: id,
    data: {
      time: [0, 1, 2],
      values: [[0, 5, 0.5], [1, 4, bad ? 0 : 0.4], [2, 3, 0.3]].map((r) => (errors ? r : r.slice(0, 2))),
      labels: errors ? ["x", "R", "sy"] : ["x", "R"],
      units: errors ? ["", "", ""] : ["", ""],
      metadata: {},
    },
    ...(errors ? { errorRoles: [{ channel: 2, target: 1, axis: "y" as const, side: "both" as const }] } : {}),
  } as Dataset;
}

describe("global fit weighting", () => {
  it("weights each series by its own error column and says so", () => {
    const a = ds("a", true), b = ds("b", true);
    const plan = planGlobalWeighting("yerr", true, [
      { label: "decA", ds: a, yKey: 1, errKey: 2, keep: [0, 1, 2] },
      { label: "decB", ds: b, yKey: 1, errKey: 2, keep: [0, 2] },
    ]);
    expect(plan.weighted).toBe(true);
    expect(plan.dy).toEqual([[0.5, 0.4, 0.3], [0.5, 0.3]]);
    expect(plan.text).toContain("decA: sy, decB: sy");
    expect(plan.text).toContain("scaled");
  });

  it("runs unweighted, naming the series, when any lacks an error column", () => {
    const plan = planGlobalWeighting("yerr", true, [
      { label: "decA", ds: ds("a", true), yKey: 1, errKey: 2, keep: [0, 1, 2] },
      { label: "decB", ds: ds("b", false), yKey: 1, errKey: undefined, keep: [0, 1, 2] },
    ]);
    expect(plan).toMatchObject({ weighted: false, dy: null, text: "Unweighted: decB has no error column." });
  });

  it("None runs unweighted even with bound errors, and an invalid column refuses weighting", () => {
    const m = { label: "decA", ds: ds("a", true), yKey: 1, errKey: 2, keep: [0, 1, 2] };
    expect(planGlobalWeighting("none", true, [m, m]).text).toMatch(/None is selected/);
    const bad = planGlobalWeighting("yerr", true, [{ ...m, ds: ds("a", true, true) }, m]);
    expect(bad.weighted).toBe(false);
    expect(bad.text).toMatch(/decA: the error column has non-positive/);
  });

  it("reports absolute errors when scaling is off", () => {
    expect(weightingLine("yerr", false, [{ label: "a", errName: "sy" }]).text).toMatch(/absolute \(not scaled\)/);
  });

  it("finds the bound column live on the active dataset and from roles on another", () => {
    expect(memberErrKey(ds("a", true), 1, true, { 1: 2 })).toBe(2);
    expect(memberErrKey(ds("a", true), 1, false, {})).toBe(2);
    expect(memberErrKey(ds("b", false), 1, false, { 1: 2 })).toBeUndefined();
  });
});
