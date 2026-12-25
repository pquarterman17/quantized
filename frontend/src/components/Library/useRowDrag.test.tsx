// The whole row drags (GUI_REDESIGN_PLAN 5.5): from anywhere but its controls,
// with a multi-selection travelling together, one undo step per drop, and
// Alt+Up / Alt+Down as the keyboard route.

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { DATASET_DND, WORKBOOK_DND } from "./dnd";
import LibraryTree from "./LibraryTree";
import { useLibraryHierarchyModel } from "./useLibraryHierarchyRows";
import type { Dataset } from "../../lib/types";
import { useApp } from "../../store/useApp";

const ds = (id: string, workbookId: string): Dataset => ({
  id,
  name: `${id}.csv`,
  data: { time: [0, 1], values: [[1], [2]], labels: ["Y"], units: ["V"], metadata: {} },
  workbookId,
});

function Tree() {
  const { rows } = useLibraryHierarchyModel();
  return <LibraryTree rows={rows} onFilterTag={() => {}} />;
}

const rowOf = (id: string) => document.querySelector<HTMLElement>(`[data-ds-id="${id}"]`)!;
const order = () => [...document.querySelectorAll("[data-ds-id]")].map((el) => el.getAttribute("data-ds-id"));

function transfer() {
  const data = new Map<string, string>();
  return {
    data,
    setData: (t: string, v: string) => void data.set(t, v),
    getData: (t: string) => data.get(t) ?? "",
    get types() {
      return [...data.keys()];
    },
    effectAllowed: "",
  };
}
function fire(el: Element, type: string, dataTransfer: unknown, clientY = 0) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, "dataTransfer", { value: dataTransfer });
  Object.defineProperty(event, "clientY", { value: clientY });
  Object.defineProperty(event, "clientX", { value: 5 });
  fireEvent(el, event);
  return event;
}

beforeEach(() => {
  useApp.setState({
    datasets: [ds("a", "wa"), ds("b", "wb"), ds("c", "wc")],
    workbooks: [{ id: "wa", name: "a" }, { id: "wb", name: "b" }, { id: "wc", name: "c" }],
    folders: [], selectedIds: [], activeId: null, librarySelection: null, activeDrag: null,
    history: [], future: [], expandedWorkbookIds: [],
  });
});

describe("whole-row drag", () => {
  it.each([
    ["the menu button", ".qzk-menu-btn"],
    ["the preview toggle", ".qzk-ds-preview-btn"],
    ["the add-tag button", ".qzk-tag-add"],
  ])("never starts from %s", (_name, selector) => {
    render(<Tree />);
    const control = rowOf("a").querySelector(selector)!;
    const dt = transfer();
    fireEvent.pointerDown(control);
    expect(fire(rowOf("a"), "dragstart", dt).defaultPrevented).toBe(true);
    expect(dt.data.size).toBe(0);
    expect(useApp.getState().activeDrag).toBeNull();
  });

  it("starts from the name, and not while the name is being edited", () => {
    render(<Tree />);
    const dt = transfer();
    fireEvent.pointerDown(rowOf("a").querySelector(".qzk-ds-name")!);
    expect(fire(rowOf("a"), "dragstart", dt).defaultPrevented).toBe(false);
    expect(dt.data.get(DATASET_DND)).toBe("a");
    expect(dt.data.get(WORKBOOK_DND)).toBe("wa");
    fire(rowOf("a"), "dragend", dt);
    fireEvent.keyDown(rowOf("a"), { key: "F2" });
    expect(screen.getByRole("textbox", { name: 'Rename "a.csv"' })).toBeInTheDocument();
    expect(rowOf("a").getAttribute("draggable")).toBe("false");
  });

  it("a click and a double-click still select and open", () => {
    const open = vi.fn();
    useApp.setState({ openFromLibrary: open });
    render(<Tree />);
    fireEvent.pointerDown(rowOf("b"));
    fireEvent.click(rowOf("b"));
    expect(useApp.getState().selectedIds).toEqual(["b"]);
    fireEvent.doubleClick(rowOf("b"));
    expect(open).toHaveBeenCalledWith("b");
    expect(useApp.getState().activeDrag).toBeNull();
  });

  it("drops one row before another, as one undo step, and says so beforehand", () => {
    render(<Tree />);
    const dt = transfer();
    fire(rowOf("c"), "dragstart", dt);
    const over = fire(rowOf("a"), "dragover", dt, -1);
    expect(over.defaultPrevented).toBe(true);
    expect(screen.getByText("Place before a.csv")).toBeInTheDocument();
    expect(document.querySelector(".qzk-insert-line")).not.toBeNull();
    fire(rowOf("a"), "drop", dt, -1);
    expect(order()).toEqual(["c", "a", "b"]);
    expect(document.querySelector(".qzk-insert-line")).toBeNull();
    expect(useApp.getState().history).toHaveLength(1);
    useApp.getState().undo();
    expect(useApp.getState().datasets.map((d) => d.id)).toEqual(["a", "b", "c"]);
  });

  it("drags a multi-selection together and says how many", async () => {
    useApp.setState({ selectedIds: ["b", "c"] });
    render(<Tree />);
    const dt = transfer();
    fire(rowOf("c"), "dragstart", dt);
    expect(JSON.parse(dt.data.get(WORKBOOK_DND)!)).toEqual(["b", "c"]);
    fire(rowOf("a"), "dragover", dt, -1);
    expect(screen.getByText("Place 2 items before a.csv")).toBeInTheDocument();
    fire(rowOf("a"), "drop", dt, -1);
    await waitFor(() => expect(order()).toEqual(["b", "c", "a"]));
    expect(useApp.getState().history).toHaveLength(1);
  });

  it("Alt+Up and Alt+Down move the focused row, keep it focused, and announce it", async () => {
    render(<Tree />);
    rowOf("c").focus();
    const escaped = vi.fn();
    window.addEventListener("keydown", escaped);
    fireEvent.keyDown(rowOf("c"), { key: "ArrowUp", altKey: true });
    await waitFor(() => expect(order()).toEqual(["a", "c", "b"]));
    expect(document.activeElement).toBe(rowOf("c"));
    expect(screen.getByRole("status", { name: "Library moves" })).toHaveTextContent("Moved before b.csv") /* what happened, not the drag line's "Place" */;
    fireEvent.keyDown(rowOf("c"), { key: "ArrowDown", altKey: true });
    await waitFor(() => expect(order()).toEqual(["a", "b", "c"]));
    fireEvent.keyDown(rowOf("c"), { key: "ArrowDown", altKey: true });
    expect(screen.getByRole("status", { name: "Library moves" })).toHaveTextContent("c cannot move down");
    expect(useApp.getState().history).toHaveLength(2); // the refused step records nothing
    expect(escaped).not.toHaveBeenCalled(); // never also the graph's "next column"
    window.removeEventListener("keydown", escaped);
  });
});
