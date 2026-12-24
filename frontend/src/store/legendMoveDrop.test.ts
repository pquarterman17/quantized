// A legend row dragged over another plot window: "Move to"/"Copy to" feedback by Ctrl/Cmd, and the drop moves the curve.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { beginLegendDrag, endLegendDrag } from "../lib/legendDrag";
import { openSecondWindow } from "../test/secondWindow";
import { useApp } from "./useApp";
import { armMoveDrop } from "./legendMoveDrop";

const calls: unknown[][] = [];
const moveOrCopyCurve = vi.fn(async (...a: unknown[]) => { calls.push(a); return true; });
vi.mock("./legendCurveMove", () => ({ moveOrCopyCurve: (...a: unknown[]) => moveOrCopyCurve(...a) as Promise<boolean> }));

function ev(type: string, target: Element, extra: Record<string, unknown> = {}): Event {
  const e = new Event(type, { bubbles: true, cancelable: true });
  Object.assign(e, { dataTransfer: { dropEffect: "" }, clientX: 5, clientY: 5, ...extra });
  target.dispatchEvent(e);
  return e;
}

beforeEach(() => {
  document.body.innerHTML = `<div data-qz-window="w1" id="f1"><i id="b1"></i></div><div data-qz-window="w2" id="f2"><i id="b2"></i></div>`;
  useApp.setState({
    datasets: [{ id: "d2", name: "other.dat", data: { time: [0], values: [[1]], labels: ["Y"], units: [""], metadata: {} } }],
    plotWindows: [{ id: "w2", kind: "plot", datasetId: "d2", title: "Other" } as never],
  });
  moveOrCopyCurve.mockClear();
  calls.length = 0;
  armMoveDrop();
});
afterEach(() => endLegendDrag());

describe("legendMoveDrop", () => {
  it("names Move, or Copy with Ctrl, over another window and drops the curve there", async () => {
    beginLegendDrag({ datasetId: "d1", channel: 3, windowId: "w1" });
    const over = ev("dragover", document.getElementById("b2")!);
    expect(over.defaultPrevented).toBe(true);
    expect(document.querySelector(".qz-surface-hint")?.textContent).toBe("Move to Other");
    ev("dragover", document.getElementById("b2")!, { ctrlKey: true });
    expect(document.querySelector(".qz-surface-hint")?.textContent).toBe("Copy to Other");
    ev("drop", document.getElementById("b2")!, { ctrlKey: true });
    await vi.waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toEqual(["w1", 3, "w2", true, null]);
    expect(document.querySelector(".qz-surface-hint")).toBeNull();
  });

  it("says so while dragging the graph's only curve, and Ctrl turns it into a copy hint", () => {
    beginLegendDrag({ datasetId: "d1", channel: 0, windowId: "w1", plotted: [0] });
    ev("dragover", document.getElementById("b2")!);
    expect(document.querySelector(".qz-surface-hint")?.textContent).toBe("Can't move the only curve (hold Ctrl to copy it to Other)");
    ev("dragover", document.getElementById("b2")!, { ctrlKey: true });
    expect(document.querySelector(".qz-surface-hint")?.textContent).toBe("Copy to Other");
    endLegendDrag();
    beginLegendDrag({ datasetId: "d1", channel: 0, windowId: "w1", plotted: [0, 1] });
    ev("dragover", document.getElementById("b2")!);
    expect(document.querySelector(".qz-surface-hint")?.textContent).toBe("Move to Other");
  });

  it("a row dragged from an UNFOCUSED window focuses that window (the source graph) before the curve moves", async () => {
    const focusWindow = vi.fn();
    useApp.setState({ focusedWindowId: "w2", focusWindow } as never);
    beginLegendDrag({ datasetId: "d1", channel: 3, windowId: "w1" });
    ev("drop", document.getElementById("b2")!);
    await vi.waitFor(() => expect(calls).toHaveLength(1));
    expect(focusWindow).toHaveBeenCalledWith("w1");
    expect(focusWindow.mock.invocationCallOrder[0]).toBeLessThan(moveOrCopyCurve.mock.invocationCallOrder[0]);
  });

  it("leaves the source window to the axis bands (no feedback, no drop)", () => {
    beginLegendDrag({ datasetId: "d1", channel: 3, windowId: "w1" });
    const over = ev("dragover", document.getElementById("b1")!);
    expect(over.defaultPrevented).toBe(false);
    ev("drop", document.getElementById("b1")!);
    expect(moveOrCopyCurve).not.toHaveBeenCalled();
  });

  it("ignores a drag that is not a legend-row drag", () => {
    expect(ev("dragover", document.getElementById("b2")!).defaultPrevented).toBe(false);
  });
});

describe("legendMoveDrop on a panel window", () => {
  it("names the cell under the pointer and passes its index", async () => {
    document.body.innerHTML = `<div data-qz-window="w3"><div class="qzk-panel-cell"><i data-cell-key="fig:wcell:w3:cell:d2#0@d2"></i><b id="hd"></b></div><div class="qzk-panel-cell"><i data-cell-key="fig:wcell:w3:cell:d2#1@d2"></i><b id="hd2"></b></div></div>`;
    useApp.setState({ plotWindows: [{ id: "w3", kind: "panel", datasetId: null, title: "P", panel: { datasetIds: ["d2", "d2"], layout: "grid" } } as never] });
    beginLegendDrag({ datasetId: "d1", channel: 3, windowId: "w1" });
    ev("dragover", document.getElementById("hd2")!);
    expect(document.querySelector(".qz-surface-hint")?.textContent).toBe("Move to P (new panel after 2)");
    ev("drop", document.getElementById("hd2")!);
    await vi.waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toEqual(["w1", 3, "w3", false, 1]);
  });
});

describe("legendMoveDrop over a plot in a second window", () => {
  it("shows the hint in that window and drops the curve there", async () => {
    const two = openSecondWindow();
    two.host.innerHTML = `<div data-qz-window="w2"><b></b></div>`;
    beginLegendDrag({ datasetId: "d1", channel: 3, windowId: "w1" });
    const at = two.host.querySelector("b")!;
    const fire = (type: string): void => {
      const e = new two.win.Event(type, { bubbles: true, cancelable: true });
      Object.assign(e, { dataTransfer: { dropEffect: "" }, clientX: 1, clientY: 1 });
      at.dispatchEvent(e);
    };
    fire("dragover");
    expect(two.win.document.querySelector(".qz-surface-hint")?.textContent).toBe("Move to Other");
    fire("drop");
    await vi.waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toEqual(["w1", 3, "w2", false, null]);
    two.close();
  });
});
