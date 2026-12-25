import { describe, expect, it } from "vitest";

import { canonicalFunctions, functionNames } from "./formulaCanonical";
import { resolveColumnNames } from "./formulaColumnNames";
import { ROW_FUNCS } from "./formulaRefs";
import { compileFormula } from "./formula";
import { setCellFormula } from "../store/cellFormulaRun";
import { useApp } from "../store/useApp";

describe("function names typed in another case", () => {
  it("are respelled; names, constants and quoted text are not", () => {
    expect(canonicalFunctions("SUM(A) + Sqrt (B) + COL(\"SUM(x)\") + SUM*PI + LOG10(A)")).toBe('sum(A) + sqrt (B) + col("SUM(x)") + SUM*PI + log10(A)');
    expect(canonicalFunctions("nope(1) + sum(A)")).toBe("nope(1) + sum(A)");
  });

  it("covers every row function", () => {
    for (const n of Object.keys(ROW_FUNCS)) expect(functionNames().has(n)).toBe(true);
    expect(() => compileFormula(resolveColumnNames("IF(A > 0, AVERAGEIF(A, A > 0), ROWSUM(A, B))", ["a", "b"]))).not.toThrow();
  });

  it("stores =SUM(A) as sum(A) from the column path", () => {
    useApp.setState({ datasets: [], activeId: null });
    useApp.getState().addDataset({ id: "d", name: "d", data: { time: [1, 2], values: [[1], [2]], labels: ["m"], units: [""], metadata: {} } } as never);
    expect(useApp.getState().addFormula("d", "total", "SUM(A)")).toBe(true);
    const ds = useApp.getState().datasets[0];
    expect(ds.formulas?.[0].expr).toBe("sum(A)");
    expect(ds.data.values.map((r) => r[1])).toEqual([3, 3]);
  });

  it("stores a cell formula with the app's spelling", async () => {
    useApp.setState({ datasets: [], activeId: null });
    useApp.getState().addDataset({ id: "c", name: "c", data: { time: [1, 2], values: [[1], [2]], labels: ["m"], units: [""], metadata: {} } } as never);
    expect(await setCellFormula("c", 0, 0, "=Sum(A2:A2) * 2")).toEqual({ ok: true });
    const ds = useApp.getState().datasets[0];
    expect(JSON.stringify(ds.data.metadata)).toContain("=sum(A2:A2) * 2");
    expect(ds.data.values[0][0]).toBe(4);
  });
});
