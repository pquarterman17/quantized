import { describe, expect, it } from "vitest";

import type { SpatialComposition } from "./composition";
import { defaultPlotView, type PlotWindow } from "./plotview";
import { handoffArrangements, windowShowingPage, type WindowArrangements } from "./windowArrangement";

const win = (id: string): PlotWindow => ({
  id, kind: "plot", title: id, datasetId: "d", geometry: { x: 0, y: 0, w: 1, h: 1 }, z: 0, winState: "normal",
  view: defaultPlotView(), bg: "theme", linkGroup: null, pinned: false,
});
const page = (): SpatialComposition => ({ kind: "spatial", panels: [] });
const windows = [{ ...win("a"), datasetId: "d1" }, { ...win("b"), datasetId: "d2" }];

describe("handoffArrangements", () => {
  it("keeps the outgoing window's live page and hands the incoming window its own", () => {
    const pa = page();
    const pb = page();
    const kept: WindowArrangements = { b: { datasetId: "d2", composition: pb, figureId: "fb" } };
    const out = handoffArrangements(kept, windows, { id: "a", datasetId: "d1", composition: pa }, { id: "b", datasetId: "d2" });
    expect(out.windowArrangements.a).toEqual({ datasetId: "d1", composition: pa, figureId: undefined });
    expect(out.composition).toBe(pb);
  });

  it("keeps the figure id only while the live page is the one that was applied", () => {
    const applied = page();
    const kept: WindowArrangements = { a: { datasetId: "d1", composition: applied, figureId: "fa" } };
    const same = handoffArrangements(kept, windows, { id: "a", datasetId: "d1", composition: applied }, { id: "b", datasetId: "d2" });
    expect(same.windowArrangements.a.figureId).toBe("fa");
    const replaced = handoffArrangements(kept, windows, { id: "a", datasetId: "d1", composition: page() }, { id: "b", datasetId: "d2" });
    expect(replaced.windowArrangements.a.figureId).toBeUndefined();
  });

  it("drops the outgoing entry once the window shows no page, and entries of closed windows", () => {
    const kept: WindowArrangements = { a: { datasetId: "d1", composition: page() }, gone: { datasetId: "d1", composition: page() } };
    const out = handoffArrangements(kept, windows, { id: "a", datasetId: "d1", composition: null }, { id: "b", datasetId: "d2" });
    expect(out.windowArrangements).toEqual({});
    expect(out.composition).toBeNull();
  });

  it("does not hand a page to a window that has since been rebound to another sheet", () => {
    const kept: WindowArrangements = { b: { datasetId: "d2", composition: page() } };
    const out = handoffArrangements(kept, windows, { id: "a", datasetId: "d1", composition: null }, { id: "b", datasetId: "other" });
    expect(out.composition).toBeNull();
  });
});

describe("windowShowingPage", () => {
  const live = page();
  const arrangements: WindowArrangements = {
    a: { datasetId: "d1", composition: live, figureId: "fig" },
    b: { datasetId: "d2", composition: page(), figureId: "fig2" },
  };
  it("finds the window a figure's page was applied to", () => {
    expect(windowShowingPage(arrangements, windows, "b", null, "fig")?.id).toBe("a");
    expect(windowShowingPage(arrangements, windows, "b", null, "nope")).toBeUndefined();
  });
  it("trusts the focused window's entry only while its live page is still that page", () => {
    expect(windowShowingPage(arrangements, windows, "a", live, "fig")?.id).toBe("a");
    expect(windowShowingPage(arrangements, windows, "a", page(), "fig")).toBeUndefined();
    expect(windowShowingPage(arrangements, windows, "a", null, "fig")).toBeUndefined();
  });
  it("does not report a window rebound to another sheet since its page was kept", () => {
    const rebound = [{ ...windows[0], datasetId: "o2" }, windows[1]];
    expect(windowShowingPage(arrangements, rebound, "b", null, "fig")).toBeUndefined();
    expect(windowShowingPage(arrangements, rebound, "a", live, "fig")).toBeUndefined();
  });
});
