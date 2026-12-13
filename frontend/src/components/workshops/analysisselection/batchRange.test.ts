import { beforeEach, describe, expect, it } from "vitest";

import type { AnalysisSelection, AnalysisSelectionItem } from "../../../lib/analysisSelection";
import { useAnalysisSelection } from "../../../store/analysisSelection";
import { batchItemRange } from "./batchRange";

const item = (id: string, over: Partial<AnalysisSelectionItem> = {}): AnalysisSelectionItem =>
  ({ datasetId: id, xKey: null, yKeys: [0], errorBindings: [], errorKeys: {}, factorKeys: [], rowIds: null, range: null, roi: null, ...over });
const put = (items: AnalysisSelectionItem[]) =>
  useAnalysisSelection.setState({ toolId: "hysteresis", parked: {}, selection: { version: 1, source: "tool-default", createdAt: "", items } as AnalysisSelection });

beforeEach(() => useAnalysisSelection.setState({ toolId: null, selection: null, parked: {} }));

describe("batchItemRange", () => {
  const range = { lo: 1, hi: 2, source: "typed" as const };
  it("shares the first worksheet's X range with the others", () => {
    put([item("a", { range }), item("b")]);
    expect(batchItemRange("hysteresis", item("b")).range).toEqual(range);
  });
  it("a single worksheet keeps its own item", () => {
    const only = item("a", { rowRange: { from: 1, to: 5 } });
    put([only]);
    expect(batchItemRange("hysteresis", only)).toBe(only);
  });
  it("gives every worksheet the first one's row window, by position", () => {
    put([item("a", { rowRange: { from: 1, to: 5 } }), item("b")]);
    expect(batchItemRange("hysteresis", item("b")).rowRange).toEqual({ from: 1, to: 5 });
  });
  it("a named range is a block of one worksheet: the others are refused, never read on its positions", () => {
    put([item("a", { rowRange: { from: 1, to: 5, named: "n1", namedAs: "Peak" } }), item("b")]);
    expect(batchItemRange("hysteresis", item("b")).rowRange?.refused).toMatch(/named range "Peak"/);
  });
});
