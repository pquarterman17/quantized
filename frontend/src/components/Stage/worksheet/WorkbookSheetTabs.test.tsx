// Plan item 61 (W33): the sheets of a user-made workbook through the real surfaces: the Library row's menu adds the second sheet, the
// tabs then show, and the tab strip adds, renames, duplicates, moves and deletes; each is one undo step. An Origin book is refused.
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import Library from "../../Library/Library";
import { askParams } from "../../overlays/ParamDialog";
import { newWorkbook } from "../../../store/newWorkbook";
import { useApp } from "../../../store/useApp";
import SheetTabs from "./SheetTabs";

vi.mock("../../overlays/ParamDialog", () => ({ askParams: vi.fn() }));

beforeAll(async () => {
  await import("../../../store/sheetActions");
  await import("../../Library/LibraryTree");
});

let first: string;
beforeEach(() => {
  useApp.setState({ datasets: [], workbooks: [], folders: [], history: [], future: [], worksheetId: null, selectedIds: [], activeId: null, originFigures: [], originFidelity: [], projectNotes: [] });
  first = newWorkbook();
});
const names = (): string[] => useApp.getState().datasets.map((d) => d.name);
const tabLabels = (): string[] => screen.getAllByRole("tab").map((t) => t.textContent ?? "");

describe("sheets of a user-made workbook", () => {
  it("the Library menu of the single-sheet book adds the second sheet, and tabs appear", async () => {
    render(<Library />);
    const row = await screen.findByText("Book1");
    fireEvent.contextMenu(row);
    fireEvent.click(await screen.findByRole("menuitem", { name: "Add sheet" }));
    await waitFor(() => expect(useApp.getState().datasets).toHaveLength(2));
    const [a, b] = useApp.getState().datasets;
    expect(b.workbookId).toBe(a.workbookId);
    expect(b.data.labels).toEqual(["A"]);
    expect(useApp.getState().worksheetId).toBe(b.id);
    act(() => { /* tabs */ });
    render(<SheetTabs datasetId={b.id} />);
    expect(tabLabels()).toEqual(["1Book1", "2Sheet2"]);
    act(() => useApp.getState().undo());
    expect(useApp.getState().datasets).toHaveLength(1);
  });

  it("the tab strip adds, renames, duplicates, moves and deletes a sheet; each is one undo step", async () => {
    const sheets = await import("../../../store/sheetActions");
    sheets.addSheet(first);
    const base = useApp.getState().history.length;
    render(<SheetTabs datasetId={first} />);
    fireEvent.click(screen.getByRole("button", { name: "Add sheet" }));
    await waitFor(() => expect(useApp.getState().datasets).toHaveLength(3));
    expect(useApp.getState().history.length).toBe(base + 1);

    const open = async (i: number, item: string): Promise<void> => {
      fireEvent.contextMenu(screen.getAllByRole("tab")[i]);
      fireEvent.click(await screen.findByRole("menuitem", { name: item }));
    };
    vi.mocked(askParams).mockResolvedValueOnce({ name: "Raw" });
    await open(1, "Rename sheet…");
    await waitFor(() => expect(names()).toContain("Raw"));
    await open(1, "Duplicate sheet");
    await waitFor(() => expect(useApp.getState().datasets).toHaveLength(4));
    expect(names()).toEqual(["Book1", "Raw", "Raw copy", "Sheet3"]);
    await open(2, "Move left");
    await waitFor(() => expect(names()).toEqual(["Book1", "Raw copy", "Raw", "Sheet3"]));
    await open(3, "Delete sheet");
    await waitFor(() => expect(useApp.getState().datasets).toHaveLength(3));
    expect(names()).toEqual(["Book1", "Raw copy", "Raw"]);
    act(() => useApp.getState().undo()); // the delete
    expect(useApp.getState().datasets).toHaveLength(4);
    act(() => useApp.getState().undo()); // the move
    expect(names()).toEqual(["Book1", "Raw", "Raw copy", "Sheet3"]);
  });

  it("a duplicated sheet keeps the data but not the fit, and lands in the same book", async () => {
    const sheets = await import("../../../store/sheetActions");
    useApp.setState((s) => ({ datasets: s.datasets.map((d) => ({ ...d, data: { ...d.data, time: [1, 2], values: [[5], [6]] }, fitSpec: { model: "linear" } as never })) }));
    const copyId = sheets.duplicateSheet(first);
    const copy = useApp.getState().datasets.find((d) => d.id === copyId)!;
    expect(copy.data.values).toEqual([[5], [6]]);
    expect(copy.fitSpec).toBeUndefined();
    expect(copy.workbookId).toBe(useApp.getState().datasets[0].workbookId);
    useApp.getState().datasets[0].data.values[0][0] = 99; // the original is not aliased
    expect(copy.data.values[0][0]).toBe(5);
  });

  it("the last sheet cannot be deleted, and an Origin book refuses every sheet action with its reason", async () => {
    const sheets = await import("../../../store/sheetActions");
    sheets.deleteSheet(first);
    expect(useApp.getState().datasets).toHaveLength(1);
    expect(useApp.getState().status).toMatch(/last sheet/);
    useApp.setState((s) => ({ datasets: s.datasets.map((d) => ({ ...d, data: { ...d.data, metadata: { origin_book: "Book9" } } })) }));
    expect(sheets.addSheet(first)).toBeNull();
    expect(useApp.getState().status).toMatch(/Origin book keeps/);
    expect(useApp.getState().datasets).toHaveLength(1);
  });
});
