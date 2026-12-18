// Worksheet columns and OS files dropped on a graph window's plot body.
import { fireEvent, render, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { defaultPlotView, type PlotWindow } from "../../lib/plotview";
import type { Dataset } from "../../lib/types";
import { useApp } from "../../store/useApp";
import { COLUMN_DND } from "../Library/dnd";
import PlotWindowFrame from "./PlotWindowFrame";

const sheet = (id: string, labels: string[]): Dataset => ({
  id, name: `S${id}`,
  data: { time: [0, 1], values: [0, 1].map((r) => labels.map((_, c) => r + c)), labels, units: labels.map(() => ""), metadata: {} },
});
const win: PlotWindow = {
  id: "w1", kind: "plot", title: "", datasetId: "a", geometry: { x: 0, y: 0, w: 400, h: 300 }, z: 0,
  winState: "normal", view: defaultPlotView(), bg: "theme", linkGroup: null, pinned: false,
};

function fire(el: Element, kind: "dragover" | "drop", types: string[], data: Record<string, string> = {}, files: File[] = [], at?: { x: number; y: number }) {
  const evt = new Event(kind, { bubbles: true, cancelable: true });
  if (at) Object.defineProperties(evt, { clientX: { value: at.x }, clientY: { value: at.y } });
  Object.defineProperty(evt, "dataTransfer", { value: { types, files, getData: (t: string) => data[t] ?? "", setData: () => {} } });
  fireEvent(el, evt);
  return evt;
}

beforeEach(() => {
  useApp.setState({
    ...defaultPlotView(),
    datasets: [sheet("a", ["A", "B"]), sheet("b", ["P", "Q"])],
    activeId: "a", plotWindows: [win], focusedWindowId: "w1", history: [], future: [],
    yKeys: [0], activeDrag: { kind: "column", id: "b" },
  });
});

function frame(focused = false) {
  return render(<PlotWindowFrame win={win} focused={focused} datasetName="Sa"><div className="plot">plot</div></PlotWindowFrame>).container;
}

describe("a worksheet column dropped on a graph window", () => {
  it("lights up as a candidate while dragging and highlights when over the plot", () => {
    const c = frame();
    expect(c.querySelector(".qzk-plotwin")).toHaveClass("drop-candidate");
    const over = fire(c.querySelector(".plot")!, "dragover", [COLUMN_DND]);
    expect(over.defaultPrevented).toBe(true);
    expect(c.querySelector(".qzk-plotwin")).toHaveClass("dropping-add");
  });
  it("refuses cleanly over the title bar (no preventDefault)", () => {
    const over = fire(frame().querySelector(".qzk-plotwin-titlebar")!, "dragover", [COLUMN_DND]);
    expect(over.defaultPrevented).toBe(false);
  });
  it("adds the column as a linked curve, once, in one undo step", async () => {
    const c = frame();
    fire(c.querySelector(".plot")!, "drop", [COLUMN_DND], { [COLUMN_DND]: JSON.stringify({ datasetId: "b", cols: [1] }) });
    await waitFor(() => expect(useApp.getState().datasets.find((d) => d.linkedCurves)?.linkedCurves?.map((k) => k.datasetId)).toEqual(["a", "b"]));
    expect(useApp.getState().history.filter((h) => h.label === "add columns to graph")).toHaveLength(1);
  });
});

describe("an unfocused graph window offers the axis bands for a dragged column", () => {
  const body = (c: Element) => {
    const b = c.querySelector<HTMLElement>(".qzk-plotwin-body")!;
    b.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 300, right: 400, bottom: 300, x: 0, y: 0, toJSON: () => ({}) });
    return b;
  };
  it("lights the band under the pointer; the plain add tint is the middle's only", () => {
    const c = frame();
    body(c);
    fire(c.querySelector(".plot")!, "dragover", [COLUMN_DND], {}, [], { x: 395, y: 120 });
    expect(c.querySelector(".qzk-axis-zone.y2")).toHaveClass("active");
    expect(c.querySelector(".qzk-plotwin")).not.toHaveClass("dropping-add");
    fire(c.querySelector(".plot")!, "dragover", [COLUMN_DND], {}, [], { x: 200, y: 120 });
    expect(c.querySelector(".qzk-axis-zone.active")).toBeNull();
    expect(c.querySelector(".qzk-plotwin")).toHaveClass("dropping-add");
  });
  it("a drop on the right band adds the column on Y2 of that graph", async () => {
    const c = frame();
    body(c);
    fire(c.querySelector(".plot")!, "drop", [COLUMN_DND], { [COLUMN_DND]: JSON.stringify({ datasetId: "b", cols: [1] }) }, [], { x: 395, y: 120 });
    await waitFor(() => expect(useApp.getState().y2Keys).toEqual([1]));
  });
  it("the focused window leaves the bands to its stage", () => {
    const c = frame(true);
    body(c);
    fire(c.querySelector(".plot")!, "dragover", [COLUMN_DND], {}, [], { x: 395, y: 120 });
    expect(c.querySelector(".qzk-axis-zone")).toBeNull();
  });
});

describe("OS files dropped on a graph window", () => {
  it("import once and add the new data's curves to that graph", async () => {
    const importFiles = vi.fn(async () => {
      useApp.setState({ datasets: [...useApp.getState().datasets, sheet("n", ["Z"])] });
      return ["n"];
    });
    useApp.setState({ importFiles } as never);
    const c = frame(true);
    const file = new File(["x"], "n.csv");
    fire(c.querySelector(".plot")!, "dragover", ["Files"]);
    expect(c.querySelector(".qzk-plotwin")).toHaveClass("dropping-add");
    fire(c.querySelector(".plot")!, "drop", ["Files"], {}, [file]);
    await waitFor(() => expect(useApp.getState().datasets.find((d) => d.linkedCurves)?.linkedCurves?.map((k) => k.datasetId)).toEqual(["a", "n"]));
    expect(importFiles).toHaveBeenCalledTimes(1);
  });
});
