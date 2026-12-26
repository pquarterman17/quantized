// The shell's side panels: icon strips instead of zero-width columns, a strip
// icon dropping its panel over the plot (the grid does not change), Esc and a
// click away closing it, the pin docking it back, Ctrl+B / Ctrl+Alt+B, and the
// user's choice outliving a resize. Heavy children are stubbed (App.layoutMode).

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { panelPrefsSlot } from "./lib/panelPrefs";
import { resetPanelOverlayForTests, usePanelOverlay } from "./store/panelLayout";
import { usePlotSelection } from "./store/plotSelection";
import { useApp } from "./store/useApp";
import App from "./App";

vi.mock("./components/workshops/windowlayout/LayoutHost", () => ({ default: () => <section data-testid="layout-host" /> }));
vi.mock("./components/Stage/Stage", () => ({ default: () => <section data-testid="stage" /> }));
vi.mock("./components/Inspector/Inspector", () => ({ default: () => <aside className="qzk-inspector" data-testid="inspector" /> }));
vi.mock("./components/Library/Library", () => ({
  default: () => (
    <aside className="qzk-library" data-testid="library">
      <input aria-label="Filter library" />
    </aside>
  ),
}));
vi.mock("./components/Shell/MenuBar", () => ({ default: () => null }));
vi.mock("./components/Shell/TitleBar", () => ({ default: () => null }));
vi.mock("./components/Shell/StatusBar", () => ({ default: () => null, StatusPart: () => null }));
vi.mock("./components/overlays/CommandPaletteGate", () => ({ default: () => null }));
vi.mock("./AppOverlays", () => ({ default: () => null }));
vi.mock("./components/Shell/WindowFileDrop", () => ({ default: () => null }));
vi.mock("./useWorkspaceAutosave", () => ({
  useWorkspaceAutosave: () => {},
  engageBrowserAutosaveLock: () => Promise.resolve(),
  installBrowserAutosaveReengage: () => () => {},
}));
vi.mock("./useProjectLockHeartbeat", () => ({ useProjectLockHeartbeat: () => {} }));
vi.mock("./lib/api", async (importOriginal) => ({ ...(await importOriginal<object>()), health: () => new Promise(() => {}) }));

function setWidth(w: number): void {
  Object.defineProperty(window, "innerWidth", { value: w, configurable: true, writable: true });
  act(() => void window.dispatchEvent(new Event("resize")));
}
const main = () => document.querySelector(".qzk-main") as HTMLElement;
// The Esc / click-away handler is a lazy chunk: its marker says it is attached.
const attachedDismiss = (): boolean => document.querySelector("[data-panel-dismiss]") !== null;
const classes = () => [...main().classList].filter((c) => ["lc", "rc", "lo", "ro"].includes(c)).sort();

beforeEach(() => {
  localStorage.clear();
  usePlotSelection.setState({ sel: null });
  resetPanelOverlayForTests();
  useApp.setState({
    layoutMode: "classic",
    quickFigureBuilderDatasetId: null,
    leftCollapsed: false,
    rightCollapsed: false,
    datasets: [{ id: "d1", name: "a", data: { time: [1], values: [[1]], labels: ["y"], units: [""], metadata: {} } }, { id: "d2", name: "b", data: { time: [1], values: [[1]], labels: ["y"], units: [""], metadata: {} } }],
    activeId: "d1",
    stageTab: "plot",
  });
});

describe("side panels", () => {
  it("1280 px: the Format panel is a strip, the Library a column; 1000 px: both strips; 1600 px: both columns", async () => {
    setWidth(1280);
    render(<App />);
    expect(classes()).toEqual(["rc"]);
    expect(await screen.findByRole("navigation", { name: "Format panel strip" })).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Library strip" })).toBeNull();
    setWidth(1000);
    expect(classes()).toEqual(["lc", "rc"]);
    expect(await screen.findByRole("navigation", { name: "Library strip" })).toBeInTheDocument();
    setWidth(1600);
    expect(classes()).toEqual(["rc"]); // nothing selected: the Inspector stays a strip even on a wide window
    act(() => usePlotSelection.setState({ sel: { kind: "legend" } }));
    expect(classes()).toEqual([]);
    expect(screen.queryByRole("navigation", { name: /strip/ })).toBeNull();
  });

  it("a strip icon drops the Format panel over the graph; Esc closes it; the grid classes other than .ro never change", async () => {
    setWidth(1280);
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: "Axes" }));
    expect(classes()).toEqual(["rc", "ro"]);
    expect(usePanelOverlay.getState()).toMatchObject({ panel: "right", section: "Axes" });
    await waitFor(() => expect(attachedDismiss()).toBe(true));
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(classes()).toEqual(["rc"]));
  });

  it("a press on the graph closes the drop-over; a press inside it, or the strip, does not", async () => {
    setWidth(1280);
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: "Axes" }));
    await waitFor(() => expect(attachedDismiss()).toBe(true));
    fireEvent.pointerDown(screen.getByTestId("inspector"));
    expect(classes()).toEqual(["rc", "ro"]);
    fireEvent.pointerDown(screen.getByRole("button", { name: "Axes" }));
    expect(classes()).toEqual(["rc", "ro"]);
    fireEvent.pointerDown(screen.getByTestId("stage"));
    expect(classes()).toEqual(["rc"]);
  });

  it("clicking the open section's icon again puts the panel away", async () => {
    setWidth(1280);
    render(<App />);
    const axes = await screen.findByRole("button", { name: "Axes" });
    fireEvent.click(axes);
    fireEvent.click(axes);
    expect(classes()).toEqual(["rc"]);
  });

  it("the pin docks the panel as a column and the choice survives a narrower window", async () => {
    setWidth(1280);
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: "Axes" }));
    fireEvent.click(screen.getByRole("button", { name: "Dock the Format panel" }));
    expect(classes()).toEqual([]);
    expect(panelPrefsSlot.load().right).toBe("docked");
    setWidth(1000);
    expect(classes()).toEqual(["lc"]); // the Library still follows the rules; the Inspector stays docked
  });

  it("the Library strip: search shows the dataset count, opens the panel and focuses the filter", async () => {
    setWidth(1000);
    render(<App />);
    const search = await screen.findByRole("button", { name: "Search the Library" });
    expect(search).toHaveTextContent("2");
    fireEvent.click(search);
    expect(classes()).toEqual(["lc", "lo", "rc"]);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText("Filter library")));
  });

  it("Ctrl+B toggles the Library and Ctrl+Alt+B the Format panel", () => {
    setWidth(1600);
    usePlotSelection.setState({ sel: { kind: "legend" } });
    render(<App />);
    fireEvent.keyDown(document.body, { key: "b", code: "KeyB", ctrlKey: true });
    expect(classes()).toEqual(["lc"]);
    fireEvent.keyDown(document.body, { key: "b", code: "KeyB", ctrlKey: true, altKey: true });
    expect(classes()).toEqual(["lc", "rc"]);
    fireEvent.keyDown(document.body, { key: "b", code: "KeyB", ctrlKey: true });
    expect(classes()).toEqual(["rc"]);
  });

  it("a docked analysis window or the window layout leaves no Format panel strip", () => {
    setWidth(1280);
    useApp.setState({ layoutMode: "windows" });
    render(<App />);
    expect(screen.queryByRole("navigation", { name: "Format panel strip" })).toBeNull();
    expect(main().className).toContain("wl");
  });
});
