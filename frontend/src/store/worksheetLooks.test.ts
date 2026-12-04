// Cell looks through the REAL store (W21, W29): fill, font colour, bold, italic and alignment follow their cells, rows and
// columns through every row and column operation, a column look is ONE record, edits are one undo step, the project file
// is gated at v9, and transpose, stack and join carry the looks into the new sheet.

import { beforeEach, describe, expect, it } from "vitest";

import { planExtract } from "../components/Stage/worksheet/extractRows";
import { CELL_LOOKS_KEY, MAX_LOOK_RECORDS, looksOf, lookCount, resolveLook, withLooks } from "../lib/cellLooks";
import { joinLooks, stackLooks, transposeLooks } from "../lib/looksReshape";
import dwk034 from "../lib/__fixtures__/workspace/v4-0.34.0.dwk.json";
import type { Dataset } from "../lib/types";
import { parseWorkspace, serializeWorkspace } from "../lib/workspace";
import { stackWorksheet, transposeWorksheet } from "../lib/worksheetTransforms";
import { deleteRowsAt, insertRowsAbove, moveWorksheetRows } from "./moveRows";
import { sortWorksheetRows } from "./sortRows";
import { useApp } from "./useApp";
import { deleteColumns, insertColumn, moveColumn } from "./worksheetColumns";
import { clearLooks, pasteLooks, setLooks } from "./worksheetLooks";

/** Row r holds x = 10 * (r + 1) and column A = [3, 1, 4, 2][r], so sorting by A reorders every row. */
const sheet = (extra: Partial<Dataset> = {}): Dataset => ({
  id: "s",
  name: "s.csv",
  data: { time: [10, 20, 30, 40], values: [[3, 30, 300], [1, 10, 100], [4, 40, 400], [2, 20, 200]], labels: ["A", "B", "C"], units: ["", "", ""], metadata: {} },
  ...extra,
});
const st = () => useApp.getState();
const ds = () => st().datasets[0];
const look = (row: number, col: number) => resolveLook(looksOf(ds().data.metadata), row, col);
const cell = (row: number, col: number, patch: Parameters<typeof setLooks>[2]) => setLooks("s", { kind: "cells", cols: [col], rows: [row] }, patch);

beforeEach(() => {
  useApp.setState({ datasets: [sheet()], activeId: "s", history: [], future: [], status: "" });
});

describe("a look follows its cell, row and column", () => {
  it("through sort: the cell holding value 4 (row 2) moves to the top when sorted descending, and its row look with it", () => {
    cell(2, 1, { fill: "red", bold: true });
    setLooks("s", { kind: "rows", rows: [2] }, { align: "center" });
    sortWorksheetRows("s", 0, -1);
    expect(look(0, 1)).toEqual({ fill: "red", bold: true, align: "center" });
    expect(look(0, 2)).toEqual({ align: "center" });
    expect(look(2, 1)).toBeUndefined();
    st().undo();
    expect(look(2, 1)).toEqual({ fill: "red", bold: true, align: "center" });
  });

  it("through insert, delete and move rows; undo and redo bring them back", () => {
    cell(1, 0, { fill: "green" });
    cell(3, 2, { italic: true });
    insertRowsAbove("s", [2]);
    expect(look(1, 0)).toEqual({ fill: "green" });
    expect(look(4, 2)).toEqual({ italic: true });
    deleteRowsAt("s", [1]);
    expect(lookCount(looksOf(ds().data.metadata))).toBe(1);
    expect(look(3, 2)).toEqual({ italic: true });
    moveWorksheetRows("s", [3], "top");
    expect(look(0, 2)).toEqual({ italic: true });
    st().undo();
    st().undo();
    expect(look(1, 0)).toEqual({ fill: "green" });
    st().redo(); // the delete again: the coloured row goes, the italic cell is back at row 3
    expect(look(1, 0)).toBeUndefined();
    expect(look(3, 2)).toEqual({ italic: true });
  });

  it("through Extract: the child holds the looks of the extracted rows, in order; the source is untouched", () => {
    cell(3, 1, { fill: "blue" });
    cell(0, 1, { fill: "red" });
    setLooks("s", { kind: "cols", cols: [2] }, { bold: true });
    const plan = planExtract(ds().data, [3, 1])!;
    const child = looksOf(plan.data.metadata);
    expect(resolveLook(child, 0, 1)).toEqual({ fill: "blue" });
    expect(resolveLook(child, 1, 1)).toBeUndefined();
    expect(resolveLook(child, 1, 2)).toEqual({ bold: true }); // a column look survives the slice
    expect(look(0, 1)).toEqual({ fill: "red" });
  });

  it("through column insert, move and delete (-1 is X and never shifts); a whole-column look moves with its column", () => {
    cell(0, -1, { italic: true });
    setLooks("s", { kind: "cols", cols: [1] }, { fill: "yellow" });
    insertColumn("s", 0);
    expect(look(0, 2)).toEqual({ fill: "yellow" });
    expect(look(0, 1)).toBeUndefined();
    expect(look(0, -1)).toEqual({ italic: true });
    moveColumn("s", 2, 0);
    expect(look(3, 0)).toEqual({ fill: "yellow" });
    deleteColumns("s", [0]);
    expect(lookCount(looksOf(ds().data.metadata))).toBe(1);
    st().undo();
    expect(look(3, 0)).toEqual({ fill: "yellow" });
  });

  it("through Duplicate: the copy carries every look, and editing the copy leaves the original alone", async () => {
    cell(1, 1, { fill: "teal" });
    await st().duplicateDataset("s");
    const [orig, copy] = st().datasets;
    expect(resolveLook(looksOf(copy.data.metadata), 1, 1)).toEqual({ fill: "teal" });
    setLooks(copy.id, { kind: "cells", cols: [1], rows: [1] }, null);
    expect(resolveLook(looksOf(orig.data.metadata), 1, 1)).toEqual({ fill: "teal" });
  });
});

