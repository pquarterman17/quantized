// A drag that ends without a drop on the stage (Esc, a drop elsewhere, released outside the
// window) leaves one dragleave for the element last under the pointer, never the nested ones'
// matching leaves: the bands and the add tint must still go. The source's `dragend` reaches the
// document however the drag ends.
import { act, fireEvent, render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { defaultPlotView } from "../../lib/plotview";
import { useApp } from "../../store/useApp";
import { COLUMN_DND } from "../Library/dnd";
import AxisDropZones from "./AxisDropZones";

const dt = { types: [COLUMN_DND], getData: () => JSON.stringify({ datasetId: "a", cols: [1] }), setData: () => {} };
function over(el: Element, type: "dragover", x: number, y: number) {
  const e = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(e, "clientX", { value: x });
  Object.defineProperty(e, "clientY", { value: y });
  Object.defineProperty(e, "dataTransfer", { value: dt });
  fireEvent(el, e);
}

beforeEach(() => {
  useApp.setState({ ...defaultPlotView(), activeId: "a", datasets: [], plotWindows: [], focusedWindowId: null });
});

function stage() {
  const r = render(
    <AxisDropZones className="qzk-stage" onContextMenu={() => {}} onAxisDrop={() => {}}>
      <span>content</span>
    </AxisDropZones>,
  );
  const el = r.container.querySelector(".qzk-stage")!;
  vi.spyOn(el, "getBoundingClientRect").mockReturnValue({ width: 600, height: 400, top: 0, left: 0, right: 600, bottom: 400, x: 0, y: 0, toJSON: () => "" } as DOMRect);
  return { ...r, el };
}

describe("a column drag that ends without a drop here", () => {
  it("dragend clears the bands, the active band and the add tint (the X band stayed lit after Esc)", () => {
    const { container, el } = stage();
    const inner = container.querySelector("span")!;
    fireEvent.dragEnter(el, { dataTransfer: dt }); // enters nest: the stage, then its child
    fireEvent.dragEnter(inner, { dataTransfer: dt });
    over(inner, "dragover", 300, 390); // the bottom (X) band
    expect(container.querySelector(".qzk-axis-zone.x.active")).not.toBeNull();
    fireEvent.dragLeave(inner, { dataTransfer: dt }); // Esc: one leave only, the depth never returns to 0
    expect(container.querySelector(".qzk-axis-drop-zones")).not.toBeNull();
    act(() => void document.body.dispatchEvent(new Event("dragend", { bubbles: true })));
    expect(container.querySelector(".qzk-axis-drop-zones")).toBeNull();
    expect(container.querySelector(".qzk-axis-zone.active")).toBeNull();
    expect(container.querySelector(".qzk-graph-drop-add")).toBeNull();
  });
  it("the middle's add tint goes too", () => {
    const { container, el } = stage();
    fireEvent.dragEnter(el, { dataTransfer: dt });
    over(el, "dragover", 300, 200); // the plot body: adds as Y
    expect(container.querySelector(".qzk-graph-drop-add")).not.toBeNull();
    act(() => void document.body.dispatchEvent(new Event("dragend", { bubbles: true })));
    expect(container.querySelector(".qzk-graph-drop-add")).toBeNull();
    expect(container.querySelector(".qzk-axis-drop-zones")).toBeNull();
  });
});
