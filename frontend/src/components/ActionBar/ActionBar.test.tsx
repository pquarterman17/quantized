// @vitest-environment jsdom
// The Action bar on the real window-layout host: whose window it acts on, what each set holds, what stays put, the
// reasons on what does not apply, the view switch and its Escape, and the toolbar keyboard pattern.

import { quickExportSlot } from "../../lib/quickExportPrefs";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { defaultPlotView, type PlotWindow } from "../../lib/plotview";
import type { Dataset } from "../../lib/types";
import { loadFormulaExtension } from "../../lib/formulaExt";
import { getPlots2Mode, setPlots2Mode } from "../../lib/plots2Mode";
import { dock, emptyLayout, float } from "../../lib/windowLayout/ops";
import { useActionBar } from "../../store/actionBar";
import { focusRef } from "../../store/windowLayoutActions";
import { useToasts } from "../../store/toasts";
import { useApp } from "../../store/useApp";
import LayoutHost from "../workshops/windowlayout/LayoutHost";
import { bar, openBarMenu, row } from "./barTestkit";

vi.mock("../Stage/PlotStage", () => ({ default: () => <div data-testid="plot-stage" /> }));
vi.mock("../windows/BackgroundPlotWindow", () => ({ default: () => <div data-testid="background" /> }));
vi.mock("../Inspector/Inspector", () => ({ default: () => <div /> }));

const s = () => useApp.getState();
const ds = (id: string, labels: string[]): Dataset =>
  ({ id, name: `${id}.csv`, data: { time: [0, 1, 2], values: [0, 1, 2].map((i) => labels.map((_, c) => i + c)), labels, units: labels.map(() => ""), metadata: {} } }) as Dataset;
const win = (id: string, datasetId: string | null, over: Partial<PlotWindow> = {}): PlotWindow =>
  ({ id, kind: "plot", title: `Graph ${id}`, datasetId, view: defaultPlotView(), z: 1, winState: "normal", bg: "theme", linkGroup: null, linkYGroup: null, pinned: false, geometry: { x: 0, y: 0, w: 400, h: 300 }, ...over }) as PlotWindow;

beforeAll(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});
afterAll(() => vi.unstubAllGlobals());

beforeEach(() => {
  setPlots2Mode(null);
  useActionBar.setState({ dataOver: null, notice: null, moving: null });
  let l = dock(emptyLayout(), "plot:a", "centre");
  for (const ref of ["plot:b", "plot:sheet"] as const) l = dock(l, ref, "centre");
  l = dock(dock(l, "style", "right"), "data", "right");
  useApp.setState({
    ...defaultPlotView(), composition: null, facetKey: null, datasets: [ds("one", ["Y1", "Y2"]), ds("two", ["Y1"])], activeId: "one", selectedIds: [], yKeys: null,
    plotWindows: [win("sheet", "one", { kind: "worksheet", z: 1 }), win("b", "two", { z: 2 }), win("a", "one", { z: 3 })],
    focusedWindowId: "a", layoutMode: "windows", windowLayout: l, history: [], future: [], viewHistory: [], viewFuture: [],
    plotTool: "pointer", drawShapeKind: null, status: "", statusWarn: null,
  });
});

const btn = (name: string | RegExp) => within(bar()).getByRole("button", { name });
const target = () => screen.getByTestId("bar-target").textContent;
const names = () => within(bar()).getAllByRole("button").map((b) => b.getAttribute("aria-label"));

