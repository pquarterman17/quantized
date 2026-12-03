// hidePlotPane: a plot window's pane leaves the layout, the window record stays (the store keeps one plot window).
import { describe, expect, it } from "vitest";

import { dock, emptyLayout, isOpen } from "../lib/windowLayout/ops";
import { plotRef } from "../lib/windowLayout/refs";
import { useApp } from "./useApp";
import { hidePlotPane } from "./windowLayoutMap";

describe("hidePlotPane", () => {
  it("closes the pane, keeps the window, and is a no-op for a pane that is not shown", () => {
    useApp.setState({
      windowLayout: dock(dock(emptyLayout(), plotRef("w1"), "centre"), plotRef("w2"), "centre"),
      plotWindows: [{ id: "w1", kind: "plot", datasetId: null, z: 1, title: "" }],
    } as never);
    hidePlotPane("w1");
    const l = useApp.getState().windowLayout as never;
    expect(isOpen(l, plotRef("w1"))).toBe(false);
    expect(isOpen(l, plotRef("w2"))).toBe(true);
    expect(useApp.getState().plotWindows.map((w) => w.id)).toEqual(["w1"]);
    hidePlotPane("w1");
    expect(isOpen(useApp.getState().windowLayout as never, plotRef("w1"))).toBe(false);
  });
});