describe("storage and precedence", () => {
  it("a whole-column look is ONE record however long the column; a whole-row look is one record", () => {
    const long = sheet({ data: { ...sheet().data, time: Array.from({ length: 5000 }, (_, i) => i), values: Array.from({ length: 5000 }, () => [1, 2, 3]) } });
    useApp.setState({ datasets: [long] });
    setLooks("s", { kind: "cols", cols: [0, 1] }, { fill: "light-green" });
    setLooks("s", { kind: "rows", rows: [7] }, { bold: true });
    expect(lookCount(looksOf(ds().data.metadata))).toBe(3);
    expect(look(4999, 1)).toEqual({ fill: "light-green" });
    expect(look(7, 1)).toEqual({ fill: "light-green", bold: true });
  });

  it("field by field: cell over row over column, and an explicit column act overrides the cells inside it", () => {
    setLooks("s", { kind: "cols", cols: [0] }, { fill: "red", italic: true });
    setLooks("s", { kind: "rows", rows: [1] }, { fill: "blue", align: "right" });
    cell(1, 0, { fill: "green" });
    expect(look(1, 0)).toEqual({ fill: "green", italic: true, align: "right" });
    setLooks("s", { kind: "cols", cols: [0] }, { fill: "yellow" }); // the cell's own green yields to the column act
    expect(look(1, 0)).toEqual({ fill: "blue", italic: true, align: "right" }); // the row look still sits over the column's
    setLooks("s", { kind: "rows", rows: [1] }, { fill: null });
    expect(look(1, 0)).toEqual({ fill: "yellow", italic: true, align: "right" });
  });

  it("null removes a field, Clear removes the records of exactly that target, and the last record removes the key", () => {
    cell(0, 0, { fill: "red", bold: true });
    cell(0, 0, { fill: null });
    expect(look(0, 0)).toEqual({ bold: true });
    setLooks("s", { kind: "cells", cols: [0], rows: [0] }, null);
    expect(CELL_LOOKS_KEY in ds().data.metadata).toBe(false);
    expect(cell(0, 0, { bold: null })).toBe(0); // nothing to change is no undo step
    expect(st().history).toHaveLength(3);
  });

  it("one undo step per action", () => {
    setLooks("s", { kind: "cols", cols: [0, 1, 2] }, { fill: "red" });
    expect(st().history).toHaveLength(1);
    st().undo();
    expect(look(0, 1)).toBeUndefined();
  });

  it("refuses with a reason past the record cap, on a re-derived sheet", () => {
    const rows = Array.from({ length: MAX_LOOK_RECORDS + 1 }, (_, i) => i);
    const res = withLooks({}, { kind: "cells", cols: [0], rows }, { bold: true });
    expect(res.refused).toMatch(/at most 50,000 cell looks/);
    expect(lookCount(looksOf(res.metadata))).toBe(MAX_LOOK_RECORDS);
    useApp.setState({ datasets: [sheet({ derivedFrom: { sourceId: "x", steps: [] } as never })] });
    expect(cell(0, 0, { bold: true })).toBe(0);
    expect(st().status).not.toBe("");
  });

  it("a hand-edited sidecar is validated when read: unknown colours, odd fields and bad keys are dropped", () => {
    const meta = { [CELL_LOOKS_KEY]: { 0: { 1: { fill: "#ff0000", bold: "yes", align: "justify", color: "red" }, x: { bold: true }, "*": { fill: "javascript:1" } }, a: { 0: { bold: true } }, 1: [] } };
    expect(looksOf(meta)).toEqual({ 0: { 1: { color: "red" } } });
  });

  it("the project file: written at v9 (an older release refuses it) and read back", () => {
    cell(1, 1, { fill: "orange" });
    const w = parseWorkspace(JSON.stringify(dwk034), { width: 1600, height: 900 });
    w.datasets = [ds()];
    const text = serializeWorkspace(w);
    expect(JSON.parse(text).version).toBe(11); // v0.46.0 reads versions up to 10 and does not slice the key with the rows
    const back = parseWorkspace(text, { width: 1600, height: 900 });
    expect(resolveLook(looksOf(back.datasets[0].data.metadata), 1, 1)).toEqual({ fill: "orange" });
    cell(1, 1, null);
    w.datasets = [ds()];
    expect(JSON.parse(serializeWorkspace(w)).version).toBeLessThan(9); // the last look gone: readable again
  });
});

