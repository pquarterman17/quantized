// @vitest-environment jsdom
// A layout window shows its link group on its title bar, and its menu shows and sets the group and the background.

import { act, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { defaultPlotView, type PlotWindow } from "../../../lib/plotview";
import { useApp } from "../../../store/useApp";
import type { ContextMenuItem } from "../../overlays/contextMenuTypes";
import WindowControls from "./WindowControls";
import { windowMenuItems } from "./windowMenuItems";

const win = () => useApp.getState().plotWindows[0];
const items = () => windowMenuItems({ refId: "plot:a", slot: null, win: win(), datasets: [], rebind: () => {}, rename: () => {}, close: () => {} });
const submenu = (label: string) => {
  const found = items().find((i): i is Extract<ContextMenuItem, { submenu: ContextMenuItem[] }> => "submenu" in i && i.label === label);
  expect(found, label).toBeTruthy();
  return found!.submenu as Extract<ContextMenuItem, { run: () => void }>[];
};

beforeEach(() => {
  useApp.setState({
    history: [], future: [],
    plotWindows: [{ id: "a", kind: "plot", title: "Graph a", datasetId: null, view: defaultPlotView(), z: 1, winState: "normal", bg: "dark", linkGroup: 2, linkYGroup: null, pinned: false, geometry: { x: 0, y: 0, w: 400, h: 300 } } as PlotWindow],
  });
});

describe("a window's link group and background", () => {
  it("are shown checked in its menu and set in one pick", () => {
    expect(submenu("Link window group: 2").filter((r) => r.checked).map((r) => r.label)).toEqual(["Group 2"]);
    expect(submenu("Window background: Dark").filter((r) => r.checked).map((r) => r.label)).toEqual(["Dark"]);
    submenu("Link window group: 2")[0].run();
    expect(win().linkGroup).toBeNull();
    submenu("Link window group: off")[3].run();
    expect(win().linkGroup).toBe(3);
    expect(useApp.getState().history).toHaveLength(2);
  });

  it("puts the group on the title bar while there is one", () => {
    render(<WindowControls refId="plot:a" slot={null} title="Graph a" />);
    expect(screen.getByRole("img", { name: "link group 2" }).textContent).toBe("⧟2");
    act(() => useApp.getState().cycleWindowLinkGroup("a", null));
    expect(screen.queryByRole("img", { name: /link group/ })).toBeNull();
  });
});
