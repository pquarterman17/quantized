// A data column that keeps its formula (worksheet audit W18): set it, recalculate by every path, and what it refuses.

import { beforeEach, describe, expect, it, vi } from "vitest";

import { loadFormulaExtension } from "../lib/formulaExt";
import { sanitizeColumnFormulas } from "../lib/columnFormulas";
import { waitForModule } from "../lib/columnFormulas";
import { EXTENSION_PENDING } from "../lib/formulaExt";
import { recomputeExtensionPending } from "../lib/formulaRefs";
import { fillColumns } from "./worksheetFill";
import { setCellsMasked } from "./cellMask";
import { setMissingCodes } from "./missingCodeSet";
import { setColumnsType } from "./columnTypeSet";
import { applySetColumnValues } from "./setColumnValuesRun";
import { recalcColumnFormulas, setColumnFormula, setColumnFormulaMode, dropColumnFormulas } from "./columnFormulaRun";
import { deleteColumns } from "./worksheetColumns";
import { sortWorksheetRows } from "./sortRows";
import { useApp } from "./useApp";
import type { Dataset } from "../lib/types";

vi.mock("../components/overlays/ConfirmDialog", () => ({ askConfirm: vi.fn() }));

const sheet = (): Dataset => ({
  id: "d1",
  name: "scan",
  data: { time: [0, 1, 2], values: [[3, 0, 5], [1, 0, 6], [2, 0, 7]], labels: ["A", "B", "C"], units: ["", "", ""], metadata: {} },
});
const st = () => useApp.getState();
const d = () => st().datasets[0];
const col = (c: number) => d().data.values.map((r) => r[c]);

beforeEach(async () => {
  await loadFormulaExtension();
  useApp.setState({ datasets: [sheet()], activeId: "d1" });
});

