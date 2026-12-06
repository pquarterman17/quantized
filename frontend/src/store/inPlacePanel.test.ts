import { beforeEach, describe, expect, it } from "vitest";

import { useFigureDialog } from "./figureDialogs";
import { closeInPlaceText, useInPlaceText } from "./inPlaceText";
import { editPanelLegendRow, editPanelTitle, panelTitleBox } from "./inPlacePanel";
import { useApp } from "./useApp";

const root = { left: 100, right: 500, top: 50, bottom: 350 };
const over = { left: 160, right: 490, top: 60, bottom: 300 };
beforeEach(() => {
  closeInPlaceText();
  useFigureDialog.setState({ open: null });
  useApp.setState({ panelViews: undefined, history: [], future: [] });
});

describe("panelTitleBox", () => {
  it("finds the X title in the outer strip under the plot, and nothing in the tick band above it", () => {
    expect(panelTitleBox("x", root, over, 325, 340, 30, "Field (T)")).not.toBeNull();
    expect(panelTitleBox("x", root, over, 325, 310, 30, "Field (T)")).toBeNull();
  });
  it("finds the Y title in the outer strip left of the plot", () => {
    expect(panelTitleBox("y", root, over, 110, 180, 30, "M")).not.toBeNull();
    expect(panelTitleBox("y", root, over, 150, 180, 30, "M")).toBeNull();
  });
});

describe("a panel's own texts", () => {
  it("a title commits into that panel's view as one undo step; More… opens its scoped Axis popup", () => {
    editPanelTitle("p1", "y", "M (emu)", { left: 0, top: 0, width: 80, height: 16 }, true, { left: 0, top: 0, width: 30, height: 200 });
    const s = useInPlaceText.getState().spec!;
    s.onCommit("Moment");
    expect(useApp.getState().panelViews?.p1?.yAxisLabel).toBe("Moment");
    expect(useApp.getState().history).toHaveLength(1);
    s.onMore!();
    expect(useFigureDialog.getState().open).toEqual({ kind: "axis", axis: "y", scope: { panel: "p1" } });
  });
  it("a legend row's text is that panel's override for the curve; blank takes it away", () => {
    const el = document.createElement("span");
    el.textContent = "B";
    editPanelLegendRow("p1", 2, "B", el);
    useInPlaceText.getState().spec!.onCommit("Probe");
    expect(useApp.getState().panelViews?.p1?.seriesLabels).toEqual({ 2: "Probe" });
    editPanelLegendRow("p1", 2, "Probe", el);
    useInPlaceText.getState().spec!.onCommit(" ");
    expect(useApp.getState().panelViews?.p1?.seriesLabels).toBeUndefined();
  });
});
