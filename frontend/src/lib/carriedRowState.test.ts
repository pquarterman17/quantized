import { describe, expect, it } from "vitest";

import { carriedRowState } from "./carriedRowState";
import type { DataFilter, Dataset } from "./types";

function sheet(n: number, extra: Partial<Dataset> = {}): Dataset {
  return {
    id: "d", name: "d.csv", data: { time: Array.from({ length: n }, (_v, i) => i), values: Array.from({ length: n }, (_v, i) => [i * 2]), labels: ["y"], units: ["emu"], metadata: {} },
    ...extra,
  } as Dataset;
}

describe("carriedRowState", () => {
  it("keeps the excluded rows on a row-aligned output, and says so", () => {
    const { patch, note } = carriedRowState(sheet(10, { excludedRows: [2, 7] }), 10);
    expect(patch).toEqual({ excludedRows: [2, 7] });
    expect(note).toBe("2 excluded rows carried to the output");
  });
  it("carries filtered-out rows as exclusions and says the filter is not copied", () => {
    const filter: DataFilter = [{ col: -1, kind: "range", max: 1 }]; // keeps x <= 1: rows 2.. are filtered out
    const { patch, note } = carriedRowState(sheet(4, { filter, excludedRows: [0] }), 4);
    expect(patch).toEqual({ excludedRows: [0, 2, 3] });
    expect(note).toBe("3 excluded rows carried to the output (2 filtered-out as excluded; the Data filter itself is not copied)");
  });
  it("adds nothing for a sheet with no row state, and ignores rows past the output", () => {
    expect(carriedRowState(sheet(10), 10)).toEqual({ patch: {}, note: "" });
    expect(carriedRowState(sheet(10, { excludedRows: [2, 9] }), 5).patch).toEqual({ excludedRows: [2] });
  });
});
