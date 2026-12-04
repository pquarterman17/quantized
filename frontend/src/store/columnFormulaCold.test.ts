// The formula module is not loaded when a cell is edited (a cold start, or a failed load): an automatic column says so
// instead of staying stale unmarked, and is calculated when the module arrives; Recalculate now loads it.

import { beforeEach, describe, expect, it, vi } from "vitest";

import { EXTENSION_PENDING, formulaExtension as realExtension, loadFormulaExtension } from "../lib/formulaExt";
import { recomputeExtensionPending } from "../lib/formulaRefs";
import { recalcColumnFormulas } from "./columnFormulaRun";
import { useApp } from "./useApp";
import type { Dataset } from "../lib/types";

const gate = vi.hoisted(() => ({ cold: false }));
vi.mock("../lib/formulaExt", async (orig) => {
  const m = await orig<typeof import("../lib/formulaExt")>();
  return { ...m, formulaExtension: () => (gate.cold ? null : m.formulaExtension()) };
});

const sheet = (): Dataset => ({
  id: "d1",
  name: "s",
  data: { time: [0, 1], values: [[1, 2], [3, 6]], labels: ["A", "B"], units: ["", ""], metadata: {} },
  colFormulas: { 1: { expr: "A * 2", mode: "auto" } },
});
const d = () => useApp.getState().datasets[0];

beforeEach(async () => {
  gate.cold = false;
  await loadFormulaExtension();
  useApp.setState({ datasets: [sheet()], activeId: "d1", history: [], future: [] });
});

describe("a kept formula while the formula module is not loaded", () => {
  it("is marked pending after an edit, and calculated when the module arrives", () => {
    gate.cold = true;
    useApp.getState().setCellValue("d1", 0, 0, 50);
    expect(d().formulaErrors).toEqual({ B: EXTENSION_PENDING });
    expect(d().data.values[0][1]).toBe(2); // not silently "fresh"
    gate.cold = false;
    const [done] = recomputeExtensionPending(useApp.getState().datasets);
    expect(done.data.values[0][1]).toBe(100);
    expect(done.formulaErrors).toBeUndefined();
  });

  it("Recalculate now loads the module instead of doing nothing", async () => {
    useApp.setState({ datasets: [{ ...sheet(), colFormulas: { 1: { expr: "A * 2", mode: "manual" } }, data: { ...sheet().data, values: [[5, 0], [3, 0]] } }] });
    gate.cold = true;
    const run = recalcColumnFormulas("d1");
    gate.cold = false;
    await run;
    expect(realExtension()).not.toBeNull();
    expect(d().data.values.map((r) => r[1])).toEqual([10, 6]);
  });
});
