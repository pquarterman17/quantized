// A legend row dragged over another plot window: "Move to"/"Copy to" feedback by Ctrl/Cmd, and the drop moves the curve.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { beginLegendDrag, endLegendDrag } from "../../lib/legendDrag";
import { useApp } from "../../store/useApp";
import { armMoveDrop } from "./legendMoveDrop";

const moveOrCopyCurve = vi.fn().mockResolvedValue(true);
vi.mock("../../store/legendCurveMove", () => ({ moveOrCopyCurve: (...a: unknown[]) => moveOrCopyCurve(...a) as Promise<boolean> }));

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
    await vi.waitFor(() => expect(moveOrCopyCurve).toHaveBeenCalledWith("w1", 3, "w2", true));
    expect(document.querySelector(".qz-surface-hint")).toBeNull();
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
