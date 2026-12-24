// Analysis tools as layout windows (WORKSPACE_LAYOUT_PLAN P4, D7/D8): a tool
// opens as its own `tool:<id>` window (bottom by default; Curve Fit docks right, OG15, so these use another tool), one per tool, never
// registering the classic side-column dock; its close closes the tool and the
// window reopens where it was; re-docking moves the tool's DOM (its state
// survives); the pin freezes a pinnable tool's input the way the shared
// resolver expects, a non-pinnable tool says why it cannot be pinned, a run
// pins a following tool automatically, and a pin lost to another tool is said.
// Classic mode keeps the classic frame and the side-column dock exactly.
// Every assertion reads the store or the DOM, never a mock call count.

import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { JSDOM } from "jsdom";
import { useState } from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { analysisTargetDataset } from "../../../lib/analysisInputs";
import { dock, emptyLayout } from "../../../lib/windowLayout/ops";
import { defaultPlotView, type PlotWindow } from "../../../lib/plotview";
import type { Dataset } from "../../../lib/types";
import { checkInvariants } from "../../../test/windowLayoutInvariants";
import { clearSelectionForTool, seedAnalysisSelection, useAnalysisSelection } from "../../../store/analysisSelection";
import { isToolMounted, layoutTool, resetLayoutToolsForTests, setLayoutHostMounted } from "../../../store/layoutTools";
import { resetToolDockForTests, toolDockSnapshot } from "../../../store/toolDock";
import { useCommands } from "../../../store/commands";
import { popOutOf, setPopOut } from "../../../store/popouts";
import { floatAllWindows } from "../../../store/windowLayoutActions";
import { useApp } from "../../../store/useApp";
import ToolFooter from "../../overlays/ToolFooter";
import ToolWindow from "../../overlays/ToolWindow";
import { useToolAnalysisSelection } from "../analysisselection/useToolAnalysisSelection";
import LayoutHost from "./LayoutHost";

vi.mock("../../Stage/PlotStage", () => ({ default: () => <div data-testid="plot-stage" /> }));
vi.mock("../../windows/BackgroundPlotWindow", () => ({ default: ({ windowId }: { windowId: string }) => <div data-testid={`bg-${windowId}`} /> }));
vi.mock("../../Inspector/Inspector", () => ({ default: () => <aside className="qzk-inspector" data-testid="inspector" /> }));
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

const sheet = (id: string, name: string): Dataset => ({
  id,
  name,
  data: { time: [0, 1, 2], values: [[1], [2], [3]], labels: ["y"], units: [""], metadata: {} },
});
const win = (id: string, datasetId: string, z: number): PlotWindow => ({
  id, kind: "plot", title: `Graph ${id}`, datasetId, geometry: { x: 40, y: 40, w: 480, h: 360 }, z, winState: "normal",
  view: defaultPlotView(), bg: "theme", linkGroup: null, pinned: false,
});

const s = () => useApp.getState();
const L = () => s().windowLayout!;

function seed(mode: "windows" | "classic" = "windows") {
  localStorage.clear();
  resetLayoutToolsForTests();
  resetToolDockForTests();
  useAnalysisSelection.getState().clear();
  useApp.setState({
    datasets: [sheet("d1", "Sample one"), sheet("d2", "Sample two")],
    activeId: "d1",
    selectedIds: ["d1"],
    plotWindows: [win("w1", "d1", 2), win("w2", "d2", 1)],
    focusedWindowId: "w1",
    layoutMode: mode,
    windowLayout: dock(dock(emptyLayout(), "plot:w1", "centre"), "plot:w2", "left"),
    leftCollapsed: false,
    status: "",
  });
}
// jsdom's window is 1024 wide: under 1280 a tool opens floating (D6, UX pass 3 B2). These tests are about
// the wide-desk default (the bottom dock); the small-screen one has its own test below.
const jsdomWidth = window.innerWidth;
beforeEach(() => {
  (window as { innerWidth: number }).innerWidth = 1440;
  seed();
});
afterAll(() => {
  (window as { innerWidth: number }).innerWidth = jsdomWidth;
});
afterEach(() => resetLayoutToolsForTests());

