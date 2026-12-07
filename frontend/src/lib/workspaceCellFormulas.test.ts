// Cell formulas (lib/cellFormulaRefs.ts) through the real `.dwk` pair: saved as v11 (v0.46.0 would keep the numbers and never
// recalculate them), restored with the marker the eager recalculation gates on, read defensively, and nothing saved without one.

import { describe, expect, it } from "vitest";

import { CELL_FORMULAS_KEY } from "./rowSidecars";
import type { Dataset } from "./types";
import { parseWorkspace, serializeWorkspace } from "./workspace";

const ds = (metadata: Record<string, unknown> = {}, extra: Partial<Dataset> = {}): Dataset => ({ id: "a", name: "a", data: { time: [0, 1], values: [[1, 2], [3, 4]], labels: ["A", "B"], units: ["", ""], metadata }, ...extra });

describe("cell formulas persistence", () => {
  it("round-trips, and the file is v11", () => {
    const text = serializeWorkspace({ datasets: [ds({ [CELL_FORMULAS_KEY]: { 1: { 0: "=A1*2" } } }, { colFormulas: {} })] });
    expect(JSON.parse(text).version).toBe(11);
    const back = parseWorkspace(text).datasets[0];
    expect(back.data.metadata[CELL_FORMULAS_KEY]).toEqual({ 1: { 0: "=A1*2" } });
    expect(back.colFormulas).toEqual({}); // the marker is restored from the sidecar even if a file lost it
  });

  it("the sidecar alone makes the file v11, whatever the marker says", () => {
    const text = serializeWorkspace({ datasets: [ds({ [CELL_FORMULAS_KEY]: { 1: { 0: "=A1*2" } } })] });
    expect(JSON.parse(text).version).toBe(11);
    expect(parseWorkspace(text).datasets[0].colFormulas).toEqual({});
  });

  it("a sheet without one keeps its version and has no key", () => {
    const doc = JSON.parse(serializeWorkspace({ datasets: [ds()] }));
    expect(doc.version).toBeLessThan(11);
    expect(JSON.stringify(doc)).not.toContain("cell_formulas");
  });
});
