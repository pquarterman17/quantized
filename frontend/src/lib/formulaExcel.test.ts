// The whole function table against Excel's documented definitions: `same` (a name typed as Excel writes it is respelled),
// `differs` (refused, with a line saying what to type) and `none` (Excel has no function of that name: respelled).
import { renderHook, act, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { useFormulaBar } from "../components/Stage/worksheet/useFormulaBar";
import { setCellFormula } from "../store/cellFormulaRun";
import { useApp } from "../store/useApp";
import { canonicalFunctions, functionNames } from "./formulaCanonical";
import { EXCEL_DIFFERS, MAX_ARGS, typedFormulaProblem } from "./formulaExcel";
import { FUNCS } from "./formulaFuncs";
import { ROW_FUNCS } from "./formulaRefs";
import { MATH_FUNCS } from "./formulaMath";
import { DATE_FUNCS } from "./formulaDate";
import { DIST_FUNCS } from "./formulaDist";
import { WAVE2_FUNCS } from "./formulaWave2";
import { REAL_COMPLEX_FUNCS } from "./formulaComplex";
import { resolveColumnNames } from "./formulaColumnNames";

const words = (s: string): string[] => s.trim().split(/\s+/);
const SAME = words(`abs acos asin atan averageif betainv choose col combin complex concat correl cos cosh count countif
  cumsum degrees erf erfc exp fact gamma gcd geomean harmean if index kurt lcm left len let ln log10 lookup lower match max
  maxifs median mid min minifs mod offset permut radians right row sign sin sinh skew sqrt sum sumif tan tanh trunc upper
  xlookup`);
const NONE = words(`angle arccos arcsin arctan arg beta betacdf betapdf between binocdf binopdf cbrt ceil chi2cdf chi2inv
  chi2pdf clamp col_count col_max col_mean col_median col_min col_rank col_rank_avg col_rank_dense col_rank_min col_score
  col_sd col_sum conj contains cov cummax cummin cumprod datediff dayofyear diff digamma emovavg endswith erfcinv erfinv
  expcdf expinv expm1 exppdf fcdf fftband fftlow fit fitval format_date fpdf fromdb gamcdf gaminv gampdf heaviside hypot
  ifnan im imag interp isnan lag lbeta lgamma log1p log2 logncdf logninv lognpdf lowess mad make_date mean minute_ movavg
  movmax movmedian movmin movrms movsd movslope movsum monthname normal normcdf normpdf num parse_date percfilt poisscdf
  poisspdf polar pow quarter re real regex_extract regex_match rnd rng rowmax rowmean rowmin rown rowsd rowsum savgol sd
  sinc startswith str substr tcdf todb tpdf wblcdf wblinv wblpdf weekdayname where wrap`).filter((n) => n !== "minute_");

describe("function names against Excel's", () => {
  it("classifies every function once", () => {
    const all = [...SAME, ...NONE, ...Object.keys(EXCEL_DIFFERS)].sort();
    expect(all).toEqual([...functionNames()].sort());
  });

  it("respells the same and the unknown to Excel, and leaves the rest with a line", () => {
    for (const n of [...SAME, ...NONE]) expect([n, canonicalFunctions(`${n.toUpperCase()}(A)`)]).toEqual([n, `${n}(A)`]);
    for (const n of Object.keys(EXCEL_DIFFERS)) {
      const up = `${n.toUpperCase()}(A)`;
      expect(canonicalFunctions(up)).toBe(up);
      expect(typedFormulaProblem(up)).toBe(EXCEL_DIFFERS[n]);
      expect([n, typedFormulaProblem(`${n}(A)`)]).toEqual([n, null]); // the app's own spelling means what it always did
    }
  });

  it("refuses the reviewed cases", () => {
    for (const t of ["=LOG(100)", "LOG(100,10)", "log(100, 10)", "ATAN2(1,0)", "TINV(0.05,10)", "FINV(0.05,3,4)", "PERCENTILE(A,0.5)", "FLOOR(7,3)", "TRUNC(3.77,1)", "trunc(3.77,1)", "ERF(0,1)", "ROUND(2.5,0)", "1 + sqrt(A, 2)", 'COUNTIF(B, "Fe*")'])
      expect([t, typeof typedFormulaProblem(t)]).toEqual([t, "string"]);
    for (const t of ["log(A)", "atan2(A, B)", "floor(A, 2)", "SUM(A)", "Sqrt(max(A, B, 3))", 'countif(B, "Fe*")', "erf(A) + 'x'!A1", "if(A > 0, mod(A, 2), hypot(1, 2, 3))"])
      expect([t, typedFormulaProblem(t)]).toEqual([t, null]);
  });

  it("refuses a mis-cased condition with <>, which counts blank cells in Excel", () => {
    for (const t of ['COUNTIF(A, "<>0")', 'SUMIF(A, "<>0", B)', "Averageif(A, '<> 0', B)", 'MINIFS(B, A, "<>0")']) expect([t, typedFormulaProblem(t)]).toEqual([t, expect.stringContaining("blank cells in Excel")]);
    for (const t of ['countif(A, "<>0")', 'COUNTIF(A, ">0")', 'IF(A > 0, countif(B, "<>0"), 1)']) expect([t, typedFormulaProblem(t)]).toEqual([t, null]);
  });

  it("gives advice for FLOOR that lands on Excel's step", () => {
    expect(EXCEL_DIFFERS.floor).toContain("floor(round(x / step, 9)) * step");
    for (const [x, step, excel] of [[0.3, 0.1, 0.3], [0.7, 0.1, 0.7], [7, 3, 6], [-7, -3, -6], [-7, 3, -9]]) expect(Math.floor(MATH_FUNCS.round(x / step, 9)) * step).toBeCloseTo(excel, 12);
  });

  it("knows the argument limit of every element-wise function", () => {
    const variadic = new Set(["min", "max", "hypot", "choose", "complex", "polar", ...Object.keys(ROW_FUNCS)]);
    for (const table of [FUNCS, MATH_FUNCS, DATE_FUNCS, DIST_FUNCS, WAVE2_FUNCS, REAL_COMPLEX_FUNCS])
      for (const n of Object.keys(table)) expect([n, variadic.has(n) || MAX_ARGS.has(n)]).toEqual([n, true]);
  });

  it("refuses at the formula bar and in a cell, while a saved formula keeps its value", async () => {
    useApp.setState({ datasets: [], activeId: null });
    useApp.getState().addDataset({ id: "x", name: "x", data: { time: [1, 2], values: [[100], [8]], labels: ["m"], units: [""], metadata: {} } } as never);
    expect(await setCellFormula("x", 0, 0, "=LOG(A2)")).toEqual({ ok: false, error: EXCEL_DIFFERS.log });
    expect(await setCellFormula("x", 0, 0, "=log(A2, 10)")).toEqual({ ok: false, error: "log() takes one argument here, not 2" });
    const said: string[] = [];
    const ds = () => useApp.getState().datasets[0];
    const bar = renderHook(() => useFormulaBar(ds(), (m) => said.push(m)));
    act(() => bar.result.current.setFormula("LOG(A)"));
    act(() => bar.result.current.addColumn(false));
    await waitFor(() => expect(bar.result.current.err).toBe(EXCEL_DIFFERS.log));
    expect(ds().formulas ?? []).toEqual([]);
    // Saved before the rule: still evaluated, the extra argument ignored.
    expect(useApp.getState().addFormula("x", "old", "log(A, 10)")).toBe(true);
    expect(ds().data.values[0][1]).toBeCloseTo(Math.log(100), 12);
    expect(resolveColumnNames("LOG(A)", ["m"])).toBe("LOG(A)");
  });
});