/** A workshop like the real ones: its own open flag, the shared input selection
 *  (seeded live on mount, cleared on close), a stateful body, and the ToolWindow. */
function Tool({ id, title, busy, onClose }: { id: string; title: string; busy: boolean; onClose: () => void }) {
  useToolAnalysisSelection(id);
  const [count, setCount] = useState(0);
  return (
    <ToolWindow id={id} title={title} busy={busy} onClose={onClose}>
      <button onClick={() => setCount((n) => n + 1)}>count {count}</button>
    </ToolWindow>
  );
}
function Workshop({ id = "peaks", title = "Curve Fit", busy = false }: { id?: string; title?: string; busy?: boolean }) {
  const [open, setOpen] = useState(true);
  if (!open) return <button onClick={() => setOpen(true)}>reopen {id}</button>;
  return <Tool id={id} title={title} busy={busy} onClose={() => (clearSelectionForTool(id), setOpen(false))} />;
}

const frame = (name: string) => screen.getByRole("region", { name });
/** The tool registered and the host opened its window. */
const mounted = async (id: string) => {
  await expect.poll(() => isToolMounted(id)).toBe(true);
  await expect.poll(() => s().windowLayout?.placements[`tool:${id}`]?.open).toBe(true);
};
const live = () => screen.getByTestId("wl-live").textContent;

