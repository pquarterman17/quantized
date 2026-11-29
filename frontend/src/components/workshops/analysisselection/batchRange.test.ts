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
  it("refuses a row range for several worksheets", () => {
    put([item("a", { rowRange: { from: 1, to: 5 } }), item("b")]);
    expect(() => batchItemRange("hysteresis", item("b"))).toThrow(/A row range applies to one worksheet/);
  });
});
