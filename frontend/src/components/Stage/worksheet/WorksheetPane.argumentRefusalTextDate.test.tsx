// The constant-argument refusal for the text and date functions (plan item 51): `left`, `right`, `mid` and `make_date` /
// `weeknum` give a blank for EVERY row when a constant argument is out of range, so the formula bar and Set Column Values
// refuse them through the one predicate (constantArgumentRefusal). The same argument read from a column (one bad cell) is
// a value-level blank and still adds the column. Group aggregates (col_mean, col_rank…) take only bare column names, so
// every bad argument there is already a syntax error and refused as one.

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";

import { loadFormulaExtension } from "../../../lib/formulaExt";
import { constantArgumentRefusal } from "../../../lib/setColumnValues";
import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import SetColumnValuesDialog from "./SetColumnValuesDialog";
import WorksheetPane from "./WorksheetPane";

const A = [3, 1, 4, 1, 5, 9];
const T = ["alpha", "beta", "gamma", "delta", "eps", "zeta"];
const book = (): Dataset => ({
  id: "b",
  name: "Book1",
  data: { time: A.map((_, i) => i), values: A.map((v) => [v, v % 3]), labels: ["A", "B"], units: ["", ""], metadata: { text_columns: { T } } },
});
const st = () => useApp.getState();
const ds = () => st().datasets.find((d) => d.id === "b")!;

const REFUSED: [string, string][] = [
  ['len(left(col("T"), -1))', "left(): n must be a whole number, 0 or more"],
  ['len(right(col("T"), 1.5))', "right(): n must be a whole number, 0 or more"],
  ['len(mid(col("T"), 0, 2))', "mid(): start must be a whole number, 1 or more"],
  ['len(substr(col("T"), 1, -2))', "substr(): length must be a whole number, 0 or more"],
  ["make_date(2024, 13, 1)", "make_date(): month must be a whole number from 1 to 12"],
  ["make_date(0, 1, 1)", "make_date(): year must be a whole number from 1 to 9999"],
  ["make_date(2024, 2, 30)", "make_date(): that month has no such day"],
  ["make_date(2023, 2, 29)", "make_date(): that year is not a leap year, so February has no 29th"],
  ["make_date(1900, 2, 29)", "make_date(): that year is not a leap year, so February has no 29th"],
  ["make_date(2100, 2, 29)", "make_date(): that year is not a leap year, so February has no 29th"],
  ["make_date(2024, 1, 1, 24)", "make_date(): hour must be a whole number from 0 to 23"],
  ["make_date(2024, 1, 1, 0, 60)", "make_date(): minute must be a whole number from 0 to 59"],
  ["make_date(2024, 1, 1, 0, 0, 60)", "make_date(): second must be 0 or more and below 60"],
  ["weeknum(A, 3)", "weeknum(): the week start must be 1 (Sunday) or 2 (Monday)"],
  ["weeknum(A, 1, 5)", "weeknum(): the week-numbering system must be 0, 1 or 2"],
];

beforeEach(async () => {
  await loadFormulaExtension();
  useApp.setState({ datasets: [book()], activeId: "b", namedRanges: [], history: [], future: [], macroRecording: true, macroSteps: [], status: "" });
});

describe("constantArgumentRefusal for the text and date functions", () => {
  it.each(REFUSED)("%s is refused with its reason", (expr, why) => {
    expect(constantArgumentRefusal(ds(), st().datasets, expr)).toBe(why);
  });

  it.each([
    'len(left(col("T"), B))', // from a column: one bad cell is a blank cell
    'len(mid(col("T"), A - 3, 2))',
    "make_date(2024, A, 1)",
    "weeknum(A, B)",
    'len(left(col("T"), 2))',
    'len(mid(col("T"), 2, 3))',
    "make_date(2024, 2, 29)",
    "make_date(2000, 2, 29)", // divisible by 400: a leap year
    "make_date(2023, 2, 28)",
    "make_date(A, 2, 29)", // the year is a column: some rows are leap years, so one bad cell stays a blank
    "make_date(2024, 12, 31, 23, 59, 59.5)",
    "weeknum(A, 2, 2)",
    "len(monthname(A, 2))", // an unknown style is Origin's documented empty text: a value, not an error
    "col_mean(A, B)",
    "col_rank(A)",
  ])("%s is not refused", (expr) => {
    expect(constantArgumentRefusal(ds(), st().datasets, expr)).toBeNull();
  });
});

describe("the formula bar", () => {
  it.each(REFUSED)("%s: Add column is disabled with the reason; no column, no recorded step", async (expr, why) => {
    const user = userEvent.setup();
    render(<WorksheetPane datasetId="b" />);
    fireEvent.change(screen.getByRole("textbox", { name: "Formula" }), { target: { value: expr } });
    const add = screen.getByRole("button", { name: "Add column" });
    await waitFor(() => expect(add).toBeDisabled()); // pass 20 U2: the same predicate Set Column Values disables on
    expect(add).toHaveAttribute("title", why);
    await user.click(add);
    expect(ds().formulas ?? []).toHaveLength(0);
    expect(st().macroSteps).toHaveLength(0);
  });

  it("a column argument keeps its per-cell blanks and adds the column", async () => {
    const user = userEvent.setup();
    render(<WorksheetPane datasetId="b" />);
    fireEvent.change(screen.getByRole("textbox", { name: "Formula" }), { target: { value: 'len(left(col("T"), B))' } });
    await user.click(screen.getByRole("button", { name: "Add column" }));
    await waitFor(() => expect(ds().formulas?.length).toBe(1));
    // B = A % 3 = 0,1,1,1,2,0: every n is valid, so left(T, B) has the length of B
    expect(ds().data.values.map((r) => r[2])).toEqual([0, 1, 1, 1, 2, 0]);
  });
});

describe("Set Column Values refuses the same texts", () => {
  it.each(REFUSED)("%s", async (expr, why) => {
    render(<SetColumnValuesDialog ds={ds()} target={{ kind: "new" }} xName="X" onClose={() => undefined} />);
    fireEvent.change(screen.getByLabelText(/=$/), { target: { value: expr } });
    expect(await screen.findByRole("alert")).toHaveTextContent(why);
    expect(screen.getByRole("button", { name: "Add column" })).toBeDisabled();
    expect(st().macroSteps).toHaveLength(0);
  });
});
