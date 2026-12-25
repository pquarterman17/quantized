// A large analysis result comes back from a saved project whole.

import { describe, expect, it } from "vitest";

import { ANALYSIS_RESULT_VERSION, sanitizeAnalysisResults } from "./analysisResult";

const rowIds = Array.from({ length: 25_000 }, (_, i) => `r${i}`);
const result = {
  version: ANALYSIS_RESULT_VERSION,
  id: "a1",
  name: "Outliers",
  producer: { id: "test", label: "Test", version: 1 },
  sources: [],
  outputs: [],
  warnings: [],
  createdAt: "2026-01-01T00:00:00Z",
  parameters: { selection: { items: [{ rowIds }] } },
  tables: [{ columns: ["row", "value"], rows: rowIds.map((_, i) => [i, i * 2]) }],
};

describe("large analysis results", () => {
  it("keeps the settings and tables", () => {
    const [back] = sanitizeAnalysisResults(JSON.parse(JSON.stringify([result])));
    expect(back.parameters).toEqual(result.parameters);
    expect(back.tables).toEqual(result.tables);
  });

  it("says so when a part cannot be read", () => {
    const warnings: string[] = [];
    const bad = { ...result, tables: [{ columns: ["a"], rows: [[1, 2]] }] };
    sanitizeAnalysisResults([bad], warnings);
    expect(warnings).toEqual(['part of the analysis result "Outliers" could not be read and was dropped']);
  });
});
