// Drag a legend row between rows to reorder the curves; a drop on a row is a reorder, never an axis drop.
import { createEvent, fireEvent, render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import PlotLegend from "./PlotLegend";
import { endLegendDrag } from "../../lib/legendDrag";
import { moveInOrder } from "../../lib/legendReorder";
import { armLegendDragTargets } from "../../store/legendDragTargets";
import type { PlotSeriesSpec } from "../../lib/plotdata";
import type { DataStruct } from "../../lib/types";
import { useApp } from "../../store/useApp";

const series: PlotSeriesSpec[] = [{ label: "A", unit: "" }, { label: "B", unit: "" }, { label: "C", unit: "" }];
const DATA: DataStruct = { time: [0, 1], values: [[1, 2, 3], [2, 3, 4]], labels: ["A", "B", "C"], units: ["", "", ""], metadata: {} };

beforeEach(() => {
  endLegendDrag();
  armLegendDragTargets();
  useApp.setState({
    datasets: [{ id: "d1", name: "run", data: DATA }], activeId: "d1", hiddenChannels: [], seriesLabels: {}, y2Keys: null,
    legendPos: "ne", legendXY: null, legendSize: null, legendFrameXY: null, legendStatic: false, legendTitle: null,
    plotTool: "pointer", seriesOrder: null,
  });
});

function rows() {
  const r = render(<PlotLegend series={series} plotted={[0, 1, 2]} hidden={[false, false, false]} />);
  return Array.from(r.container.querySelectorAll<HTMLElement>(".qzk-legend .it"));
}
const rect = (el: HTMLElement) => vi.spyOn(el, "getBoundingClientRect").mockReturnValue({ top: 100, height: 20, left: 0, width: 100, right: 100, bottom: 120, x: 0, y: 100, toJSON: () => "" } as DOMRect);
/** jsdom's drag events drop clientY from the init: put it on the event itself. */
function drag(type: "dragOver" | "drop", el: HTMLElement, clientY: number) {
  const ev = createEvent[type](el, { dataTransfer: dt() });
  Object.defineProperty(ev, "clientY", { value: clientY });
  fireEvent(el, ev);
}
const dt = () => ({ setData: vi.fn(), effectAllowed: "", dropEffect: "" });

describe("moveInOrder", () => {
  it("inserts before / after the target and reports no-ops as null", () => {
    expect(moveInOrder([0, 1, 2], 0, 2, false)).toEqual([1, 0, 2]);
    expect(moveInOrder([0, 1, 2], 0, 2, true)).toEqual([1, 2, 0]);
    expect(moveInOrder([0, 1, 2], 2, 0, false)).toEqual([2, 0, 1]);
    expect(moveInOrder([0, 1, 2], 0, 1, false)).toBeNull();
    expect(moveInOrder([0, 1, 2], 1, 1, true)).toBeNull();
    expect(moveInOrder([0, 1, 2], 5, 1, true)).toBeNull();
  });
});

describe("PlotLegend row reorder drag", () => {
  it("shows an insertion line and reorders in ONE undo step on a drop between rows", async () => {
    const items = rows();
    fireEvent.dragStart(items[0], { dataTransfer: dt() });
    rect(items[2]);
    drag("dragOver", items[2], 119); // lower half = after row C
    expect(items[2]).toHaveAttribute("data-qz-row-drop");
    expect(items[2].style.boxShadow).toContain("-2px");
    drag("drop", items[2], 119);
    expect(items[2]).toHaveAttribute("data-qz-row-drop"); // still marked while the drop bubbles (AxisDropZones stands aside)
    expect(useApp.getState().seriesOrder).toEqual([1, 2, 0]);
    await new Promise((r) => setTimeout(r, 5));
    expect(items[2]).not.toHaveAttribute("data-qz-row-drop");
    useApp.getState().undo();
    expect(useApp.getState().seriesOrder).toBeNull();
    useApp.getState().redo();
    expect(useApp.getState().seriesOrder).toEqual([1, 2, 0]);
  });

  it("the upper half drops before the row", () => {
    const items = rows();
    fireEvent.dragStart(items[2], { dataTransfer: dt() });
    rect(items[0]);
    drag("dragOver", items[0], 101);
    drag("drop", items[0], 101);
    expect(useApp.getState().seriesOrder).toEqual([2, 0, 1]);
  });

  it("ignores a drag that did not start on a legend row (the axis path keeps it)", () => {
    const items = rows();
    const over = new Event("dragover", { bubbles: true, cancelable: true });
    items[1].dispatchEvent(over);
    expect(over.defaultPrevented).toBe(false);
    fireEvent.drop(items[1], { dataTransfer: dt() });
    expect(useApp.getState().seriesOrder).toBeNull();
  });

  it("keeps the dragstart payload and the click behaviour of a row", () => {
    const items = rows();
    const d = dt();
    fireEvent.dragStart(items[1], { dataTransfer: d });
    expect(d.setData).toHaveBeenCalledOnce();
    fireEvent.dragEnd(items[1]);
    fireEvent.dragOver(items[2], { dataTransfer: dt() });
    expect(items[2]).not.toHaveAttribute("data-qz-row-drop"); // the drag is over
  });
});
