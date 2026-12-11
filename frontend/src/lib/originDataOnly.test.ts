// Origin data-only books (ledger F-914): hidden in the Library until shown, read-only through the
// existing sheet protection, and the figures that plot them stay where they were.

import { beforeEach, describe, expect, it } from "vitest";

import { useApp } from "../store/useApp";
import { insertColumn } from "../store/worksheetColumns";
import type { AnalysisResult } from "./analysisResult";
import { buildLibraryHierarchy } from "./libraryHierarchy";
import { dataOnlyWorkbookIds, isDataOnlyMeta, withoutHiddenData } from "./originDataOnly";
import { dataOnlyPatch } from "./originDataOnlyPatch";
import { PROTECTED_NOTICE } from "./sheetProtection";
import { parseWorkspace } from "./workspace";
import { serializeWorkspace } from "./workspaceSerialize";
import type { Dataset } from "./types";
import type { WorkbookNode } from "./workbooks";

const sheet = (id: string, workbookId: string, meta: Record<string, unknown> = {}): Dataset => ({
  id,
  name: `sheet ${id}`,
  data: { time: [0, 1], values: [[1], [2]], labels: ["D"], units: [""], metadata: meta },
  workbookId,
  ...dataOnlyPatch(meta),
});
const book = (id: string): WorkbookNode => ({ id, name: `book ${id}` });
const result = (id: string, source: string): AnalysisResult => ({
  version: 1, id, name: `analysis ${id}`,
  producer: { id: "signal-processing", label: "Signal Processing", version: 1 },
  sources: [{ datasetId: source, role: "input" }], outputs: [], warnings: [], createdAt: "2026-12-11T00:00:00Z",
});

const workbooks = [book("real"), book("hid")];
const datasets = [sheet("a", "real"), sheet("h", "hid", { origin_data_only: true })];

describe("data-only books", () => {
  it("reads the importer's flag and protects only the flagged sheets", () => {
    expect(isDataOnlyMeta({ origin_data_only: true })).toBe(true);
    expect(isDataOnlyMeta({ origin_data_only: "yes" })).toBe(false);
    expect(isDataOnlyMeta(undefined)).toBe(false);
    expect(datasets[1].protectedSheet).toBe(true);
    expect(datasets[0].protectedSheet).toBeUndefined();
  });

  it("hides a book whose every sheet is data-only, never a mixed one", () => {
    expect([...dataOnlyWorkbookIds(workbooks, datasets)]).toEqual(["hid"]);
    const mixed = [...datasets, sheet("m", "hid")];
    expect(dataOnlyWorkbookIds(workbooks, mixed).size).toBe(0);
  });

  it("leaves the book and its sheet out of the tree, and keeps what plots them", () => {
    const full = buildLibraryHierarchy({ folders: [], workbooks, datasets, analysisResults: [result("r", "h")] });
    expect(full.byKey.has("workbook:hid")).toBe(true);
    const shown = withoutHiddenData(full, dataOnlyWorkbookIds(workbooks, datasets));
    expect(shown.byKey.has("workbook:hid")).toBe(false);
    expect(shown.byKey.has("worksheet:h")).toBe(false);
    expect(shown.byKey.has("worksheet:a")).toBe(true);
    const lifted = shown.byKey.get("analysis-result:r");
    expect([lifted?.parentKey, lifted?.depth]).toEqual([null, 0]);
    expect(shown.roots.map((n) => n.key)).toContain("analysis-result:r");
  });

  it("changes nothing when nothing is hidden", () => {
    const full = buildLibraryHierarchy({ folders: [], workbooks, datasets });
    expect(withoutHiddenData(full, new Set())).toBe(full);
  });
});

describe("the .dwk round trip", () => {
  it("keeps the data-only flag and the protection, so a saved project reopens hidden and read-only", () => {
    const text = serializeWorkspace({ datasets: [datasets[1]] } as Parameters<typeof serializeWorkspace>[0]);
    const back = parseWorkspace(text).datasets[0];
    expect(back.protectedSheet).toBe(true);
    expect(isDataOnlyMeta(back.data.metadata)).toBe(true);
    expect([...dataOnlyWorkbookIds([book("hid")], [{ ...back, workbookId: "hid" }])]).toEqual(["hid"]);
  });
});

describe("a data-only sheet refuses edits", () => {
  beforeEach(() => {
    useApp.setState({ datasets: [datasets[1]], activeId: "h", history: [], future: [], status: "" } as Partial<ReturnType<typeof useApp.getState>>);
  });

  it("insert column is refused with the one-sentence protection reason, the sheet untouched", () => {
    const before = useApp.getState().datasets[0];
    expect(insertColumn("h", 1)).toBeNull();
    expect(useApp.getState().datasets[0]).toEqual(before);
    expect(useApp.getState().status).toContain(PROTECTED_NOTICE);
    expect(PROTECTED_NOTICE.match(/[.!?](\s|$)/g)?.length ?? 0).toBeLessThanOrEqual(1);
  });
});