describe("copy and paste, cut", () => {
  it("a paste gives the pasted cells the look their copied cells SHOWED; an unformatted source clears the destination", () => {
    setLooks("s", { kind: "cols", cols: [0] }, { fill: "red" });
    cell(1, 0, { bold: true });
    cell(0, 1, { italic: true }); // destination, overwritten by an unformatted source cell
    const clip = { text: "t", metadata: ds().data.metadata, rows: [0, 1], cols: [0] };
    pasteLooks("s", clip, [{ row: 2, col: 1 }, { row: 3, col: 1 }, { row: 0, col: 1 }], [2, 3], 1, [["a"], ["b"]]);
    // the block is 2 rows x 1 column; (0,1) is not in `targets`, so it is left alone
    expect(look(2, 1)).toEqual({ fill: "red" });
    expect(look(3, 1)).toEqual({ fill: "red", bold: true });
    expect(look(0, 1)).toEqual({ italic: true });
    const plain = { text: "t", metadata: {}, rows: [0], cols: [0] };
    pasteLooks("s", plain, [{ row: 2, col: 1 }], [2], 1, [["a"]]);
    expect(look(2, 1)).toBeUndefined();
  });

  it("a cut clears the cut cells' own looks and leaves a column look in place", () => {
    setLooks("s", { kind: "cols", cols: [0] }, { fill: "red" });
    cell(1, 0, { bold: true });
    expect(clearLooks("s", [{ row: 1, col: 0 }])).toBe(1);
    expect(look(1, 0)).toEqual({ fill: "red" });
  });
});

describe("reshapes build the new sheet's looks", () => {
  const source = (): Dataset["data"] => {
    useApp.setState({ datasets: [sheet()] });
    cell(1, 2, { fill: "red" });
    setLooks("s", { kind: "cols", cols: [0] }, { bold: true });
    setLooks("s", { kind: "rows", rows: [3] }, { italic: true });
    return ds().data;
  };

  it("transpose: cell (r, c) -> (row c, column r); a column look becomes a row look and a row look a column look", () => {
    const out = transposeWorksheet(source());
    const m = looksOf(out.metadata);
    expect(resolveLook(m, 2, 1)).toEqual({ fill: "red" });
    expect(resolveLook(m, 0, 5)).toEqual({ bold: true }); // column A's look is on output row 0
    expect(resolveLook(m, 1, 3)).toEqual({ italic: true }); // source row 3's look is on output column 3
  });

  it("stack: each stacked row resolves its source cell's look into the Value column", () => {
    const out = stackWorksheet(source(), [0, 2]);
    const m = looksOf(out.metadata);
    expect(resolveLook(m, 2 * 1 + 1, 1)).toEqual({ fill: "red" }); // source row 1, channel C
    expect(resolveLook(m, 2 * 3, 1)).toEqual({ bold: true, italic: true }); // source row 3, channel A
    expect(CELL_LOOKS_KEY in stackWorksheet(sheet().data, [0]).metadata).toBe(false);
  });

  it("join: column looks stay column looks, row and cell looks follow the matched rows", () => {
    const data = source();
    const out = joinLooks([
      { meta: data.metadata, rowOf: [3, 1], cols: [0, 2], at: 0 },
      { meta: data.metadata, rowOf: [undefined, 1], cols: [2], at: 2 },
    ]);
    const m = looksOf(out as Record<string, unknown>);
    expect(m["0"]?.["*"]).toEqual({ bold: true });
    expect(resolveLook(m, 0, 1)).toEqual({ italic: true }); // output row 0 is source row 3
    expect(resolveLook(m, 1, 1)).toEqual({ fill: "red" });
    expect(resolveLook(m, 1, 2)).toEqual({ fill: "red" }); // the right side's own cell
    expect(resolveLook(m, 0, 2)).toBeUndefined(); // no match on the right
    expect(transposeLooks(undefined)).toEqual({});
    expect(stackLooks({}, 3, [0])).toEqual({});
  });
});
