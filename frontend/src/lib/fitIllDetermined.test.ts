import { describe, expect, it } from "vitest";

import { dataSpan, illDetermined, illDeterminedMessage } from "./fitIllDetermined";
import { fitResultView } from "./fitResultView";
import { fmtValueErr } from "./fitValueFormat";

// The bi-exponential fitted to one-exponential data (the app's own numbers).
const NAMES = ["A₁", "τ₁", "A₂", "τ₂", "C"];
const PARAMS = [3.07, 2.4, -1e-3, 4e-2, 1e-3];
const ERRORS = [0.19, 0.22, 1.6e9, 2.0e11, 1.6e9];

describe("illDetermined", () => {
  it("flags the parameters whose error dwarfs both the value and the data", () => {
    const ill = illDetermined(PARAMS, ERRORS, null, undefined, 3);
    expect(ill.undetermined).toEqual([2, 3, 4]);
    expect(illDeterminedMessage(NAMES, ill)).toMatch(/^A₂, τ₂, C are not determined by these data/);
  });
  it("leaves an honest offset consistent with zero alone", () => {
    expect(illDetermined([2, 0.001], [0.1, 0.02], null, undefined, 3).undetermined).toEqual([]);
  });
  it("leaves a held parameter and a well-determined fit alone", () => {
    expect(illDetermined([1, 2], [0.1, 0.2], null, undefined, 3)).toEqual({ undetermined: [], pairs: [] });
    expect(illDetermined(PARAMS, ERRORS, null, [false, false, true, true, true], 3).undetermined).toEqual([]);
  });
  it("without a data span, only an absurd relative error counts", () => {
    expect(illDetermined([1, 1], [50, 1e6], null, undefined, null).undetermined).toEqual([1]);
  });
  it("reports two almost perfectly correlated parameters", () => {
    const ill = illDetermined([1, 1], [4, 2], [[16, 7.99999], [7.99999, 4]], undefined, 3);
    expect(ill.pairs).toHaveLength(1);
    expect(illDeterminedMessage(["a", "b"], ill)).toMatch(/a and b are almost perfectly correlated/);
  });
  it("does not report a correlated pair of well-determined parameters", () => {
    expect(illDetermined([5, 3], [0.1, 0.1], [[0.01, 0.0099999], [0.0099999, 0.01]], undefined, 3).pairs).toEqual([]);
  });
  it("dataSpan is the spread of the finite values", () => {
    expect(dataSpan([1, NaN, 4])).toBe(3);
    expect(dataSpan([2, 2])).toBeNull();
  });
});

describe("the result table says so, and never prints -0.0", () => {
  const view = fitResultView({
    model: "Bi-exponential Decay", names: NAMES, xUnit: "s", yUnit: "V", yspan: 3,
    result: { params: PARAMS, errors: ERRORS, R2: 0.991, nPoints: 60, nFree: 5 },
  });
  it("marks the rows and adds a plain note", () => {
    expect(view.paramRows[2]![1]).toContain("(undetermined)");
    expect(view.paramRows[0]![1]).not.toContain("undetermined");
    expect(view.notes.join(" ")).toMatch(/not determined by these data/);
  });
  it("a value that rounds to zero has no sign", () => {
    expect(fmtValueErr(-1e-3, 1.6e9)).not.toContain("-0");
    expect(fmtValueErr(-0.0004, 0.5)).toBe("0.0000 ± 0.5000".replace("0.0000", "0.0").replace("0.5000", "0.5"));
  });
});

describe("the pseudo-Voigt mixing fraction", () => {
  const mk = (mu: number) => fitResultView({
    model: "PsdVoigt1", names: ["y0", "xc", "A", "w", "mu"], xUnit: "", yUnit: "",
    result: { params: [1, 33, 70, 0.75, mu], errors: [0.1, 0.01, 1, 0.03, 0.1], R2: 0.97, nPoints: 30, nFree: 5 },
  }).notes.join(" ");
  it("warns when it leaves 0 to 1", () => {
    expect(mk(-0.12)).toMatch(/mu = -0\.12 is outside 0 to 1/);
    expect(mk(1.06)).toMatch(/outside 0 to 1/);
  });
  it("says nothing inside", () => {
    expect(mk(0.4)).toBe("");
  });
});