describe("tools open as layout windows", () => {
  it("opens docked right (owner 2026-12-17) with the tool's body inside, and never claims the dock column", async () => {
    render(<><LayoutHost /><Workshop /></>);
    await mounted("peaks");
    expect(L().placements["tool:peaks"]).toMatchObject({ open: true, slot: "right" });
    expect(within(frame("Curve Fit")).getByRole("button", { name: "count 0" })).toBeTruthy();
    expect(toolDockSnapshot().owner).toBeNull();
    checkInvariants(L());
    // It takes focus on open: its title bar.
    await waitFor(() => expect(document.activeElement?.closest('[data-wl-window="tool:peaks"]')).not.toBeNull());
  });

  // UX pass 3 B2: the layout sync wrote back a copy of the layout from before the tool's window opened,
  // which docked the tool again under the floating plots. It now acts on the live layout.
  it("under 1280 px the tool opens floating and stays floating once the layout has settled", async () => {
    (window as { innerWidth: number }).innerWidth = 1024;
    try {
      render(<><LayoutHost /><Workshop /></>);
      await mounted("peaks");
      await act(async () => {
        await new Promise((r) => setTimeout(r, 60));
      });
      expect(L().placements["tool:peaks"]).toMatchObject({ slot: null, open: true });
      expect(L().z.at(-1)).toBe("tool:peaks");
      await expect.poll(() => document.querySelector('[data-tool-window="peaks"]')).not.toBeNull();
    } finally {
      (window as { innerWidth: number }).innerWidth = 1440;
    }
  });

  it("one window per tool: reopening an open tool only focuses it", async () => {
    render(<><LayoutHost /><Workshop /></>);
    await mounted("peaks");
    const before = L();
    const { reopenRef } = await import("../../../store/windowLayoutActions");
    act(() => reopenRef("tool:peaks"));
    expect(L().placements["tool:peaks"]).toEqual(before.placements["tool:peaks"]);
    expect(screen.getAllByRole("region", { name: "Curve Fit" })).toHaveLength(1);
  });

  it("re-docking moves the tool's DOM: its local state survives", async () => {
    render(<><LayoutHost /><Workshop /></>);
    await mounted("peaks");
    fireEvent.click(within(frame("Curve Fit")).getByRole("button", { name: "count 0" }));
    fireEvent.click(within(frame("Curve Fit")).getByRole("button", { name: "Dock bottom" }));
    expect(L().placements["tool:peaks"]!.slot).toBe("bottom");
    expect(within(frame("Curve Fit")).getByRole("button", { name: "count 1" })).toBeTruthy();
  });

  it("Close closes the tool itself; reopening the tool puts its window back where it was", async () => {
    render(<><LayoutHost /><Workshop /></>);
    await mounted("peaks");
    fireEvent.click(within(frame("Curve Fit")).getByRole("button", { name: "Dock bottom" }));
    fireEvent.click(within(frame("Curve Fit")).getByRole("button", { name: "Close Curve Fit" }));
    expect(screen.getByRole("button", { name: "reopen peaks" })).toBeTruthy();
    expect(isToolMounted("peaks")).toBe(false);
    expect(L().placements["tool:peaks"]).toMatchObject({ open: false, slot: "bottom" });
    fireEvent.click(screen.getByRole("button", { name: "reopen peaks" }));
    await mounted("peaks");
    expect(L().placements["tool:peaks"]).toMatchObject({ open: true, slot: "bottom" });
  });

  it("Close from the window's own ✕ gives focus back to what opened the tool", async () => {
    function Launcher() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button onClick={() => setOpen(true)}>launch</button>
          {open && <Workshop />}
        </>
      );
    }
    render(<><LayoutHost /><button>other</button><Launcher /></>);
    const launch = screen.getByRole("button", { name: "launch" });
    launch.focus();
    fireEvent.click(launch);
    await mounted("peaks");
    const close = within(frame("Curve Fit")).getByRole("button", { name: "Close Curve Fit" });
    close.focus();
    fireEvent.click(close);
    await expect.poll(() => document.activeElement).toBe(launch);
  });

  // The race behind the flake, forced: the tool's own restore timer fires BEFORE React has removed the
  // window (focus is still on the doomed ✕, so it stands down), and the layout's close refocus then runs
  // once focus is lost. The opener must still win over the front window's title bar.
  it("the opener gets focus back even when the tool's restore timer fires before the window is removed", async () => {
    function Launcher() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button onClick={() => setOpen(true)}>launch</button>
          {open && <Workshop />}
        </>
      );
    }
    render(<><LayoutHost /><Launcher /></>);
    const launch = screen.getByRole("button", { name: "launch" });
    launch.focus();
    fireEvent.click(launch);
    await mounted("peaks");
    const close = within(frame("Curve Fit")).getByRole("button", { name: "Close Curve Fit" });
    close.focus();
    const realSetTimeout = window.setTimeout;
    const spy = vi.spyOn(window, "setTimeout").mockImplementation(((fn: TimerHandler, ms?: number, ...rest: unknown[]) => {
      if (ms === 0 && typeof fn === "function") {
        (fn as () => void)();
        return 0;
      }
      return realSetTimeout(fn, ms, ...rest);
    }) as typeof window.setTimeout);
    try {
      fireEvent.click(close);
    } finally {
      spy.mockRestore();
    }
    await expect.poll(() => isToolMounted("peaks")).toBe(false);
    await expect.poll(() => document.activeElement).toBe(launch);
  });

  // One rule for every tool (GUI redesign step 2.5): Escape closes. Only from a
  // field does it first step out to the title bar, so a typed value is not lost.
  it("lists every open tool as a command, and drops it on close", async () => {
    const listed = () => useCommands.getState().menuCommands.filter((c) => c.id.startsWith("layout-show-tool-")).map((c) => c.label);
    const { unmount } = render(<><LayoutHost /><Workshop /><Workshop id="baseline" title="Baseline" /></>);
    await mounted("baseline");
    await expect.poll(() => listed().sort()).toEqual(["Baseline", "Curve Fit"]);
    unmount();
    expect(listed()).toEqual([]);
  });

  it("Float all cascades tools that have no saved place", async () => {
    render(<><LayoutHost /><Workshop /><Workshop id="baseline" title="Baseline" /></>);
    await mounted("baseline");
    useApp.setState({ toolWindowLayout: {} });
    act(() => floatAllWindows());
    const rects = ["peaks", "baseline"].map((id) => s().toolWindowLayout[id]!);
    expect(Math.abs(rects[0].y - rects[1].y)).toBe(24);
  });

  it("Escape closes a docked tool", async () => {
    render(<><LayoutHost /><Workshop /></>);
    await mounted("peaks");
    const btn = within(frame("Curve Fit")).getByRole("button", { name: "count 0" });
    btn.focus();
    fireEvent.keyDown(btn, { key: "Escape" });
    await expect.poll(() => isToolMounted("peaks")).toBe(false);
    await expect.poll(() => live()).toBe("Curve Fit closed");
  });

  it("Escape keeps a tool open while it runs a job with no Cancel, and says so", async () => {
    function Running() {
      const [open, setOpen] = useState(true);
      if (!open) return null;
      return (
        <ToolWindow id="peaks" title="Curve Fit" onClose={() => setOpen(false)}>
          <button>inside</button>
          <ToolFooter primary={{ label: "Fit", run: () => {}, busy: true }} />
        </ToolWindow>
      );
    }
    render(<><LayoutHost /><Running /></>);
    await mounted("peaks");
    const btn = within(frame("Curve Fit")).getByRole("button", { name: "inside" });
    btn.focus();
    fireEvent.keyDown(btn, { key: "Escape" });
    await expect.poll(() => s().status).toBe("Curve Fit is still running, so it stays open.");
    expect(isToolMounted("peaks")).toBe(true);
  });

  it("Escape does not close a tool that is out in a window of its own", async () => {
    const win = new JSDOM("<!doctype html><html><head></head><body></body></html>").window as unknown as Window & typeof globalThis;
    const out = win.document;
    render(<><LayoutHost /><Workshop /></>);
    await mounted("peaks");
    act(() => setPopOut("peaks", { doc: out, body: out.body, win, close: () => setPopOut("peaks", null) }));
    await expect.poll(() => out.querySelector("[data-tool-window] button")).not.toBeNull();
    const btn = [...out.querySelectorAll("button")].find((b) => b.textContent === "count 0")!;
    fireEvent.keyDown(btn, { key: "Escape" });
    await new Promise((r) => setTimeout(r, 20));
    expect(isToolMounted("peaks") || popOutOf("peaks") !== undefined).toBe(true);
    expect(out.querySelector("[data-tool-window] button")).not.toBeNull();
    act(() => setPopOut("peaks", null));
  });

  it("Escape in a tool's field steps out to the title bar first, floating too", async () => {
    render(<><LayoutHost /><Workshop /></>);
    await mounted("peaks");
    fireEvent.click(within(frame("Curve Fit")).getByRole("button", { name: "Dock right" }));
    await expect.poll(() => document.querySelector('[data-tool-window="peaks"]')).not.toBeNull();
    const float = document.querySelector('[data-tool-window="peaks"]') as HTMLElement;
    const field = document.createElement("input");
    float.querySelector(".qzk-wl-tool-node")!.appendChild(field);
    field.focus();
    fireEvent.keyDown(field, { key: "Escape" });
    await expect.poll(() => document.activeElement?.closest(".qzk-win-title") !== null).toBe(true);
    expect(isToolMounted("peaks")).toBe(true);
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await expect.poll(() => isToolMounted("peaks")).toBe(false);
    await expect.poll(() => live()).toBe("Curve Fit closed");
  });

  it("floats in the classic frame at its own rect, with the dock buttons and its body", async () => {
    render(<><LayoutHost /><Workshop /></>);
    await mounted("peaks");
    fireEvent.click(within(frame("Curve Fit")).getByRole("button", { name: "Dock right" }));
    expect(L().placements["tool:peaks"]!.slot).toBeNull();
    await expect.poll(() => document.querySelector('[data-tool-window="peaks"]')).not.toBeNull();
    const float = document.querySelector('[data-tool-window="peaks"]') as HTMLElement;
    expect(within(float).getByRole("button", { name: "count 0" })).toBeTruthy();
    expect(within(float).getByRole("button", { name: "Dock bottom" }).getAttribute("aria-pressed")).toBe("false");
  });

  it("a saved window for a tool this version does not have is dropped, and named", async () => {
    useApp.setState({ windowLayout: dock(dock(L(), "tool:warp-drive", "bottom"), "tool:baseline", "bottom") });
    render(<LayoutHost />);
    await expect.poll(() => L().placements["tool:warp-drive"]).toBeUndefined();
    expect(L().placements["tool:baseline"]).toBeDefined();
    expect(s().status).toBe("Window layout: 1 tool window not restored (warp-drive: not a tool this version has).");
  });

  it("a tool placement whose tool is closed is not drawn, and closes", async () => {
    useApp.setState({ windowLayout: dock(L(), "tool:baseline", "bottom") });
    render(<LayoutHost />);
    expect(document.querySelector('[data-wl-window="tool:baseline"]')).toBeNull();
    await expect.poll(() => L().placements["tool:baseline"]!.open).toBe(false);
    expect(L().placements["tool:baseline"]!.slot).toBe("bottom");
  });
});

