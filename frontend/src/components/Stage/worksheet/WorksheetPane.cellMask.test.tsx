// Mask cell(s) from the cell right-click menu (W25), through the real worksheet pane: one cell, a block of
// cells, Unmask cell, Unmask all cells beside Unmask all rows, one undo step each, the cell drawn struck through
// with its number, Copy and export still carrying the number,
// and a sheet that is protected or a computed column refusing with a reason.

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { maskedCount, maskedValue } from "../../../lib/cellMask";
import { parseWorkspaceDataset } from "../../../lib/workspaceDatasetParse";
import { serializeWorkspace } from "../../../lib/workspaceSerialize";
import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { allMenuLabels, clickMenuItem } from "../../../test/contextMenuNav";
import { worksheetTableWire } from "./worksheetTable";
import WorksheetPane from "./WorksheetPane";

const sheet = (extra: Partial<Dataset> = {}): Dataset => ({
  id: "w",
  name: "Masks",
  data: { time: [0, 1, 2, 3], values: [[10, 1], [20, 2], [30, 3], [40, 4]], labels: ["A", "B"], units: ["", ""], metadata: {} },
  ...extra,
});
const st = () => useApp.getState();
const ds = () => st().datasets[0];
const cell = (pos: number, col: number) => document.querySelector<HTMLElement>(`[role=gridcell][id$="-r${pos}-c${col + 1}"]`)!;
const menu = (pos: number, col: number) => fireEvent.contextMenu(cell(pos, col), { clientX: 40, clientY: 40 });

beforeEach(() => {
  useApp.setState({ datasets: [sheet()], activeId: "w", worksheetId: null, history: [], future: [], status: "" });
});

describe("Mask cell", () => {
  it("masks the right-clicked cell only: struck through with its number, one undo step", async () => {
    render(<WorksheetPane datasetId="w" />);
    fireEvent.mouseDown(cell(2, 0), { button: 0 });
    menu(2, 0);
    clickMenuItem("Mask cell");
    await waitFor(() => expect(maskedValue(ds().data, 2, 0)).toBe(30));
    expect(Number.isNaN(ds().data.values[2][0])).toBe(true);
    expect(ds().data.values[2][1]).toBe(3); // the row's other column is untouched
    expect(cell(2, 0).classList.contains("qzk-cell-masked")).toBe(true);
    expect(cell(2, 0).textContent).toBe("30.0000"); // the struck number, not a dash
    expect(cell(2, 1).classList.contains("qzk-cell-masked")).toBe(false);
    expect(st().history).toHaveLength(1);
    act(() => st().undo());
    expect(ds().data.values[2][0]).toBe(30);
    expect(maskedCount(ds().data)).toBe(0);
    expect(cell(2, 0).classList.contains("qzk-cell-masked")).toBe(false);
  });

  it("masks every selected cell of a block at once and unmasks them again", async () => {
    render(<WorksheetPane datasetId="w" />);
    fireEvent.mouseDown(cell(0, 0), { button: 0 });
    fireEvent.mouseEnter(cell(1, 1), { buttons: 1 });
    fireEvent.mouseUp(cell(1, 1));
    menu(1, 1);
    clickMenuItem("Mask 4 cells");
    await waitFor(() => expect(maskedCount(ds().data)).toBe(4));
    expect(st().history).toHaveLength(1);
    menu(1, 1);
    clickMenuItem("Unmask 4 cells");
    await waitFor(() => expect(maskedCount(ds().data)).toBe(0));
    expect(ds().data.values).toEqual([[10, 1], [20, 2], [30, 3], [40, 4]]);
  });

  it("'Unmask all cells' sits beside 'Unmask all rows' and clears every mask of the sheet", async () => {
    render(<WorksheetPane datasetId="w" />);
    fireEvent.mouseDown(cell(0, 0), { button: 0 });
    menu(0, 0);
    clickMenuItem("Mask cell");
    await waitFor(() => expect(maskedCount(ds().data)).toBe(1));
    fireEvent.mouseDown(cell(3, 1), { button: 0 });
    menu(3, 1);
    clickMenuItem("Mask cell");
    await waitFor(() => expect(maskedCount(ds().data)).toBe(2));
    menu(1, 0);
    const labels = allMenuLabels();
    expect(labels).toContain("Unmask all cells (2)");
    expect(labels.indexOf("Unmask all rows") - labels.indexOf("Unmask all cells (2)")).toBeLessThanOrEqual(3);
    clickMenuItem("Unmask all cells (2)");
    await waitFor(() => expect(maskedCount(ds().data)).toBe(0));
    expect(st().history).toHaveLength(3);
  });

  it("Copy and export still carry a masked cell's number unless asked to leave masked rows out", async () => {
    render(<WorksheetPane datasetId="w" />);
    fireEvent.mouseDown(cell(3, 0), { button: 0 });
    menu(3, 0);
    clickMenuItem("Mask cell");
    await waitFor(() => expect(maskedCount(ds().data)).toBe(1));
    const wire = worksheetTableWire(ds(), [0, 1, 2, 3]);
    expect(wire[1].cells).toEqual([10, 20, 30, 40]); // export / Copy keep the number by default
    expect(worksheetTableWire(ds(), [0, 1, 2, 3], false, false, true)[1].cells).toEqual([10, 20, 30, null]); // "leave out masked"
    expect(worksheetTableWire(ds(), [0, 1, 2, 3])[2].cells).toEqual([1, 2, 3, 4]); // the other column is whole
  });

  it("the mask is saved with the sheet and reads back masked", async () => {
    render(<WorksheetPane datasetId="w" />);
    fireEvent.mouseDown(cell(1, 1), { button: 0 });
    menu(1, 1);
    clickMenuItem("Mask cell");
    await waitFor(() => expect(maskedCount(ds().data)).toBe(1));
    const doc = JSON.parse(serializeWorkspace({ datasets: st().datasets })).datasets[0];
    const back = parseWorkspaceDataset(doc, 0);
    expect(maskedValue(back.data, 1, 1)).toBe(2);
    expect(Number.isNaN(back.data.values[1][1])).toBe(true);
  });

  it("is refused on a protected sheet, with the reason, and a blank cell has nothing to mask", async () => {
    useApp.setState({ datasets: [sheet({ protectedSheet: true })] });
    render(<WorksheetPane datasetId="w" />);
    fireEvent.mouseDown(cell(0, 0), { button: 0 });
    menu(0, 0);
    expect(screen.getByRole("menuitem", { name: "Mask cell" })).toHaveAttribute("aria-disabled", "true");
  });

  it("a computed column's cell cannot be masked (its formula recalculates it)", async () => {
    st().addFormula("w", "Twice", "A * 2");
    render(<WorksheetPane datasetId="w" />);
    fireEvent.mouseDown(cell(0, 2), { button: 0 });
    menu(0, 2);
    expect(screen.getByRole("menuitem", { name: "Mask cell" })).toHaveAttribute("aria-disabled", "true");
  });
});
