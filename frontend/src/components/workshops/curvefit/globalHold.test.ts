import { describe, expect, it } from "vitest";

import type { FitParamRow } from "../../../lib/fitParams";
import { collapsedRangeRefusal, holdWire } from "./globalHold";
import { memberSpec, unionModel } from "./globalMemberModels";

const row = (name: string, o: Partial<FitParamRow> = {}): FitParamRow => ({ name, start: "", min: "", max: "", fixed: false, ...o });
const parsed = (fixed: boolean[], p0 = [1, 0]) => ({ p0, lower: [-Infinity, -Infinity], upper: [Infinity, Infinity], fixed });

describe("holdWire", () => {
  it("sends nothing for an untouched table and p0 alone for a typed start (unchanged)", () => {
    expect(holdWire([row("m"), row("b")], parsed([false, false]), [false, false])).toEqual({});
    expect(holdWire([row("m"), row("b")], parsed([false, false], [7, 0]), [true, false])).toEqual({ p0: [7, 0] });
  });
  it("sends fixed with the held value, typed starts, and null for every other blank start", () => {
    const rows = [row("m"), row("b", { fixed: true })];
    expect(holdWire(rows, parsed([false, true]), [false, false])).toEqual({ p0: [null, 0], fixed: [false, true] });
    expect(holdWire(rows, parsed([false, true], [7, 3]), [true, true])).toEqual({ p0: [7, 3], fixed: [false, true] });
  });
});

describe("collapsedRangeRefusal", () => {
  it("names a free parameter whose min equals its max, not a held one or a real range", () => {
    expect(collapsedRangeRefusal([row("A", { min: "1", max: "1" })])).toBe(
      "A: min equals max (1), which leaves nothing to fit; tick Hold to hold it at that value, or widen the range");
    expect(collapsedRangeRefusal([row("A", { min: "1", max: "1", fixed: true })])).toBeNull();
    expect(collapsedRangeRefusal([row("A", { min: "1", max: "2" }), row("B", { min: "1" }), row("C")])).toBeNull();
  });
});

describe("memberSpec with a hold", () => {
  const gauss = { name: "G", paramNames: ["A", "mu"], p0: [1, 0], lb: [null, null], ub: [null, null] };
  const line = { name: "L", paramNames: ["mu", "k"], p0: [5, 2], lb: [null, null], ub: [null, null] };
  const union = unionModel([gauss, line]); // A, mu, k
  const p = { p0: [1, 0, 2], lower: [-Infinity, -Infinity, -Infinity], upper: [Infinity, Infinity, Infinity], fixed: [false, true, false] };
  it("carries each model's own held flags and the held value, the rest automatic", () => {
    expect(memberSpec(gauss, union, p, [false, false, false], false)).toMatchObject({ model: "G", p0: [null, 0], fixed: [false, true] });
    expect(memberSpec(line, union, p, [false, false, false], false)).toMatchObject({ model: "L", p0: [0, null], fixed: [true, false] });
  });
  it("sends no fixed or p0 when nothing is held or typed", () => {
    const none = { ...p, fixed: [false, false, false] };
    const spec = memberSpec(gauss, union, none, [false, false, false], false);
    expect(spec.fixed).toBeUndefined();
    expect(spec.p0).toBeUndefined();
  });
});
