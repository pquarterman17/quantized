import { describe, expect, it } from "vitest";

import { complexBase, complexPart, formatComplex, imagColumn, partLabel, partOf, readComplex, realLabel, withComplexCells } from "./complexColumn";
import { convertColumnData } from "./columnTypeData";
import { cellTextAt, withCellTexts } from "./cellText";
import type { DataStruct } from "./types";

const base = (): DataStruct => ({ time: [1, 2, 3, 4], values: [[3], [0], [-1], [2]], labels: ["Z"], units: ["ohm"], metadata: {} });
const opts = { show: String, mark: "." as const, textCodes: [] as string[] };

describe("reading and showing a + bi", () => {
  it("reads every accepted form and refuses the rest with the form", () => {
    expect(readComplex("3+4i")).toEqual({ re: 3, im: 4 });
    expect(readComplex(" 3 - 4j ")).toEqual({ re: 3, im: -4 });
    expect(readComplex("4i")).toEqual({ re: 0, im: 4 });
    expect(readComplex("-i")).toEqual({ re: 0, im: -1 });
    expect(readComplex("1e3+2e-1i")).toEqual({ re: 1000, im: 0.2 });
    expect(readComplex("2.5")).toEqual({ re: 2.5, im: 0 });
    expect(readComplex("1−2i")).toEqual({ re: 1, im: -2 });
    expect(readComplex("")).toBeNull();
    for (const t of ["abc", "3+4", "3+4x", "i3", "1,5+2i"]) expect(readComplex(t)).toHaveProperty("error");
  });
  it("shows a cell with the sign beside the imaginary part, and a missing cell as blank", () => {
    expect(formatComplex(3, -4)).toBe("3 - 4i");
    expect(formatComplex(0.5, 0)).toBe("0.5 + 0i");
    expect(formatComplex(Number.NaN, 1)).toBe("");
    expect(formatComplex(1, null)).toBe("");
  });
  it("names a part by what it is", () => {
    expect([realLabel("Z"), partLabel("Z", "im"), partLabel("Z", "abs"), partLabel("Z", "deg"), partLabel("Z", "rad")]).toEqual(["Re(Z)", "Im(Z)", "|Z|", "arg(Z) (deg)", "arg(Z) (rad)"]);
    expect(complexBase("Re(Z)")).toBe("Z");
    expect(complexBase("Re(Re(Z))")).toBe("Re(Z)");
    expect(complexBase("Voltage")).toBe("Voltage");
  });
});

describe("parts", () => {
  it("magnitude and phase, the phase in (-180, 180], 0 + 0i without a phase, a half-blank cell missing for every part", () => {
    expect(partOf(3, 4, "abs")).toBe(5);
    expect(partOf(-1, 0, "deg")).toBe(180); // never -180
    expect(partOf(-1, -0, "deg")).toBe(180);
    expect(partOf(0, -1, "deg")).toBe(-90);
    expect(partOf(1, 1, "rad")).toBeCloseTo(Math.PI / 4, 12);
    expect(partOf(0, 0, "deg")).toBeNaN();
    expect(partOf(0, 0, "abs")).toBe(0);
    for (const p of ["re", "im", "abs", "deg", "rad"] as const) {
      expect(partOf(1, null, p)).toBeNaN();
      expect(partOf(Number.NaN, 2, p)).toBeNaN();
    }
  });
  it("complexPart reads a column in one pass", () => {
    const d = withComplexCells(base(), [{ row: 0, col: 0, re: 3, im: 4 }, { row: 1, col: 0, re: 0, im: 0 }, { row: 2, col: 0, re: -1, im: 0 }, { row: 3, col: 0, re: 2, im: Number.NaN }]);
    expect(complexPart(d, 0, "abs")[0]).toBe(5);
    expect(complexPart(d, 0, "deg").map((v) => (Number.isNaN(v) ? null : v))).toEqual([expect.closeTo(53.13, 1), null, 180, null]);
    expect(d.values[3][0]).toBeNaN(); // the half-blank cell is blank in the real channel too
    expect(imagColumn(d, 0)?.[3]).toBeNull();
  });
});

describe("changing the type", () => {
  it("Number to Complex gives every number a + 0i, and back keeps the real numbers when no imaginary part is set", () => {
    const c = convertColumnData(base(), 0, "number", "complex", opts);
    expect(imagColumn(c, 0)).toEqual([0, 0, 0, 0]);
    const n = convertColumnData(c, 0, "complex", "number", opts);
    expect(n.values.map((r) => r[0])).toEqual([3, 0, -1, 2]);
    expect(imagColumn(n, 0)).toBeUndefined();
  });
  it("Text to Complex reads a+bi; Complex to Text writes it at full precision; Complex to Number loses the imaginary part (the dialog listed it)", () => {
    const t = withCellTexts({ ...base(), values: [[Number.NaN], [Number.NaN], [Number.NaN], [Number.NaN]] }, [{ row: 0, col: 0, text: "1+2i" }, { row: 1, col: 0, text: "x" }, { row: 2, col: 0, text: "-3j" }]);
    const c = convertColumnData(t, 0, "text", "complex", opts);
    expect(c.values.map((r) => (Number.isNaN(r[0]) ? null : r[0]))).toEqual([1, null, 0, null]);
    expect(imagColumn(c, 0)).toEqual([2, null, -3, null]);
    const text = convertColumnData(c, 0, "complex", "text", opts);
    expect(cellTextAt(text, 0, 0)).toBe("1 + 2i");
    expect(cellTextAt(text, 2, 0)).toBe("0 - 3i");
    const num = convertColumnData(c, 0, "complex", "number", opts);
    expect(num.values[0][0]).toBeNaN(); // 1 + 2i is not a number: it became text first and is lost as a number
  });
});

describe("a formula over a complex column", () => {
  it("reads the real part and says so (never silently)", async () => {
    const { complexReadNote } = await import("./complexFormulaNote");
    const { deriveColumns: deriveColumn } = await import("./derivedColumn");
    const ds = { id: "d", name: "d", data: { ...base(), labels: ["Re(Z)", "T"], values: [[1, 2]], time: [1], units: ["", ""] }, columnProps: { 0: { type: "complex" as const } } };
    expect(complexReadNote(ds, "A*2")).toMatch(/A \(Re\(Z\)\) is a complex column: a formula reads the real part only/);
    expect(complexReadNote(ds, "B*2")).toBeNull();
    expect(complexReadNote(ds, "A*")).toBeNull(); // not parseable yet: nothing to say
    const out = deriveColumn(ds, { name: "twice", expr: "abs(A)", propagate: false });
    expect(out.ok && out.notes.some((n) => /real part only/.test(n))).toBe(true);
  });
});
