// UX-010: every view of the main graph either takes a Library drag or says why.

import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { DATASET_DND } from "./dnd";
import { watchStageDrop } from "./stageDrop";
import * as graphDrop from "../Stage/graphDrop";
import type { Dataset } from "../../lib/types";
import { useApp } from "../../store/useApp";
import { useToasts } from "../../store/toasts";

const ds = (id: string): Dataset => ({ id, name: id, data: { time: [0, 1], values: [[1], [2]], labels: ["Y"], units: [""], metadata: {} } });
const add = vi.spyOn(graphDrop, "dropOntoGraph").mockImplementation(() => {});

function panel(view: "plot" | "map" | "worksheet"): HTMLElement {
  const map = view === "map" ? "<div data-map-host></div>" : "";
  document.body.innerHTML = `<div class="qzk-stage-panel" aria-labelledby="qz-stage-${view}"><canvas></canvas>${map}</div>`;
  return document.querySelector("canvas")!;
}
function fire(el: Element, type: "dragover" | "drop", id: string, prevented = false): Event {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, "dataTransfer", { value: { types: [DATASET_DND], getData: (t: string) => (t === DATASET_DND ? id : "") } });
  if (prevented) event.preventDefault();
  el.dispatchEvent(event);
  return event;
}
const said = () => document.querySelector(".qzk-stage-drop")?.textContent ?? null;

beforeAll(() => watchStageDrop());
beforeEach(() => {
  add.mockClear();
  useApp.setState({ datasets: [ds("a"), ds("b")], activeId: "a", plotWindows: [], focusedWindowId: null, activeDrag: { kind: "dataset", id: "b" } });
  useToasts.setState({ toasts: [] });
});

describe("main stage drop", () => {
  it("highlights and adds on a plot view the plot itself did not take", () => {
    const el = panel("plot");
    expect(fire(el, "dragover", "b").defaultPrevented).toBe(true);
    expect(said()).toBe("+ Add as curves");
    fire(el, "drop", "b");
    expect(add).toHaveBeenCalledWith("a", expect.anything());
    expect(said()).toBeNull();
  });

  it("covers a docked window of the window layout", () => {
    document.body.innerHTML = '<div class="qzk-wl-body" data-graph-drop=""><canvas></canvas></div>';
    fire(document.querySelector("canvas")!, "drop", "b");
    expect(add).toHaveBeenCalledWith("a", expect.anything());
  });

  it("leaves a drop something else took, and views that are not the graph", () => {
    fire(panel("plot"), "drop", "b", true);
    expect(fire(panel("worksheet"), "dragover", "b").defaultPrevented).toBe(false);
    expect(add).not.toHaveBeenCalled();
    expect(said()).toBeNull();
  });

  it.each([
    ["a map view", "map", "b", "A map view cannot take another dataset — switch to the Plot tab first."],
    ["the graph's own data", "plot", "a", "That data is already on the graph."],
  ] as const)("says why not for %s", (_name, view, id, why) => {
    useApp.setState({ activeDrag: { kind: "dataset", id } });
    const el = panel(view);
    fire(el, "dragover", id);
    expect(said()).toBe(why);
    fire(el, "drop", id);
    expect(add).not.toHaveBeenCalled();
    expect(useToasts.getState().toasts.map((t) => t.msg)).toEqual([why]);
  });

  it("says there is nothing to add for a workbook with no sheets", () => {
    useApp.setState({ activeDrag: { kind: "workbook", id: "empty" } });
    fire(panel("plot"), "dragover", "gone");
    expect(said()).toBe("There is no data here to add.");
  });

  it("says why not for a frozen graph", () => {
    useApp.setState({ focusedWindowId: "w", plotWindows: [{ id: "w", kind: "plot", datasetId: "a", document: { data: { mode: "frozen" } } }] as never });
    fire(panel("plot"), "dragover", "b");
    expect(said()).toBe("This graph is a frozen snapshot, so data cannot be added to it.");
  });

  it("goes away when the drag ends without a drop", () => {
    fire(panel("plot"), "dragover", "b");
    document.body.dispatchEvent(new Event("dragend", { bubbles: true }));
    expect(said()).toBeNull();
  });

  it("says when a multi-selection lands where only one dataset fits", () => {
    document.body.innerHTML = '<div class="qzk-wincanvas-frames"><div></div></div>';
    const event = new Event("drop", { bubbles: true, cancelable: true });
    Object.defineProperty(event, "dataTransfer", { value: { types: [DATASET_DND], getData: () => '["a","b"]' } });
    document.querySelector(".qzk-wincanvas-frames > div")!.dispatchEvent(event);
    expect(useToasts.getState().toasts.map((t) => t.msg)).toEqual(["Only the row you dragged was used: that target takes one dataset."]);
  });
});
