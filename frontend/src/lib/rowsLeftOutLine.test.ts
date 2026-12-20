import { describe, expect, it } from "vitest";

import type { Dataset } from "./types";
import { rowsLeftOutLine, rowsLeftOutNote } from "./rowsLeftOutLine";

const sheet = (extra: Partial<Dataset> = {}): Dataset => ({
  id: "s", name: "peaks.csv", ...extra,
  data: { time: Array.from({ length: 200 }, (_, i) => i / 2), values: Array.from({ length: 200 }, (_, i) => [i]), labels: ["y"], units: [""], metadata: {} },
});

describe("rowsLeftOutLine", () => {
  it("says every row is read when none are left out", () => {
    expect(rowsLeftOutLine(sheet())).toBe("Input: peaks.csv · 200 of 200 rows");
  });
  it("counts hand-excluded and filtered-out rows apart, as the shared input line does", () => {
    // rows 110..120 excluded by hand (11), x >= 50 keeps rows 100..199; 100 rows are filtered, 11 of them also excluded by hand
    const ds = sheet({ excludedRows: Array.from({ length: 11 }, (_, i) => 110 + i), filter: [{ col: -1, kind: "range", min: 50 }] });
    expect(rowsLeftOutLine(ds)).toBe("Input: peaks.csv · 89 of 200 rows (11 excluded rows, 100 filtered-out rows)");
  });
  it("does not count the rows of a worksheet that is still loading", () => {
    expect(rowsLeftOutLine({ ...sheet(), pending: { kind: "book" } as never })).toContain("still loading");
  });
});

describe("rowsLeftOutNote", () => {
  it("is null when the figure draws every row", () => {
    expect(rowsLeftOutNote(sheet())).toBeNull();
    expect(rowsLeftOutNote(null)).toBeNull();
  });
  it("is the line as a sentence when rows are left out", () => {
    expect(rowsLeftOutNote(sheet({ excludedRows: [3] }))).toBe("Input: peaks.csv · 199 of 200 rows (1 excluded row, 0 filtered-out rows).");
  });
});
