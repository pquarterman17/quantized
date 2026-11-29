// Pass 17 U4 and C2. A constant-argument error (an even percfilt / savgol window, a negative order, a cutoff past
// Nyquist) is ONE refusal for the formula bar and Set Column Values: nothing is added, nothing is recorded, and the
// reason shows inline. A value-level error (a blank cell) is not an argument error: the bar still adds the column with
// its per-cell badge. Clearing the box clears the alert (C2). Every case goes through the real input and button.

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";

import { loadFormulaExtension } from "../../../lib/formulaExt";
import { constantArgumentRefusal } from "../../../lib/setColumnValues";
import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import SetColumnValuesDialog from "./SetColumnValuesDialog";
import WorksheetPane from "./WorksheetPane";

const Y = [3, 1, 4, 1, 5, 9, 2, 6, 5, 3, 5, 8];
const book = (y: number[] = Y): Dataset => ({ id: "b", name: "Book1", data: { time: y.map((_, i) => i), values: y.map((v) => [v]), labels: ["A"], units: ["K"], metadata: {} } });
const st = () => useApp.getState();
const ds = () => st().datasets.find((d) => d.id === "b")!;
const seed = (d: Dataset) => useApp.setState({ datasets: [d], activeId: "b", namedRanges: [], history: [], future: [], macroRecording: true, macroSteps: [], status: "" });

// Each is wrong whatever the data holds.
const REFUSED: [string, string][] = [
  ["percfilt(A, 4, 50)", "percfilt(): window must be odd"],
  ["savgol(A, 4, 2)", "savgol(): window must be odd"],
  ["savgol(A, 5, 6)", "savgol(): order must be smaller than window"],
  ["savgol(A, 5, 2.5)", "savgol(): order must be a whole number, 0 or more"],
  ["percfilt(A, 5, 150)", "percfilt(): p must be from 0 to 100"],
  ["fftlow(A, 0.7)", "fftlow(): cutoff must be above 0 and at most 0.5 (cycles per row)"],
  ["percfilt(A, 99, 50)", "percfilt(): window (99) is larger than the column (12 rows)"],
];

beforeEach(async () => {
  await loadFormulaExtension();
  seed(book());
});

describe("constantArgumentRefusal: the one predicate", () => {
  it.each(REFUSED)("%s is refused with its reason", (expr, why) => {
    expect(constantArgumentRefusal(ds(), st().datasets, expr)).toBe(why);
  });

  it("a good formula, and a value-level error (a blank cell), are not refused", () => {
    expect(constantArgumentRefusal(ds(), st().datasets, "percfilt(A, 5, 50)")).toBeNull();
    seed(book([3, 1, Number.NaN, 1, 5, 9, 2]));
    expect(constantArgumentRefusal(ds(), st().datasets, "savgol(A, 3, 1)")).toBeNull();
  });
});

describe("the formula bar", () => {
  it.each(REFUSED)("%s: no column, no recorded step, the reason inline", async (expr, why) => {
    const user = userEvent.setup();
    render(<WorksheetPane datasetId="b" />);
    await user.type(screen.getByRole("textbox", { name: "Formula" }), expr);
    await user.click(screen.getByRole("button", { name: "Add column" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(why);
    expect(ds().formulas ?? []).toHaveLength(0);
    expect(ds().data.labels).toEqual(["A"]);
    expect(st().macroSteps).toHaveLength(0);
  });

  it("Enter in the box refuses the same way", async () => {
    const user = userEvent.setup();
    render(<WorksheetPane datasetId="b" />);
    await user.type(screen.getByRole("textbox", { name: "Formula" }), "percfilt(A, 4, 50){Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent("percfilt(): window must be odd");
    expect(st().macroSteps).toHaveLength(0);
  });

  it("clearing the box clears the alert (C2); a refusal does not wipe the typed text", async () => {
    const user = userEvent.setup();
    render(<WorksheetPane datasetId="b" />);
    const box = screen.getByRole("textbox", { name: "Formula" });
    await user.type(box, "percfilt(A, 4, 50)");
    await user.click(screen.getByRole("button", { name: "Add column" }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(box).toHaveValue("percfilt(A, 4, 50)");
    await user.clear(box);
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });

  it("a blank cell is a value-level error: the column is still added, with its per-cell badge", async () => {
    seed(book([3, 1, Number.NaN, 1, 5, 9, 2]));
    const user = userEvent.setup();
    render(<WorksheetPane datasetId="b" />);
    await user.type(screen.getByRole("textbox", { name: "Formula" }), "savgol(A, 3, 1)");
    await user.click(screen.getByRole("button", { name: "Add column" }));
    await waitFor(() => expect(ds().formulas?.length).toBe(1));
    expect(Object.values(ds().formulaErrors ?? {})[0]).toMatch(/blank cells/);
    expect(st().macroSteps).toHaveLength(1);
  });

  it("a good window still adds the column and records one step", async () => {
    const user = userEvent.setup();
    render(<WorksheetPane datasetId="b" />);
    await user.type(screen.getByRole("textbox", { name: "Formula" }), "percfilt(A, 5, 50)");
    await user.click(screen.getByRole("button", { name: "Add column" }));
    await waitFor(() => expect(ds().formulas?.length).toBe(1));
    expect(st().macroSteps).toHaveLength(1);
  });
});

describe("Set Column Values refuses the same text", () => {
  it.each(REFUSED)("%s", async (expr, why) => {
    const d = ds();
    render(<SetColumnValuesDialog ds={d} target={{ kind: "new" }} xName="X" onClose={() => undefined} />);
    fireEvent.change(screen.getByLabelText(/=$/), { target: { value: expr } });
    expect(await screen.findByRole("alert")).toHaveTextContent(why);
    expect(screen.getByRole("button", { name: "Add column" })).toBeDisabled();
    expect(st().macroSteps).toHaveLength(0);
  });
});
