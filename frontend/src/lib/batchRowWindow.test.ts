import { describe, expect, it } from "vitest";

import type { AnalysisSelection, AnalysisSelectionItem } from "./analysisSelection";
import { resolveAnalysisSelection, analysisSelectionSnapshot } from "./analysisSelection";
import { shareBatchRowWindow } from "./batchRowWindow";
import type { Dataset } from "./types";

const sheet = (id: string, rows: number): Dataset => ({
  id, name: id, data: { time: Array.from({ length: rows }, (_, i) => i), values: Array.from({ length: rows }, (_, i) => [i * 2]), labels: ["y"], units: [""], metadata: {} },
});
const item = (id: string, over: Partial<AnalysisSelectionItem> = {}): AnalysisSelectionItem =>
  ({ datasetId: id, xKey: null, yKeys: [0], errorBindings: [], errorKeys: {}, factorKeys: [], rowIds: null, range: null, roi: null, ...over });
const sel = (...items: AnalysisSelectionItem[]): AnalysisSelection => ({ version: 1, source: "tool-default", createdAt: "", items } as AnalysisSelection);

describe("shareBatchRowWindow", () => {
  it("carries the window onto every worksheet, so the preflight counts it and the record names it", () => {
    const shared = shareBatchRowWindow(sel(item("a", { rowRange: { from: 2, to: 6 } }), item("b"), item("c")));
    expect(shared.items.map((i) => i.rowRange)).toEqual([{ from: 2, to: 6 }, { from: 2, to: 6 }, { from: 2, to: 6 }]);
    const resolved = resolveAnalysisSelection(shared, [sheet("a", 10), sheet("b", 10), sheet("c", 10)]);
    expect(resolved.items.map((i) => i.rowCount)).toEqual([5, 5, 5]);
    expect(analysisSelectionSnapshot(shared).items.map((i) => i.rowRuns)).toEqual(["2-6", "2-6", "2-6"]);
  });
  it("a worksheet shorter than the window is an error naming the rows, never clamped", () => {
    const shared = shareBatchRowWindow(sel(item("a", { rowRange: { from: 2, to: 6 } }), item("b")));
    const resolved = resolveAnalysisSelection(shared, [sheet("a", 10), sheet("b", 4)]);
    expect(resolved.items.map((i) => i.dataset.id)).toEqual(["a"]);
    expect(resolved.issues).toEqual([expect.objectContaining({ datasetId: "b", severity: "error", message: expect.stringMatching(/rows 3-7 is beyond the worksheet's 4 rows/) })]);
  });
  it("the window may be set on any item, not only the first", () => {
    const shared = shareBatchRowWindow(sel(item("a"), item("b", { rowRange: { from: 0, to: 1 } })));
    expect(shared.items.map((i) => i.rowRange)).toEqual([{ from: 0, to: 1 }, { from: 0, to: 1 }]);
  });
  it("two different windows are not one batch window: the sheets without their own are refused", () => {
    const shared = shareBatchRowWindow(sel(item("a", { rowRange: { from: 0, to: 1 } }), item("b", { rowRange: { from: 3, to: 4 } }), item("c")));
    expect(shared.items[2]!.rowRange?.refused).toMatch(/different row ranges/);
    expect(shared.items[0]!.rowRange).toEqual({ from: 0, to: 1 });
  });
  it("a named range and picked rows are never carried", () => {
    const shared = shareBatchRowWindow(sel(item("a", { rowRange: { from: 0, to: 1, named: "id", namedAs: "Core" }, rowIds: [0, 1] }), item("b")));
    expect(shared.items[1]!.rowRange?.refused).toMatch(/named range "Core"/);
    expect(shared.items[1]!.rowIds).toBeNull();
  });
  it("one worksheet, or no window, is the same selection", () => {
    const one = sel(item("a", { rowRange: { from: 0, to: 1 } }));
    expect(shareBatchRowWindow(one)).toBe(one);
    const none = sel(item("a"), item("b"));
    expect(shareBatchRowWindow(none)).toBe(none);
  });
});
