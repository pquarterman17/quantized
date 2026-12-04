// Find, filter, sort and group by on a date column: each reads the column as dates (what the grid shows), in time
// order, and says why a value it cannot read does nothing. Pure over a dataset; all UTC.

import { describe, expect, it } from "vitest";

import { levelLabelIn } from "../../../lib/columnTimeLabel";
import { columnTimeKind } from "../../../lib/columnKind";
import { makeEpoch } from "../../../lib/formulaCalendar";
import type { Dataset } from "../../../lib/types";
import { findCells, replaceCells } from "../../../lib/worksheetFind";
import { filterTimeHint, sortWorksheetRows, visibleWorksheetRows } from "./worksheetRows";

const D = (y: number, m: number, d: number) => makeEpoch(y, m, d);
const ds: Dataset = {
  id: "d",
  name: "d",
  data: { time: [1, 2, 3, 4], values: [[D(2026, 3, 9), 1], [D(2026, 1, 20), 2], [D(2026, 3, 9), 3], [D(2025, 12, 31), 4]], labels: ["Day", "N"], units: ["", ""], metadata: {} },
  columnProps: { 0: { format: { kind: "date", digits: 0, pattern: "DD.MM.YYYY" } } },
};
const timeAt = (c: number) => columnTimeKind(ds, c);
const order = [0, 1, 2, 3];

describe("find and replace in a date column", () => {
  it("searches the text the grid shows, and a whole-cell query is read as a date", () => {
    expect(findCells(ds.data, { query: "03.2026", matchCase: false, wholeCell: false, timeAt }, order).map((c) => c.row)).toEqual([0, 2]);
    expect(findCells(ds.data, { query: "2026-01-20", matchCase: false, wholeCell: true, timeAt }, order)).toEqual([{ row: 1, col: 0 }]);
    expect(findCells(ds.data, { query: "20.01.2026", matchCase: false, wholeCell: true, timeAt }, order)).toEqual([{ row: 1, col: 0 }]);
    expect(findCells(ds.data, { query: "31.02.2026", matchCase: false, wholeCell: true, timeAt }, order)).toEqual([]); // not a date: no match, no guess
  });

  it("replaces a whole date with a date, and refuses a text that is not one with the reason", () => {
    const hits = findCells(ds.data, { query: "09.03.2026", matchCase: false, wholeCell: true, timeAt }, order);
    const ok = replaceCells(ds.data, hits, { query: "09.03.2026", matchCase: false, wholeCell: true, timeAt }, "10.03.2026", 2);
    expect(ok.edits).toEqual([{ row: 0, col: 0, value: D(2026, 3, 10) }, { row: 2, col: 0, value: D(2026, 3, 10) }]);
    expect(ok.first).toBe("09.03.2026 → 10.03.2026");
    const bad = replaceCells(ds.data, hits, { query: "09.03.2026", matchCase: false, wholeCell: true, timeAt }, "31.02.2026", 2);
    expect(bad.error).toMatch(/refused: that day does not exist/);
    expect(bad.edits).toEqual([]);
  });

  it("a number column is searched exactly as before", () => {
    expect(findCells(ds.data, { query: "3", matchCase: false, wholeCell: true, timeAt }, order)).toEqual([{ row: 2, col: -1 }, { row: 2, col: 1 }]); // the X cell 3 and the N cell 3
  });
});

describe("filter, sort and group by on a date column", () => {
  const rules = (over: Partial<Parameters<typeof visibleWorksheetRows>[2]>) => ({ filterCol: "0", filterOp: ">=", filterV1: "", filterV2: "", ...over });

  it("filters by dates typed in the column's pattern or ISO", () => {
    expect(visibleWorksheetRows(ds.data, undefined, rules({ filterV1: "01.01.2026" }), ds.columnProps)).toEqual([0, 1, 2]);
    expect(visibleWorksheetRows(ds.data, undefined, rules({ filterOp: "between", filterV1: "2026-01-01", filterV2: "2026-02-01" }), ds.columnProps)).toEqual([1]);
  });

  it("says why a value that is not a date filters nothing", () => {
    const r = rules({ filterV1: "31.02.2026" });
    expect(visibleWorksheetRows(ds.data, undefined, r, ds.columnProps)).toEqual(order);
    expect(filterTimeHint(ds, r)).toMatchObject({ example: "24.03.2026", note: expect.stringMatching(/does not exist/) });
    expect(filterTimeHint(ds, rules({ filterCol: "1" }))).toBeUndefined(); // a number column has no hint
  });

  it("sorts in time order, and groups by date with the dates as labels", () => {
    expect(sortWorksheetRows(order, ds.data, { col: 0, dir: 1 })).toEqual([3, 1, 0, 2]);
    expect(levelLabelIn(ds.data, 0, D(2026, 3, 9), ds.columnProps)).toBe("09.03.2026");
    expect(levelLabelIn(ds.data, 1, 4, ds.columnProps)).toBe("4"); // a plain number column is unchanged
    const flagged = { ...ds.data, metadata: { time_columns: { N: "clock" } } };
    expect(levelLabelIn(flagged, 1, 3600)).toBe("01:00:00"); // an importer's flag needs no columnProps
  });
});
