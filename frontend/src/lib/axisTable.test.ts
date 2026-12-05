import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { axisTable, cleanTableRows, fmtCell, tableHint, tableStep, widestCell } from "./axisTable";
import { sanitizeStatMarks } from "./plotviewSanitize";
import { resolveStatMarks } from "./statMarks";
import type { BoxStat } from "./statstage";

const FIX = JSON.parse(readFileSync(join(__dirname, "../../../tests/fixtures/wire/axis_table.json"), "utf-8")) as {
  step: { chars: number; char_w: number; pitch: number; step: number }[];
  hints: { step: number; hint: string | null }[];
};
const stat = (n: number, mean: number, sd: number, sem: number, median: number): BoxStat => ({ label: "g", q1: 0, median, q3: 0, iqr: 0, whislo: 0, whishi: 0, mean, sd, sem, n, fliers: [] });

describe("group table (wire fixture axis_table.json)", () => {
  it.each(FIX.step)("columns for $chars chars in $pitch", (c) => expect(tableStep(c.chars, c.char_w, c.pitch)).toBe(c.step));
  it.each(FIX.hints)("hint for step $step", (c) => expect(tableHint(c.step)).toBe(c.hint));
  it("prints numbers with three significant digits, whole from 1000, a dash where there is none", () => {
    expect(["0", 5, 4.5, 12.3456, 0.012345, 1234.5, -0.5, 2.138089935299395].map((v) => fmtCell(v === "0" ? 0 : (v as number)))).toEqual(["0", "5", "4.5", "12.3", "0.0123", "1235", "-0.5", "2.14"]);
    expect([NaN, undefined, null, Infinity].map((v) => fmtCell(v as never))).toEqual(["\u2013", "\u2013", "\u2013", "\u2013"]);
    expect([0.0004, -0.0004].map(fmtCell)).toEqual(["<0.001", "-<0.001"]);
  });
  it("one column per slot, an empty slot is n 0, a one-value group has no spread", () => {
    const t = axisTable(["n", "mean", "sd"], [stat(8, 5, 2.138, 0.756, 4.5), null, stat(1, 3, NaN, NaN, 3)])!;
    expect(t.rows.map((r) => r.label)).toEqual(["n", "mean", "SD"]);
    expect(t.rows[0].cells).toEqual(["8", "0", "1"]);
    expect(t.rows[1].cells).toEqual(["5", "\u2013", "3"]);
    expect(t.rows[2].cells).toEqual(["2.14", "\u2013", "\u2013"]);
    expect(widestCell(t)).toBe(4);
    expect(axisTable([], [stat(8, 5, 1, 1, 4)])).toBeNull();
  });
  it("a saved choice keeps known rows once, in table order; resolves only when some are chosen", () => {
    expect(cleanTableRows(["median", "n", "n", "x", 3])).toEqual(["n", "median"]);
    expect(sanitizeStatMarks({ axisTable: ["se", "mean"] }).axisTable).toEqual(["mean", "se"]);
    expect(sanitizeStatMarks({ axisTable: ["x"] }).axisTable).toBeUndefined();
    expect(sanitizeStatMarks({ axisTable: "n" }).axisTable).toBeUndefined();
    expect(resolveStatMarks("box", {})).not.toHaveProperty("axisTable");
    expect(resolveStatMarks("box", { axisTable: ["n"] }).axisTable).toEqual(["n"]);
    expect(resolveStatMarks("bar", { axisTable: ["n"] })).not.toHaveProperty("axisTable"); // a bar chart has no table
  });
});
