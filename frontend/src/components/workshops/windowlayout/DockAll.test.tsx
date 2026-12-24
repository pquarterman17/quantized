// "Dock all" is the inverse of "Float all" (real-app walkthrough defect: Float all, then Dock all, left
// a floating plot over the other plot and the Style panel, and a save kept it that way). Driven through
// the real toolbar, the real store and the real .dwk serializer. The layout is working state, never an
// undo step (store/windowLayout.test.ts), so Float all and Dock all share that rule: undo leaves them be.

import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { defaultPlotView, type PlotWindow } from "../../../lib/plotview";
import { dock, emptyLayout } from "../../../lib/windowLayout/ops";
import type { WindowLayoutV1 } from "../../../lib/windowLayout/types";
import { parseWorkspace, serializeWorkspace, type WorkspaceState } from "../../../lib/workspace";
import { checkInvariants } from "../../../test/windowLayoutInvariants";
import { useApp } from "../../../store/useApp";
import LayoutHost from "./LayoutHost";

vi.mock("../../Stage/PlotStage", () => ({ default: () => <div data-testid="plot-stage" /> }));
vi.mock("../../windows/BackgroundPlotWindow", () => ({ default: () => <div /> }));
vi.mock("../../Inspector/Inspector", () => ({ default: () => <aside data-testid="inspector" /> }));
vi.mock("../../windows/useWindowCommands", () => ({ useWindowCommands: () => {} }));
vi.mock("../../history/useHistoryCommands", () => ({ useHistoryCommands: () => {} }));
vi.mock("../../../commands/recentProjectsCommands", () => ({ useRecentProjectsCommands: () => {} }));
vi.mock("../../../commands/relinkCommands", () => ({ useRelinkCommands: () => {} }));
vi.mock("../../../commands/workbookTransferCommands", () => ({ useWorkbookTransferCommands: () => {} }));
vi.mock("../../../commands/projectLockCommands", () => ({ useProjectLockCommands: () => {} }));

class MockResizeObserver {
  observe(): void {}
  disconnect(): void {}
}
beforeAll(() => vi.stubGlobal("ResizeObserver", MockResizeObserver));
afterAll(() => vi.unstubAllGlobals());

const win = (over: Partial<PlotWindow>): PlotWindow => ({
  id: "w1", kind: "plot", title: "", datasetId: "d1", geometry: { x: 40, y: 40, w: 480, h: 360 }, z: 0, winState: "normal",
  view: defaultPlotView(), bg: "theme", linkGroup: null, pinned: false, ...over,
});
const s = () => useApp.getState();
const L = () => s().windowLayout!;
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const floatingRefs = (l: WindowLayoutV1) => Object.entries(l.placements).filter(([, p]) => p!.open && p!.slot === null).map(([r]) => r);

function seed(windows: PlotWindow[]) {
  localStorage.clear();
  let l = dock(emptyLayout(), "plot:w1", "centre");
  l = dock(l, "plot:w2", "centre");
  l = dock(l, "style", "right");
  useApp.setState({
    datasets: [{ id: "d1", name: "ds1", data: { time: [0, 1], values: [[1], [2]], labels: ["a"], units: [""], metadata: {} } }],
    activeId: "d1", plotWindows: windows, focusedWindowId: "w1", layoutMode: "windows", windowLayout: l, leftCollapsed: false, history: [], future: [],
  });
}
const two = () => [win({ id: "w1", title: "Graph A", z: 1 }), win({ id: "w2", title: "Graph B", z: 2 })];

beforeEach(() => seed(two()));

describe("Float all then Dock all", () => {
  it("leaves no floating window, keeps the focused graph, and a .dwk round trip stays docked", () => {
    render(<LayoutHost />);
    click("Float all");
    expect(floatingRefs(L()).sort()).toEqual(["plot:w1", "plot:w2", "style"]);
    click("Dock all");
    expect(floatingRefs(L())).toEqual([]);
    expect(L().z).toEqual([]);
    expect(L().placements["plot:w1"]!.slot).toBe("centre");
    expect(L().placements["plot:w2"]!.slot).toBe("centre");
    expect(L().placements.style!.slot).toBe("right");
    expect(s().focusedWindowId).toBe("w1");
    checkInvariants(L());

    const ws = { ...parseWorkspace(serializeWorkspace({ datasets: s().datasets, plotWindows: s().plotWindows, layoutMode: "windows", windowLayout: L() } as WorkspaceState), { width: 1600, height: 900 }) };
    expect(ws.windowLayout).not.toBeNull();
    expect(floatingRefs(ws.windowLayout!)).toEqual([]);
    expect(ws.windowLayout!.placements["plot:w2"]!.slot).toBe("centre");
  });

  it("does not dock a minimized plot, and the layout stays out of undo history", () => {
    seed([win({ id: "w1", title: "Graph A", z: 1 }), win({ id: "w2", title: "Graph B", z: 2, winState: "minimized" })]);
    render(<LayoutHost />);
    click("Float all");
    const before = s().history.length;
    click("Dock all");
    expect(L().placements["plot:w2"]!.slot).toBeNull();
    expect(s().history.length).toBe(before);
  });
});

describe("window-row button accessible names", () => {
  it("each begins with its visible label, the longer help staying in the title", () => {
    render(<LayoutHost />);
    const bar = screen.getByRole("toolbar", { name: "Window layout" });
    for (const label of ["Plot | Data side by side", "Tile all", "Dock all", "Float all", "Classic layout", "Format", "Data", "Analysis"]) {
      const b = within(bar).getByRole("button", { name: label });
      expect((b.textContent ?? "").replace(/^[^\w]+/, "").trim()).toBe(label);
      if (label.endsWith("all")) expect(b.getAttribute("title")!.length).toBeGreaterThan(label.length);
    }
  });
});
