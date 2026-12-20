import { describe, expect, it } from "vitest";
import { reportRowCountLine, stampReportRowCount } from "./reportRowCount";
import type { ReportSheet } from "./report";
import type { Dataset } from "./types";

function sheet(n: number, excluded: number[], filteredKeep?: number[]): Dataset {
  const time = Array.from({ length: n }, (_v, i) => i);
  const values = time.map((i) => [i, filteredKeep ? (filteredKeep.includes(i) ? 1 : 0) : 1]);
  return {
    id: "d1",
    name: "s.csv",
    data: { time, values, labels: ["y", "keep"], units: ["", ""], metadata: {} },
    excludedRows: excluded,
    ...(filteredKeep ? { filter: [{ col: 1, kind: "range", min: 1, max: 1 }] } : {}),
  } as unknown as Dataset;
}
const report = (): ReportSheet => ({ title: "t", sections: [{ title: "Results", blocks: [{ type: "text", text: "x" }] }], source_refs: [{ kind: "dataset", id: "d1" }] });

describe("reportRowCount", () => {
  it("says nothing when no row is dropped", () => {
    expect(reportRowCountLine(sheet(10, []))).toBe("");
    expect(stampReportRowCount(report(), [sheet(10, [])])).toEqual(report());
  });
  it("leaves a report without sections as it is", () => {
    const bare = { title: "t" } as unknown as ReportSheet;
    expect(stampReportRowCount(bare, [sheet(10, [1])], "d1")).toBe(bare);
  });
  it("counts excluded rows against the total", () => {
    expect(reportRowCountLine(sheet(10, [1, 2, 3]))).toBe("Worksheet rows: 7 of 10 active in s.csv when this report was made (3 excluded rows, 0 filtered-out rows).");
  });
  it("counts filtered-out rows and stamps the first section once", () => {
    const ds = sheet(10, [], [0, 1, 2, 3, 4]);
    const once = stampReportRowCount(report(), [ds]);
    expect(once.sections[0]?.blocks[0]).toEqual({ type: "text", text: "Worksheet rows: 5 of 10 active in s.csv when this report was made (0 excluded rows, 5 filtered-out rows)." });
    expect(stampReportRowCount(once, [ds])).toEqual(once);
  });
});
