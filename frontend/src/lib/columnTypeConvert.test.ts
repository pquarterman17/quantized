import { describe, expect, it } from "vitest";

import { cellTextAt, columnTypeOf, textCellCount, withCellTexts } from "./cellText";
import { convertColumnData } from "./columnTypeData";
import { planToNumbers, readMixedCell, readNumberText } from "./columnTypeConvert";
import type { DataStruct } from "./types";

const data = (col: (number | null)[]): DataStruct => ({
  time: col.map((_, i) => i),
  values: col.map((v) => [v ?? Number.NaN]),
  labels: ["a"],
  units: [""],
  metadata: {},
});
const opts = { show: (v: number) => v.toFixed(2), mark: "." as const, textCodes: [] as string[] };

describe("reading text as a number", () => {
  it("states the rule for each shape", () => {
    expect(readNumberText("  12.5 ")).toEqual({ kind: "number", value: 12.5 });
    expect(readNumberText("")).toEqual({ kind: "blank" });
    expect(readNumberText("   ")).toEqual({ kind: "blank" });
    expect(readNumberText("1e3")).toEqual({ kind: "number", value: 1000 });
    expect(readNumberText("1D3")).toEqual({ kind: "number", value: 1000 });
    expect(readNumberText("-2.5E-1")).toEqual({ kind: "number", value: -0.25 });
    expect(readNumberText("1,500")).toEqual({ kind: "number", value: 1500 });
    expect(readNumberText("007")).toEqual({ kind: "number", value: 7, zeros: true });
    expect(readNumberText("0.5")).toEqual({ kind: "number", value: 0.5 });
    for (const t of ["NaN", "nan", "inf", "-Infinity"]) expect(readNumberText(t).kind).toBe("lost");
    for (const t of ["1 234", "0x10", "−5", "abc", "1,5", "1.234,5", "1e", "--1"]) expect(readNumberText(t).kind).toBe("lost");
  });

  it("reads the comma as the decimal mark only when asked", () => {
    expect(readNumberText("1,5", ",")).toEqual({ kind: "number", value: 1.5 });
    expect(readNumberText("1.234,5", ",")).toEqual({ kind: "number", value: 1234.5 });
    expect(readNumberText("1.500", ",")).toEqual({ kind: "number", value: 1500 });
    expect(readNumberText("1.5", ",").kind).toBe("lost");
    const hint = readNumberText("1,5");
    expect(hint.kind === "lost" && hint.reason).toMatch(/decimal comma/);
  });

  it("a word code is missing, not lost", () => {
    expect(readNumberText("NA", ".", ["NA"])).toEqual({ kind: "missing" });
    expect(readNumberText("NA").kind).toBe("lost");
  });

  it("a Text and numbers column keeps leading zeros and words as text", () => {
    expect(readMixedCell("12")).toEqual({ number: 12 });
    expect(readMixedCell("007")).toEqual({ text: "007" });
    expect(readMixedCell("NaN")).toEqual({ text: "NaN" });
    expect(readMixedCell("inf")).toEqual({ text: "inf" });
    expect(readMixedCell("  ")).toBeNull();
  });

  it("plans the lost and changed cells without writing", () => {
    const plan = planToNumbers(["1", "x", "007", "", "NaN"], null, ".");
    expect(plan.numbers.map((v) => (Number.isNaN(v) ? null : v))).toEqual([1, null, 7, null, null]);
    expect(plan.lost.map((l) => l.row)).toEqual([1, 4]);
    expect(plan.changed).toEqual([{ row: 2, shown: "007", becomes: "7" }]);
  });
});

describe("changing a column's type", () => {
  it("Number > Text writes the shown text, and the numbers survive in the data we started from", () => {
    const d = data([1.23456789012345, null, 3]);
    const t = convertColumnData(d, 0, "number", "text", opts);
    expect(cellTextAt(t, 0, 0)).toBe("1.23");
    expect(cellTextAt(t, 1, 0)).toBeUndefined();
    expect(t.values.map((r) => r[0]).every(Number.isNaN)).toBe(true);
    expect(d.values[0][0]).toBe(1.23456789012345); // the source object is untouched: Undo restores the full double
  });

  it("Text > Number reads every cell the rule reads and clears the text", () => {
    const base = withCellTexts(data([null, null, null, null]), [
      { row: 0, col: 0, text: "1.5" }, { row: 1, col: 0, text: "oops" }, { row: 2, col: 0, text: "1e3" },
    ]);
    const n = convertColumnData(base, 0, "text", "number", opts);
    expect(n.values.map((r) => (Number.isNaN(r[0]) ? null : r[0]))).toEqual([1.5, null, 1000, null]);
    expect(textCellCount(n, 0)).toBe(0);
  });

  it("Text > Text and numbers keeps each cell's own kind", () => {
    const base = withCellTexts(data([null, null, null]), [
      { row: 0, col: 0, text: "4" }, { row: 1, col: 0, text: "007" }, { row: 2, col: 0, text: "n/a" },
    ]);
    const m = convertColumnData(base, 0, "text", "mixed", opts);
    expect(m.values[0][0]).toBe(4);
    expect(cellTextAt(m, 1, 0)).toBe("007");
    expect(cellTextAt(m, 2, 0)).toBe("n/a");
    expect(textCellCount(m, 0)).toBe(2);
    expect(columnTypeOf({ data: m, columnProps: undefined }, 0)).toBe("mixed"); // text cells and no type read as mixed
  });

  it("Text and numbers > Number keeps the numbers and lists the text as missing", () => {
    const m = withCellTexts(data([2, null, 5]), [{ row: 1, col: 0, text: "bad" }]);
    const n = convertColumnData(m, 0, "mixed", "number", opts);
    expect(n.values.map((r) => (Number.isNaN(r[0]) ? null : r[0]))).toEqual([2, null, 5]);
    expect(textCellCount(n, 0)).toBe(0);
  });

  it("a number written over a text cell ends the text", () => {
    const m = withCellTexts(data([null]), [{ row: 0, col: 0, text: "abc" }]);
    const over = { ...m, values: [[9]] };
    expect(cellTextAt(over, 0, 0)).toBeUndefined();
    expect(textCellCount(over, 0)).toBe(0);
  });
});
