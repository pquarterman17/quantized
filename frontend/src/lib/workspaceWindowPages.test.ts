import { describe, expect, it } from "vitest";

import type { SpatialComposition } from "./composition";
import type { PlotWindow } from "./plotview";
import { defaultPlotView } from "./plotview";
import { parseWindowPages, windowPagesForSave } from "./workspaceWindowPages";

const win = (id: string, datasetId: string | null, kind: PlotWindow["kind"] = "plot"): PlotWindow => ({
  id, kind, title: id, datasetId, geometry: { x: 0, y: 0, w: 1, h: 1 }, z: 1, winState: "normal", view: defaultPlotView(), pinned: false,
} as PlotWindow);
const page = (): SpatialComposition => ({ kind: "spatial", panels: [] });

describe("windowPagesForSave", () => {
  const live = page();
  const windows = [win("a", "d1"), win("b", "d2")];
  const arrangements = { a: { datasetId: "d1", composition: live, figureId: "f1" }, b: { datasetId: "d2", composition: page(), figureId: "f2" } };

  it("writes the background window's entry and the focused window's while its live page is the entry's", () => {
    expect(windowPagesForSave({ windowArrangements: arrangements, composition: live, focusedWindowId: "a" }, windows))
      .toEqual({ a: { figureId: "f1", datasetId: "d1" }, b: { figureId: "f2", datasetId: "d2" } });
  });
  it("skips a focused window whose live page is no longer the entry's, and a window rebound to another sheet", () => {
    expect(windowPagesForSave({ windowArrangements: arrangements, composition: null, focusedWindowId: "a" }, windows)).toEqual({ b: { figureId: "f2", datasetId: "d2" } });
    expect(windowPagesForSave({ windowArrangements: arrangements, composition: live, focusedWindowId: "a" }, [win("a", "d9"), windows[1]])).toEqual({ b: { figureId: "f2", datasetId: "d2" } });
  });
  it("is undefined with no page, no figure id, or no such window", () => {
    expect(windowPagesForSave({}, windows)).toBeUndefined();
    expect(windowPagesForSave({ windowArrangements: { a: { datasetId: "d1", composition: live } } }, windows)).toBeUndefined();
    expect(windowPagesForSave({ windowArrangements: arrangements }, [])).toBeUndefined();
  });
});

describe("parseWindowPages", () => {
  const figures = [{ id: "f1" }] as never;
  it("keeps a reference whose window, sheet and figure exist, and drops malformed ones quietly", () => {
    const warnings: string[] = [];
    const raw = { a: { figureId: "f1", datasetId: "d1" }, ghost: { figureId: "f1", datasetId: "d1" }, c: "x", d: { figureId: 1 } };
    expect(parseWindowPages(raw, [win("a", "d1"), win("c", "d1"), win("d", "d1")], figures, warnings)).toEqual({ a: { figureId: "f1", datasetId: "d1" } });
    expect(warnings).toEqual([]);
  });
  it("drops a window now on another sheet, and names a figure that is gone", () => {
    const warnings: string[] = [];
    expect(parseWindowPages({ a: { figureId: "f1", datasetId: "d2" } }, [win("a", "d1")], figures, warnings)).toBeUndefined();
    expect(parseWindowPages({ a: { figureId: "zz", datasetId: "d1" } }, [win("a", "d1")], figures, warnings)).toBeUndefined();
    expect(warnings).toHaveLength(1);
    expect(parseWindowPages(null, [], figures, warnings)).toBeUndefined();
  });
});
