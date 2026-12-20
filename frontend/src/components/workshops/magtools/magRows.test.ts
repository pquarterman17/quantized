import { describe, expect, it } from "vitest";

import type { DataFilter, Dataset } from "../../../lib/types";
import { fitRowFlags, fitRowsSentence } from "./magRows";

function sheet(n: number, extra: Partial<Dataset> = {}): Dataset {
  return {
    id: "d", name: "d.csv", data: { time: Array.from({ length: n }, (_v, i) => i), values: Array.from({ length: n }, (_v, i) => [i * 2]), labels: ["y"], units: ["emu"], metadata: {} },
    ...extra,
  } as Dataset;
}

describe("fitRowFlags", () => {
  it("leaves excluded rows out of the fit, row by point, after the gap filter", () => {
    const ds = sheet(6, { excludedRows: [1, 4] });
    // point 0..4 came from rows 0,1,2,4,5 (row 3 was a gap): rows 1 and 4 are left out
    expect(fitRowFlags(ds, [0, 1, 2, 3, 4, 5], [0, 1, 2, 4, 5], "analysis-view")).toEqual([true, false, true, false, true]);
  });
  it("is undefined when every row is read (the option, or nothing is left out)", () => {
    expect(fitRowFlags(sheet(4, { excludedRows: [1] }), [0, 1, 2, 3], [0, 1, 2, 3], "all")).toBeUndefined();
    expect(fitRowFlags(sheet(4), [0, 1, 2, 3], [0, 1, 2, 3], "analysis-view")).toBeUndefined();
  });
  it("leaves Data-filter rows out too", () => {
    const filter: DataFilter = [{ col: -1, kind: "range", max: 1 }]; // keeps x <= 1
    const ds = sheet(4, { filter });
    const flags = fitRowFlags(ds, [0, 1, 2, 3], [0, 1, 2, 3], "analysis-view");
    expect(flags).toEqual([true, true, false, false]);
  });
});

describe("fitRowsSentence", () => {
  it("names what was left out, and is silent when nothing was", () => {
    expect(fitRowsSentence(sheet(100, { excludedRows: [95] }), 99, 100)).toBe("fitted on 99 of 100 rows (1 excluded row left out)");
    expect(fitRowsSentence(sheet(100, { excludedRows: [3, 95] }), 98, 100)).toBe("fitted on 98 of 100 rows (2 excluded rows left out)");
    expect(fitRowsSentence(sheet(100), 100, 100)).toBe("");
    expect(fitRowsSentence(sheet(100, { excludedRows: [95] }), 100, 100)).toBe("");
  });
});
