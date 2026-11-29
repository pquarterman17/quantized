// The constant-argument refusal (WorksheetPane.argumentRefusal.test.tsx) beyond the signal family: the distribution,
// special, engineering, rounding, moving-window, percentile and match functions. Each text is wrong whatever the data
// holds, so the formula bar and Set Column Values refuse it through the one predicate (constantArgumentRefusal);
// the same argument read from a column (one bad cell) is a value-level blank and still adds the column.

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";

import { loadFormulaExtension } from "../../../lib/formulaExt";
import { constantArgumentRefusal } from "../../../lib/setColumnValues";
import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import SetColumnValuesDialog from "./SetColumnValuesDialog";
import WorksheetPane from "./WorksheetPane";

const A = [3, 1, 4, 1, 5, 9, 2, 6];
const SIGMA = [1, -1, 2, 1, 1, 1, 1, 1]; // one bad cell
const book = (): Dataset => ({ id: "b", name: "Book1", data: { time: A.map((_, i) => i), values: A.map((v, i) => [v, SIGMA[i]]), labels: ["A", "B"], units: ["K", ""], metadata: {} } });
const st = () => useApp.getState();
const ds = () => st().datasets.find((d) => d.id === "b")!;

const TAIL = "tail must be 1 (upper tail) or 2 (lower tail, the default)";
const REFUSED: [string, string][] = [
  // distributions
  ["normpdf(A, 0, -1)", "normpdf(): sigma must be above 0"],
  ["tcdf(A, 0)", "tcdf(): df must be above 0"],
  ["fpdf(A, 3, 0)", "fpdf(): df2 must be above 0"],
  ["gampdf(A, 2, -3)", "gampdf(): scale b must be above 0"],
  ["wblcdf(A, 0, 2)", "wblcdf(): scale a must be above 0"],
  ["expcdf(A, -1)", "expcdf(): the rate lambda must be above 0"],
  ["poisspdf(A, -1)", "poisspdf(): lambda must be 0 or more"],
  ["binopdf(A, 2.5, 0.5)", "binopdf(): n must be a whole number, 0 or more"],
  ["binocdf(A, 5, 1.5)", "binocdf(): p must be from 0 to 1"],
  ["norminv(1.5)", "norminv(): the probability must be from 0 to 1"],
  ["gaminv(-0.1, 2, 1)", "gaminv(): the probability must be from 0 to 1"],
  ["gamcdf(A, 2, 3, 3)", `gamcdf(): ${TAIL}`],
  // special and engineering
  ["besselj(1.5, A)", "besselj(): the order must be a whole number"],
  ["combin(A, 2.5)", "combin(): k must be a whole number, 0 or more"],
  ["clamp(A, 5, 1)", "clamp(): lo must not be above hi"],
  ["wrap(A, 3, 3)", "wrap(): hi must be above lo"],
  ["mod(A, 0)", "mod(): the divisor must not be 0"],
  // rounding
  ["round(A, 1.5)", "round(): digits must be a whole number"],
  ["floor(A, 0.5)", "floor(): digits must be a whole number"],
  ["ceil(A, -1.5)", "ceil(): digits must be a whole number"],
  // statistics and lookup
  ["movavg(A, 1.5, 0)", "movavg(): back must be a whole number of rows, 0 or more"],
  ["movsum(A, 1, -1)", "movsum(): forward must be a whole number of rows, 0 or more"],
  ["emovavg(A, 0)", "emovavg(): n must be a whole number, 1 or more"],
  ["percentile(A, 150)", "percentile(): p must be from 0 to 100"],
  ["match(3, A, 2)", "match(): the type must be 1 (ascending), 0 (exact) or -1 (descending)"],
];

beforeEach(async () => {
  await loadFormulaExtension();
  useApp.setState({ datasets: [book()], activeId: "b", namedRanges: [], history: [], future: [], macroRecording: true, macroSteps: [], status: "" });
});

describe("constantArgumentRefusal across the function families", () => {
  it.each(REFUSED)("%s is refused with its reason", (expr, why) => {
    expect(constantArgumentRefusal(ds(), st().datasets, expr)).toBe(why);
  });

  it.each([
    "normpdf(A, 0, B)", // a sigma read from a column: one bad cell is a blank cell
    "round(A, B)", "movavg(A, B, 0)", "percentile(A, 50 + B)", "binocdf(A, 5, B / 4)", "clamp(A, B, 0)", "mod(A, B - 1)",
    "choose(5, A, B)", "normpdf(A, 0, 1)", "round(A, 1)", "movavg(A, 1, 0)", "percentile(A, 50)", "match(3, A, 1)", "normcdf(A, 1)", "combin(5, 2)",
  ])("%s is not refused", (expr) => {
    expect(constantArgumentRefusal(ds(), st().datasets, expr)).toBeNull();
  });
});

describe("the formula bar", () => {
  it.each(REFUSED)("%s: Add column is disabled with the reason; no column, no recorded step", async (expr, why) => {
    const user = userEvent.setup();
    render(<WorksheetPane datasetId="b" />);
    await user.type(screen.getByRole("textbox", { name: "Formula" }), expr);
    const add = screen.getByRole("button", { name: "Add column" });
    await waitFor(() => expect(add).toBeDisabled()); // pass 20 U2: the same predicate Set Column Values disables on
    expect(add).toHaveAttribute("title", why);
    await user.click(add);
    expect(ds().formulas ?? []).toHaveLength(0);
    expect(ds().data.labels).toEqual(["A", "B"]);
    expect(st().macroSteps).toHaveLength(0);
  });

  it("a sigma column with one bad cell still adds the column: that row is blank, the rest are numbers", async () => {
    const user = userEvent.setup();
    render(<WorksheetPane datasetId="b" />);
    await user.type(screen.getByRole("textbox", { name: "Formula" }), "normpdf(A, 0, B)");
    await user.click(screen.getByRole("button", { name: "Add column" }));
    await waitFor(() => expect(ds().formulas?.length).toBe(1));
    const col = ds().data.values.map((r) => r[2]);
    expect(col[1]).toBeNaN();
    expect(col[0]).toBeCloseTo(Math.exp(-4.5) / Math.sqrt(2 * Math.PI), 12); // N(0, 1) density at 3
    expect(st().macroSteps).toHaveLength(1);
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
