// The text side of cell formulas: which tokens are references, how a copy shifts them, how a row operation rewrites them.

import { describe, expect, it } from "vitest";

import { rewriteCellRows } from "./cellFormulaRows";
import { shortNameRefusal } from "./columnShortNames";
import { rewriteCols, rewriteRows, scanRefs, shiftFormula } from "./cellFormulaRefs";

describe("scanRefs", () => {
  it("finds cells, absolute marks, ranges, sheets, and X; skips numbers, functions and strings", () => {
    const refs = scanRefs('A3+$B$4+sum(C1:C9)+Sheet2!A1+\'My sheet\'!D2+x5+log10(2)+1e5+"A1"');
    expect(refs.map((r) => [r.sheet, r.col, r.row, r.colAbs, r.rowAbs, r.to?.row])).toEqual([
      [undefined, 0, 2, false, false, undefined],
      [undefined, 1, 3, true, true, undefined],
      [undefined, 2, 0, false, false, 8],
      ["Sheet2", 0, 0, false, false, undefined],
      ["My sheet", 3, 1, false, false, undefined],
      [undefined, -1, 4, false, false, undefined],
    ]);
  });
  it("an uppercase X is the 24th data column, a lowercase x the X column", () => {
    expect(scanRefs("X1+x1").map((r) => r.col)).toEqual([23, -1]);
  });
});

describe("shiftFormula", () => {
  it("moves relative parts and keeps $", () => {
    expect(shiftFormula("=A1+$A1+A$1+$A$1+sum(B1:B3)", 2, 1)).toBe("=B3+$A3+B$1+$A$1+sum(C3:C5)");
  });
  it("a reference pushed off the sheet is #REF!", () => {
    expect(shiftFormula("=A1", -1, 0)).toBe("=#REF!");
    expect(shiftFormula("=B1", 0, -3)).toBe("=#REF!");
  });
});

describe("rewriteRows", () => {
  it("insert and delete: references follow, a range stretches and shrinks, a deleted row is #REF!", () => {
    const next = [0, -1, 1, 2]; // old row 1 deleted
    expect(rewriteRows("=A3+A2", next, false)).toBe("=A2+#REF!");
    expect(rewriteRows("=sum(A1:A4)", next, false)).toBe("=sum(A1:A3)");
    expect(rewriteRows("=sum(A2:A2)", next, false)).toBe("=sum(#REF!)");
    expect(rewriteRows("=sum(A1:A3)", [0, 2, 3], false)).toBe("=sum(A1:A4)".replace("A4", "A4")); // a row inserted at old row 1
  });
  it("a sort keeps a range only when it is permuted within itself", () => {
    const next = [2, 0, 1, 3]; // new row of old rows 0..3
    expect(rewriteRows("=sum(A1:A3)", next, true)).toBe("=sum(A1:A3)");
    expect(rewriteRows("=sum(A1:A2)", next, true)).toBe("=sum(#REF!)");
    expect(rewriteRows("=A1", next, true)).toBe("=A3");
  });
  it("a reference qualified with a worksheet is left to the other sheet", () => {
    expect(rewriteRows("=Other!A2", [0, -1, 1], false)).toBe("=Other!A2");
  });
});

describe("rewriteCols and the sidecar slice", () => {
  it("a removed column is #REF!, later ones are re-lettered", () => {
    expect(rewriteCols("=A1+C1", (c) => (c === 1 ? null : c > 1 ? c - 1 : c))).toBe("=A1+B1");
    expect(rewriteCols("=B1", (c) => (c === 1 ? null : c))).toBe("=#REF!");
  });
  it("rewriteCellRows keeps the formulas of the kept rows, renumbered, and drops the rest", () => {
    const out = rewriteCellRows({ 1: { 0: "=A1", 2: "=A3+A1" } }, [2, 0]);
    expect(out).toEqual({ 1: { 0: "=A1+A2", 1: "=A2" } });
    expect(rewriteCellRows({ 1: { 0: "=A1" } }, [1])).toBeUndefined();
  });
});

describe("short names never change a reference", () => {
  it("a short name shaped like a cell reference is refused, and T1 stays column T, row 1 when a file holds one", () => {
    const data = { labels: ["a", "b"] };
    for (const name of ["T1", "AB12", "A1"]) expect(shortNameRefusal(data, {}, 0, name)).toMatch(/cell reference/);
    expect(shortNameRefusal(data, {}, 0, "Temp")).toBeNull();
    expect(scanRefs("T1+Temp1+Temp").map((r) => [r.col, r.row])).toEqual([[19, 0]]); // Temp1 and Temp are names, not references
  });
});
