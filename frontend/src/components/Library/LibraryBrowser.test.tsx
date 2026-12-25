// The Library browser's table (GUI redesign 5.5): columns, kind filter, graphs
// as graphs, multi-selection, Delete, add to graph, open-and-leave.

import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import LibraryWorkspace from "./LibraryWorkspace";
import { createFigureDocument } from "../../lib/figureDocument";
import { defaultPlotView } from "../../lib/plotview";
import type { Dataset } from "../../lib/types";
import { useLibraryBrowser } from "../../store/libraryBrowser";
import { useApp } from "../../store/useApp";

const ds = (id: string, rows: number): Dataset => ({
  id,
  name: `${id}.csv`,
  workbookId: `w${id}`,
  data: { time: Array.from({ length: rows }, (_, i) => i), values: [], labels: ["y"], units: ["V"], metadata: { technique: "xrd.powder" } },
});

const sheetRow = (id: string) => document.querySelector<HTMLElement>(`tr[data-ds-id="${id}"]`)!;
const header = (name: string) => within(screen.getByRole("columnheader", { name: new RegExp(`^${name}`) })).getByRole("button");

beforeEach(() => {
  localStorage.clear();
  useLibraryBrowser.setState({ open: true });
  useApp.setState({
    datasets: [ds("a", 9), ds("b", 100), ds("c", 10)],
    workbooks: ["a", "b", "c"].map((n) => ({ id: `w${n}`, name: n })),
    folders: [], originFigures: [], figureDocs: [], pages: [], reports: [],
    editableFigures: [createFigureDocument({ id: "g1", name: "My graph", datasetId: "a", view: defaultPlotView() })],
    selectedIds: [], activeId: null, librarySelection: null, history: [], trash: [], confirmRemove: false,
  });
});

describe("Library browser table", () => {
  it("has the columns, sorting Rows as numbers", () => {
    render(<LibraryWorkspace />);
    for (const name of ["Name", "Kind", "Technique", "Rows", "Columns", "Modified", "Tags", "Folder"]) header(name);
    fireEvent.click(header("Rows"));
    const order = [...document.querySelectorAll("tr[data-ds-id]")].map((r) => r.getAttribute("data-ds-id"));
    expect(order).toEqual(["a", "c", "b"]);
  });

  it("lists a graph as a graph, and the kind filter leaves it alone", () => {
    render(<LibraryWorkspace />);
    const graph = () => document.querySelector<HTMLElement>('tr[data-lib-row="editable-figure:g1"]')!;
    expect(graph()).toHaveTextContent("Graph");
    expect(graph()).not.toHaveAttribute("data-ds-id");
    fireEvent.change(screen.getByLabelText("Show kind"), { target: { value: "figures" } });
    expect(graph()).toBeInTheDocument();
    expect(document.querySelector("tr[data-ds-id]")).toBeNull();
  });

  it("Ctrl and Shift click build a selection, and Delete takes all of it in one undo step", () => {
    render(<LibraryWorkspace />);
    fireEvent.click(sheetRow("a"));
    fireEvent.click(sheetRow("c"), { shiftKey: true });
    expect(useApp.getState().selectedIds).toEqual(["a", "b", "c"]);
    fireEvent.click(sheetRow("b"), { ctrlKey: true });
    expect(useApp.getState().selectedIds).toEqual(["a", "c"]);
    fireEvent.keyDown(sheetRow("c"), { key: "Delete" });
    expect(useApp.getState().datasets.map((d) => d.id)).toEqual(["b"]);
    useApp.getState().undo();
    expect(useApp.getState().datasets.map((d) => d.id)).toEqual(["a", "b", "c"]);
  });

  it("Ctrl+A selects the listed datasets", () => {
    render(<LibraryWorkspace />);
    fireEvent.keyDown(sheetRow("a"), { key: "a", ctrlKey: true });
    expect(useApp.getState().selectedIds).toEqual(["a", "b", "c"]);
  });

  it("offers Add to current graph on a row and in its menu", () => {
    render(<LibraryWorkspace />);
    expect(screen.getByRole("button", { name: "Add b.csv to current graph" })).toHaveAttribute("tabindex", "-1");
    fireEvent.contextMenu(sheetRow("b"));
    expect(screen.getByRole("menuitem", { name: "Add to current graph" })).toBeInTheDocument();
  });

  it("opening a dataset leaves the browser for the plot", () => {
    render(<LibraryWorkspace />);
    fireEvent.doubleClick(sheetRow("b"));
    expect(useApp.getState().activeId).toBe("b");
    expect(useLibraryBrowser.getState().open).toBe(false);
  });

  it("choosing Table keeps a filter; choosing Tiles clears it, because tiles show one location", () => {
    render(<LibraryWorkspace />);
    const filter = screen.getByLabelText("Filter Library browser") as HTMLInputElement;
    fireEvent.change(filter, { target: { value: "b.csv" } });
    fireEvent.change(screen.getByLabelText("Show kind"), { target: { value: "data" } });
    fireEvent.click(screen.getByRole("button", { name: "Table" }));
    expect(filter.value).toBe("b.csv");
    expect((screen.getByLabelText("Show kind") as HTMLSelectElement).value).toBe("data");
    expect(document.querySelectorAll("tr[data-ds-id]")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Tiles" }));
    expect(filter.value).toBe("");
    expect((screen.getByLabelText("Show kind") as HTMLSelectElement).value).toBe("all");
    expect(screen.getByRole("button", { name: "Tiles" })).toHaveAttribute("aria-pressed", "true");
  });

  it("rows drag whole, and a sorted table offers no reorder", () => {
    render(<LibraryWorkspace />);
    expect(sheetRow("a")).toHaveAttribute("draggable", "true");
    expect(document.querySelector('tr[data-lib-row="editable-figure:g1"]')).not.toHaveAttribute("draggable");
  });
});
