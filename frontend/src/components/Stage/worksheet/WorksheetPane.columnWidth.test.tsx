// Column widths are saved with the sheet (W10): a header-edge drag and the Column width... dialog write
// `Dataset.columnProps[col].width` as one undo step; the widths follow column insert / delete / move, round-trip a
// saved workspace, and a draft drag never touches the store until the pointer is released.

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import ParamDialog from "../../overlays/ParamDialog";
import type { Dataset } from "../../../lib/types";
import { parseWorkspaceDataset } from "../../../lib/workspaceDatasetParse";
import { serializeWorkspace } from "../../../lib/workspaceSerialize";
import { useApp } from "../../../store/useApp";
import { deleteColumns, insertColumn, moveColumn } from "../../../store/worksheetColumns";
import { clickMenuItem } from "../../../test/contextMenuNav";
import WorksheetPane from "./WorksheetPane";

const sheet = (): Dataset => ({
  id: "w",
  name: "Widths",
  data: {
    time: [1, 2],
    values: [[10, 20, 30], [11, 21, 31]],
    labels: ["A1", "B1", "C1"],
    units: ["", "", ""],
    metadata: {},
  },
});
const st = () => useApp.getState();
const widths = () => {
  const out: Record<number, number> = {};
  for (const [k, p] of Object.entries(st().datasets[0].columnProps ?? {})) if (p.width !== undefined) out[Number(k)] = p.width;
  return Object.keys(out).length ? out : undefined;
};
const header = (col: number) => document.querySelector<HTMLElement>(`[role="columnheader"][data-col="${col}"]`)!;

beforeEach(() => {
  useApp.setState({ datasets: [sheet()], activeId: "w", worksheetId: null, history: [], future: [], status: "" });
});

describe("dragging a header edge", () => {
  it("shows the width live, saves it on release as one undo step", () => {
    render(<WorksheetPane datasetId="w" />);
    const handle = screen.getByLabelText("resize column B1");
    fireEvent.pointerDown(handle, { clientX: 100 });
    fireEvent(window, new MouseEvent("pointermove", { clientX: 160 }));
    expect(header(1).style.width).toBe("180px"); // 120 default + 60 dragged
    expect(widths()).toBeUndefined(); // a draft: nothing saved while the pointer is down
    expect(st().history).toHaveLength(0);
    fireEvent(window, new MouseEvent("pointerup"));
    expect(widths()).toEqual({ 1: 180 });
    expect(st().history).toHaveLength(1);
    expect(header(1).style.width).toBe("180px");
    act(() => st().undo());
    expect(widths()).toBeUndefined();
    expect(header(1).style.width).toBe("120px");
  });

  it("a click on the handle that never moves saves nothing", () => {
    render(<WorksheetPane datasetId="w" />);
    fireEvent.pointerDown(screen.getByLabelText("resize column B1"), { clientX: 100 });
    fireEvent(window, new MouseEvent("pointerup"));
    expect(widths()).toBeUndefined();
    expect(st().history).toHaveLength(0);
  });
});

describe("Column width... dialog", () => {
  it("sets several selected columns at once, and back-to-default resets them all", async () => {
    render(<><WorksheetPane datasetId="w" /><ParamDialog /></>);
    fireEvent.click(header(0));
    fireEvent.click(header(2), { ctrlKey: true });
    fireEvent.contextMenu(header(2));
    clickMenuItem(/^Column width…/);
    await screen.findByRole("dialog");
    fireEvent.change(screen.getByLabelText("Width (pixels)"), { target: { value: "200" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(widths()).toEqual({ 0: 200, 2: 200 }));
    expect(header(0).style.width).toBe("200px");
    expect(st().history).toHaveLength(1);

    fireEvent.contextMenu(header(2));
    clickMenuItem(/^Column width…/);
    await screen.findByRole("dialog");
    fireEvent.click(screen.getByLabelText("Back to the default width"));
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(widths()).toBeUndefined()); // both selected columns went back; an emptied map is dropped
  });

  it("a width beyond the limits is clamped, never stored raw", async () => {
    render(<><WorksheetPane datasetId="w" /><ParamDialog /></>);
    fireEvent.contextMenu(header(1));
    clickMenuItem(/^Column width…/);
    await screen.findByRole("dialog");
    fireEvent.change(screen.getByLabelText("Width (pixels)"), { target: { value: "5000" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(widths()).toEqual({ 1: 640 }));
  });
});

describe("saved with the sheet", () => {
  it("follows column insert, delete and move", () => {
    const props = Object.fromEntries(Object.entries({ [-1]: 90, 0: 100, 1: 150, 2: 200 }).map(([k, width]) => [k, { width }]));
    useApp.setState({ datasets: [{ ...sheet(), columnProps: props }] });
    insertColumn("w", 1);
    expect(widths()).toEqual({ [-1]: 90, 0: 100, 2: 150, 3: 200 });
    deleteColumns("w", [2]);
    expect(widths()).toEqual({ [-1]: 90, 0: 100, 2: 200 });
    moveColumn("w", 0, 2);
    expect(widths()).toEqual({ [-1]: 90, 1: 200, 2: 100 });
    deleteColumns("w", [1, 2]);
    expect(widths()).toEqual({ [-1]: 90 });
  });

  it("round-trips a workspace, dropping out-of-range columns and clamping", () => {
    const d = { ...sheet(), columnProps: { 0: { width: 140 }, 2: { width: 99999 }, 9: { width: 150 }, 1: { comment: "kept", width: -5 } } } as Dataset;
    const json = JSON.parse(serializeWorkspace({ datasets: [d] }));
    expect(json.datasets[0].columnProps[0]).toEqual({ width: 140 });
    const back = parseWorkspaceDataset(json.datasets[0], 0);
    expect(back.columnProps?.[0]).toEqual({ width: 140 });
    expect(back.columnProps?.[1]).toEqual({ comment: "kept" }); // a nonsense width is dropped, the neighbour kept
    expect(back.columnProps?.[9]).toBeUndefined(); // outside the sheet
    expect(back.columnProps?.[2]?.width).toBe(99999); // stored as written; clamped to 640 where it is drawn
  });

  it("a sheet without widths writes no columnProps key at all", () => {
    expect(JSON.parse(serializeWorkspace({ datasets: [sheet()] })).datasets[0]).not.toHaveProperty("columnProps");
  });

  it("a saved width is drawn clamped to the limits", () => {
    const d = { ...sheet(), columnProps: { 1: { width: 99999, comment: "c" } } } as Dataset;
    useApp.setState({ datasets: [d] });
    render(<WorksheetPane datasetId="w" />);
    expect(header(1).style.width).toBe("640px");
  });
});
