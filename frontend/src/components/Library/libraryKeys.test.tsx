// Library keyboard and popup behaviour (GUI_REDESIGN_PLAN 1.3): F2 and New folder, the filter's Escape, the
// Columns popup, and size and date sorting.

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { isForeignControl } from "../../lib/editingTarget";
import { deleteTarget } from "../../lib/deleteSelection";
import { sortLibraryDetailsRows, type LibraryDetailsRow } from "../../lib/libraryDetails";
import { useApp } from "../../store/useApp";
import Library from "./Library";
import LibraryDetailsColumnsMenu from "./LibraryDetailsColumnsMenu";

const data = { time: [1, 2], values: [[1], [2]], labels: ["m"], units: [""], metadata: {} };

beforeEach(() => {
  useApp.setState({
    datasets: [{ id: "a", name: "a.csv", data }],
    folders: [{ id: "f", name: "Old", parentId: null, order: 0 }],
    workbooks: [],
    trash: [],
    history: [],
    activeId: "a",
    selectedIds: ["a"],
    librarySelection: null,
  });
});
afterEach(cleanup);

const folderRow = (id: string) => waitFor(() => {
  const el = document.querySelector<HTMLElement>(`[data-lib-row="folder:${id}"]`);
  expect(el).not.toBeNull();
  return el!;
});

// New folder lives in the header's "New" menu (GUI_REDESIGN_PLAN section 3).
const clickNewFolder = async () => {
  fireEvent.click(await screen.findByRole("button", { name: "New" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "New folder" }));
};

describe("rename", () => {
  it("F2 on a focused folder renames the folder, not the dataset", async () => {
    render(<Library />);
    const row = await folderRow("f");
    row.focus();
    fireEvent.keyDown(row, { key: "F2" });
    expect(await screen.findByDisplayValue("Old")).toBeTruthy();
    expect(screen.queryByDisplayValue("a.csv")).toBeNull();
  });

  it("New folder opens in rename mode, and Escape takes the folder away again", async () => {
    render(<Library />);
    await folderRow("f");
    await clickNewFolder();
    const input = await screen.findByDisplayValue("New Folder");
    expect(useApp.getState().folders).toHaveLength(2);
    fireEvent.keyDown(input, { key: "Escape" });
    await waitFor(() => expect(useApp.getState().folders).toHaveLength(1));
  });

  it("New folder keeps the dataset selection and the Library selection", async () => {
    useApp.setState({ datasets: [{ id: "a", name: "a.csv", data }, { id: "b", name: "b.csv", data }], selectedIds: ["a", "b"] });
    render(<Library />);
    await folderRow("f");
    await clickNewFolder();
    fireEvent.keyDown(await screen.findByDisplayValue("New Folder"), { key: "Enter" });
    expect(useApp.getState().selectedIds).toEqual(["a", "b"]);
    expect(useApp.getState().librarySelection).toBeNull();
    expect(useApp.getState().folders).toHaveLength(2);
  });

  it("New folder leaves the filter alone and says the folder is not shown", async () => {
    render(<Library />);
    await folderRow("f");
    const box = screen.getByRole("textbox", { name: "Filter library" });
    fireEvent.change(box, { target: { value: "a.csv" } });
    await clickNewFolder();
    await waitFor(() => expect(useApp.getState().status).toMatch(/does not show it/), { timeout: 5000 });
    expect((box as HTMLInputElement).value).toBe("a.csv");
    expect(useApp.getState().folders).toHaveLength(2);
  });

  it("New folder is scrolled to and opens for renaming at the end of a long, windowed tree", async () => {
    useApp.setState({ folders: Array.from({ length: 300 }, (_v, i) => ({ id: `f${i}`, name: `F${i}`, parentId: null, order: i })) });
    useApp.setState({ activeId: null, selectedIds: [] });
    render(<Library />);
    await folderRow("f0");
    expect(document.querySelectorAll("[data-lib-row]").length).toBeLessThan(150); // windowed
    await clickNewFolder();
    expect(await screen.findByDisplayValue("New Folder", {}, { timeout: 5000 })).toBeTruthy();
  });

  it("Escape in a later rename of a kept new folder leaves the folder", async () => {
    render(<Library />);
    await folderRow("f");
    await clickNewFolder();
    fireEvent.keyDown(await screen.findByDisplayValue("New Folder"), { key: "Enter" });
    fireEvent.doubleClick(screen.getByText("New Folder"));
    const input = screen.getByDisplayValue("New Folder");
    fireEvent.change(input, { target: { value: "Runs" } });
    fireEvent.keyDown(input, { key: "Escape" });
    await new Promise((r) => setTimeout(r, 0));
    expect(useApp.getState().folders).toHaveLength(2);
    expect(useApp.getState().history).toHaveLength(1);
  });
});

