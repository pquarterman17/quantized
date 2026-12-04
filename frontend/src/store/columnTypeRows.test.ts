// A column's text cells and missing-value codes follow their rows through the row operations of the store (W13, W22):
// sort, insert, delete and the filter's row view, and a reshape says what it does not carry.

import { beforeEach, describe, expect, it } from "vitest";

import { cellTextAt } from "../lib/cellText";
import { analysisData } from "../lib/rowstate";
import { analyzeStack, analyzeTranspose } from "../lib/transformWarnings";
import type { Dataset } from "../lib/types";
import { setCellsMasked } from "./cellMask";
import { setColumnsType } from "./columnTypeSet";
import { setMissingCodes } from "./missingCodeSet";
import { sortWorksheetRows } from "./sortRows";
import { useApp } from "./useApp";

const sheet = (): Dataset => ({
  id: "w",
  name: "t",
  data: { time: [3, 1, 2, 4], values: [[30, 5], [10, -9999], [20, 7], [40, 8]], labels: ["a", "b"], units: ["", ""], metadata: {} },
});
const st = () => useApp.getState();
const ds = () => st().datasets[0];

beforeEach(() => {
  useApp.setState({ datasets: [sheet()], activeId: "w", history: [], future: [], status: "" });
  setColumnsType("w", [0], "mixed", () => ({ show: String, mark: ".", textCodes: [] }));
  st().setCellValue("w", 1, 0, Number.NaN, "tenth");
  setMissingCodes("w", [1], [-9999]);
});

describe("text cells and codes follow their rows", () => {
  it("sorting by X moves the text and the code with the row", () => {
    sortWorksheetRows("w", -1, 1);
    const x = ds().data.time;
    const row = x.indexOf(1); // the row holding "tenth" and -9999
    expect(cellTextAt(ds().data, row, 0)).toBe("tenth");
    expect(Number.isNaN(ds().data.values[row][1])).toBe(true);
    expect(ds().columnProps?.[1]?.missing).toEqual([-9999]);
    expect(ds().columnProps?.[0]?.type).toBe("mixed");
  });

  it("deleting a row above and inserting a row keeps them on the right rows, and Undo restores", () => {
    st().deleteRows("w", [0]);
    expect(cellTextAt(ds().data, 0, 0)).toBe("tenth");
    st().insertRows("w", 0, 2);
    expect(cellTextAt(ds().data, 2, 0)).toBe("tenth");
    expect(cellTextAt(ds().data, 0, 0)).toBeUndefined();
    st().undo();
    st().undo();
    expect(cellTextAt(ds().data, 1, 0)).toBe("tenth");
  });

  it("a code cell is not a user mask: the mask command leaves it alone and the cells stay missing", () => {
    expect(setCellsMasked("w", [{ row: 1, col: 1 }], false)).toBe(1); // unmasking is allowed ...
    st().setStatus("");
    expect(Number.isNaN(ds().data.values[1][1])).toBe(true); // ... but the sweep stores the code as missing again
  });

  it("the analysis view reads a text cell and a code cell as blank", () => {
    const v = analysisData(ds())!;
    expect(v.values[1][0]).toBeNaN();
    expect(v.values[1][1]).toBeNaN();
    expect(v.values[0]).toEqual([30, 5]);
  });

  it("a reshape names the text cells and masked cells it does not carry", () => {
    const text = analyzeStack(ds().data, [0, 1]).concat(analyzeTranspose(ds().data)).filter((w) => w.code === "text-cells-dropped");
    expect(text.map((w) => w.count)).toEqual([1, 1, 1, 1]);
    expect(text[0].text).toMatch(/1 text cell in a is not carried/);
  });
});