describe("the window it acts on", () => {
  it("is the one in front, named on the bar and drawn active; Style never takes it", () => {
    render(<LayoutHost />);
    const active = () => [...document.querySelectorAll(".qzk-wl-frame.focused")].map((f) => f.getAttribute("data-wl-window"));
    expect(target()).toBe("Graph a");
    expect(active()).toEqual(["plot:a"]);
    act(() => focusRef("plot:b"));
    expect(target()).toBe("Graph b");
    expect(active()).toEqual(["plot:b"]);
    act(() => focusRef("style"));
    expect(target()).toBe("Graph b");
  });

  it("changes set with the window's type: worksheet, Data, and back to the graph", async () => {
    render(<LayoutHost />);
    act(() => focusRef("plot:sheet"));
    expect(await screen.findByRole("textbox", { name: "Formula" })).toBeTruthy();
    expect(bar().contains(screen.getByRole("textbox", { name: "Formula" }))).toBe(true);
    expect(within(bar()).queryByRole("button", { name: "Pan" })).toBeNull();
    act(() => focusRef("data"));
    await waitFor(() => expect(target()).toBe("Data"));
    expect(screen.getAllByRole("textbox", { name: "Formula" })).toHaveLength(1); // one bar, one set
    act(() => focusRef("plot:a"));
    expect(target()).toBe("Graph a");
    expect(btn("Pan")).toBeTruthy();
  });

  it("a press on the floating graph already focused takes the bar back from the Data window", async () => {
    useApp.setState((st) => ({ windowLayout: float(st.windowLayout!, "plot:a") }));
    render(<LayoutHost />);
    act(() => focusRef("data"));
    await waitFor(() => expect(target()).toBe("Data"));
    fireEvent.pointerDown(document.querySelector('[data-qz-window="a"] .qzk-plotwin-body')!);
    expect(target()).toBe("Graph a");
    expect(btn("Pan")).toBeTruthy();
  });

  it("with no window or no data shows the same set, disabled with the reason, and says it when pressed", () => {
    render(<LayoutHost />);
    const before = names();
    act(() => useApp.setState({ datasets: [], activeId: null, plotWindows: [], focusedWindowId: null }));
    expect(target()).toBe("No window");
    expect(names()).toEqual(before);
    expect(btn("Pan").getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(btn("Pan"));
    expect(s().plotTool).toBe("pointer");
    expect(s().statusWarn).toBe("Pan: Import or select a dataset first");
  });
});

describe("the graph set", () => {
  it("shows the one armed tool as pressed; a tool ends a drawing mode", () => {
    render(<LayoutHost />);
    expect(btn("Pointer").getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(btn("Zoom"));
    expect([btn("Pointer"), btn("Zoom")].map((b) => b.getAttribute("aria-pressed"))).toEqual(["false", "true"]);
    fireEvent.click(btn("Draw arrow"));
    expect(btn("Zoom").getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(btn("Pan"));
    expect([s().plotTool, s().drawShapeKind]).toEqual(["pan", null]);
    openBarMenu("Measure");
    fireEvent.click(row("Integrate"));
    expect(s().plotTool).toBe("integ");
    expect(btn("Measure: Integrate").classList.contains("on")).toBe(true);
  });

  it("Log X and Log Y are pressed-state toggles, one undo step each", () => {
    render(<LayoutHost />);
    fireEvent.click(btn("Log Y"));
    expect(s().yScale).toBe("log");
    expect(btn("Log Y").getAttribute("aria-pressed")).toBe("true");
    expect(s().history).toHaveLength(1);
    act(() => s().undo());
    expect(btn("Log Y").getAttribute("aria-pressed")).toBe("false");
  });

  it("Undo, Redo and Previous view carry the command's name and reason", async () => {
    render(<LayoutHost />);
    expect(btn("Undo").getAttribute("aria-disabled")).toBe("true");
    act(() => s().setYScale("log"));
    fireEvent.click(btn("Undo change Y scale"));
    expect(s().yScale).toBe("linear");
    expect(btn("Redo change Y scale").getAttribute("aria-disabled")).toBeNull();
    act(() => s().recordView({ xLim: null, yLim: null }, { xLim: [0, 1], yLim: null }));
    await waitFor(() => expect(btn(/previous view/i).getAttribute("aria-disabled")).toBeNull()); // the curated commands are in
    fireEvent.click(btn(/previous view/i));
    expect(s().xLim).toBeNull();
  });

  it("keeps every control in its place in all four views, disabling what has nothing to act on", () => {
    render(<LayoutHost />);
    const count = names().length;
    for (const view of ["Stacked", "Polar", "Statistics"]) {
      fireEvent.click(btn(view));
      expect(btn(view).getAttribute("aria-pressed")).toBe("true");
      expect(btn("Overlay").getAttribute("aria-pressed")).toBe("false");
      expect(names()).toHaveLength(count);
    }
    expect(btn("Log X").getAttribute("aria-disabled")).toBe("true");
    expect(btn("Log X").getAttribute("data-tip-desc")).toMatch(/Overlay/);
    fireEvent.click(btn("Overlay"));
    expect([s().stackMode, s().polarMode, s().statMode]).toEqual([false, false, false]);
  });

  it("a switch that clears two views is one undo step", () => {
    render(<LayoutHost />);
    act(() => useApp.setState({ stackMode: true, polarMode: true }));
    fireEvent.click(btn("Overlay"));
    expect([s().stackMode, s().polarMode, s().history.length]).toEqual([false, false, 1]);
    act(() => s().undo());
    expect([s().stackMode, s().polarMode]).toEqual([true, true]);
  });

  it("Stacked needs two curves, and says so", () => {
    render(<LayoutHost />);
    act(() => useApp.setState({ yKeys: [0] }));
    expect(btn("Stacked").getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(btn("Stacked"));
    expect(s().stackMode).toBe(false);
  });

  it("Escape with no tool armed returns to Overlay; an armed tool keeps the view", async () => {
    render(<LayoutHost />);
    fireEvent.click(btn("Statistics"));
    act(() => useApp.setState({ plotTool: "zoom" }));
    fireEvent.keyDown(document.body, { key: "Escape" });
    await new Promise((r) => setTimeout(r, 20)); // the Escape ladder resolves one task later
    expect(s().statMode).toBe(true);
    act(() => useApp.setState({ plotTool: "pointer" }));
    fireEvent.keyDown(document.body, { key: "Escape" });
    await waitFor(() => expect(s().statMode).toBe(false));
    expect(useToasts.getState().toasts.at(-1)?.msg).toMatch(/^back to Overlay/);
    expect(useToasts.getState().toasts.at(-1)?.action?.label).toBe("Undo");
  });

  it("Escape returns a plain stack to Overlay", async () => {
    render(<LayoutHost />);
    act(() => useApp.setState({ stackMode: true }));
    fireEvent.keyDown(document.body, { key: "Escape" });
    await waitFor(() => expect(s().stackMode).toBe(false));
  });

  it.each([
    ["a multi-panel page", { composition: { kind: "spatial" } }],
    ["a facet grid", { facetKey: 1 }],
    ["a broken axis", { composition: { kind: "break" } }],
    ["a stack under a facet grid", { stackMode: true, facetKey: 1 }],
  ])("Escape leaves %s alone", async (_name, state) => {
    render(<LayoutHost />);
    act(() => useApp.setState(state as never));
    fireEvent.keyDown(document.body, { key: "Escape" });
    await new Promise((r) => setTimeout(r, 20));
    expect(s()).toMatchObject(state);
    expect(s().history).toHaveLength(0);
  });

  it("Escape leaves a chart view on screen: Undo could not bring it back", async () => {
    render(<LayoutHost />);
    act(() => setPlots2Mode("hexbin"));
    fireEvent.keyDown(document.body, { key: "Escape" });
    await new Promise((r) => setTimeout(r, 20));
    expect(getPlots2Mode()).toBe("hexbin");
  });

  it("a copy with no graph mounted says so instead of doing nothing", () => {
    render(<LayoutHost />); // the stage is mocked, so it publishes no actions
    openBarMenu("Copy as");
    fireEvent.click(row("Data (TSV)"));
    expect(s().statusWarn).toBe("The graph is still loading, try again");
  });

  it("Copy, Export and Layout are always there, labelled", () => {
    render(<LayoutHost />);
    expect(btn("Copy figure").textContent).toContain("Copy");
    expect(btn("Quick export").textContent).toContain("Export");
    expect(btn("Layout")).toBeTruthy();
    act(() => { // the button follows the preference
      quickExportSlot.save({ format: "tiff", last: "" });
    });
    expect(btn("Quick export (TIFF)")).toBeTruthy();
    openBarMenu("Copy as");
    expect(row("Data (TSV)")).toBeTruthy();
  });
});

describe("the worksheet set", () => {
  const sheet = async () => {
    render(<LayoutHost />);
    act(() => focusRef("plot:sheet"));
    return screen.findByRole("textbox", { name: "Formula" });
  };

  it("does not change with the selection: what needs one is disabled and says what to select", async () => {
    await sheet();
    const count = names().length;
    expect(btn("Delete rows").getAttribute("aria-disabled")).toBe("true");
    expect(btn("Plot selection").getAttribute("data-tip-desc")).toMatch(/Select a column/);
    const frame = document.querySelector<HTMLElement>('[data-wl-window="plot:sheet"]')!;
    fireEvent.click(within(frame).getByText("2", { selector: "*" }));
    await waitFor(() => expect(btn("Delete rows").getAttribute("aria-disabled")).toBeNull());
    expect(names()).toHaveLength(count);
    expect(frame.querySelector("[data-worksheet-toolbar]")).toBeNull(); // no second toolbar in the window
  });

  it("adds a formula column from the bar, by button or Enter", async () => {
    const field = await sheet();
    expect(btn("Add column").getAttribute("aria-disabled")).toBe("true");
    fireEvent.change(field, { target: { value: "2*A" } });
    expect((field as HTMLInputElement).value).toBe("2*A");
    fireEvent.keyDown(field, { key: "Enter" });
    await waitFor(() => expect(s().datasets[0].data.labels).toHaveLength(3));
  });

  it("says why a formula is refused, on screen", async () => {
    await loadFormulaExtension();
    const field = await sheet();
    fireEvent.change(field, { target: { value: "percfilt(A, 4, 50)" } });
    await waitFor(() => expect(s().statusWarn).toBe("percfilt(): window must be odd"));
    expect(s().status).toBe("percfilt(): window must be odd");
  });

  it("Filter opens the sheet's own condition row", async () => {
    await sheet();
    fireEvent.click(btn("Filter rows"));
    expect(screen.getByRole("button", { name: "Add (view only)" })).toBeTruthy();
  });

  it("Delete pressed on the bar never deletes the dataset", async () => {
    await sheet();
    act(() => btn("Statistics").focus());
    const consumed = !fireEvent.keyDown(btn("Statistics"), { key: "Delete" }); // the app's own Delete stands down
    expect(consumed).toBe(true);
  });
});

describe("keyboard", () => {
  it("is one tab stop; arrows move and wrap, Home and End jump; disabled controls are visited too", () => {
    render(<LayoutHost />);
    const stops = () => within(bar()).getAllByRole("button").filter((b) => b.tabIndex === 0);
    expect(stops()).toHaveLength(1);
    expect(stops()[0]).toBe(btn("Pointer")); // the pressed one
    const key = (k: string) => fireEvent.keyDown(document.activeElement!, { key: k });
    act(() => btn("Undo").focus());
    key("ArrowRight");
    expect(document.activeElement).toBe(btn("Redo"));
    key("Home");
    key("ArrowLeft");
    expect(document.activeElement).toBe(btn("Layout"));
    key("ArrowRight");
    expect(document.activeElement).toBe(btn("Undo"));
    key("End");
    expect(document.activeElement).toBe(btn("Layout"));
    expect(stops()).toEqual([btn("Layout")]);
    key("ArrowDown");
    expect(screen.getByRole("menu", { name: "Layout" })).toBeTruthy();
  });

  it("every control's accessible name is its tooltip, and contains its visible text", () => {
    render(<LayoutHost />);
    for (const b of within(bar()).getAllByRole("button")) {
      expect(b.getAttribute("data-tip")).toBe(b.getAttribute("aria-label"));
      const text = (b.textContent ?? "").replace("▾", "").trim().toLowerCase();
      expect(b.getAttribute("aria-label")!.toLowerCase()).toContain(text);
    }
  });
});
