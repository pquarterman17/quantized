// Paste, fill down and clear into Text and Text and numbers columns (W13): the clipboard side (pasteEdits, fillDownEdits)
// and the store write (setCellBlock) that ends with the text in the sidecar and one undo step.

import { beforeEach, describe, expect, it } from "vitest";

import { cellTextAt, textCellCount } from "./cellText";
import { clearEdits, fillDownEdits, pasteEdits } from "./clipboardGrid";
import { setColumnsType } from "../store/columnTypeSet";
import { useApp } from "../store/useApp";

const bounds = (typeAt: (c: number) => "text" | "mixed" | undefined) => ({ rows: 4, writableCols: 3, typeAt });

describe("pasting into typed columns", () => {
  it("a Text column keeps every cell as typed, a Text and numbers column reads each cell", () => {
    const grid = [["7", "007", "n/a"], ["", "1,500", "x y"]];
    const r = pasteEdits(grid, [0, 1], 0, bounds((c) => (c === 0 ? "text" : c === 1 ? "mixed" : undefined)));
    expect(r.edits.filter((e) => e.col === 0)).toEqual([{ row: 0, col: 0, value: NaN, text: "7" }, { row: 1, col: 0, value: NaN, text: "" }]);
    expect(r.edits.filter((e) => e.col === 1)).toEqual([{ row: 0, col: 1, value: NaN, text: "007" }, { row: 1, col: 1, value: 1500 }]);
    expect(r.skippedCells).toBe(2); // the words in a plain Number column are skipped, as before
  });

  it("fill down copies the text of the top cell", () => {
    const edits = fillDownEdits([0, 1, 2], [0], bounds(() => "text"), () => undefined, (r) => (r === 0 ? "abc" : undefined));
    expect(edits).toEqual([{ row: 1, col: 0, value: NaN, text: "abc" }, { row: 2, col: 0, value: NaN, text: "abc" }]);
  });

  it("clearing a block removes the text too", () => {
    expect(clearEdits([0], [0], bounds(() => "text"))).toEqual([{ row: 0, col: 0, value: NaN }]);
  });
});

describe("the store write", () => {
  beforeEach(() => {
    useApp.setState({
      datasets: [{ id: "w", name: "t", data: { time: [1, 2, 3], values: [[1], [2], [3]], labels: ["a"], units: [""], metadata: {} } }],
      activeId: "w", history: [], future: [], status: "",
    });
    setColumnsType("w", [0], "mixed", () => ({ show: String, mark: ".", textCodes: [] }));
    useApp.setState({ history: [] });
  });

  it("paste writes text and numbers, fill copies text, Delete clears it; each is one undo step", () => {
    const d = () => useApp.getState().datasets[0].data;
    useApp.getState().setCellBlock("w", [{ row: 0, col: 0, value: NaN, text: "low" }, { row: 1, col: 0, value: 5 }], "paste");
    expect(cellTextAt(d(), 0, 0)).toBe("low");
    expect(d().values[1][0]).toBe(5);
    expect(useApp.getState().history).toHaveLength(1);
    useApp.getState().setCellBlock("w", fillDownEdits([0, 1, 2], [0], bounds(() => "mixed"), (r, c) => d().values[r]?.[c], (r, c) => cellTextAt(d(), r, c)), "fill down");
    expect([0, 1, 2].map((r) => cellTextAt(d(), r, 0))).toEqual(["low", "low", "low"]);
    useApp.getState().setCellBlock("w", clearEdits([0, 1, 2], [0], bounds(() => "mixed")), "clear");
    expect(textCellCount(d(), 0)).toBe(0);
    useApp.getState().undo();
    expect(textCellCount(d(), 0)).toBe(3);
    useApp.getState().undo();
    expect(textCellCount(d(), 0)).toBe(1);
  });
});
