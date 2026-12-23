// Excel's own arithmetic over the export's closed grammar: precedence, errors, and the places it answers otherwise than IEEE.

import { describe, expect, it } from "vitest";

import { excelResult } from "./excelFormulaEval";

const cells: Record<string, number[]> = { A1: [3], A2: [0], A3: [1e300], "A1:A3": [1, 2, 6], "$A$1": [3], "B1:B3": [0.1, 0.2, -0.3], "C1:C3": [1e16, 1, -1e16] };
const run = (t: string) => excelResult(t, (from, to) => cells[to ? `${from}:${to}` : from]);

describe("excelResult", () => {
  it.each([
    ["=1+2*3", 7], ["=(1+2)*3", 9], ["=8/4/2", 1], ["=7-2-1", 4], ["=-2^2", 4], ["=2^3^2", 64], ["=2^-1", 0.5], ["=--3", 3],
    ["=A1*2", 6], ["=$A$1+1", 4], ["=SUM(A1:A3)", 9], ["=AVERAGE(A1:A3)", 3], ["=MIN(A1:A3)", 1], ["=MAX(A1:A3,9)", 9], ["=ABS(-A1)", 3],
    ["=SQRT(9)", 3], ["=EXP(0)", 1], ["=1.5E+2", 150], ["= 1 + 2 ", 3], ["=0.1+0.2-0.1", 0.1 + 0.2 - 0.1],
  ] as const)("%s = %d", (t, v) => expect(run(t)).toBe(v));

  it("answers null where Excel gives an error", () => {
    for (const t of ["=1/A2", "=0^0", "=SQRT(-1)", "=EXP(1000)", "=1/EXP(1000)", "=(-8)^(1/3)", "=SIN(134217728)", "=A3*A3"]) expect(run(t), t).toBeNull();
  });
  it("answers null where Excel may round otherwise: near-total cancellation, order-dependent sums, numbers it reads as 0", () => {
    for (const t of ["=0.1+0.2-0.3", "=SUM(B1:B3)", "=SUM(C1:C3)", "=1/A3/A3*A3", "=1e-309"]) expect(run(t), t).toBeNull();
  });
  it("answers null outside the grammar, a bare range included", () => {
    for (const t of ["=", "=1 2", "=1+", "=(1", "=1)", "=A1:A3", "=ABS(A1:A3)", "=SUM(A1:A3+1)", "=LOG(1)", "=.5", "=1%2", "=SUM()", `=${"(".repeat(80)}1${")".repeat(80)}`]) expect(run(t), t).toBeNull();
  });
});
