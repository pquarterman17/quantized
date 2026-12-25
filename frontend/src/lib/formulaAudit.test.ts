// Regressions from the formula-engine audit. Expected values are hand arithmetic
// or scipy (quoted beside them), never another path through this engine.
import { describe, expect, it } from "vitest";
import { scanRefs } from "./cellFormulaRefs";
import { applyFormulasWithErrors } from "./formula";
import { DIST_FUNCS } from "./formulaDist";
import { computeFormulasIncremental } from "./formulaIncremental";
import { asAlreadyComputed } from "./formulaInputs";
import { resolveColumnNames } from "./formulaColumnNames";
import { sortForRecalc } from "./recalcOrder";
import { CELL_FORMULAS_KEY } from "./rowSidecars";
import { evaluateFormula } from "./setColumnValues";
import type { Dataset } from "./types";

const table = (values: number[][], labels: string[], metadata = {}) => ({ time: values.map((_, i) => i), values, labels, units: labels.map(() => ""), metadata });
const column = (expr: string, values: number[][], labels = values[0].map((_, i) => `c${i}`)) =>
  applyFormulasWithErrors(table(values, labels), [{ name: "f", expr }]).data.values.map((row) => row[row.length - 1]);

describe("between() with infinite bounds", () => {
  it("reads an open-ended range as open, not blank", () => {
    // -inf <= 5 <= inf is true; only a NaN argument is blank.
    expect(column("between(A, B, C)", [[5, -Infinity, Infinity], [NaN, 0, 1], [2, 3, 4]])).toEqual([1, NaN, 0]);
  });
});

describe("column long names never replace let() names or .members", () => {
  it("keeps a let() binding that shares a column's name", () => {
    // local temp = c0 + 1 = 3; times the column temp (10) = 30
    expect(resolveColumnNames("let(temp, A + 1, temp * B)", ["a", "temp"])).toBe("let(temp, A + 1, temp * B)");
    expect(column("let(temp, A + 1, temp * B)", [[2, 10]], ["a", "temp"])).toEqual([30]);
    // the column is still named everywhere the binding does not reach
    expect(resolveColumnNames("let(t, temp, t) + temp", ["a", "temp"])).toBe("let(t, B, t) + B");
    expect(resolveColumnNames("let(temp, temp * 2, temp)", ["a", "temp"])).toBe("let(temp, B * 2, temp)");
  });
  it("keeps a fit parameter that shares a column's name", () => {
    expect(resolveColumnNames('fit("Linear").m * m', ["m"])).toBe('fit("Linear").m * A');
  });
});

describe("a single-cell edit and a full recalculation agree on complex results", () => {
  it("falls back to the full pass, which blanks the whole column", () => {
    const formulas = [{ name: "f", expr: "sqrt(complex(A, 0))" }];
    const first = applyFormulasWithErrors(table([[1], [4]], ["a"]), formulas).data;
    const edited = { ...first, values: [[-1, first.values[0][1]], first.values[1]] };
    expect(computeFormulasIncremental(asAlreadyComputed(edited), formulas, [0], undefined)).toBeNull();
  });
});

describe("recalculation order with cell formulas", () => {
  it("puts the sheet a cell formula reads first", () => {
    const sheet = (id: string, extra: Partial<Dataset> = {}) => ({ id, name: id, data: table([[1]], ["a"]), ...extra }) as Dataset;
    const sets = [
      sheet("A"),
      sheet("B", { formulas: [{ name: "f", expr: 'sheet("A", A)', sheets: [{ name: "A", id: "A" }] }] }),
      sheet("C", { colFormulas: {}, data: table([[1]], ["a"], { [CELL_FORMULAS_KEY]: { 0: { 0: "=B!B1" } } }) }),
    ];
    expect(sortForRecalc(sets, ["C", "B"])).toEqual(["B", "C"]);
  });
});

describe("a function name followed by a space is not a cell reference", () => {
  it("reads only A1 in log10 (A1)", () => {
    expect(scanRefs("log10 (A1) + atan2 (B2, 1)").map((r) => [r.col, r.row])).toEqual([[0, 0], [1, 1]]);
  });
});

describe('str(v, "%d") ties', () => {
  it("rounds away from zero on both sides, as %.0f does", () => {
    expect(column('num(str(A, "%d"))', [[2.5], [-2.5], [-0.4], [-2.6]])).toEqual([3, -3, 0, -3]);
  });
});

describe("distributions that do not converge are blank, not a number", () => {
  it("blanks what was silently wrong", () => {
    // scipy: norm.ppf(0.3) = -0.524 for t at infinite df (was 9e307)
    expect(DIST_FUNCS.tinv(0.3, Infinity)).toBeNaN();
  });
  // References: scipy quad of the gamma density written in (x - a) / sqrt(a), and a root of it for the inverses.
  it("computes gamma-family values at huge shapes", () => {
    expect(DIST_FUNCS.chi2cdf(1e10, 1e10)).toBeCloseTo(0.5000018806319, 8);
    expect(DIST_FUNCS.chi2cdf(1e9, 1e9)).toBeCloseTo(0.500005947080, 8);
    expect(DIST_FUNCS.chi2cdf(2000100000, 2e9)).toBeCloseTo(0.943075043833, 8);
    expect(DIST_FUNCS.chi2cdf(599970000, 6e8)).toBeCloseTo(0.193239434486, 8);
    expect(DIST_FUNCS.chi2inv(0.1, 1e9) / 999942687.69992).toBeCloseTo(1, 11);
    expect(DIST_FUNCS.chi2inv(0.5, 2e9) / 1999999999.33333).toBeCloseTo(1, 11);
    expect(DIST_FUNCS.chi2inv(0.125, 1e12) / 999998373160.52).toBeCloseTo(1, 11);
  });
  it("leaves large but convergent parameters as scipy has them", () => {
    expect(DIST_FUNCS.chi2cdf(1e6, 1e6)).toBeCloseTo(0.5001880631955, 8);
    // An underflowed tail is exact (scipy 0) however large the parameter.
    expect(DIST_FUNCS.chi2cdf(9.999e11, 1e12)).toBe(0);
    // Near the centre at this size (quad 0.5398278; this once gave 0).
    expect(DIST_FUNCS.chi2cdf(1e15 + 0.1 * Math.sqrt(2e15), 1e15)).toBeCloseTo(0.5398278, 6);
    expect(DIST_FUNCS.fcdf(1.2, 3, 1e6)).toBeCloseTo(0.6919772428742, 8);
  });
});

describe("Set Column Values preview of a computed column", () => {
  it("sees only the columns before it, as the stored formula will", () => {
    const formulas = [{ name: "f", expr: "A" }, { name: "g", expr: "A * 10" }];
    const data = applyFormulasWithErrors(table([[1], [4]], ["a"]), formulas).data;
    const ds = { id: "d", name: "d", data, formulas } as Dataset;
    const f = { kind: "column", col: 1 } as const;
    expect(evaluateFormula(ds, [], "C + 1", f).error).toMatch(/unknown variable "C"/);
    expect(evaluateFormula(ds, [], "A + 1", f).values).toEqual([2, 5]);
    expect(evaluateFormula(ds, [], "B + 1", { kind: "column", col: 2 }).values).toEqual([2, 5]);
    expect(evaluateFormula(ds, [], "C + 1", { kind: "new" }).values).toEqual([11, 41]);
  });
});
