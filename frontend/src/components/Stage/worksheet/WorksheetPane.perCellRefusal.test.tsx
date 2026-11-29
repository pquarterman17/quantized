// Pass 19 W5. A per-cell argument error (`round(A, B - 3.5)`: the digits come from a column and are invalid on some rows)
// is ONE rule for both entry points, with a constant-argument error refused everywhere (WorksheetPane.argumentRefusal):
//   - the formula bar adds the column, blank where the row failed, with its badge;
//   - Set Column Values into "New column (keeps the formula)" adds the very same column;
//   - Set Column Values into an existing column (data, or computed) would blank real values: it refuses and names the
//     failing rows (the first few, then a count), and the reason does not read as a constant error.
// Every case goes through the real input and button.

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";

import { loadFormulaExtension } from "../../../lib/formulaExt";
import { constantArgumentRefusal, evaluateFormula } from "../../../lib/setColumnValues";
import type { Dataset } from "../../../lib/types";
import { applySetColumnValues } from "../../../store/setColumnValuesRun";
import { useApp } from "../../../store/useApp";
import SetColumnValuesDialog from "./SetColumnValuesDialog";
import WorksheetPane from "./WorksheetPane";

const A = [2, 3, 4, 5];
const B = [3, 4, 5, 4];
const book = (a: number[] = A, b: number[] = B): Dataset => ({
  id: "b",
  name: "Book1",
  data: { time: a.map((_, i) => i), values: a.map((v, i) => [v, b[i]]), labels: ["A", "B"], units: ["", ""], metadata: {} },
});
const st = () => useApp.getState();
const ds = () => st().datasets.find((d) => d.id === "b")!;
const seed = (d: Dataset) => useApp.setState({ datasets: [d], activeId: "b", namedRanges: [], history: [], future: [], macroRecording: true, macroSteps: [], status: "" });
const ALL = { from: 1, to: 4 };
const blanks = (v: number[]) => v.map((x) => (Number.isNaN(x) ? null : x));

// digits (B - 4) * 0.5 = -0.5, 0, 0.5, 0: rows 2 and 4 are valid, rows 1 and 3 are not
const PARTLY = "round(A / 3, (B - 4) * 0.5)";
const WHY = "round(): digits must be a whole number";

beforeEach(async () => {
  await loadFormulaExtension();
  seed(book());
});

describe("the evaluation", () => {
  it("is per-cell, with the failing source rows, and is not a constant-argument error", () => {
    const ev = evaluateFormula(ds(), st().datasets, PARTLY);
    expect(ev.error).toBeUndefined();
    expect(ev.blank).toEqual({ message: WHY, count: 2, rows: [1, 3] });
    expect(blanks(ev.values ?? [])).toEqual([null, 1, null, 2]); // round(1, 0), round(5 / 3, 0)
    expect(constantArgumentRefusal(ds(), st().datasets, PARTLY)).toBeNull();
  });

  it("a constant digits error is still an argument error, with no per-cell rows", () => {
    const ev = evaluateFormula(ds(), st().datasets, "round(A, 0.5)");
    expect(ev).toMatchObject({ error: WHY, argument: true });
    expect(ev.blank).toBeUndefined();
    expect(constantArgumentRefusal(ds(), st().datasets, "round(A, 0.5)")).toBe(WHY);
  });
});

describe("the formula bar", () => {
  it.each([PARTLY, "round(A, B - 3.5)"])("%s adds the column with per-cell blanks and its badge", async (expr) => {
    const user = userEvent.setup();
    render(<WorksheetPane datasetId="b" />);
    await user.type(screen.getByRole("textbox", { name: "Formula" }), expr);
    await user.click(screen.getByRole("button", { name: "Add column" }));
    await waitFor(() => expect(ds().formulas?.length).toBe(1));
    expect(Object.values(ds().formulaErrors ?? {})[0]).toBe(WHY);
  });
});

