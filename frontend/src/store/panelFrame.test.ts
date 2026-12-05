// A panel's own frame (plan item 57, row P91) through the real store: the popup draft writes `PanelView.frame` as one undo step, it
// reaches the resolved panel and the "Export page" wire, a bad value is refused or ignored where it is read, and "Reset this panel" takes it away.
import { beforeEach, describe, expect, it } from "vitest";

import { spatialComposition } from "../lib/composition";
import type { SpatialPanel } from "../lib/multipanel";
import { frameOf } from "../lib/panelFrame";
import { commitPanelFrame, frameDraftOf, frameErrors } from "../lib/panelFrameEdit";
import { panelRangeKey } from "../lib/panelKey";
import { resolveSpatialViews } from "../lib/panelViews";
import { buildSpatialPageRequest } from "../lib/spatialPageExport";
import { defaultPageSetup } from "../lib/pageGeometry";
import { resetPanelView } from "./panelViewSet";
import { useApp } from "./useApp";

const P: SpatialPanel = { datasetId: "d", xKey: null, yKeys: [0], xLim: [0, 1], yLim: [0, 1], xLog: false, yLog: false, row: 0, col: 0, sourceFigureIds: ["a"], pageRect: { left: 0.1, top: 0.1, width: 0.5, height: 0.5 }, pageAspect: 1.5 };
const KEY = panelRangeKey(P, 0);
const view = () => useApp.getState().panelViews?.[KEY];

beforeEach(() => {
  useApp.setState(useApp.getInitialState(), true);
  useApp.setState({ datasets: [{ id: "d", name: "d", data: { time: [1, 2], values: [[1], [2]], labels: ["y"], units: [""], metadata: {} } }], composition: spatialComposition([P]), history: [], future: [], status: "" });
});

describe("a panel's own frame", () => {
  it("is read valid or not at all", () => {
    expect(frameOf({ color: "#1F3A93", width: 2 })).toEqual({ color: "#1f3a93", width: 2 });
    expect(frameOf({})).toEqual({});
    expect(frameOf({ color: "red", width: -1 })).toEqual({});
    expect(frameOf({ width: 40 })).toEqual({});
    expect(frameOf("x")).toBeUndefined();
    expect(frameOf(null)).toBeUndefined();
  });
  it("the draft writes it as one undo step, reaches the resolved panel and the export wire, and Reset takes it away", () => {
    expect(commitPanelFrame(KEY, frameDraftOf(undefined))).toBe(false); // nothing changed, no undo entry
    expect(commitPanelFrame(KEY, { on: true, color: "#1f3a93", width: "2" })).toBe(true);
    expect(view()?.frame).toEqual({ color: "#1f3a93", width: 2 });
    expect(useApp.getState().history.length).toBe(1);
    const shown = resolveSpatialViews([P], useApp.getState().panelViews)[0];
    expect(shown.frame).toEqual({ color: "#1f3a93", width: 2 });
    const spec = buildSpatialPageRequest([shown], new Map([["d", { time: [1, 2], values: [[1], [2]], labels: ["y"], units: [""], metadata: {} }]]), defaultPageSetup());
    expect(spec?.panels[0].frame).toEqual({ color: "#1f3a93", width_pt: 2 });
    expect(buildSpatialPageRequest([P], new Map([["d", { time: [1, 2], values: [[1], [2]], labels: ["y"], units: [""], metadata: {} }]]), defaultPageSetup())?.panels[0]).not.toHaveProperty("frame");
    expect(resetPanelView(KEY)).toBe(true);
    expect(view()).toBeUndefined();
    useApp.getState().undo();
    expect(view()?.frame).toBeDefined();
  });
  it("switching it off removes it and keeps the panel's other settings", () => {
    useApp.setState({ panelViews: { [KEY]: { showGrid: true, frame: {} } } });
    expect(commitPanelFrame(KEY, { on: false, color: "", width: "" })).toBe(true);
    expect(view()).toEqual({ showGrid: true });
  });
  it("refuses a colour or width that does not read", () => {
    expect(frameErrors({ on: true, color: "blue", width: "" })).toHaveLength(1);
    expect(frameErrors({ on: true, color: "", width: "0" })).toHaveLength(1);
    expect(frameErrors({ on: false, color: "blue", width: "x" })).toHaveLength(0);
    expect(commitPanelFrame(KEY, { on: true, color: "blue", width: "" })).toBe(false);
    expect(view()).toBeUndefined();
  });
});
