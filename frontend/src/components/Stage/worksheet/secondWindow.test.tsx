// The worksheet in a desktop window of its own: its keys, clipboard, scrolling and column drag are that window's.
import { act, cleanup, fireEvent, render, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRef } from "react";

import { markFocused } from "../../../lib/focusedDoc";
import { SurfaceDoc } from "../../../lib/surfaceDoc";
import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { fakeClipboard, openSecondWindow } from "../../../test/secondWindow";
import { columnDragSource } from "./columnDrag";
import { useGridScroll } from "./useGridScroll";
import WorksheetPane from "./WorksheetPane";

const N = 20;
const book = (): Dataset => ({
  id: "w",
  name: "Book1",
  data: {
    time: Array.from({ length: N }, (_, i) => i),
    values: Array.from({ length: N }, (_, i) => [i * 10]),
    labels: ["A"],
    units: [""],
    metadata: { x_column_name: "X" },
  },
});

let two: ReturnType<typeof openSecondWindow>;
beforeEach(() => {
  two = openSecondWindow();
  useApp.setState({ datasets: [book()], activeId: "w", worksheetId: null, history: [], future: [], status: "" });
});
afterEach(() => {
  cleanup();
  two.close();
});

function sheet() {
  markFocused(two.win.document);
  render(<WorksheetPane datasetId="w" />, { container: two.host });
  const grid = within(two.host).getByRole("grid");
  const cell = (pos: number, col: number) => two.host.querySelector<HTMLElement>(`[role=gridcell][id$="-r${pos}-c${col + 1}"]`)!;
  const key = (k: string, o: Partial<KeyboardEventInit> = {}) => fireEvent.keyDown(grid, { key: k, ...o });
  fireEvent.mouseDown(cell(2, 0));
  grid.focus();
  return { grid, cell, key };
}

describe("worksheet in a second window", () => {
  it("moves the cell cursor with the arrow keys", () => {
    const { grid, cell, key } = sheet();
    key("ArrowDown");
    expect(grid.getAttribute("aria-activedescendant")).toBe(cell(3, 0).id);
  });

  it("copies to and pastes from that window's clipboard", async () => {
    const main = fakeClipboard(window, "main");
    const clip = fakeClipboard(two.win);
    const { key } = sheet();
    await act(async () => void key("c", { ctrlKey: true }));
    expect(clip.text).toBe("20");
    expect(main.text).toBe("main");
    clip.text = "77";
    await act(async () => void key("v", { ctrlKey: true }));
    expect(useApp.getState().datasets[0].data.values[2][0]).toBe(77);
  });

  it("drags a column header with a drag image made in that window", () => {
    const setDragImage = vi.fn();
    const header = two.host.appendChild(two.win.document.createElement("div"));
    columnDragSource("w", 0, new Set(), ["A"]).onDragStart({
      currentTarget: header,
      preventDefault: () => undefined,
      dataTransfer: { setData: () => undefined, setDragImage },
    } as unknown as React.DragEvent);
    expect((setDragImage.mock.calls[0][0] as Node).ownerDocument).toBe(two.win.document);
    act(() => void header.dispatchEvent(new two.win.Event("dragend", { bubbles: true })));
  });

  it("measures the grid again once it has moved there, and on that window's resize", () => {
    const ref = createRef<HTMLDivElement>() as { current: HTMLDivElement | null };
    let height = 0; // not yet standing in the window
    const seen: number[] = [];
    function Probe() {
      seen.push(useGridScroll(ref).metrics.height);
      return null;
    }
    const el = document.createElement("div");
    Object.defineProperty(el, "clientHeight", { configurable: true, get: () => height });
    ref.current = el;
    const ui = (doc: Document | null) => (
      <SurfaceDoc.Provider value={doc}>
        <Probe />
      </SurfaceDoc.Provider>
    );
    const { rerender } = render(ui(null));
    two.win.document.body.appendChild(el);
    height = 500;
    rerender(ui(two.win.document));
    expect(seen.at(-1)).toBe(500);
    height = 800;
    act(() => void two.win.dispatchEvent(new two.win.Event("resize")));
    expect(seen.at(-1)).toBe(800);
  });
});
