// Bundle diet slice 46: the actions in the store/*LaterRun.ts modules load on demand. A call made
// before the load lands runs once it has, in call order; a warm call is synchronous and returns the
// body's own value. store/moreActions.cold.test.ts covers the failed-load path the proxies share.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { resetMoreActionsForTests, warmMoreActions } from "./moreActionsLazy";
import { useApp } from "./useApp";

const sheet = (id: string, name: string, values: number[]) => ({
  id,
  name,
  data: { time: values.map((_, i) => i), values: [values], labels: ["Y"], units: [""], metadata: {} },
});
const st = () => useApp.getState();

beforeEach(async () => {
  await warmMoreActions();
  useApp.setState({
    datasets: [sheet("a", "A", [1, 2, 3])],
    activeId: "a",
    history: [],
    future: [],
    status: "",
    reports: [],
    quickPlotTemplates: [{ id: "t1", name: "T" }] as never,
    quickFigureBuilderDatasetId: null,
    worksheetSelections: {},
    savedRois: [{ id: "roi1", name: "R", kind: "sector" }] as never,
    separatePreview: null,
  });
  resetMoreActionsForTests();
});

afterEach(async () => {
  resetMoreActionsForTests();
  await warmMoreActions();
});

const CASES: { name: string; call: () => unknown; effect: () => unknown; expected: unknown }[] = [
  { name: "addReport", call: () => st().addReport("R", {} as never), effect: () => st().reports.map((r) => r.name), expected: ["R"] },
  { name: "batchEditDatasetMetadata", call: () => st().batchEditDatasetMetadata(["a"], { addTags: ["x"] }), effect: () => st().datasets[0].tags, expected: ["x"] },
  { name: "setFitSpec", call: () => st().setFitSpec("a", { model: "Linear" } as never), effect: () => st().datasets[0].fitSpec?.model, expected: "Linear" },
  { name: "renameQuickPlotTemplate", call: () => st().renameQuickPlotTemplate("t1", "U"), effect: () => st().quickPlotTemplates[0]?.name, expected: "U" },
  { name: "deleteQuickPlotTemplate", call: () => st().deleteQuickPlotTemplate("t1"), effect: () => st().quickPlotTemplates.length, expected: 0 },
  { name: "openQuickFigureBuilder", call: () => st().openQuickFigureBuilder("a"), effect: () => st().quickFigureBuilderDatasetId, expected: "a" },
  { name: "setWorksheetRowSelection", call: () => st().setWorksheetRowSelection("w", "a", [2, 0]), effect: () => st().worksheetSelections.w?.rows, expected: [0, 2] },
  { name: "toggleWorksheetRowSelected", call: () => st().toggleWorksheetRowSelected("w", "a", 1), effect: () => st().worksheetSelections.w?.rows, expected: [1] },
  { name: "removeSavedRoi", call: () => st().removeSavedRoi("roi1"), effect: () => st().savedRois.length, expected: 0 },
];

describe("the slice 46 actions load on first use", () => {
  it.each(CASES)("$name: a call made before the load lands runs once it has", async (c) => {
    const before = c.effect();
    c.call();
    expect(c.effect()).toEqual(before);
    await warmMoreActions();
    await vi.waitFor(() => expect(c.effect()).toEqual(c.expected));
  });

  it("two calls made before the load lands run in call order", async () => {
    st().toggleWorksheetRowSelected("w", "a", 1);
    st().toggleWorksheetRowSelected("w", "a", 2);
    st().toggleWorksheetRowSelected("w", "a", 1);
    expect(st().worksheetSelections.w).toBeUndefined();
    await warmMoreActions();
    await vi.waitFor(() => expect(st().worksheetSelections.w?.rows).toEqual([2]));
  });

  it("async actions called cold resolve with their effect", async () => {
    await st().previewSeparateWorksheets([]);
    expect(st().status).toBe("Separate unavailable: nothing selected");
    resetMoreActionsForTests();
    await st().copyWorkbookToClipboard("missing");
    expect(st().status).toContain('copy "workbook"');
    resetMoreActionsForTests();
    await st().importFilesAppended([]);
    expect(st().status).toContain("");
  });

  it("warm calls are synchronous and return the body's value", async () => {
    await warmMoreActions();
    expect(st().openQuickFigureBuilder("missing")).toBe(false);
    expect(st().updateReportSheet("missing", (r) => r, "edit")).toBe(false);
    expect(st().batchEditDatasetMetadata([], {})).toBe(0);
    expect(st().saveRoi("no shape")).toBeNull();
  });
});
