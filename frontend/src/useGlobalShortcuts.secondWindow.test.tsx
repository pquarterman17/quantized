// App shortcuts in a REAL second window (plans/MULTI_WINDOW_PLAN.md step 3,
// part 4): registered on each document, nothing forwarded. A key pressed in a
// window of its own acts there, with its own real target; a Delete typed in a
// text field of that window never reaches the main window's Delete.
import { fireEvent, renderHook, waitFor } from "@testing-library/react";
import { JSDOM } from "jsdom";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { trackDocument } from "./lib/focusedDoc";
import { useApp } from "./store/useApp";
import { useGlobalShortcuts } from "./useGlobalShortcuts";

type OtherWin = Window & typeof globalThis;
const ds = (id: string) => ({ id, name: `${id}.dat`, data: { time: [0], values: [[1]], labels: ["A"], units: [""], metadata: {} } });
let w: OtherWin;
let off: () => void;

beforeEach(() => {
  w = new JSDOM("<!doctype html><body><div id=plot tabindex=0>plot</div><div class=qzk-library><div id=row tabindex=0>row</div></div><input id=field></body>").window as unknown as OtherWin;
  off = trackDocument(w.document);
  useApp.setState({ datasets: [ds("d1"), ds("d2")], activeId: "d1", selectedIds: ["d1"], confirmRemove: false, plotTool: "pointer", annotations: [], shapes: [], selectedAnnotationId: null, selectedShapeId: null });
  renderHook(() => useGlobalShortcuts());
});
afterEach(() => {
  off();
  useApp.setState({ datasets: [] });
});

describe("shortcuts in a second window", () => {
  it("Delete pressed in that window's Library removes the selected dataset", async () => {
    w.document.getElementById("row")!.focus();
    fireEvent.keyDown(w.document.getElementById("row")!, { key: "Delete" });
    await waitFor(() => expect(useApp.getState().datasets.map((d) => d.id)).toEqual(["d2"]));
  });

  it("Delete typed in a text field of that window removes nothing", async () => {
    const field = w.document.getElementById("field") as HTMLInputElement;
    field.focus();
    fireEvent.keyDown(field, { key: "Delete" });
    fireEvent.keyDown(field, { key: "Backspace" });
    await new Promise((r) => setTimeout(r, 50));
    expect(useApp.getState().datasets).toHaveLength(2);
  });

  it("is registered once per window: after the window is dropped its keys do nothing", async () => {
    off();
    fireEvent.keyDown(w.document.getElementById("row")!, { key: "Delete" });
    await new Promise((r) => setTimeout(r, 50));
    expect(useApp.getState().datasets).toHaveLength(2);
    off = trackDocument(w.document); // for the cleanup above
  });
});
