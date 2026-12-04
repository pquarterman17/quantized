// Hide rows and Freeze rows from the row-number menu (W27, W31), through the real worksheet pane: the rows leave the
// display and a gap mark says how many, nothing else changes (the data, a sort, the other rows' numbers), Undo and
// Show all rows bring them back, a frozen band is drawn once, and both are saved with the sheet.

import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { hiddenRowSet } from "../../../lib/cellMask";
import { parseWorkspaceDataset } from "../../../lib/workspaceDatasetParse";
import { serializeWorkspace } from "../../../lib/workspaceSerialize";
import { sortWorksheetRowsBy } from "../../../store/sortRows";
import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { clickMenuItem, allMenuLabels } from "../../../test/contextMenuNav";
import WorksheetPane from "./WorksheetPane";

const sheet = (): Dataset => ({
  id: "w",
  name: "Rows",
  data: { time: [0, 1, 2, 3, 4, 5], values: [[10], [20], [30], [40], [50], [60]], labels: ["A"], units: [""], metadata: {} },
});
const st = () => useApp.getState();
const ds = () => st().datasets[0];
const rows = () => [...document.querySelectorAll<HTMLElement>('[role="row"]')].filter((r) => r.querySelector('[role="rowheader"]') && !r.classList.contains("qzk-grid-entry"));
const gutter = (pos: number) => document.querySelector<HTMLElement>(`[role=gridcell][id$="-r${pos}-c1"]`)!.closest('[role="row"]')!.firstElementChild as HTMLElement;
const rowNumbers = () => rows().map((r) => r.querySelector('[role="rowheader"]')!.textContent);

beforeEach(() => {
  useApp.setState({ datasets: [sheet()], activeId: "w", worksheetId: null, history: [], future: [], status: "", selectedIds: [], selection: null });
});

describe("Hide rows", () => {
  it("hides the right-clicked row from the display only, marks the gap, and Undo brings it back", () => {
    render(<WorksheetPane datasetId="w" />);
    expect(rowNumbers()).toEqual(["1", "2", "3", "4", "5", "6"]);
    fireEvent.contextMenu(gutter(2), { clientX: 5, clientY: 5 });
    clickMenuItem("Hide row");
    expect(rowNumbers()).toEqual(["1", "2", "4", "5", "6"]); // source row numbers: the jump from 2 to 4 is the gap
    expect(ds().data.values.map((r) => r[0])).toEqual([10, 20, 30, 40, 50, 60]); // no number moved
    const after = rows()[2];
    expect(after.classList.contains("qzk-row-gap")).toBe(true);
    expect(after.getAttribute("data-hidden-before")).toBe("1");
    expect(rows()[3].classList.contains("qzk-row-gap")).toBe(false);
    expect(st().history).toHaveLength(1);
    act(() => st().undo());
    expect(rowNumbers()).toEqual(["1", "2", "3", "4", "5", "6"]);
  });

  it("hides every selected row at once; Show all rows restores them", () => {
    render(<WorksheetPane datasetId="w" />);
    fireEvent.click(gutter(1));
    fireEvent.click(gutter(2), { ctrlKey: true });
    fireEvent.contextMenu(gutter(2), { clientX: 5, clientY: 5 });
    clickMenuItem("Hide 2 rows");
    expect(rowNumbers()).toEqual(["1", "4", "5", "6"]);
    expect(rows()[1].getAttribute("data-hidden-before")).toBe("2");
    fireEvent.contextMenu(gutter(1), { clientX: 5, clientY: 5 });
    expect(allMenuLabels()).toContain("Show all rows (2 hidden)");
    clickMenuItem("Show all rows (2 hidden)");
    expect(rowNumbers()).toEqual(["1", "2", "3", "4", "5", "6"]);
    expect(Object.keys(ds().data.metadata)).not.toContain("__quantized_hidden_rows");
  });

  it("a hidden row stays hidden through a sort: the sidecar moves with its row", () => {
    render(<WorksheetPane datasetId="w" />);
    fireEvent.contextMenu(gutter(2), { clientX: 5, clientY: 5 }); // the row holding 30
    clickMenuItem("Hide row");
    act(() => sortWorksheetRowsBy("w", [{ col: 0, dir: -1 }]));
    const hidden = [...hiddenRowSet(ds().data.metadata)];
    expect(hidden).toHaveLength(1);
    expect(ds().data.values[hidden[0]][0]).toBe(30);
  });

  it("is saved with the sheet and read back", () => {
    render(<WorksheetPane datasetId="w" />);
    fireEvent.contextMenu(gutter(4), { clientX: 5, clientY: 5 });
    clickMenuItem("Hide row");
    const back = parseWorkspaceDataset(JSON.parse(serializeWorkspace({ datasets: st().datasets })).datasets[0], 0);
    expect([...hiddenRowSet(back.data.metadata)]).toEqual([4]);
  });
});

describe("Freeze rows", () => {
  it("freezes the rows down to the clicked one: a sticky band drawn once, Unfreeze undoes it", () => {
    render(<WorksheetPane datasetId="w" />);
    fireEvent.contextMenu(gutter(1), { clientX: 5, clientY: 5 });
    clickMenuItem("Freeze through row 2");
    expect(ds().frozenRows).toBe(2);
    expect(document.querySelectorAll(".qzk-frozen-row")).toHaveLength(2);
    expect(rowNumbers()).toEqual(["1", "2", "3", "4", "5", "6"]); // every row once, in order
    fireEvent.contextMenu(gutter(4), { clientX: 5, clientY: 5 });
    expect(allMenuLabels()).toContain("Unfreeze rows (first 2)");
    clickMenuItem("Unfreeze rows (first 2)");
    expect(ds().frozenRows).toBeUndefined();
    expect(document.querySelectorAll(".qzk-frozen-row")).toHaveLength(0);
    expect(st().history).toHaveLength(2);
  });

  it("counts display rows, so a hidden row above is skipped; is saved and read back", () => {
    render(<WorksheetPane datasetId="w" />);
    fireEvent.contextMenu(gutter(0), { clientX: 5, clientY: 5 });
    clickMenuItem("Hide row");
    fireEvent.contextMenu(gutter(1), { clientX: 5, clientY: 5 }); // the second row shown, source row 3
    clickMenuItem("Freeze through row 3");
    expect(ds().frozenRows).toBe(2);
    const back = parseWorkspaceDataset(JSON.parse(serializeWorkspace({ datasets: st().datasets })).datasets[0], 0);
    expect(back.frozenRows).toBe(2);
    expect(JSON.parse(serializeWorkspace({ datasets: [sheet()] })).datasets[0]).not.toHaveProperty("frozenRows");
  });

  it("refuses to freeze more rows than the band allows", () => {
    const many: Dataset = { ...sheet(), data: { ...sheet().data, time: Array.from({ length: 40 }, (_, i) => i), values: Array.from({ length: 40 }, (_, i) => [i]) } };
    useApp.setState({ datasets: [many] });
    render(<WorksheetPane datasetId="w" />);
    fireEvent.contextMenu(gutter(30), { clientX: 5, clientY: 5 });
    expect(screen.getByRole("menuitem", { name: "Freeze through row 31" })).toHaveAttribute("aria-disabled", "true");
  });
});
