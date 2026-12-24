// Style, Analysis and tool windows in a desktop window of their own: each reads and hears the window it stands in.
import { act, cleanup, fireEvent, render, renderHook, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import PlotObjectsCard from "../components/Inspector/PlotObjectsCard";
import ParamDialogBody from "../components/overlays/ParamDialogBody";
import Toaster from "../components/overlays/Toaster";
import { NumberField } from "../components/primitives/NumberField";
import { useHandBracketTool } from "../components/Stage/useHandBracketTool";
import { drawnRange, shownGrid } from "../components/windows/panelWindowExport";
import HistogramStrip from "../components/workshops/distribution/HistogramStrip";
import { useFileDrop } from "../components/workshops/quickconvert/useFileDrop";
import RecipeRowActions from "../components/workshops/recipelibrary/RecipeRowActions";
import { revealIfOutOfView } from "../components/workshops/resultbook/useRevealAfterRun";
import { useParamDialog } from "../store/paramDialog";
import { armSigBracket, useSigBracketTool } from "../store/sigBracketTool";
import { toast, useToasts } from "../store/toasts";
import { useApp } from "../store/useApp";
import { openSecondWindow, fakeClipboard } from "../test/secondWindow";
import { copyText } from "./clipboard";
import { markFocused } from "./focusedDoc";
import { revealInspectorCard } from "./revealInspectorCard";
import { reviewColumnRoles } from "./reviewColumnRoles";
import { isInsideToolWindow } from "./toolwindow";

vi.mock("../components/workshops/recipelibrary/recipeActions", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  duplicateRecipe: () => ({ ok: true }),
  primaryActionLabel: () => "Apply",
}));

vi.mock("./recipeLibrary", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  supportsOperation: (_k: string, op: string) => op === "duplicate",
}));

let two: ReturnType<typeof openSecondWindow>;
beforeEach(() => {
  two = openSecondWindow();
});
afterEach(() => {
  cleanup();
  two.close();
  document.body.innerHTML = "";
});

const inTwo = () => two.host;

