// @vitest-environment jsdom
// A layout window shows its link group on its title bar, and its menu shows and sets the group and the background.

import { act, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { defaultPlotView, type PlotWindow } from "../../../lib/plotview";
import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import WindowTitleMenu from "../../windows/WindowTitleMenu";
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
    expect(submenu("Link group").filter((r) => r.checked).map((r) => r.label)).toEqual(["Group 2"]);
    expect(submenu("Background").filter((r) => r.checked).map((r) => r.label)).toEqual(["Dark"]);
    submenu("Link group")[0].run();
    expect(win().linkGroup).toBeNull();
    submenu("Link group")[3].run();
    expect(win().linkGroup).toBe(3);
    expect(useApp.getState().history).toHaveLength(2);
  });

  it("has the classic title menu's names for the same choices", () => {
    const d = { id: "d1", name: "d1", data: { time: [0], values: [[1]], labels: ["A"], units: [""], metadata: {} } } as unknown as Dataset;
    const flyouts = (rows: ContextMenuItem[]) => rows.flatMap((i) => ("submenu" in i ? [i.label] : []));
    const layout = windowMenuItems({ refId: "plot:a", slot: null, win: win(), datasets: [d], rebind: () => {}, rename: () => {}, close: () => {} });
    useApp.setState({ datasets: [d] });
    render(<WindowTitleMenu win={win()} x={5} y={5} canRebind onClose={() => {}} />);
    const classic = [...document.querySelectorAll("[aria-haspopup] .qzk-ctx-label")].map((e) => e.textContent);
    expect(flyouts(layout)).toEqual(["Change data", "Link group", "Background"]);
    expect(classic).toEqual(["Change data", "Link group", "Background"]);
  });

  it("puts the group on the title bar while there is one", () => {
    render(<WindowControls refId="plot:a" slot={null} title="Graph a" />);
    expect(screen.getByRole("img", { name: "link group 2" }).textContent).toBe("⧟2");
    act(() => useApp.getState().cycleWindowLinkGroup("a", null));
    expect(screen.queryByRole("img", { name: /link group/ })).toBeNull();
  });
});