describe("a data column keeps its formula", () => {
  it("evaluates now and follows every change to a column it reads", async () => {
    expect(await setColumnFormula("d1", 1, "A * 2", "auto")).toMatchObject({ ok: true });
    expect(col(1)).toEqual([6, 2, 4]);
    expect(d().colFormulas).toEqual({ 1: { expr: "A * 2", mode: "auto" } });
    st().setCellValue("d1", 0, 0, 10); // an edit
    expect(col(1)).toEqual([20, 2, 4]);
    st().setCellBlock("d1", [{ row: 1, col: 0, value: 7 }, { row: 2, col: 0, value: 8 }], "paste cells"); // a paste
    expect(col(1)).toEqual([20, 14, 16]);
    st().insertRows("d1", 1, 1); // a row insert: the new row is blank, its result missing
    expect(col(1)[1]).toBeNaN();
    expect(col(1)[2]).toBe(14);
    st().deleteRows("d1", [1]); // a row delete
    expect(col(1)).toEqual([20, 14, 16]);
    sortWorksheetRows("d1", 0, 1); // a sort: the column moves with its rows and is recalculated
    expect(col(0)).toEqual([7, 8, 10]);
    expect(col(1)).toEqual([14, 16, 20]);
  });

  it("is one undo step, and undo and redo bring back values that agree with the formula", async () => {
    await setColumnFormula("d1", 1, "A + C", "auto");
    st().setCellValue("d1", 0, 0, 100);
    expect(col(1)[0]).toBe(105);
    st().undo();
    expect(col(1)[0]).toBe(8);
    st().redo();
    expect(col(1)[0]).toBe(105);
    st().undo();
    st().undo(); // the formula itself
    expect(d().colFormulas).toBeUndefined();
    expect(col(1)).toEqual([0, 0, 0]);
  });

  it("when asked: only Recalculate runs it; never: not even that", async () => {
    await setColumnFormula("d1", 1, "A * 2", "manual");
    st().setCellValue("d1", 0, 0, 10);
    expect(col(1)[0]).toBe(6); // stale until asked
    recalcColumnFormulas("d1");
    expect(col(1)[0]).toBe(20);
    setColumnFormulaMode("d1", 1, "never");
    st().setCellValue("d1", 0, 0, 11);
    recalcColumnFormulas("d1");
    expect(col(1)[0]).toBe(20);
    expect(d().colFormulas?.[1].expr).toBe("A * 2"); // still described
  });

  it("a computed column reading a kept column, and a missing-value code, follow it", async () => {
    await setColumnFormula("d1", 1, "A * 2", "auto");
    st().addFormula("d1", "D", "B + 1");
    expect(d().data.values.map((r) => r[3])).toEqual([7, 3, 5]);
    st().setCellValue("d1", 2, 0, 50);
    expect(d().data.values[2][3]).toBe(101);
  });

  it("refuses a cycle, a computed column's letter, another worksheet, a text column and a bad formula, with no change", async () => {
    await setColumnFormula("d1", 1, "A * 2", "auto");
    const before = d();
    expect(await setColumnFormula("d1", 0, "B + 1", "auto")).toMatchObject({ ok: false, error: expect.stringMatching(/circular/) });
    expect(await setColumnFormula("d1", 1, "B + 1", "auto")).toMatchObject({ ok: false });
    expect(await setColumnFormula("d1", 1, "A +", "auto")).toMatchObject({ ok: false });
    expect(await setColumnFormula("d1", 1, 'sheet("scan", A)', "auto")).toMatchObject({ ok: false });
    expect(await setColumnFormula("d1", -1, "A", "auto")).toMatchObject({ ok: false });
    useApp.setState({ datasets: [{ ...d(), columnProps: { 2: { type: "text" } } }] });
    expect(await setColumnFormula("d1", 2, "A", "auto")).toMatchObject({ ok: false, error: expect.stringMatching(/Text/) });
    expect(d().colFormulas).toEqual(before.colFormulas);
  });

  it("follows its column through a delete; deleting the source keeps the values and sets never, in one undo step", async () => {
    await setColumnFormula("d1", 2, "A + 1", "auto");
    const calculated = col(2);
    deleteColumns("d1", [1]); // B: C becomes B, A stays
    expect(d().colFormulas).toEqual({ 1: { expr: "A + 1", mode: "auto" } });
    expect(d().data.labels).toEqual(["A", "C"]);
    deleteColumns("d1", [0]); // the column it reads
    expect(col(0)).toEqual(calculated); // the values stay
    expect(d().colFormulas).toEqual({ 0: { expr: "A + 1", mode: "never" } }); // the old text, never run again
    expect(st().status).toMatch(/"C" reads a deleted column.*never/);
    st().setCellValue("d1", 0, 0, 99); // not recalculated (and not asked about)
    expect(col(0)).toEqual([99, calculated[1], calculated[2]]);
    st().undo(); // the edit
    st().undo(); // the delete: the formula, its mode and the source come back together
    expect(d().data.labels).toEqual(["A", "C"]);
    expect(d().colFormulas).toEqual({ 1: { expr: "A + 1", mode: "auto" } });
  });

  it("removing the formula keeps the values", async () => {
    await setColumnFormula("d1", 1, "A * 2", "auto");
    dropColumnFormulas("d1", [1]);
    expect(d().colFormulas).toBeUndefined();
    expect(col(1)).toEqual([6, 2, 4]);
    st().setCellValue("d1", 0, 0, 10);
    expect(col(1)).toEqual([6, 2, 4]);
  });

  it("a computed column's old error does not outlive the fix, with or without a kept formula", async () => {
    useApp.setState({ datasets: [{ ...d(), formulas: [{ name: "D", expr: "A + 1" }], data: { ...d().data, labels: ["A", "B", "C", "D"], units: ["", "", "", ""], values: d().data.values.map((r) => [...r, 0]) }, formulaErrors: { D: "old failure" } }] });
    st().setCellValue("d1", 0, 0, 7);
    expect(d().formulaErrors).toBeUndefined();
    await setColumnFormula("d1", 1, "A * 2", "auto");
    useApp.setState({ datasets: [{ ...d(), formulaErrors: { ...d().formulaErrors, D: "stale again", Gone: "x" } }] });
    st().setCellValue("d1", 1, 0, 8);
    expect(d().formulaErrors).toBeUndefined(); // computed D and an unknown label: dropped; the kept column has none
  });

  it("a kept column's error is its own: set by a failed recalculation, cleared by the fix, and keyed to a column that still keeps one", async () => {
    await setColumnFormula("d1", 1, "A * 2", "auto");
    useApp.setState({ datasets: [{ ...d(), colFormulas: { 1: { expr: "A +", mode: "auto" } } }] });
    st().setCellValue("d1", 0, 0, 5);
    expect(d().formulaErrors?.B).toBeTruthy();
    useApp.setState({ datasets: [{ ...d(), colFormulas: { 1: { expr: "A * 3", mode: "auto" } } }] });
    st().setCellValue("d1", 0, 0, 6);
    expect(d().formulaErrors).toBeUndefined();
    expect(col(1)[0]).toBe(18);
  });

  it("with the formula module not loaded, an automatic column is marked pending and calculated when it arrives", async () => {
    await setColumnFormula("d1", 1, "A * 2", "auto");
    const pending = waitForModule({ ...d(), data: { ...d().data, values: d().data.values.map((r, i) => (i === 0 ? [50, r[1], r[2]] : r)) } });
    expect(pending.formulaErrors?.B).toBe(EXTENSION_PENDING);
    const [done] = recomputeExtensionPending([pending]);
    expect(done.data.values[0][1]).toBe(100);
    expect(done.formulaErrors).toBeUndefined();
  });

  it("every writer that has no question to ask refuses a column that recalculates, naming the way out", async () => {
    await setColumnFormula("d1", 1, "A * 2", "auto");
    const before = d();
    st().setCellValue("d1", 0, 1, 9);
    st().setCellBlock("d1", [{ row: 0, col: 1, value: 9 }, { row: 1, col: 1, value: 9 }], "paste cells");
    expect(st().status).toMatch(/"B" is calculated from a formula/);
    fillColumns("d1", [1], { kind: "constant", value: 1 } as never);
    setCellsMasked("d1", [{ row: 0, col: 1 }], true);
    setMissingCodes("d1", [1], [-9999]);
    expect(setColumnsType("d1", [1], "text", () => ({}) as never)).toBe(0);
    expect(d().data).toBe(before.data);
    expect(d().colFormulas).toBe(before.colFormulas);
    st().setCellValue("d1", 0, 0, 4); // the SOURCE column is free
    expect(col(1)[0]).toBe(8);
    setColumnFormulaMode("d1", 1, "never"); // a column set to never takes edits
    st().setCellValue("d1", 0, 1, 9);
    expect(col(1)[0]).toBe(9);
  });

  it("Set Column Values writing values over a kept column replaces the formula in one undo step", async () => {
    await setColumnFormula("d1", 1, "A * 2", "auto");
    const r = await applySetColumnValues("d1", { target: { kind: "column", col: 1 }, name: "", expr: "C", range: { from: 1, to: 3 } }); // no `keep`: values once
    expect(r.ok).toBe(true);
    expect(d().colFormulas).toBeUndefined();
    expect(col(1)).toEqual([5, 6, 7]);
    st().undo();
    expect(d().colFormulas).toEqual({ 1: { expr: "A * 2", mode: "auto" } });
    expect(col(1)).toEqual([6, 2, 4]);
  });

  it("a saved file's formulas are kept only when they name an in-range column and a known mode", () => {
    expect(sanitizeColumnFormulas({ 0: { expr: "A", mode: "auto" }, 9: { expr: "A", mode: "auto" }, 1: { expr: " ", mode: "auto" }, 2: { expr: "A", mode: "weird" } }, 3)).toEqual({
      0: { expr: "A", mode: "auto" },
      2: { expr: "A", mode: "never" },
    });
  });
});
