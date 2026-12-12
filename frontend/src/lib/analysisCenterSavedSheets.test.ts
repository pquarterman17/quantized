import { describe, expect, it } from "vitest";

import { searchSavedSheets } from "./analysisCenterSavedSheets";
import type { AnalysisResult } from "./analysisResult";
import type { Dataset } from "./types";

const sheet = (id: string, name: string, extra: Partial<Dataset> = {}, metadata: Record<string, unknown> = {}): Dataset => ({
  id, name, data: { time: [0, 1], values: [[1], [2]], labels: ["y"], units: [""], metadata }, ...extra,
});
const fitted = sheet("a", "run.csv", { fitSpec: { model: "Linear", xKey: null, yKey: 0, params: [1, 2] } as Dataset["fitSpec"] });
const report = sheet("b", "run.csv \u2014 Linear fit report", {}, { sheet_kind: "fit-report" });
const result = (over: Partial<AnalysisResult>): AnalysisResult => ({
  version: 1, id: "r", name: "r", producer: { id: "p", label: "P", version: 1 }, sources: [], outputs: [], warnings: [], createdAt: "2026-01-01T00:00:00Z", ...over,
});

describe("searchSavedSheets", () => {
  it("finds an unpublished fit and an orphaned report sheet by name, with type and source", () => {
    const hits = searchSavedSheets([fitted, report], [], "linear fit");
    expect(hits.map((h) => [h.role, h.type, h.source])).toEqual([["fit", "Curve fit", "run.csv"], ["report-sheet", "Fit report sheet", null]]);
  });
  it("skips what a catalog result already represents, and an empty query", () => {
    const fitResult = result({ settingsRef: { datasetId: "a", field: "fitSpec" } });
    const reportResult = result({ outputs: [{ datasetId: "b", role: "linked-worksheet" }] });
    expect(searchSavedSheets([fitted, report], [fitResult, reportResult], "linear")).toEqual([]);
    expect(searchSavedSheets([fitted], [], "  ")).toEqual([]);
    expect(searchSavedSheets([fitted], [], "gaussian")).toEqual([]);
  });
});
