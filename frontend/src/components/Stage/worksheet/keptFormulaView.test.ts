// Typing into a column that keeps a formula asks once whether the formula goes (and the header shows it).

import { beforeEach, describe, expect, it, vi } from "vitest";

import { loadFormulaExtension } from "../../../lib/formulaExt";
import { setColumnFormula } from "../../../store/columnFormulaRun";
import { useApp } from "../../../store/useApp";
import { askConfirm } from "../../overlays/ConfirmDialog";
import { askThenEdit, headNote, keptFormulaItems, withKeptFormulas } from "./keptFormulaView";

vi.mock("../../overlays/ConfirmDialog", () => ({ askConfirm: vi.fn() }));

const book = () => ({ id: "d1", name: "s", data: { time: [0, 1], values: [[1, 0], [2, 0]], labels: ["A", "B"], units: ["", ""], metadata: {} } });
const ds = () => useApp.getState().datasets[0];

beforeEach(async () => {
  await loadFormulaExtension();
  useApp.setState({ datasets: [book()], activeId: "d1", history: [], future: [] });
  await setColumnFormula("d1", 1, "A * 2", "auto");
  vi.mocked(askConfirm).mockReset();
});

describe("askThenEdit", () => {
  it("yes: the formula goes, the cell is written, one undo step brings both back", async () => {
    vi.mocked(askConfirm).mockResolvedValue(true);
    const before = useApp.getState().history.length;
    askThenEdit(ds(), [1], () => useApp.getState().setCellValue("d1", 0, 1, 99));
    await vi.waitFor(() => expect(ds().data.values[0][1]).toBe(99));
    expect(ds().colFormulas).toBeUndefined();
    expect(askConfirm).toHaveBeenCalledTimes(1);
    expect(useApp.getState().history.length).toBe(before + 1);
    useApp.getState().undo();
    expect(ds().colFormulas).toEqual({ 1: { expr: "A * 2", mode: "auto" } });
    expect(ds().data.values[0][1]).toBe(2);
  });

  it("no: nothing changes", async () => {
    vi.mocked(askConfirm).mockResolvedValue(false);
    const go = vi.fn();
    askThenEdit(ds(), [1], go);
    await new Promise((r) => setTimeout(r, 20)); // the question has been answered and nothing followed
    expect(go).not.toHaveBeenCalled();
    expect(ds().colFormulas).toBeDefined();
  });

  it("a column without a formula, or set to never, is written without asking", () => {
    const go = vi.fn();
    askThenEdit(ds(), [0], go);
    expect(go).toHaveBeenCalledTimes(1);
    useApp.setState({ datasets: [{ ...ds(), colFormulas: { 1: { expr: "A", mode: "never" } } }] });
    askThenEdit(ds(), [1], go);
    expect(go).toHaveBeenCalledTimes(2);
    expect(askConfirm).not.toHaveBeenCalled();
  });
});

describe("the header and the menu", () => {
  it("the header's first line is the formula and how it recalculates, then the comment", () => {
    const props = withKeptFormulas({ 1: { comment: "note" } }, ds().colFormulas);
    expect(headNote(props?.[1])).toBe("ƒ = A * 2 · automatic\nnote");
    expect(headNote({ comment: "c" })).toBe("c");
  });

  it("the menu names the three choices and marks the current one", () => {
    const labels = keptFormulaItems(ds(), 1).map((i) => ("label" in i ? i.label : ""));
    expect(labels.filter((l) => l.startsWith("● "))).toEqual(["● Recalculate: automatic"]);
    expect(labels).toContain("Recalculate now");
    expect(keptFormulaItems(ds(), 0)).toEqual([]);
  });
});