describe("tool windows follow the focused plot, with a pin", () => {
  const pinBtn = (name = "Curve Fit") => within(frame(name)).getByRole("button", { name: new RegExp(`^Pin ${name}`) });

  it("the pin freezes the tool's input on its dataset (a non-live handoff); unpin follows again", async () => {
    render(<><LayoutHost /><Workshop /></>);
    await mounted("peaks");
    expect(pinBtn().getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(pinBtn());
    expect(L().pins).toEqual({ "tool:peaks": "d1" });
    expect(useAnalysisSelection.getState()).toMatchObject({ toolId: "peaks", selection: { source: "plot", items: [{ datasetId: "d1" }] } });
    act(() => s().focusWindow("w2"));
    expect(s().activeId).toBe("d2");
    expect(useAnalysisSelection.getState().selection?.items[0]?.datasetId).toBe("d1");
    expect(within(frame("Curve Fit")).getByTestId("tool-pin-peaks").textContent).toContain("pinned to Sample one");
    fireEvent.click(pinBtn());
    expect(L().pins).toEqual({});
    expect(useAnalysisSelection.getState().selection).toMatchObject({ source: "tool-default", items: [{ datasetId: "d2" }] });
  });

  it("a pinned tool whose dataset is deleted refuses (the resolver's handoff rule), never switches", async () => {
    render(<><LayoutHost /><Workshop /></>);
    await mounted("peaks");
    fireEvent.click(pinBtn());
    act(() => useApp.setState({ datasets: [sheet("d2", "Sample two")], activeId: "d2" }));
    const sel = useAnalysisSelection.getState().selection!;
    expect(analysisTargetDataset(s().datasets, s().activeId, sel.items[0], sel.source === "tool-default")).toBeNull();
  });

  it("closing a pinned tool keeps its pin for next time (its own clear is not a lost pin), and reopening restores it", async () => {
    render(<><LayoutHost /><Workshop /></>);
    await mounted("peaks");
    fireEvent.click(pinBtn());
    act(() => s().focusWindow("w2"));
    fireEvent.click(within(frame("Curve Fit")).getByRole("button", { name: "Close Curve Fit" }));
    expect(L().pins).toEqual({ "tool:peaks": "d1" });
    expect(s().status).not.toMatch(/no longer pinned/);
    fireEvent.click(screen.getByRole("button", { name: "reopen peaks" }));
    await mounted("peaks");
    // The tool's own live seed (d2, the active plot) did not win: the saved pin is back.
    await expect.poll(() => useAnalysisSelection.getState().selection?.items[0]?.datasetId).toBe("d1");
    expect(L().pins).toEqual({ "tool:peaks": "d1" });
  });

  it("a tool that reads the plot directly cannot be pinned, and says why", async () => {
    render(<><LayoutHost /><Workshop id="baseline" title="Baseline" /></>);
    await mounted("baseline");
    expect(pinBtn("Baseline").getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(pinBtn("Baseline"));
    expect(L().pins ?? {}).toEqual({});
    expect(live()).toBe("Baseline reads the focused plot directly, so it follows the plot and cannot be pinned yet.");
  });

  it("a run pins a following tool for its duration, and says so both ways", async () => {
    const { rerender } = render(<><LayoutHost /><Workshop /></>);
    await mounted("peaks");
    rerender(<><LayoutHost /><Workshop busy /></>);
    await expect.poll(() => layoutTool("peaks")?.autoPin).toBe("d1");
    expect(s().status).toBe("Curve Fit is pinned to Sample one while it runs.");
    expect(L().pins ?? {}).toEqual({}); // a run's pin is never saved
    act(() => s().focusWindow("w2"));
    expect(useAnalysisSelection.getState().selection?.items[0]?.datasetId).toBe("d1");
    rerender(<><LayoutHost /><Workshop busy={false} /></>);
    await expect.poll(() => layoutTool("peaks")?.autoPin).toBeNull();
    expect(useAnalysisSelection.getState().selection).toMatchObject({ source: "tool-default", items: [{ datasetId: "d2" }] });
    expect(live()).toBe("Curve Fit finished and follows the focused plot again");
  });

  it("a pin lost to another tool taking the shared selection is dropped, and said", async () => {
    render(<><LayoutHost /><Workshop /></>);
    await mounted("peaks");
    fireEvent.click(pinBtn());
    act(() => void seedAnalysisSelection("peaks", "tool-default"));
    expect(L().pins).toEqual({});
    expect(s().status).toMatch(/^Curve Fit is no longer pinned: another tool took the shared input selection/);
  });

  it("a saved pin is restored when the tool opens: its input is frozen on that dataset", async () => {
    useApp.setState({ windowLayout: { ...L(), pins: { "tool:peaks": "d2" } } });
    render(<><LayoutHost /><Workshop /></>);
    await mounted("peaks");
    expect(useAnalysisSelection.getState()).toMatchObject({ toolId: "peaks", selection: { source: "plot", items: [{ datasetId: "d2" }] } });
  });
});

describe("while a full-workspace view replaces the layout host", () => {
  it("a tool shows in the classic floating frame, and its content survives the host coming back", async () => {
    const { rerender } = render(<>{null}<Workshop /></>);
    act(() => setLayoutHostMounted(false));
    await expect.poll(() => document.querySelector('[data-tool-window="peaks"]')).not.toBeNull();
    const float = document.querySelector('[data-tool-window="peaks"]') as HTMLElement;
    fireEvent.click(within(float).getByRole("button", { name: "count 0" }));
    expect(toolDockSnapshot().owner).toBeNull();
    rerender(<><LayoutHost /><Workshop /></>);
    await mounted("peaks");
    expect(within(frame("Curve Fit")).getByRole("button", { name: "count 1" })).toBeTruthy();
    expect(document.querySelector('[data-tool-window="peaks"]')).toBeNull();
  });
});

describe("turning the layout on", () => {
  it("seeds a docked analysis tool as a tool window, but not a docked panel that is not one", async () => {
    const { seedLayout } = await import("../../../store/windowLayoutRun");
    const { registerDockable } = await import("../../../store/toolDock");
    const off = registerDockable("waterfall", 300);
    expect(seedLayout(s()).placements["tool:waterfall"]).toBeUndefined();
    off();
    const off2 = registerDockable("peaks", 340);
    expect(seedLayout(s()).placements["tool:peaks"]).toBeDefined();
    off2();
  });
});

describe("classic mode is unchanged", () => {
  it("the classic frame and the side-column dock, no layout window", () => {
    seed("classic");
    render(<ToolWindow id="peaks" title="Curve Fit" dockable onClose={() => {}}>body</ToolWindow>);
    // Synchronous: the classic frame, not the lazy layout chunk.
    expect(document.querySelector('[data-tool-window="peaks"]')).not.toBeNull();
    expect(toolDockSnapshot().owner).toBe("peaks");
    expect(isToolMounted("peaks")).toBe(false);
  });
});
