import { describe, expect, it } from "vitest";

import type { AnalysisSelectionItem } from "../lib/analysisSelection";
import { withLiveRange } from "./withLiveRange";

const item = (over: Partial<Pick<AnalysisSelectionItem, "range" | "rowRange">>) => ({ range: { lo: 2, hi: 8, source: "typed" as const }, rowRange: null, ...over });

describe("withLiveRange", () => {
  it("shows the range where a drag holds it, keeping its source", () => {
    expect(withLiveRange(item({}), { toolId: "curvefit", lo: 2.123456789, hi: 9 }).range).toEqual({ lo: 2.12346, hi: 9, source: "typed" });
  });
  it("leaves the item alone with no drag, no X range, or a row range", () => {
    const plain = item({});
    expect(withLiveRange(plain, null)).toBe(plain);
    const none = item({ range: null });
    expect(withLiveRange(none, { toolId: "curvefit", lo: 1, hi: 2 })).toBe(none);
    const rows = item({ rowRange: { from: 0, to: 3 } });
    expect(withLiveRange(rows, { toolId: "curvefit", lo: 1, hi: 2 })).toBe(rows);
  });
});
