// Which cell formulas go to Excel as formulas: only those Excel computes identically at the addresses the file has.
// The file has the X column first, so the app's column A is Excel's B, and B is C.

import { describe, expect, it } from "vitest";

import { CELL_FORMULAS_KEY } from "../../../lib/rowSidecars";
import type { Dataset } from "../../../lib/types";
import { formulaSummary, worksheetFormulasWire } from "./worksheetFormulasWire";
import { worksheetTableWire } from "./worksheetTable";

const sheet = (cf: Record<string, Record<string, string>>, values: number[][] = [[1, 0], [2, 0], [3, 0], [4, 0]]): Dataset => ({
  id: "d",
  name: "d",
  data: { time: [0, 1, 2, 3], values, labels: ["A", "B"], units: ["", ""], metadata: { [CELL_FORMULAS_KEY]: cf } },
});
const all = [0, 1, 2, 3];
const plan = (ds: Dataset, rows: readonly number[]) => worksheetFormulasWire(ds, rows, { columns: worksheetTableWire(ds, rows) });
const live = (ds: Dataset, rows: readonly number[]) => plan(ds, rows).live;
/** Column A is 1, 2, 3, 4; the formula's own cell (B4) holds `result`, as the app computed it. */
const giving = (result: number): number[][] => [[1, 0], [2, 0], [3, 0], [4, result]];

describe("worksheetFormulasWire", () => {
  it("writes the formula with the exported row and column, functions as Excel names", () => {
    const wire = live(sheet({ 1: { 3: "=sum(A1:A3)+mean(A1:A2)*2" } }, giving(9)), all);
    expect(wire).toEqual([{ row: 3, col: 2, text: "=SUM(B1:B3)+AVERAGE(B1:B2)*2" }]);
  });
  it("follows rows left out in front (the addresses move), and refuses a range with a gap", () => {
    expect(live(sheet({ 1: { 3: "=A3*2" } }, giving(6)), [1, 2, 3])).toEqual([{ row: 2, col: 2, text: "=B2*2" }]);
    expect(live(sheet({ 1: { 3: "=sum(A1:A4)" } }, giving(10)), [0, 1, 3])).toEqual([]);
    expect(live(sheet({ 1: { 3: "=A1*2" } }, giving(2)), [1, 2, 3])).toEqual([]); // reads a row that is not in the file
  });
  it("refuses what Excel computes differently: other operators, unknown functions, other sheets, X, blanks", () => {
    // Each cell holds the app's own result, so only the grammar can be the reason.
    for (const [t, v] of [["=A1**2", 1], ["=A1%2", 1], ["=A1//2", 0], ["=if(A1>1,1,0)", 0], ["=A1>1", 0], ["=log(A1)", 0], ["=pi*A1", Math.PI]] as const) {
      expect(plan(sheet({ 1: { 3: t } }, giving(v)), all), t).toEqual({ live: [], fixed: { grammar: 1 } });
    }
    for (const t of ["=Other!A1", "=x1+1"]) expect(plan(sheet({ 1: { 3: t } }, giving(1)), all), t).toEqual({ live: [], fixed: { otherSheet: 1 } });
    for (const t of ["=A1**2", "=A1%2", "=A1//2", "=if(A1>1,1,0)", "=A1>1", "=log(A1)", "=Other!A1", "=x1+1", "=pi*A1", "=A1+B1"]) {
      expect(live(sheet({ 1: { 3: t } }, giving(Number.NaN)), all), t).toEqual([]);
    }
    expect(plan(sheet({ 1: { 3: "=A1+1" } }, [[Number.NaN, 0], [2, 0], [3, 0], [4, 1]]), all)).toEqual({ live: [], fixed: { blankCell: 1 } }); // a blank source: Excel reads 0
  });
  it("refuses powers Excel groups differently (-2^2 is 4 there, 2^3^2 is 64), and keeps plain ones", () => {
    const got = (t: string, v: number) => plan(sheet({ 1: { 3: t } }, giving(v)), all);
    for (const [t, v] of [["=-A1^2", -1], ["=3*(-A1^2)", -3], ["=A1^-2", 1], ["=A1^A2^A3", 1], ["=A1^(A2+1)^2", 1], ["=2^1e-5^2", 2 ** 1e-10], ["=sum(A1:A2)^2^3", 6561], ["=sqrt(A1^2^3)", 1]] as const) expect(got(t, v), t).toEqual({ live: [], fixed: { grammar: 1 } });
    expect(got("=A1^2+A2^2-A3", 2).live[0]?.text).toBe("=B1^2+B2^2-B3");
    expect(got("=A1^(A2^2)", 1).live[0]?.text).toBe("=B1^(B2^2)");
    expect(got("=-A1+2", 1).live[0]?.text).toBe("=-B1+2");
  });
  it("keeps the value when the stored number is not what the formula gives (a result not recalculated)", () => {
    expect(plan(sheet({ 1: { 3: "=A1*2" } }, giving(99)), all)).toEqual({ live: [], fixed: { differs: 1 } });
  });
  it("sends any white space as a plain space, the only one the writer reads", () => {
    expect(plan(sheet({ 1: { 3: "=A1\u00a0*\t2" } }, giving(2)), all).live[0]?.text).toBe("=B1 * 2");
  });
  it("counts formulas and reasons for the summary, over every exported sheet; a formula outside the export is in neither", () => {
    const ds = sheet({ 1: { 0: "=A1*2", 1: "=A2%2", 2: "=A3*2", 3: "=A4*2" } }, [[1, 2], [2, 0], [3, 7], [4, 8]]);
    expect(formulaSummary([plan(ds, all), plan(ds, [0, 1])])).toBe("3 live formulas, 3 written as values (2: uses something Excel may read differently; 1: Excel may compute another number)");
    expect(formulaSummary([plan(ds, [0])])).toBe("1 live formula");
    expect(formulaSummary([plan(sheet({}), all)])).toBe("");
  });
});
