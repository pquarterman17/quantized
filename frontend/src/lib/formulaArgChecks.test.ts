// The premise of lib/formulaArgChecks.ts: wherever a rule refuses a constant argument, the function ITSELF gives a
// blank (or throws) for every x, so a refusal never rejects a formula that had a value. Each case calls the plain
// function directly; the same texts through the real formula bar are in WorksheetPane.argumentRefusalFamilies.test.tsx.

import { beforeAll, describe, expect, it } from "vitest";

import { isArgumentError } from "./formulaArgError";
import { argumentRefusal, isConstantArg } from "./formulaArgChecks";
import { compileFormula } from "./formula";
import { loadFormulaExtension } from "./formulaExt";
import { DIST_FUNCS } from "./formulaDist";
import { MATH_FUNCS } from "./formulaMath";
import { WAVE2_FUNCS } from "./formulaWave2";
import { FUNCS } from "./formulaFuncs";
import { DATE_FUNCS } from "./formulaDate";

const ALL: Record<string, (...a: number[]) => number> = { ...FUNCS, ...MATH_FUNCS, ...WAVE2_FUNCS, ...DIST_FUNCS };
const XS = [-2.5, -1, 0, 0.3, 1, 2, 7.5];

/** [expression suffix after `x`, extra constant arguments] */
const BAD: [string, number[], number[]?][] = [
  // [function, constant args AFTER the data argument (or the full list when it takes none), parameter positions all bad]
  ["normpdf", [0, -1]], ["normpdf", [0, 0]], ["tpdf", [0]], ["tcdf", [-3]], ["chi2pdf", [0]], ["chi2cdf", [-1]],
  ["fpdf", [0, 3]], ["fpdf", [3, -1]], ["fcdf", [-1, 3]], ["gampdf", [0, 1]], ["gampdf", [2, -1]], ["gamcdf", [-2, 1]],
  ["betapdf", [0, 1]], ["betacdf", [2, -1]], ["lognpdf", [0, 0]], ["logncdf", [0, -1]], ["wblpdf", [0, 2]], ["wblcdf", [2, 0]],
  ["exppdf", [0]], ["expcdf", [-1]], ["poisspdf", [-1]], ["poisscdf", [-0.5]], ["binopdf", [2.5, 0.5]], ["binopdf", [5, 1.5]],
  ["binocdf", [-1, 0.5]], ["binocdf", [5, -0.1]],
  // an inverse takes its probability first: the x below stands for it, so the probabilities are out of 0..1
  ["tinv", [0]], ["chi2inv", [-1]], ["finv", [0, 3]], ["gaminv", [0, 1]], ["betainv", [0, 1]], ["logninv", [0, 0]], ["wblinv", [0, 2]], ["expinv", [0]],
  ["besselj", []], ["combin", [2.5]], ["permut", [-1]], ["clamp", [5, 1]], ["wrap", [3, 3]], ["mod", [0]],
];

describe("every refused constant argument is blank for every x in the function itself", () => {
  it.each(BAD)("%s(x, %j)", (name, rest) => {
    for (const x of XS) {
      const v = name === "besselj" ? ALL[name](1.5, x) : ALL[name](x, ...rest);
      expect(v === v ? v : NaN).toBeNaN();
    }
  });

  it.each(["norminv", "tinv", "chi2inv", "finv", "gaminv", "betainv", "logninv", "wblinv", "expinv"])("%s of a probability outside 0..1 is blank", (name) => {
    const rest = { tinv: [3], chi2inv: [3], finv: [3, 4], gaminv: [2, 1], betainv: [2, 3], logninv: [0, 1], wblinv: [1, 2], expinv: [1] }[name] ?? [];
    for (const p of [-0.5, 1.5]) expect(ALL[name](p, ...rest)).toBeNaN();
  });

  it("a bad tail, and non-whole digits, throw in the function itself", () => {
    for (const t of [0, 3, -1]) expect(() => ALL.tcdf(1, 4, t)).toThrow(/tail/);
    expect(() => ALL.round(1.234, 1.5)).toThrow(/digits/);
    expect(() => ALL.floor(1.234, 0.5)).toThrow(/digits/);
  });
});

