// The Y title of Bar (several series) and Paired is the joint title Box uses ("Sample A, B (µm)"), never a bare "value";
// the export takes the draw's valueLabel, so screen and figure agree.
import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { Dataset } from "../../lib/types";
import { computePairedDraw } from "./statDist3Draw";
import { useStatBarSeries } from "./useStatBarSeries";

const data = { time: [1, 2, 3], values: [[1, 2, 3], [2, 3, 4], [3, 4, 5]], labels: ["A", "B", "C"], units: ["um", "um", "um"], metadata: {} };
const active = { id: "d", name: "s", data } as unknown as Dataset;
const columns = data.labels.map((label, index) => ({ index, label }));

describe("statistical value-axis title", () => {
  it("a paired plot titles its Y by the columns, as Box does", () => {
    const d = computePairedDraw(data as never, { yCol: 0, histCols: [1], ci: false });
    expect(d.valueLabel).toBe("A, B (µm)");
  });
  it("a bar plot of several series does too", () => {
    const r = renderHook(() => useStatBarSeries(active, [0, 1, 2], 0, null, null, columns, "v")).result.current;
    expect(r.barValueLabel).toBe("A, B, C (µm)");
  });
  it("one bar series keeps its column's name", () => {
    const r = renderHook(() => useStatBarSeries(active, [1], 1, null, null, columns, "v")).result.current;
    expect(r.barValueLabel).toBe("B");
  });
});
