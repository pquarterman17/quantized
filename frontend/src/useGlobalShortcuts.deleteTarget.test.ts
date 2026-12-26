// Pass 30 W1: the Delete key removed the whole DATASET while a note or shape was selected on the plot.
// Every case goes through the real entry points: a keydown on the window (the key) and the Edit > Delete
// command (the menu), against the real store, and asserts both agree on what they act on.
import { fireEvent, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { buildEditClipboardCommands } from "./commands/editClipboardCommands";
import { usePlotSelection } from "./store/plotSelection";
import { selectPlotObject } from "./store/plotSelectionHooks";
import { useApp } from "./store/useApp";
import { useGlobalShortcuts } from "./useGlobalShortcuts";

const ds = (id: string) => ({ id, name: `${id}.dat`, data: { time: [0], values: [[1]], labels: ["A"], units: [""], metadata: {} } });
const seed = (over: Record<string, unknown> = {}) =>
  useApp.setState({
    datasets: [ds("d1"), ds("d2")],
    activeId: "d1",
    selectedIds: ["d1"],
    confirmRemove: false,
    plotTool: "pointer",
    annotations: [{ id: "a1", x: 1, y: 2, text: "Tc" }],
    selectedAnnotationId: null,
    shapes: [{ id: "s1", kind: "rect", anchor: "data", x: 0, y: 0, x2: 1, y2: 1 } as never],
    selectedShapeId: null,
    ...over,
  });
const editDelete = () => buildEditClipboardCommands(useApp.getState).find((c) => c.id === "edit-delete")!;
const label = () => editDelete().labelFn!();
const vi_waitFor = vi.waitFor;
const names = () => useApp.getState().datasets.map((d) => d.id);
let host: HTMLElement;

beforeEach(() => {
  document.body.innerHTML = '<div class="qzk-library"><button id="row">row</button></div><div data-work-surface="" tabindex="-1" id="surface"><button id="plot">plot</button></div><input id="field" /><aside class="qzk-inspector"><button id="format">section</button></aside>';
  host = document.body;
  usePlotSelection.setState({ sel: null, onCanvas: false });
  seed();
  renderHook(() => useGlobalShortcuts());
  document.getElementById("surface")!.focus(); // the user is on the graph
});
afterEach(() => {
  (document.activeElement as HTMLElement | null)?.blur();
  host.innerHTML = "";
});

const press = (key: string, target: Element = document.activeElement ?? document.body) => fireEvent.keyDown(target, { key });

describe.each(["Delete", "Backspace"])("%s with a plot object selected", (key) => {
  it("deletes the selected note and keeps every dataset", async () => {
    useApp.setState({ selectedAnnotationId: "a1" });
    expect(label()).toBe("Delete selected note");
    press(key);
    await vi_waitFor(() => expect(useApp.getState().annotations).toHaveLength(0));
    expect(names()).toEqual(["d1", "d2"]);
    expect(useApp.getState().selectedAnnotationId).toBeNull();
  });

  it("deletes the selected shape and keeps every dataset", async () => {
    useApp.setState({ selectedShapeId: "s1" });
    expect(label()).toBe("Delete selected shape");
    press(key);
    await vi_waitFor(() => expect(useApp.getState().shapes).toHaveLength(0));
    expect(names()).toEqual(["d1", "d2"]);
  });

  it.each([
    ["a curve", { kind: "series", channel: 0 } as const],
    ["the legend", { kind: "legend" } as const],
    ["an axis", { kind: "axis", axis: "x" } as const],
  ])("with %s selected removes nothing and says so", async (what, sel) => {
    usePlotSelection.setState({ onCanvas: true });
    selectPlotObject(sel);
    expect(label()).toContain("not available");
    expect(editDelete().disabled && (editDelete().disabled as () => boolean)()).toBe(true);
    press(key);
    await vi_waitFor(() => expect(useApp.getState().status).toMatch(/nothing was removed/));
    expect(names()).toEqual(["d1", "d2"]);
    expect(useApp.getState().annotations).toHaveLength(1);
    void what;
  });
});

describe("Delete when the plot object is not what the user is looking at", () => {
  it("focus in the Library: the Library's selection wins, the note stays", async () => {
    useApp.setState({ selectedAnnotationId: "a1" });
    (document.getElementById("row") as HTMLElement).focus();
    press("Delete");
    await vi_waitFor(() => expect(names()).toEqual(["d2"]));
    expect(useApp.getState().annotations).toHaveLength(1);
  });

  it("a text field focused: nothing is deleted at all", async () => {
    useApp.setState({ selectedAnnotationId: "a1" });
    const f = document.getElementById("field") as HTMLElement;
    f.focus();
    press("Delete", f);
    await new Promise((r) => setTimeout(r, 30));
    expect(names()).toEqual(["d1", "d2"]);
    expect(useApp.getState().annotations).toHaveLength(1);
  });

  it.each(["zoom", "select", "lasso"])("a selected note with the %s tool: nothing is removed, the status says to use the Pointer", async (tool) => {
    useApp.setState({ selectedAnnotationId: "a1", plotTool: tool as never });
    expect(label()).toContain("not available");
    press("Delete");
    await vi_waitFor(() => expect(useApp.getState().status).toMatch(/Pointer tool/));
    expect(names()).toEqual(["d1", "d2"]);
    expect(useApp.getState().annotations).toHaveLength(1);
  });

  it("another tool with NO selected object: the Library's datasets, from the Library", async () => {
    useApp.setState({ plotTool: "zoom" });
    expect(label()).toBe("Delete 1 dataset");
    (document.getElementById("row") as HTMLElement).focus();
    press("Delete");
    await vi_waitFor(() => expect(names()).toEqual(["d2"]));
  });

  it("a selection that names a deleted note is ignored (the dataset is the target)", () => {
    useApp.setState({ selectedAnnotationId: "gone" });
    expect(label()).toBe("Delete 1 dataset");
  });

  it("Edit > Delete runs the same resolver as the key", async () => {
    useApp.setState({ selectedAnnotationId: "a1" });
    editDelete().run();
    await vi_waitFor(() => expect(useApp.getState().annotations).toHaveLength(0));
    expect(names()).toEqual(["d1", "d2"]);
  });
});

// UX-022: datasets go only from the Library; a graph loses only what is selected on it.
it.each(["#surface", "#plot", "body"])("Delete with focus on %s and nothing selected removes nothing", async (where) => {
  const el = document.querySelector<HTMLElement>(where)!;
  (document.activeElement as HTMLElement | null)?.blur();
  el.focus();
  press("Delete", el);
  await vi_waitFor(() => expect(useApp.getState().status).toMatch(/nothing was removed/));
  expect(names()).toEqual(["d1", "d2"]);
});

it("Delete from the page body leaves even a selected note alone", async () => {
  useApp.setState({ selectedAnnotationId: "a1" });
  (document.activeElement as HTMLElement | null)?.blur();
  press("Delete", document.body);
  await vi_waitFor(() => expect(useApp.getState().status).toMatch(/nothing was removed/));
  expect(useApp.getState().annotations).toHaveLength(1);
});

// The Format panel names the selected object ("Selected: Annotation"), in both layouts: Delete there is about that object.
describe("Delete with focus in the Format panel", () => {
  it("removes the note it shows as selected, and no dataset", async () => {
    useApp.setState({ selectedAnnotationId: "a1" });
    const el = document.getElementById("format")!;
    el.focus();
    press("Delete", el);
    await vi_waitFor(() => expect(useApp.getState().annotations).toHaveLength(0));
    expect(names()).toEqual(["d1", "d2"]);
  });

  it("removes nothing when no object is selected", async () => {
    const el = document.getElementById("format")!;
    el.focus();
    press("Delete", el);
    await vi_waitFor(() => expect(useApp.getState().status).toMatch(/nothing was removed/));
    expect(names()).toEqual(["d1", "d2"]);
  });
});
