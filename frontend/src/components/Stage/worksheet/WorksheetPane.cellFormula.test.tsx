// A cell formula typed in the grid, the REAL entry path: double-click a cell, type `=...`, Enter. The result is a number in
// the sheet, the cell wears the formula mark, the editor opens on the formula, an error shows as text with its reason.

import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { loadFormulaExtension } from "../../../lib/formulaExt";
import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import WorksheetPane from "./WorksheetPane";

vi.mock("../../overlays/ConfirmDialog", () => ({ askConfirm: vi.fn() }));

const book = (): Dataset => ({
  id: "b",
  name: "Book1",
  data: { time: [1, 2, 3], values: [[10, 0], [20, 0], [30, 0]], labels: ["A", "B"], units: ["", ""], metadata: {} },
});
const st = () => useApp.getState();
const ds = () => st().datasets.find((d) => d.id === "b")!;
const cell = (row: number, col: number): HTMLElement => {
  const r = screen.getAllByRole("row")[row + 1]; // the header row is first
  return Array.from(r.querySelectorAll<HTMLElement>('[role="gridcell"]'))[col + 1]; // the X cell is first
};

async function typeInto(row: number, col: number, text: string) {
  const user = userEvent.setup();
  await user.dblClick(cell(row, col));
  const box = await screen.findByRole("textbox", { name: new RegExp(`row ${row + 1}$`) });
  await user.clear(box);
  await user.type(box, `${text}{Enter}`);
}

beforeEach(async () => {
  await loadFormulaExtension();
  useApp.setState({ datasets: [book()], activeId: "b", history: [], future: [], status: "" });
});
afterEach(cleanup);

describe("a formula typed into a cell", () => {
  it("keeps the number, marks the cell, and the editor opens on the formula", async () => {
    render(<WorksheetPane datasetId="b" />);
    await typeInto(1, 1, "=A1+A3");
    await waitFor(() => expect(ds().data.values[1][1]).toBe(40));
    expect(cell(1, 1).textContent).toBe("40.0000");
    expect(cell(1, 1).classList.contains("qzk-has-formula")).toBe(true);
    expect(cell(1, 1).getAttribute("title")).toBe("=A1+A3");
    expect(cell(0, 1).classList.contains("qzk-has-formula")).toBe(false);
    const user = userEvent.setup();
    await user.dblClick(cell(1, 1));
    expect((await screen.findByRole("textbox", { name: /row 2$/ })) as HTMLInputElement).toHaveValue("=A1+A3");
  });

  it("follows an edit of a cell it reads", async () => {
    render(<WorksheetPane datasetId="b" />);
    await typeInto(0, 1, "=A2*2");
    await waitFor(() => expect(ds().data.values[0][1]).toBe(40));
    await typeInto(1, 0, "50");
    await waitFor(() => expect(ds().data.values[0][1]).toBe(100));
    expect(cell(0, 1).textContent).toBe("100.0000");
  });

  it("shows an error as text with the reason, and it counts as missing", async () => {
    render(<WorksheetPane datasetId="b" />);
    await typeInto(0, 1, "=A1/0");
    await waitFor(() => expect(ds().cellFormulaErrors?.["1:0"]).toMatch(/^#DIV\/0/));
    expect(cell(0, 1).textContent).toBe("#DIV/0");
    expect(cell(0, 1).getAttribute("title")).toMatch(/infinite/);
    expect(ds().data.values[0][1]).toBeNaN();
  });

  it("refuses a formula that does not parse or reads a missing sheet, with the reason, and writes nothing", async () => {
    render(<WorksheetPane datasetId="b" />);
    await typeInto(0, 1, "=Nowhere!A1");
    await waitFor(() => expect(st().status).toMatch(/no worksheet named "Nowhere"/));
    expect(ds().data.metadata["__quantized_cell_formulas"]).toBeUndefined();
    expect(ds().data.values[0][1]).toBe(0);
  });

  it("Show formulas draws the text in the cell", async () => {
    render(<WorksheetPane datasetId="b" />);
    await typeInto(0, 1, "=A1+1");
    await waitFor(() => expect(ds().data.values[0][1]).toBe(11));
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /Columns/ }));
    await user.click(await screen.findByRole("menuitemcheckbox", { name: /Show formulas/ }));
    await waitFor(() => expect(cell(0, 1).textContent).toBe("=A1+1"));
    expect(cell(1, 1).textContent).toBe("0.0000"); // a plain cell keeps its value
  });
});
