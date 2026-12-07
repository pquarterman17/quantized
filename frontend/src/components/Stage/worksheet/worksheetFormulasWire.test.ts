// Which cell formulas go to Excel as formulas: only those Excel computes identically at the addresses the file has.
// The file has the X column first, so the app's column A is Excel's B, and B is C.

import { describe, expect, it } from "vitest";

import { CELL_FORMULAS_KEY } from "../../../lib/rowSidecars";
import type { Dataset } from "../../../lib/types";
import { worksheetFormulasWire } from "./worksheetFormulasWire";

const sheet = (cf: Record<string, Record<string, string>>, values: number[][] = [[1, 0], [2, 0], [3, 0], [4, 0]]): Dataset => ({
  id: "d",
  name: "d",
  data: { time: [0, 1, 2, 3], values, labels: ["A", "B"], units: ["", ""], metadata: { [CELL_FORMULAS_KEY]: cf } },
});
const all = [0, 1, 2, 3];

describe("worksheetFormulasWire", () => {
  it("writes the formula with the exported row and column, functions as Excel names", () => {
    const wire = worksheetFormulasWire(sheet({ 1: { 3: "=sum(A1:A3)+mean(A1:A2)*2" } }), all);
    expect(wire).toEqual([{ row: 3, col: 2, text: "=SUM(B1:B3)+AVERAGE(B1:B2)*2" }]);
  });
  it("follows rows left out in front (the addresses move), and refuses a range with a gap", () => {
    expect(worksheetFormulasWire(sheet({ 1: { 3: "=A3*2" } }), [1, 2, 3])).toEqual([{ row: 2, col: 2, text: "=B2*2" }]);
    expect(worksheetFormulasWire(sheet({ 1: { 3: "=sum(A1:A4)" } }), [0, 1, 3])).toEqual([]);
    expect(worksheetFormulasWire(sheet({ 1: { 3: "=A1*2" } }), [1, 2, 3])).toEqual([]); // reads a row that is not in the file
  });
  it("refuses what Excel computes differently: other operators, unknown functions, other sheets, X, blanks", () => {
    for (const t of ["=A1**2", "=A1%2", "=A1//2", "=if(A1>1,1,0)", "=A1>1", "=log(A1)", "=Other!A1", "=x1+1", "=pi*A1", "=A1+B1"]) {
      expect(worksheetFormulasWire(sheet({ 1: { 3: t } }, [[1, 0], [2, 0], [3, 0], [4, Number.NaN]]), all), t).toEqual([]);
    }
    expect(worksheetFormulasWire(sheet({ 1: { 3: "=A1+1" } }, [[Number.NaN, 0], [2, 0], [3, 0], [4, 5]]), all)).toEqual([]); // a blank source: Excel reads 0
  });
  it("refuses powers Excel groups differently (-2^2 is 4 there, 2^3^2 is 64), and keeps plain ones", () => {
    const text = (t: string) => worksheetFormulasWire(sheet({ 1: { 3: t } }), all)[0]?.text;
    for (const t of ["=-A1^2", "=3*(-A1^2)", "=A1^-2", "=A1^A2^A3", "=A1^(A2+1)^2", "=2^1e-5^2", "=sum(A1:A2)^2^3", "=sqrt(A1^2^3)"]) expect(text(t), t).toBeUndefined();
    expect(text("=A1^2+A2^2-A3")).toBe("=B1^2+B2^2-B3");
    expect(text("=A1^(A2^2)")).toBe("=B1^(B2^2)");
    expect(text("=-A1+2")).toBe("=-B1+2");
  });
});
