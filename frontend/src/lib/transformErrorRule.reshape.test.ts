// Reshape operations and a bound error column: it follows its column or is dropped, never lands on another one.
import { describe, expect, it } from "vitest";

import { carryRolesByLabel, transformErrorRule } from "./transformErrorRule";
import type { DataStruct, Dataset } from "./types";

const src: Dataset = {
  id: "a", name: "a.csv",
  data: { time: [0, 1, 2], values: [[1, 0.1, 9], [2, 0.2, 8], [3, 0.3, 7]], labels: ["A", "A err", "B"], units: ["V", "V", "K"], metadata: {} },
  errorRoles: [{ channel: 1, target: 0, axis: "y", side: "both" }],
};
const out = (labels: string[], units: string[]): DataStruct => ({ time: [0], values: [labels.map(() => 0)], labels, units, metadata: {} });

describe("reshape error rules", () => {
  it.each(["transpose", "stack", "unstack", "fillmissing", "standardize"])("%s drops the binding and says so", (op) => {
    const r = transformErrorRule(op, src, out(["A", "A err", "B"], ["V", "V", "K"]));
    expect(r.errorRoles).toEqual([]);
    expect(r.note).toMatch(/error column not carried \("A err"\)/);
  });

  it("a kept-columns op re-states the binding on the output's channel numbers", () => {
    const r = carryRolesByLabel(src, out(["B", "A", "A err"], ["K", "V", "V"]));
    expect(r.errorRoles).toEqual([{ channel: 2, target: 1, axis: "y", side: "both" }]);
    expect(r.note).toBe("");
  });

  it("drops it when the column is missing or its name is ambiguous in the output", () => {
    expect(carryRolesByLabel(src, out(["A", "B"], ["V", "K"])).errorRoles).toEqual([]);
    expect(carryRolesByLabel(src, out(["A", "A err", "A err"], ["V", "V", "V"])).errorRoles).toEqual([]);
  });

  it("a source with no bound error is left alone", () => {
    const plain: Dataset = { ...src, data: { ...src.data, labels: ["P", "Q", "R"] }, errorRoles: undefined };
    expect(transformErrorRule("transpose", plain, out(["x"], [""]))).toEqual({ note: "" });
  });

  it("an inferred (not explicit) binding is not re-stated, so the output infers its own", () => {
    const inferred: Dataset = { ...src, errorRoles: undefined };
    expect(carryRolesByLabel(inferred, out(["A", "A err", "B"], ["V", "V", "K"]))).toEqual({ note: "" });
  });
});
