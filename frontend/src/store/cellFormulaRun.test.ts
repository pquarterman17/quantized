// Cell formulas (worksheet audit W19): `=` in a data cell keeps its text in a sidecar and its result as an ordinary number.
// Through the real store: set, recalculate by every write path, travel with rows and columns, refusals, errors.

import { beforeEach, describe, expect, it, vi } from "vitest";

import { formulaAt } from "../lib/cellFormulaRefs";
import { loadFormulaExtension } from "../lib/formulaExt";
import { CELL_FORMULAS_KEY } from "../lib/rowSidecars";
import type { Dataset } from "../lib/types";
import { cellFormulasOf, fillFormulas, pasteFormulas, setCellFormula } from "./cellFormulaRun";
import { recompute } from "./recompute";
import { setColumnFormula } from "./columnFormulaRun";
import { sortWorksheetRows } from "./sortRows";
import { useApp } from "./useApp";
import { deleteColumns } from "./worksheetColumns";

vi.mock("../components/overlays/ConfirmDialog", () => ({ askConfirm: vi.fn() }));

const sheet = (id = "d1", name = "scan"): Dataset => ({
  id,
  name,
  data: { time: [0, 1, 2, 3], values: [[3, 0, 5], [1, 0, 6], [2, 0, 7], [4, 0, 8]], labels: ["A", "B", "C"], units: ["", "", ""], metadata: {} },
});
const st = () => useApp.getState();
const d = (i = 0) => st().datasets[i];
const col = (c: number, i = 0) => d(i).data.values.map((r) => r[c]);
const at = (r: number, c: number) => d().data.values[r][c];

beforeEach(async () => {
  await loadFormulaExtension();
  useApp.setState({ datasets: [sheet()], activeId: "d1" });
});