it("Escape in the filter clears it, then leaves the box", async () => {
  render(<Library />);
  const box = screen.getByRole("textbox", { name: "Filter library" });
  box.focus();
  fireEvent.change(box, { target: { value: "zzz" } });
  fireEvent.keyDown(box, { key: "Escape" });
  expect((box as HTMLInputElement).value).toBe("");
  expect(document.activeElement).toBe(box);
  fireEvent.keyDown(box, { key: "Escape" });
  expect(document.activeElement).not.toBe(box);
});

describe("Columns popup", () => {
  const popup = () => {
    const toggle = vi.fn();
    render(<LibraryDetailsColumnsMenu open visibleColumns={new Set()} onToggleOpen={toggle} onToggleColumn={() => {}} />);
    return toggle;
  };
  it("closes on Escape with focus back on its button", () => {
    const toggle = popup();
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    expect(toggle).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Choose columns" }));
  });
  it("closes on a press outside, not inside", () => {
    const toggle = popup();
    fireEvent.pointerDown(screen.getByRole("menu"));
    expect(toggle).not.toHaveBeenCalled();
    fireEvent.pointerDown(document.body);
    expect(toggle).toHaveBeenCalledTimes(1);
  });
});

it("Rows × cols sorts by the numbers", () => {
  const row = (rows: number, i: number): LibraryDetailsRow =>
    ({ manualIndex: i, dimensions: `${rows.toLocaleString("en-US")} × 1`, node: { kind: "worksheet", name: `n${rows}`, entity: { data: { time: { length: rows }, labels: ["m"] } } } }) as unknown as LibraryDetailsRow;
  const sorted = sortLibraryDetailsRows([row(8000, 0), row(10, 1), row(900, 2)], "dimensions", "asc");
  expect(sorted.map((r) => r.node.name)).toEqual(["n10", "n900", "n8000"]);
});

it("the Modified column sorts by date, not by the text of the cell", () => {
  const row = (importedAt: string, i: number): LibraryDetailsRow =>
    ({ manualIndex: i, modified: new Date(importedAt).toLocaleDateString("en-US"), node: { kind: "worksheet", name: importedAt.slice(0, 10), entity: { importedAt } } }) as unknown as LibraryDetailsRow;
  const sorted = sortLibraryDetailsRows([row("2027-02-01T00:00:00Z", 0), row("2026-10-01T00:00:00Z", 1), row("2027-11-01T00:00:00Z", 2)], "modified", "asc");
  expect(sorted.map((r) => r.node.name)).toEqual(["2026-10-01", "2027-02-01", "2027-11-01"]);
});

describe("Delete key target", () => {
  it("is nothing for a key pressed on a control outside the Library", () => {
    const button = document.body.appendChild(document.createElement("button"));
    expect(isForeignControl(button)).toBe(true);
    expect(isForeignControl(document.body)).toBe(false);
    button.remove();
    expect(deleteTarget(useApp.getState(), true)).toEqual({ kind: "none" });
    expect(deleteTarget(useApp.getState())).toEqual({ kind: "datasets", ids: ["a"] });
  });
  it("is the selected folder, never the plotted dataset behind it", () => {
    useApp.setState({ librarySelection: { kind: "folder", id: "f" }, selectedIds: [] });
    expect(deleteTarget(useApp.getState())).toEqual({ kind: "container", item: "folder", id: "f" });
  });
});
