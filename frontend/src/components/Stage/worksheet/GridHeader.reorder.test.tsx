// Dragging worksheet column headers: the drag payload and the reorder drop
// (one undo step; formulas keep reading the same columns).
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "../../../lib/formulaRefs";
import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { COLUMN_DND } from "../../Library/dnd";
import GridHeader from "./GridHeader";
import { layoutTextColumns } from "./textColumns";

const noop = () => {};
const book = (): Dataset => ({
  id: "b",
  name: "Book1",
  data: {
    time: [1, 2, 3],
    values: [[10, 100, 5, 110], [20, 200, 6, 220], [30, 300, 7, 330]],
    labels: ["Volt", "Amp", "Gain", "Sum"],
    units: ["", "", "", ""],
    metadata: {},
  },
  formulas: [{ name: "Sum", expr: "A + B", deps: ["A", "B"] }],
});
const ds = () => useApp.getState().datasets.find((d) => d.id === "b")!;

function dt() {
  const store: Record<string, string> = {};
  return { store, setData: (t: string, v: string) => (store[t] = v), getData: (t: string) => store[t] ?? "", setDragImage: noop, types: [COLUMN_DND], dropEffect: "" };
}

/** dragover / drop at pointer x (jsdom has no DragEvent, so clientX is set by hand). */
function ev(kind: "dragover" | "drop", el: Element, dataTransfer: unknown, clientX: number): Event {
  const e = new Event(kind, { bubbles: true, cancelable: true });
  Object.defineProperties(e, { dataTransfer: { value: dataTransfer }, clientX: { value: clientX } });
  fireEvent(el, e);
  return e;
}

function head(selected: number[] = []) {
  render(
    <GridHeader datasetId="b" data={ds().data} xName="Row" xUnit="" channelRoles={{}} baseCount={3} visibleCols={[0, 1, 2, 3]} leadingSpacer={0} trailingSpacer={0}
      colWidth={100} widthOf={() => 100} gutterWidth={40} sortMark={() => ""} selectedCols={new Set(selected)} onHeaderClick={noop}
      onResizeStart={noop} onAutofitCol={noop} onRemoveFormula={noop} textLayout={layoutTextColumns([], [], [])} />,
  );
  const cell = (label: string) => screen.getAllByText(label).map((e) => e.closest<HTMLElement>("[role=columnheader]")).find(Boolean)!; // (a drag ghost holds the same text)
  return { cell };
}

beforeEach(() => {
  useApp.setState({ datasets: [book()], activeId: "b", history: [], future: [], status: "", activeDrag: null });
});

describe("a value-column header is a drag source", () => {
  it("drags just its own column when unselected, and the whole selection when selected", () => {
    const { cell } = head([0, 2]);
    const a = dt();
    fireEvent.dragStart(cell("Amp"), { dataTransfer: a });
    expect(JSON.parse(a.store[COLUMN_DND])).toEqual({ datasetId: "b", cols: [1] });
    expect(useApp.getState().activeDrag).toEqual(expect.objectContaining({ kind: "column", id: "b" }));
    fireEvent.dragEnd(cell("Amp"), { dataTransfer: a });
    expect(useApp.getState().activeDrag).toBeNull();
    const b = dt();
    fireEvent.dragStart(cell("Gain"), { dataTransfer: b });
    expect(JSON.parse(b.store[COLUMN_DND]).cols).toEqual([0, 2]);
    fireEvent.dragEnd(cell("Gain"), { dataTransfer: b });
  });

  it("a press on the resize handle never starts a drag", () => {
    const { cell } = head();
    const handle = cell("Amp").querySelector(".qzk-col-resize")!;
    fireEvent.pointerDown(handle);
    const d = dt();
    expect(fireEvent.dragStart(cell("Amp"), { dataTransfer: d })).toBe(false); // cancelled
    expect(d.store[COLUMN_DND]).toBeUndefined();
  });
});

describe("drop between two headers reorders", () => {
  const rect = (el: HTMLElement) => (el.getBoundingClientRect = () => ({ left: 0, width: 100, right: 100, top: 0, bottom: 30, height: 30, x: 0, y: 0, toJSON: noop }));

  it("shows the insertion edge, moves the column in ONE undo step, and the formula still reads the same columns", () => {
    const { cell } = head();
    const d = dt();
    fireEvent.dragStart(cell("Gain"), { dataTransfer: d });
    const volt = cell("Volt");
    rect(volt);
    ev("dragover", volt, d, 10);
    expect(volt.dataset.drop).toBe("before");
    ev("dragover", volt, d, 90);
    expect(volt.dataset.drop).toBe("after");
    ev("drop", volt, d, 90);
    expect(volt.dataset.drop).toBeUndefined();
    expect(ds().data.labels).toEqual(["Volt", "Gain", "Amp", "Sum"]);
    expect(ds().data.values.map((r) => r[3])).toEqual([110, 220, 330]); // Sum = Volt + Amp, wherever they sit
    expect(useApp.getState().history.map((h) => h.label)).toEqual(["move column"]);
    useApp.getState().undo();
    expect(ds().data.labels).toEqual(["Volt", "Amp", "Gain", "Sum"]);
    expect(ds().data.values.map((r) => r[3])).toEqual([110, 220, 330]);
    useApp.getState().redo();
    expect(ds().data.labels).toEqual(["Volt", "Gain", "Amp", "Sum"]);
  });

  it("moves a selection together as one step, and refuses a computed column as a target", () => {
    const { cell } = head([0, 1]);
    const d = dt();
    fireEvent.dragStart(cell("Volt"), { dataTransfer: d });
    const gain = cell("Gain");
    rect(gain);
    ev("drop", gain, d, 90);
    expect(ds().data.labels).toEqual(["Gain", "Volt", "Amp", "Sum"]);
    expect(useApp.getState().history).toHaveLength(1);
    const sum = cell("Sum");
    rect(sum);
    const over = vi.fn();
    sum.addEventListener("dragover", (e) => over(e.defaultPrevented));
    fireEvent.dragStart(cell("Gain"), { dataTransfer: d });
    ev("dragover", sum, d, 10);
    expect(over).toHaveBeenCalledWith(false); // not a legal drop: no preventDefault
  });
});
