// Plan item 58 (S75, W40): "Map from this range…" on the worksheet's cell menu, through the real grid, menu, dialog answers and store;
// a filtered row inside the selection is NOT in the block, and the dialog says so.
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { readGrid } from "../../../lib/matrixBuild";
import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { askParams } from "../../../store/paramDialog";
import WorksheetPane from "./WorksheetPane";

vi.mock("../../../store/paramDialog", () => ({ askParams: vi.fn() }));

const ds: Dataset = {
  id: "d1",
  name: "scan",
  data: {
    time: [0.5, 1.5, 2.5, 3.5],
    values: [0, 1, 2, 3].map((r) => [0, 1, 2].map((c) => 100 * (r + 1) + c)),
    labels: ["10", "20", "30"], units: ["", "", ""], metadata: { x_column_name: "Y" },
  },
};
beforeEach(() => {
  vi.mocked(askParams).mockReset();
  useApp.setState({ datasets: [ds], activeId: "d1", selectedIds: [], history: [], future: [] });
});
const cell = (pos: number, col: number): HTMLElement => document.querySelector<HTMLElement>(`[role=gridcell][id$="-r${pos}-c${col + 1}"]`)!;
const matrices = () => useApp.getState().datasets.filter((d) => d.data.metadata["map_grid"] === "native");

describe("Map from this range on the worksheet's cell menu", () => {
  it("makes the matrix of the selected block from the dialog's answers", async () => {
    vi.mocked(askParams).mockResolvedValueOnce({ across: "name", down: "column", downCol: "-1", transposed: false, acrossFrom: 0, acrossTo: 1, downFrom: 0, downTo: 1 });
    render(<WorksheetPane datasetId="d1" />);
    fireEvent.mouseDown(cell(0, 0), { button: 0 });
    fireEvent.mouseDown(cell(3, 2), { button: 0, shiftKey: true });
    fireEvent.contextMenu(cell(1, 1), { clientX: 40, clientY: 40 });
    fireEvent.click(screen.getByRole("menuitem", { name: /Map from this range/ }));
    await waitFor(() => expect(matrices()).toHaveLength(1));
    const g = readGrid(matrices()[0]!.data)!;
    expect(g.x).toEqual([10, 20, 30]);
    expect(g.y).toEqual([0.5, 1.5, 2.5, 3.5]);
    expect(g.z[3]).toEqual([400, 401, 402]);
    expect(useApp.getState().activeId).toBe(matrices()[0]!.id);
  });

  it("a non-numeric header is refused in the dialog with the reason, and the answers stay", async () => {
    useApp.setState({ datasets: [{ ...ds, data: { ...ds.data, labels: ["10", "twenty", "30"] } }] });
    let askedAgain!: () => void;
    const again = new Promise<void>((resolve) => { askedAgain = resolve; });
    vi.mocked(askParams)
      .mockResolvedValueOnce({ across: "name", down: "index", downCol: "-1", transposed: false, acrossFrom: 0, acrossTo: 1, downFrom: 0, downTo: 1 })
      .mockImplementationOnce(() => { askedAgain(); return Promise.resolve(null); });
    render(<WorksheetPane datasetId="d1" />);
    fireEvent.mouseDown(cell(0, 0), { button: 0 });
    fireEvent.mouseDown(cell(3, 2), { button: 0, shiftKey: true });
    fireEvent.contextMenu(cell(1, 1), { clientX: 40, clientY: 40 });
    fireEvent.click(screen.getByRole("menuitem", { name: /Map from this range/ }));
    await again;
    const second = vi.mocked(askParams).mock.calls[1]!;
    expect(second[2]).toMatchObject({ message: expect.stringContaining("twenty") });
    expect(second[1].find((f) => f.key === "across")!.default).toBe("name");
    expect(matrices()).toHaveLength(0);
  });

  it("a filtered row inside the selection is left out of the block, the dialog says so, and no later row shifts into its place", async () => {
    vi.mocked(askParams).mockResolvedValueOnce({ across: "name", down: "column", downCol: "-1", transposed: false, acrossFrom: 0, acrossTo: 1, downFrom: 0, downTo: 1 });
    render(<WorksheetPane datasetId="d1" />);
    // the filter bar hides source row 1 (value 200): the grid shows source rows 0, 2, 3 at positions 0, 1, 2
    fireEvent.change(screen.getByLabelText("filter column"), { target: { value: "0" } });
    fireEvent.change(screen.getByLabelText("filter operator"), { target: { value: "!=" } });
    fireEvent.change(screen.getByLabelText("filter value"), { target: { value: "200" } });
    fireEvent.mouseDown(cell(0, 0), { button: 0 });
    fireEvent.mouseDown(cell(2, 2), { button: 0, shiftKey: true });
    fireEvent.contextMenu(cell(1, 1), { clientX: 40, clientY: 40 });
    fireEvent.click(screen.getByRole("menuitem", { name: /Map from this range/ }));
    await waitFor(() => expect(matrices()).toHaveLength(1));
    const options = vi.mocked(askParams).mock.calls[0]![2];
    expect(options.message).toContain("1 worksheet row");
    expect(options.message).toContain("hidden, filtered");
    const g = readGrid(matrices()[0]!.data)!;
    expect(g.y).toEqual([0.5, 2.5, 3.5]); // source rows 0, 2, 3: each row keeps its OWN Y
    expect(g.z).toEqual([[100, 101, 102], [300, 301, 302], [400, 401, 402]]);
  });

  it("offers the matrices already there to join as a sheet of their book, and joins the one chosen", async () => {
    const other: Dataset = { id: "m0", name: "earlier (matrix)", data: { time: [0, 1, 0, 1], values: [[0, 0, 1], [1, 0, 2], [0, 1, 3], [1, 1, 4]], labels: ["X", "Y", "Z"], units: ["", "", ""], metadata: { is2D: true, map_shape: [2, 2], map_grid: "native" } } };
    useApp.setState({ datasets: [ds, other] });
    vi.mocked(askParams).mockResolvedValueOnce({ across: "name", down: "column", downCol: "-1", transposed: false, acrossFrom: 0, acrossTo: 1, downFrom: 0, downTo: 1, into: "m0" });
    render(<WorksheetPane datasetId="d1" />);
    fireEvent.mouseDown(cell(0, 0), { button: 0 });
    fireEvent.mouseDown(cell(3, 2), { button: 0, shiftKey: true });
    fireEvent.contextMenu(cell(1, 1), { clientX: 40, clientY: 40 });
    fireEvent.click(screen.getByRole("menuitem", { name: /Map from this range/ }));
    await waitFor(() => expect(useApp.getState().datasets).toHaveLength(3));
    const field = vi.mocked(askParams).mock.calls[0]![1].find((f) => f.key === "into")!;
    expect(field.options).toEqual(["own", "m0"]);
    expect(field.optionLabels!["m0"]).toContain("earlier (matrix)");
    const sets = useApp.getState().datasets;
    const m0 = sets.find((d) => d.id === "m0")!;
    const added = sets.find((d) => d.id !== "d1" && d.id !== "m0")!;
    expect(added.workbookId).toBe(m0.workbookId);
    expect(m0.workbookId).toBeTruthy();
  });
});
