// GUI_REDESIGN_PLAN 3.3: the window title bar's menu: what it lists, its
// choices that show the current value, and the Dock list of the window layout.

import { cleanup, render, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { defaultPlotView, type PlotWindow } from "../../lib/plotview";
import { useApp } from "../../store/useApp";
import { allMenuLabels, clickMenuItem, findMenuItem } from "../../test/contextMenuNav";
import WindowTitleMenu from "./WindowTitleMenu";

const win = (over: Partial<PlotWindow> = {}): PlotWindow => ({
  id: "w1", kind: "plot", title: "", datasetId: "d1", geometry: { x: 0, y: 0, w: 480, h: 360 }, z: 0, winState: "normal",
  view: defaultPlotView(), bg: "theme", linkGroup: null, pinned: false, ...over,
});
const ds = (id: string) => ({ id, name: id, data: { time: [0], values: [[1]], labels: ["A"], units: [""], metadata: {} } });
const open = (w = win(), canRebind = true) => render(<WindowTitleMenu win={w} x={5} y={5} canRebind={canRebind} onClose={vi.fn()} />);
const top = () => [...document.querySelectorAll(".qzk-ctx-root > [role=menu] > * .qzk-ctx-label, .qzk-ctx-root > [role=menu] > button .qzk-ctx-label")].map((e) => e.textContent);

beforeEach(() => {
  cleanup();
  useApp.setState({ datasets: [ds("d1"), ds("d2")], plotWindows: [win()], focusedWindowId: "w1", layoutMode: "classic", history: [] });
});

describe("window title menu", () => {
  it("lists the window's commands", () => {
    open();
    expect(top()).toEqual([
      "Save editable figure", "Save editable figure as…", "Duplicate window", "Change data", "Maximize window",
      "Pin window", "Link group", "Background", "Close window", "Help with plot windows…",
    ]);
  });

  it("offers Dock only in the window layout, on Float", () => {
    open();
    expect(allMenuLabels()).not.toContain("Center");
    cleanup();
    useApp.setState({ layoutMode: "windows" });
    open();
    expect(allMenuLabels()).toEqual(expect.arrayContaining(["Dock›", "Center", "Left", "Bottom", "Right", "Float✓"]));
    expect(findMenuItem("Float✓")).toHaveAttribute("aria-checked", "true");
  });

  it("changes the data, with the current one checked", () => {
    open();
    expect(findMenuItem("d1✓")).toHaveAttribute("aria-checked", "true");
    clickMenuItem("d1✓"); // the current one: nothing happens (a rebind would reset the view)
    expect(useApp.getState().history).toHaveLength(0);
    cleanup();
    open();
    clickMenuItem("d2");
    expect(useApp.getState().plotWindows[0]!.datasetId).toBe("d2");
  });

  it("sets the link group and background directly, one undo step each", async () => {
    open();
    clickMenuItem("Group 2");
    await waitFor(() => expect(useApp.getState().plotWindows[0]!.linkGroup).toBe(2));
    expect(useApp.getState().history).toHaveLength(1);
    cleanup();
    open(useApp.getState().plotWindows[0]!);
    clickMenuItem("Dark");
    expect(useApp.getState().plotWindows[0]!.bg).toBe("dark");
    expect(useApp.getState().history).toHaveLength(2);
  });
});