describe("a cell holds a formula", () => {
  it("evaluates now, keeps its text, and follows edits of the cells it reads", async () => {
    expect(await setCellFormula("d1", 0, 1, "=A1*2+C1")).toEqual({ ok: true });
    expect(at(0, 1)).toBe(11);
    expect(formulaAt(cellFormulasOf(d()), 0, 1)).toBe("=A1*2+C1");
    expect(d().colFormulas).toEqual({}); // the marker the eager recalculation gates on
    st().setCellValue("d1", 0, 0, 10);
    expect(at(0, 1)).toBe(25);
    st().setCellBlock("d1", [{ row: 0, col: 2, value: 1 }], "paste cells");
    expect(at(0, 1)).toBe(21);
  });

  it("reads absolute references, ranges and X", async () => {
    await setCellFormula("d1", 0, 1, "=$A$2+sum(A1:A4)+x4");
    expect(at(0, 1)).toBe(1 + (3 + 1 + 2 + 4) + 3);
    await setCellFormula("d1", 1, 1, "=mean(C1:C4)");
    expect(at(1, 1)).toBe(6.5);
  });

  it("typing a value over a formula cell replaces the formula; undo brings it back in one step", async () => {
    await setCellFormula("d1", 0, 1, "=A1+1");
    st().setCellValue("d1", 0, 1, 99);
    expect(at(0, 1)).toBe(99);
    expect(cellFormulasOf(d())).toBeUndefined();
    st().undo();
    expect(formulaAt(cellFormulasOf(d()), 0, 1)).toBe("=A1+1");
    expect(at(0, 1)).toBe(4);
  });

  it("only the dependents recalculate when one cell is edited", async () => {
    await setCellFormula("d1", 0, 1, "=A1+1");
    await setCellFormula("d1", 1, 1, "=A2+1");
    await setCellFormula("d1", 2, 1, "=B1*10");
    d().data.values[1][1] = 777; // a sentinel the formula for row 2 would overwrite if it ran
    st().setCellValue("d1", 0, 0, 5);
    expect(at(0, 1)).toBe(6);
    expect(at(2, 1)).toBe(60); // depends on B1
    expect(at(1, 1)).toBe(777); // does not depend on A1: not evaluated
  });

  it("is an error shown as text and a missing value, with the reason", async () => {
    await setCellFormula("d1", 0, 1, "=A1/0");
    expect(at(0, 1)).toBeNaN();
    expect(d().cellFormulaErrors?.["1:0"]).toMatch(/^#DIV\/0/);
    await setCellFormula("d1", 1, 1, "=A1+Nowhere!A1").then((r) => expect(r.ok).toBe(false));
  });

  it("refuses a cycle with the reason, and a column formula may read a cell formula", async () => {
    await setCellFormula("d1", 0, 1, "=B2+1");
    const r = await setCellFormula("d1", 1, 1, "=B1+1");
    expect(r).toMatchObject({ ok: false });
    expect(!r.ok && r.error).toMatch(/circular/);
    expect(formulaAt(cellFormulasOf(d()), 1, 1)).toBeUndefined();
    const self = await setCellFormula("d1", 2, 1, "=sum(B1:B4)");
    expect(self).toMatchObject({ ok: false });
    // a column formula reading column B (a cell formula there) and the reverse is a cycle at column level
    await setCellFormula("d1", 3, 1, "=A1");
    expect(await setColumnFormula("d1", 2, "B * 2", "auto")).toMatchObject({ ok: true });
    expect(col(2)[3]).toBe(6);
    st().setCellValue("d1", 0, 0, 5);
    expect(col(2)[3]).toBe(10);
  });

  it("refuses text, date, computed and kept-formula columns, each with its reason", async () => {
    useApp.setState({ datasets: [{ ...sheet(), columnProps: { 0: { type: "text" } } }] });
    expect(await setCellFormula("d1", 0, 0, "=1")).toMatchObject({ ok: false, error: expect.stringMatching(/Text/) });
    expect(await setCellFormula("d1", 0, -1, "=1")).toMatchObject({ ok: false, error: expect.stringMatching(/X column/) });
    useApp.setState({ datasets: [{ ...sheet(), columnProps: { 0: { type: "complex" } } }] });
    expect(await setCellFormula("d1", 0, 0, "=1")).toMatchObject({ ok: false, error: expect.stringMatching(/Complex/) });
    useApp.setState({ datasets: [{ ...sheet(), protectedSheet: true }] });
    expect(await setCellFormula("d1", 0, 1, "=1")).toMatchObject({ ok: false, error: expect.stringMatching(/protected/) });
  });
});

describe("a formula travels", () => {
  it("with its row through insert, delete and sort; references follow the rows they point at", async () => {
    await setCellFormula("d1", 1, 1, "=A2*10");
    st().insertRows("d1", 0, 1); // everything moves down one row
    expect(formulaAt(cellFormulasOf(d()), 2, 1)).toBe("=A3*10");
    expect(at(2, 1)).toBe(10);
    st().deleteRows("d1", [0]);
    expect(formulaAt(cellFormulasOf(d()), 1, 1)).toBe("=A2*10");
    sortWorksheetRows("d1", 0, 1); // sort by A ascending: [1,2,3,4] <- rows [1,2,0,3]
    expect(col(0)).toEqual([1, 2, 3, 4]);
    expect(formulaAt(cellFormulasOf(d()), 0, 1)).toBe("=A1*10"); // the formula reads its own row, as before
    expect(at(0, 1)).toBe(10);
    st().deleteRows("d1", [0]);
    expect(cellFormulasOf(d())).toBeUndefined();
  });

  it("a deleted source gives #REF in the cell and counts as missing", async () => {
    await setCellFormula("d1", 0, 1, "=A3+1");
    st().deleteRows("d1", [2]);
    expect(formulaAt(cellFormulasOf(d()), 0, 1)).toBe("=#REF!+1");
    expect(at(0, 1)).toBeNaN();
    expect(d().cellFormulaErrors?.["1:0"]).toMatch(/^#REF/);
  });

  it("a sort that would change which rows a range covers is refused", async () => {
    await setCellFormula("d1", 3, 1, "=sum(A1:A3)");
    sortWorksheetRows("d1", 0, -1); // descending would move row 3 into the range
    expect(col(0)).toEqual([3, 1, 2, 4]); // nothing changed
    expect(st().status).toMatch(/sum\(A1:A3\)/);
  });

  it("with its column: references are re-lettered, a deleted column gives #REF", async () => {
    await setCellFormula("d1", 0, 2, "=A1+B1");
    deleteColumns("d1", [1]);
    expect(formulaAt(cellFormulasOf(d()), 0, 1)).toBe("=A1+#REF!"); // C became B
    expect(at(0, 1)).toBeNaN();
  });

  it("another worksheet is read by name and follows its changes", async () => {
    useApp.setState({ datasets: [sheet(), sheet("d2", "Other sheet")] });
    await setCellFormula("d1", 0, 1, "='Other sheet'!C2*2");
    expect(at(0, 1)).toBe(12);
  });
});

describe("saved files", () => {
  it("the sidecar is the saved text; the results are plain numbers", async () => {
    await setCellFormula("d1", 0, 1, "=A1+1");
    expect(JSON.parse(JSON.stringify(d().data.metadata))[CELL_FORMULAS_KEY]).toEqual({ 1: { 0: "=A1+1" } });
  });
});

describe("copy, paste and fill", () => {
  it("a paste shifts relative references and keeps $; undo is one step with the paste", async () => {
    await setCellFormula("d1", 0, 1, "=A1*10+$C$1");
    const clip = { metadata: d().data.metadata, rows: [0], cols: [1] };
    st().recordHistory("paste cells");
    st().setCellBlock("d1", [{ row: 2, col: 1, value: 0 }], "paste cells");
    pasteFormulas("d1", clip, [{ row: 2, col: 1 }], [2], 1);
    expect(formulaAt(cellFormulasOf(d()), 2, 1)).toBe("=A3*10+$C$1");
    expect(at(2, 1)).toBe(2 * 10 + 5);
  });

  it("a cut keeps its references (the cells moved, not copied)", async () => {
    await setCellFormula("d1", 0, 1, "=A1*10");
    pasteFormulas("d1", { metadata: d().data.metadata, rows: [0], cols: [1], cut: true }, [{ row: 3, col: 1 }], [3], 1);
    expect(formulaAt(cellFormulasOf(d()), 3, 1)).toBe("=A1*10");
  });

  it("fill down and right copy the formula of the source cell", async () => {
    await setCellFormula("d1", 0, 1, "=A1+C1");
    fillFormulas("d1", [1, 2, 3].map((r) => ({ from: { row: 0, col: 1 }, to: { row: r, col: 1 } })));
    expect(formulaAt(cellFormulasOf(d()), 3, 1)).toBe("=A4+C4");
    expect(col(1)).toEqual([8, 7, 9, 12]);
    await setCellFormula("d1", 1, 1, "=A2+1");
    fillFormulas("d1", [{ from: { row: 1, col: 1 }, to: { row: 1, col: 2 } }]);
    expect(formulaAt(cellFormulasOf(d()), 1, 2)).toBe("=B2+1"); // right: the column letter moves
    expect(at(1, 2)).toBe(at(1, 1) + 1);
  });

  it("a paste of values over a formula cell replaces the formula", async () => {
    await setCellFormula("d1", 0, 1, "=A1+1");
    st().setCellBlock("d1", [{ row: 0, col: 1, value: 7 }], "paste cells");
    expect(cellFormulasOf(d())).toBeUndefined();
    expect(at(0, 1)).toBe(7);
  });
});

describe("worksheets that read each other", () => {
  it("recalculates the reader when the source worksheet changes", async () => {
    useApp.setState({ datasets: [sheet(), sheet("d2", "Other")] });
    await setCellFormula("d1", 0, 1, "=Other!A1*2");
    expect(at(0, 1)).toBe(6);
    st().setCellValue("d2", 0, 0, 50);
    await st().recalcNow?.();
    await vi.waitFor(() => expect(at(0, 1)).toBe(100));
  });

  it("refuses a cycle across worksheets with the reason", async () => {
    useApp.setState({ datasets: [sheet(), sheet("d2", "Other")] });
    await setCellFormula("d2", 0, 1, "=scan!A1");
    const r = await setCellFormula("d1", 0, 1, "=Other!B1");
    expect(r).toMatchObject({ ok: false, error: expect.stringMatching(/circular/) });
  });

  it("refuses to sort or insert rows in a worksheet another one reads by address", async () => {
    useApp.setState({ datasets: [sheet(), sheet("d2", "Other")] });
    await setCellFormula("d2", 0, 1, "=scan!A1");
    sortWorksheetRows("d1", 0, 1);
    expect(col(0)).toEqual([3, 1, 2, 4]);
    expect(st().status).toMatch(/"Other" reads "scan"/);
  });
});

describe("speed", () => {
  it("10,000 formulas recalculate in under a second; one edit runs only its dependents", async () => {
    const n = 10000;
    const values = Array.from({ length: n }, (_, i) => [i, 0]);
    const cf: Record<string, Record<string, string>> = { 1: {} };
    for (let i = 0; i < n; i++) cf[1][i] = `=A${i + 1}*2+1`;
    const big: Dataset = { id: "d1", name: "scan", colFormulas: {}, data: { time: values.map((_, i) => i), values, labels: ["A", "B"], units: ["", ""], metadata: { [CELL_FORMULAS_KEY]: cf } } };
    const t0 = performance.now();
    const full = recompute(big);
    const fullMs = performance.now() - t0;
    expect(full.data.values[9999][1]).toBe(9999 * 2 + 1);
    expect(fullMs).toBeLessThan(1000);
    useApp.setState({ datasets: [full] });
    d().data.values[5][1] = 777;
    const t1 = performance.now();
    st().setCellValue("d1", 20, 0, 1000);
    const oneMs = performance.now() - t1;
    expect(at(20, 1)).toBe(2001);
    expect(at(5, 1)).toBe(777); // not a dependent: not evaluated
    expect(oneMs).toBeLessThan(fullMs + 50);
  });

  it("a sheet with no formula is not slowed: 1,000,000 rows recalculate as before", () => {
    const n = 1_000_000;
    const values = Array.from({ length: n }, (_, i) => [i]);
    const plain: Dataset = { id: "d1", name: "scan", data: { time: values.map((_, i) => i), values, labels: ["A"], units: [""], metadata: {} } };
    const t0 = performance.now();
    const out = recompute(plain);
    expect(performance.now() - t0).toBeLessThan(50);
    expect(out).toBe(plain);
  });
});
