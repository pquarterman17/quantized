// Short names (W1) through the real worksheet pane: the header editor's Short name field, the header that shows it, a formula typed
// with the name or the letter in the formula bar, a rename, and the column operations that must keep the name with its column.

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";

import { loadFormulaExtension } from "../../../lib/formulaExt";
import { parseWorkspaceDataset } from "../../../lib/workspaceDatasetParse";
import { serializeWorkspace } from "../../../lib/workspaceSerialize";
import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { deleteColumns, insertColumn, moveColumn } from "../../../store/worksheetColumns";
import WorksheetPane from "./WorksheetPane";

const sheet = (): Dataset => ({
  id: "b",
  name: "Book1",
  data: { time: [0, 1, 2], values: [[1, 10], [2, 20], [3, 30]], labels: ["Moment", "Field"], units: ["emu", "Oe"], metadata: {} },
});
const st = () => useApp.getState();
const ds = () => st().datasets[0];
const head = (c: number) => document.querySelector<HTMLElement>(`.qzk-grid-header [data-col="${c}"]`)!;
const roleOf = (c: number) => head(c).querySelector(".role")!.textContent;

async function setShort(col: number, name: string): Promise<void> {
  fireEvent.doubleClick(head(col));
  const input = await screen.findByLabelText(/^Short name,/);
  fireEvent.change(input, { target: { value: name } });
  fireEvent.keyDown(input, { key: "Enter" });
}

beforeEach(async () => {
  await loadFormulaExtension();
  useApp.setState({ datasets: [sheet()], activeId: "b", namedRanges: [], history: [], future: [], status: "" });
});

describe("short names", () => {
  it("shows the letter until a short name is set, then the short name, as one undo step", async () => {
    render(<WorksheetPane datasetId="b" />);
    expect(roleOf(0)).toContain("A");
    await setShort(0, "mom");
    expect(ds().columnProps?.[0]?.short).toBe("mom");
    expect(roleOf(0)).toContain("mom");
    expect(roleOf(0)).toContain("emu"); // the unit stays
    expect(head(0).title).toContain("mom (A)"); // both names are in the tooltip
    expect(st().history).toHaveLength(1);
    st().undo();
    expect(ds().columnProps?.[0]?.short).toBeUndefined();
  });

  it("refuses a name that breaks the rules, with the reason, and writes nothing", async () => {
    render(<WorksheetPane datasetId="b" />);
    fireEvent.doubleClick(head(0));
    const input = await screen.findByLabelText(/^Short name,/);
    for (const [name, why] of [["B", /column letter/], ["sin", /formula language/], ["field", /long name of column B/], ["9a", /starts with a letter/]] as const) {
      fireEvent.change(input, { target: { value: name } });
      expect((await screen.findByRole("alert")).textContent).toMatch(why);
    }
    fireEvent.keyDown(input, { key: "Enter" }); // Apply is refused while the alert shows
    expect(ds().columnProps?.[0]?.short).toBeUndefined();
    expect(st().history).toHaveLength(0);
  });

  it("a formula typed in the formula bar accepts the short name or the letter, and is stored with the letter", async () => {
    const user = userEvent.setup();
    render(<WorksheetPane datasetId="b" />);
    await setShort(0, "mom");
    for (const text of ["mom * 2", "A * 2"]) {
      await user.clear(screen.getByRole("textbox", { name: "Formula" }));
      await user.type(screen.getByRole("textbox", { name: "Formula" }), text);
      await user.click(screen.getByRole("button", { name: "Add column" }));
    }
    await waitFor(() => expect(ds().formulas?.length, st().status).toBe(2), { timeout: 4000 });
    expect(ds().formulas!.map((f) => f.expr)).toEqual(["A * 2", "A * 2"]); // by letter: v0.46.0 reads the same formula
    expect(ds().data.values.map((r) => [r[2], r[3]])).toEqual([[2, 2], [4, 4], [6, 6]]);
  });

  it("a rename leaves every stored formula valid and the new name works", async () => {
    const user = userEvent.setup();
    render(<WorksheetPane datasetId="b" />);
    await setShort(0, "mom");
    await user.type(screen.getByRole("textbox", { name: "Formula" }), "mom + 1");
    await user.click(screen.getByRole("button", { name: "Add column" }));
    await waitFor(() => expect(ds().formulas?.length).toBe(1));
    await setShort(0, "moment2");
    expect(ds().formulas![0].expr).toBe("A + 1");
    expect(ds().data.values.map((r) => r[2])).toEqual([2, 3, 4]);
    expect(roleOf(0)).toContain("moment2");
    await user.clear(screen.getByRole("textbox", { name: "Formula" }));
    await user.type(screen.getByRole("textbox", { name: "Formula" }), "moment2 * 10");
    await user.click(screen.getByRole("button", { name: "Add column" }));
    await waitFor(() => expect(ds().formulas?.length).toBe(2));
    expect(ds().formulas![1].expr).toBe("A * 10");
  });

  it("a formula that held the word before it named a column follows once it does", async () => {
    useApp.setState({ datasets: [{ ...sheet(), formulas: [{ name: "F", expr: "mom + 1", deps: [] }] }] });
    render(<WorksheetPane datasetId="b" />);
    await setShort(0, "mom");
    expect(ds().formulas![0].expr).toBe("A + 1");
  });

  it("stays with its column through insert, move and delete, and a duplicate sheet carries it", async () => {
    render(<WorksheetPane datasetId="b" />);
    await setShort(1, "bfield");
    insertColumn("b", 0);
    expect(ds().columnProps?.[2]?.short).toBe("bfield");
    moveColumn("b", 2, 0);
    expect(ds().columnProps?.[0]?.short).toBe("bfield");
    deleteColumns("b", [1]);
    expect(ds().columnProps?.[0]?.short).toBe("bfield");
    const copy = (await import("../../../store/cloneDatasetFields")).cloneDatasetFields(ds(), "c", "C");
    expect(copy.columnProps?.[0]?.short).toBe("bfield");
  });

  it("is saved with the sheet; a repeated or broken name in a file is dropped when read", () => {
    useApp.setState({ datasets: [{ ...sheet(), columnProps: { 0: { short: "mom" }, 1: { short: "MOM" } } }] });
    const saved = JSON.parse(serializeWorkspace({ datasets: st().datasets })).datasets[0];
    expect(saved.columnProps).toEqual({ 0: { short: "mom" }, 1: { short: "MOM" } });
    expect(parseWorkspaceDataset(saved, 0).columnProps).toEqual({ 0: { short: "mom" }, 1: { short: "MOM" } }); // both are well formed
    render(<WorksheetPane datasetId="b" />);
    expect(roleOf(0)).toContain("mom"); // the first holder keeps the name
    expect(roleOf(1)).toContain("B"); // the second falls back to its letter
  });
});