describe("Set Column Values into a new column", () => {
  it("adds the same column the bar adds: blanks kept, the same badge, one recorded step", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<WorksheetPane datasetId="b" />);
    await user.type(screen.getByRole("textbox", { name: "Formula" }), PARTLY);
    await user.click(screen.getByRole("button", { name: "Add column" }));
    await waitFor(() => expect(ds().formulas?.length).toBe(1));
    const bar = { column: blanks(ds().data.values.map((r) => r[2])), errors: Object.values(ds().formulaErrors ?? {}) };
    unmount();
    seed(book());

    render(<SetColumnValuesDialog ds={ds()} target={{ kind: "new" }} xName="X" onClose={() => undefined} />);
    fireEvent.change(screen.getByLabelText(/=$/), { target: { value: PARTLY } });
    // no alert: a note says which rows will be blank
    await waitFor(() => expect(screen.getByText(/rows 1, 3: those cells will be blank/)).toBeInTheDocument());
    expect(screen.queryByRole("alert")).toBeNull();
    const add = screen.getByRole("button", { name: "Add column" });
    await waitFor(() => expect(add).toBeEnabled());
    await user.click(add);
    await waitFor(() => expect(ds().formulas?.length).toBe(1));
    const scv = { column: blanks(ds().data.values.map((r) => r[2])), errors: Object.values(ds().formulaErrors ?? {}) };
    expect(scv.column).toEqual([null, 1, null, 2]);
    expect(scv.column).toEqual(bar.column);
    expect(scv.errors).toEqual(bar.errors);
    expect(st().macroSteps).toHaveLength(1);
  });

  it("a constant digits error is still refused here", async () => {
    render(<SetColumnValuesDialog ds={ds()} target={{ kind: "new" }} xName="X" onClose={() => undefined} />);
    fireEvent.change(screen.getByLabelText(/=$/), { target: { value: "round(A, 0.5)" } });
    expect(await screen.findByRole("alert")).toHaveTextContent(WHY);
    expect(screen.getByRole("button", { name: "Add column" })).toBeDisabled();
  });
});

describe("Set Column Values into an existing column refuses, and names the rows", () => {
  it("a data column: the dialog shows the rows and disables Apply, nothing is written", async () => {
    render(<SetColumnValuesDialog ds={ds()} target={{ kind: "column", col: 0 }} xName="X" onClose={() => undefined} />);
    fireEvent.change(screen.getByLabelText(/=$/), { target: { value: PARTLY } });
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(`${WHY} (rows 1, 3)`);
    expect(alert).toHaveTextContent("new column");
    expect(screen.getByRole("button", { name: "Apply" })).toBeDisabled();
    expect(ds().data.values.map((r) => r[0])).toEqual(A);
    expect(st().macroSteps).toHaveLength(0);
  });

  it("the store refuses with the same reason when called directly (a data column)", async () => {
    const r = await applySetColumnValues("b", { target: { kind: "column", col: 0 }, name: "", expr: PARTLY, range: ALL });
    expect(r).toMatchObject({ ok: false, error: expect.stringContaining(`${WHY} (rows 1, 3)`) });
    expect(ds().data.values.map((v) => v[0])).toEqual(A);
    expect(st().history).toHaveLength(0);
  });

  it("an existing computed column keeps its formula", async () => {
    const added = await applySetColumnValues("b", { target: { kind: "new" }, name: "C", expr: "A * 2", range: ALL });
    expect(added.ok).toBe(true);
    const r = await applySetColumnValues("b", { target: { kind: "column", col: 2 }, name: "C", expr: PARTLY, range: ALL });
    expect(r).toMatchObject({ ok: false, error: expect.stringContaining("(rows 1, 3)") });
    expect(ds().formulas?.[0].expr).toBe("A * 2");
  });

  it("more than five failing rows: the first five, then a count", async () => {
    const n = 8;
    seed(book(Array.from({ length: n }, (_, i) => i + 1), Array.from({ length: n }, () => 1)));
    const r = await applySetColumnValues("b", { target: { kind: "column", col: 0 }, name: "", expr: "round(A, B - 3.5)", range: { from: 1, to: n } });
    expect(r).toMatchObject({ ok: false, error: expect.stringContaining(`${WHY} (rows 1, 2, 3, 4, 5 and 3 more)`) });
  });

  it("a blank-free formula still writes into a data column", async () => {
    const r = await applySetColumnValues("b", { target: { kind: "column", col: 0 }, name: "", expr: "round(A / 3, 1)", range: ALL });
    expect(r.ok).toBe(true);
    expect(ds().data.values.map((v) => v[0])).toEqual([0.7, 1, 1.3, 1.7]);
  });
});
