// A data column's kept formula (lib/columnFormulas.ts) through the real `.dwk` pair: saved as v11, restored, cleaned on read,
// and a sheet without one is byte for byte what it was.

import { describe, expect, it } from "vitest";

import type { Dataset } from "./types";
import { parseWorkspace, serializeWorkspace } from "./workspace";

const ds = (extra: Partial<Dataset> = {}): Dataset => ({ id: "a", name: "a", data: { time: [0, 1], values: [[1, 2], [3, 4]], labels: ["A", "B"], units: ["", ""], metadata: {} }, ...extra });

describe("column formulas persistence", () => {
  it("round-trips, and the file is v11 so v0.46.0 refuses it instead of showing stale values", () => {
    const text = serializeWorkspace({ datasets: [ds({ colFormulas: { 1: { expr: "A * 2", mode: "manual" } } })] });
    expect(JSON.parse(text).version).toBe(11);
    expect(parseWorkspace(text).datasets[0].colFormulas).toEqual({ 1: { expr: "A * 2", mode: "manual" } });
  });

  it("a sheet without one keeps its version and has no key", () => {
    const doc = JSON.parse(serializeWorkspace({ datasets: [ds()] }));
    expect(doc.version).toBeLessThan(11);
    expect(Object.keys(doc.datasets[0])).not.toContain("colFormulas");
  });

  it("a hand-edited entry is cleaned on read", () => {
    const doc = JSON.parse(serializeWorkspace({ datasets: [ds({ colFormulas: { 1: { expr: "A", mode: "auto" } } })] }));
    doc.datasets[0].colFormulas = { 1: { expr: 5, mode: "auto" }, 7: { expr: "A", mode: "auto" }, "-1": { expr: "A", mode: "auto" } };
    expect(parseWorkspace(JSON.stringify(doc)).datasets[0].colFormulas).toBeUndefined();
  });
});
