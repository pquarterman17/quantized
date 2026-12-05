// An error travels: a formula that reads an error cell is that error, and a blank cell is still just missing.

import { beforeEach, describe, expect, it, vi } from "vitest";

import { loadFormulaExtension } from "../lib/formulaExt";
import type { Dataset } from "../lib/types";
import { setCellFormula } from "./cellFormulaRun";
import { setColumnFormula } from "./columnFormulaRun";
import { useApp } from "./useApp";

vi.mock("../components/overlays/ConfirmDialog", () => ({ askConfirm: vi.fn() }));

const sheet = (id: string, name: string): Dataset => ({
  id,
  name,
  data: { time: [0, 1, 2, 3], values: [[3, 0, 5], [1, 0, 6], [2, 0, 7], [4, 0, 8]], labels: ["A", "B", "C"], units: ["", "", ""], metadata: {} },
});
const st = () => useApp.getState();
const d = (i = 0) => st().datasets[i];
const at = (r: number, c: number, i = 0) => d(i).data.values[r][c];
const err = (c: number, r: number, i = 0) => d(i).cellFormulaErrors?.[`${c}:${r}`];

beforeEach(async () => {
  await loadFormulaExtension();
  useApp.setState({ datasets: [sheet("d1", "scan")], activeId: "d1" });
  await setCellFormula("d1", 0, 1, "=A1/0"); // B1: #DIV/0
  await setCellFormula("d1", 1, 1, "=A2+1");
});

describe("a formula that reads an error cell is that error", () => {
  it("a range function over an error cell is the error, never a partial sum, and names the source cell", async () => {
    await setCellFormula("d1", 3, 1, "=sum(B1:B3)");
    expect(at(3, 1)).toBeNaN();
    expect(err(1, 3)).toMatch(/^#DIV\/0 — from B1: /);
  });

  it("a plain reference passes it on once, keeping the origin", async () => {
    await setCellFormula("d1", 2, 1, "=B1+1");
    await setCellFormula("d1", 3, 1, "=B3*2");
    expect(err(1, 2)).toMatch(/^#DIV\/0 — from B1: /);
    expect(err(1, 3)).toBe(err(1, 2)); // the same origin, not a chain
    expect(err(1, 3)).not.toMatch(/from B3/);
  });

  it("clears when the source is fixed, and only then", async () => {
    await setCellFormula("d1", 3, 1, "=sum(B1:B3)");
    st().setCellValue("d1", 0, 1, 1); // typing a value over B1 removes the error source
    expect(err(1, 3)).toBeUndefined();
    expect(at(3, 1)).toBe(1 + 2 + 0);
  });

  it("a blank cell is not an error: it stays missing, the sum skips it", async () => {
    await setCellFormula("d1", 3, 1, "=sum(B2:B3)");
    expect(err(1, 3)).toBeUndefined();
    expect(at(3, 1)).toBe(2 + 0);
  });

  it("passes across worksheets and names the sheet", async () => {
    useApp.setState((s) => ({ datasets: [...s.datasets, sheet("d2", "other")] }));
    await setCellFormula("d2", 0, 0, "=scan!B1+1");
    expect(at(0, 0, 1)).toBeNaN();
    expect(err(0, 0, 1)).toMatch(/^#DIV\/0 — from scan!B1: /);
  });

  it("a column formula that combines rows over an error column is that error; a row-by-row one only blanks the rows", async () => {
    expect(await setColumnFormula("d1", 2, "B * 2", "auto")).toMatchObject({ ok: true });
    expect(at(0, 2)).toBeNaN();
    expect(at(1, 2)).toBe(4); // B2 = A2 + 1 = 2
    expect(d().formulaErrors?.C).toBeUndefined();
    expect(await setColumnFormula("d1", 2, "B - mean(B)", "auto")).toMatchObject({ ok: true });
    expect(d().data.values.every((r) => Number.isNaN(r[2]))).toBe(true);
    expect(d().formulaErrors?.C).toMatch(/^#DIV\/0 — from B1: .*combines rows/);
  });
});

describe("renaming a worksheet", () => {
  const two = async () => {
    useApp.setState((s) => ({ datasets: [...s.datasets, sheet("d2", "other")] }));
    await setCellFormula("d2", 0, 0, "=scan!A1");
  };
  it("rewrites the readers in the same undo step, quoting a name that needs it", async () => {
    useApp.setState((s) => ({ datasets: [...s.datasets, sheet("d2", "other"), sheet("d3", "My sheet")] }));
    await setCellFormula("d2", 0, 0, "=scan!A1+'My sheet'!A1+sum(scan!A1:A2)");
    st().renameDataset("d1", "Scan 2");
    expect(cellFormulaTexts(1)).toBe("=\'Scan 2\'!A1+\'My sheet\'!A1+sum(\'Scan 2\'!A1:A2)");
    expect(at(0, 0, 1)).toBe(3 + 3 + 4);
    st().renameDataset("d3", "mine");
    expect(cellFormulaTexts(1)).toBe("=\'Scan 2\'!A1+mine!A1+sum(\'Scan 2\'!A1:A2)");
    st().undo();
    expect(cellFormulaTexts(1)).toBe("=\'Scan 2\'!A1+\'My sheet\'!A1+sum(\'Scan 2\'!A1:A2)");
    st().undo();
    expect(cellFormulaTexts(1)).toBe("=scan!A1+\'My sheet\'!A1+sum(scan!A1:A2)");
    expect(d(0).name).toBe("scan");
  });
  it("a reason that names the renamed sheet follows the rename", async () => {
    useApp.setState((s) => ({ datasets: [...s.datasets, sheet("d2", "other")] }));
    await setCellFormula("d2", 0, 0, "=sum(scan!B1:B2)");
    expect(err(0, 0, 1)).toMatch(/^#DIV\/0 — from scan!B1: /);
    st().renameDataset("d1", "Scan 3");
    expect(err(0, 0, 1)).toMatch(/^#DIV\/0 — from Scan 3!B1: /);
  });
  it("refuses a name another worksheet carries when a formula reads it, and a name with a quote mark", async () => {
    await two();
    useApp.setState((s) => ({ datasets: [...s.datasets, sheet("d3", "spare")] }));
    st().renameDataset("d3", "scan");
    expect(d(2).name).toBe("spare"); // would make `scan!A1` ambiguous
    st().renameDataset("d1", "Bob's");
    expect(d(0).name).toBe("scan");
    st().renameDataset("d3", "free"); // nothing reads "spare": fine
    expect(d(2).name).toBe("free");
  });
  it("refuses to type a formula that names a sheet carried twice", async () => {
    useApp.setState((s) => ({ datasets: [...s.datasets, sheet("d2", "other"), sheet("d3", "scan")] }));
    expect(await setCellFormula("d2", 0, 0, "=scan!A1")).toMatchObject({ ok: false, error: expect.stringMatching(/more than one worksheet/i) });
  });
});

const cellFormulaTexts = (i: number): string => Object.values(d(i).data.metadata?.__quantized_cell_formulas as Record<string, Record<string, string>>)[0]["0"];