describe("tools and Style in a second window", () => {
  it("copies to that window's clipboard", async () => {
    const main = fakeClipboard(window, "main");
    const clip = fakeClipboard(two.win);
    markFocused(two.win.document);
    expect(await copyText("x")).toBe(true);
    expect([clip.text, main.text]).toEqual(["x", "main"]);
  });

  it("keeps what is typed in a number box, 1.0 staying while it reads as 1", () => {
    function Box() {
      const [v, setV] = useState(1);
      return <NumberField value={v} aria-label="n" onChange={(t) => setV(Number(t))} />;
    }
    render(<Box />, { container: inTwo() });
    const input = inTwo().querySelector("input")!;
    input.focus();
    fireEvent.change(input, { target: { value: "1.0" } });
    expect(input.value).toBe("1.0");
  });

  it("Enter in a many-line box of a dialog is a new line, not OK", () => {
    const resolve = vi.fn();
    useParamDialog.getState().open("Note", [{ key: "t", label: "Text", type: "text", multiline: true, default: "" } as never], resolve);
    markFocused(two.win.document);
    render(<ParamDialogBody />);
    const area = two.win.document.querySelector("textarea")!;
    fireEvent.keyDown(area, { key: "Enter" });
    expect(resolve).not.toHaveBeenCalled();
    act(() => useParamDialog.getState().close());
  });

  it("gives focus back after a toast's button, to where it came from there", () => {
    const back = two.win.document.body.appendChild(two.win.document.createElement("button"));
    markFocused(two.win.document);
    render(<Toaster doc={two.win.document} />, { container: inTwo() });
    act(() => void toast("saved", "ok", { actions: [{ label: "Undo", onClick: () => undefined }] } as never));
    const button = within(inTwo()).getByRole("button", { name: /Undo/ });
    back.focus();
    act(() => button.focus());
    fireEvent.click(button);
    expect(two.win.document.activeElement).toBe(back);
    useToasts.setState({ toasts: [] });
  });

  it("opens and focuses an Inspector card that stands there", async () => {
    inTwo().innerHTML = `<details><summary tabindex="0"><span class="qz-card-heading">Error columns</span></summary></details>`;
    two.win.focus = vi.fn();
    expect(await revealInspectorCard("Error columns", 1)).toBe(true);
    expect(inTwo().querySelector("details")!.open).toBe(true);
  });

  it("reviews column roles in cards that stand there, and Escape returns", () => {
    inTwo().innerHTML = `<details data-card-id="Channels"><summary tabindex="0">Channels</summary><select></select></details>`;
    two.win.focus = vi.fn();
    const back = document.body.appendChild(document.createElement("button"));
    useApp.setState({ rightCollapsed: false });
    reviewColumnRoles(back);
    const head = inTwo().querySelector<HTMLElement>("summary")!;
    expect(two.win.document.activeElement).toBe(head);
    act(() => void head.dispatchEvent(new two.win.KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    expect(document.activeElement).toBe(back);
  });

  it("the gear in Plot objects opens the curve's Style row there", () => {
    useApp.setState({
      datasets: [{ id: "d1", name: "s", data: { time: [0], values: [[1]], labels: ["A"], units: [""], metadata: {} } }],
      activeId: "d1", xKey: null, yKeys: [0], y2Keys: null, seriesOrder: null, hiddenChannels: [], annotations: [], shapes: [],
    });
    render(<PlotObjectsCard />, { container: inTwo() });
    const row = inTwo().appendChild(two.win.document.createElement("details"));
    row.id = "series-style-0";
    row.scrollIntoView = () => undefined;
    fireEvent.click(within(inTwo()).getByText("Plot objects"));
    fireEvent.click(within(inTwo()).getByRole("button", { name: "A properties" }));
    expect(row.open).toBe(true);
  });

  it("finishes a histogram brush when the button is let go there", () => {
    const onBrush = vi.fn();
    render(<HistogramStrip hist={{ edges: [0, 1, 2], counts: [1, 2] } as never} fitCurve={null} brushedBins={null} onBrush={onBrush} />, { container: inTwo() });
    fireEvent.mouseDown(inTwo().querySelector(".qzk-hist > *")!);
    act(() => void two.win.dispatchEvent(new two.win.MouseEvent("mouseup")));
    expect(onBrush).toHaveBeenCalledWith(0, 0, false);
  });

  it("takes a file dropped on the convert zone there", () => {
    const zone = inTwo().appendChild(two.win.document.createElement("div"));
    const onFiles = vi.fn();
    renderHook(() => useFileDrop({ current: zone }, onFiles, () => undefined, true));
    const e = new two.win.Event("drop", { bubbles: true, cancelable: true });
    const file = { name: "a.dat" };
    Object.assign(e, { dataTransfer: { types: ["Files"], items: [], files: [file] } });
    act(() => void zone.dispatchEvent(e));
    expect(e.defaultPrevented).toBe(true);
    expect(onFiles).toHaveBeenCalledWith([file]);
  });

  it("returns focus to a recipe's menu button there after Duplicate", async () => {
    const elsewhere = document.body.appendChild(document.createElement("input"));
    elsewhere.focus(); // the main window keeps its own focused element
    markFocused(two.win.document);
    const row = { kind: "preset", name: "r", ref: { scope: "global", kind: "preset", id: "1" } } as never;
    render(<RecipeRowActions row={row} onChanged={() => undefined} onResult={() => undefined} busy={false} setBusy={() => undefined} />, { container: inTwo() });
    const more = inTwo().querySelector<HTMLElement>("[aria-haspopup=menu]")!;
    fireEvent.click(more);
    const item = await waitFor(() => {
      const found = [...two.win.document.querySelectorAll<HTMLElement>("[role=menuitem]")].find((el) => el.textContent?.includes("Duplicate"));
      expect(found).toBeDefined();
      return found!;
    });
    await act(async () => void fireEvent.click(item));
    expect(two.win.document.activeElement).toBe(more);
  });

  it("measures a result against that window's height", () => {
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 300 });
    Object.defineProperty(two.win, "innerHeight", { configurable: true, value: 1000 });
    const el = inTwo().appendChild(two.win.document.createElement("div"));
    el.getBoundingClientRect = () => ({ top: 500, bottom: 600, height: 100, width: 100 }) as DOMRect;
    expect(revealIfOutOfView(el)).toBe(false);
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 768 });
  });

  it("knows a key came from inside a tool window there", () => {
    inTwo().innerHTML = `<div data-tool-window="peaks"><i></i></div>`;
    expect(isInsideToolWindow(inTwo().querySelector("i"), "peaks")).toBe(true);
  });

  it("reads a panel window's drawn ranges and grid where it stands, for export", () => {
    inTwo().innerHTML = `<div data-panel-window="w" data-wrapped="1" data-rows="2" data-cols="3"><div data-cell-key="k"></div></div>`;
    const body = inTwo().querySelector("[data-cell-key]") as HTMLElement & { qzPlotRef?: unknown };
    body.qzPlotRef = { current: { scales: { x: { min: 1, max: 2 }, y: { min: 3, max: 4 } } } };
    expect(shownGrid("w")).toEqual({ rows: 2, cols: 3 });
    expect(drawnRange("k")).toEqual({ x: [1, 2], y: [3, 4] });
  });

  it("Escape pressed there cancels an armed significance bracket", () => {
    armSigBracket();
    renderHook(() => useHandBracketTool({ hostRef: { current: null }, data: null, painted: null, enabled: false, onTouched: () => undefined }));
    act(() => void two.win.dispatchEvent(new two.win.KeyboardEvent("keydown", { key: "Escape" })));
    expect(useSigBracketTool.getState().armed).toBe(false);
  });
});