describe("the date and text functions give a blank for every row where a constant argument is refused", () => {
  const T0 = Date.UTC(2024, 5, 15, 12) / 1000;
  it("make_date and weeknum", () => {
    for (const bad of [[2024, 13, 1], [2024, 0, 1], [0, 1, 1], [10000, 1, 1], [2024, 2, 30], [2023, 2, 29], [1900, 2, 29], [2024, 4, 31], [2024, 1, 0], [2024, 1, 32], [2024, 1, 1, 24], [2024, 1, 1, 0, 60], [2024, 1, 1, 0, 0, 60], [2024, 1, 1, 0, 0, -1]]) {
      expect(DATE_FUNCS.make_date(...bad), bad.join()).toBeNaN();
    }
    expect(DATE_FUNCS.make_date(2000, 2, 29)).not.toBeNaN();
    expect(DATE_FUNCS.make_date(2024, 2, 29)).not.toBeNaN();
    for (const x of [T0, 0, 86400 * 400]) for (const [n1, n2] of [[3, 0], [0, 0], [1, 3], [2, -1]]) expect(DATE_FUNCS.weeknum(x, n1, n2)).toBeNaN();
  });
  beforeAll(async () => { await loadFormulaExtension(); });
  it("left, right and mid refuse through the compiler, and only for a constant", () => {
    const row = { row: 0, rowCount: 1, columns: {}, text: { T: ["alpha"] } } as never;
    const run = (e: string, ctx: Record<string, number> = {}) => { try { return { v: compileFormula(e)(ctx, row) }; } catch (err) { return { e: err as Error }; } };
    const r = run('len(left("alpha", -1))');
    expect(isArgumentError(r.e)).toBe(true);
    expect(r.e?.message).toBe("left(): n must be a whole number, 0 or more");
    expect(run('len(left("alpha", B))', { B: -1 }).e).toBeUndefined(); // one bad cell: still a blank, as before
    expect(run('len(left("alpha", nan))').e).toBeUndefined();
  });
});

describe("what is constant", () => {
  const ref = (expr: string) => compileFormula(expr);
  it("a literal and constant arithmetic are; a column, x and a row function are not", () => {
    expect(isConstantArg(ref("2 * 3 + pi"))).toBe(true);
    expect(isConstantArg(ref("nan"))).toBe(true);
    for (const e of ["A", "x", "A + 1", "row()", "lag(A, 1)"]) expect(isConstantArg(ref(e))).toBe(false);
  });
});

describe("through the compiler", () => {
  beforeAll(async () => { await loadFormulaExtension(); });
  const run = (expr: string, ctx: Record<string, number>) => {
    try { return { v: compileFormula(expr)(ctx, { row: 0, rowCount: 1, columns: {} }) }; } catch (e) { return { e: e as Error }; }
  };

  it("a constant bad argument throws an ARGUMENT error with the function's name", () => {
    const r = run("normpdf(A, 0, -1)", { A: 1 });
    expect(isArgumentError(r.e)).toBe(true);
    expect(r.e!.message).toBe("normpdf(): sigma must be above 0");
  });

  it("the same argument read from a column stays a blank cell, not an error", () => {
    const r = run("normpdf(A, 0, B)", { A: 1, B: -1 });
    expect(r.e).toBeUndefined();
    expect(r.v).toBeNaN();
  });

  it("a blank (nan) constant is a blank cell, not an argument error", () => {
    expect(run("normpdf(A, 0, nan)", { A: 1 }).e).toBeUndefined();
    expect(run("round(A, nan)", { A: 1 }).e).toBeUndefined();
  });

  it("a good constant argument computes exactly what it did", () => {
    expect(run("normpdf(A, 0, 1)", { A: 0 }).v).toBeCloseTo(1 / Math.sqrt(2 * Math.PI), 12);
    expect(run("round(A, 1)", { A: 1.26 }).v).toBeCloseTo(1.3, 12);
    expect(run("mod(A, 3)", { A: 7 }).v).toBe(1);
  });

  it("argumentRefusal ignores a function with no rule", () => {
    expect(argumentRefusal("sin", [() => 1])).toBeUndefined();
  });
});
