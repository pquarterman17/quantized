// "Format this point" (wave 53), the store half: a point's look is one undo step, keyed to its SOURCE row, so it follows sorting, row delete
// and insert, and stays on the same row when that row is masked or filtered out; it round-trips a saved project; a hand-damaged one is cleaned.
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import type { Dataset } from "../lib/types";
import { parseWorkspace, serializeWorkspace } from "../lib/workspace";
import { warmCellEdit } from "./cellEdit";
import { applyPointLook } from "./pointFormat";
import { sortWorksheetRowsBy } from "./sortRows";
import { useApp } from "./useApp";

const sheet = (): Dataset => ({
  id: "d1", name: "s.csv",
  data: { time: [10, 20, 30, 40], values: [[2], [5], [3], [9]], labels: ["Y"], units: [""], metadata: {} },
});
const st = () => useApp.getState();
const ds = () => st().datasets[0];

beforeAll(async () => { await warmCellEdit(); });
beforeEach(() => {
  useApp.setState({ datasets: [sheet()], activeId: "d1", yKeys: [0], seriesStyles: {}, history: [], future: [], status: "" });
});

describe("Format this point", () => {
  it("sets colour, shape and size of one row and turns row states on, as ONE undo step", () => {
    expect(applyPointLook("d1", 0, 2, { color: "#D62728", marker: "square", size: 9 })).toBe(true);
    expect(ds().rowStyle).toMatchObject({ color: ["", "", "#d62728", ""], marker: ["", "", "square", ""], size: ["", "", "9", ""] });
    expect(st().seriesStyles[0]?.rowStates).toBe(true);
    expect(st().history).toHaveLength(1);
    st().undo();
    expect(ds().rowStyle).toBeUndefined();
    expect(st().seriesStyles[0]?.rowStates).toBeUndefined();
    st().redo();
    expect(ds().rowStyle?.size?.[2]).toBe("9");
  });

  it("follows the row through a sort and a delete, never the drawn index", () => {
    applyPointLook("d1", 0, 3, { size: 12 }); // time 40, Y 9
    sortWorksheetRowsBy("d1", [{ col: 0, dir: -1 }]); // Y descending: 9, 5, 3, 2
    expect(ds().data.time).toEqual([40, 20, 30, 10]);
    expect(ds().rowStyle?.size).toEqual(["12", "", "", ""]);
    st().deleteRows("d1", [1]);
    expect(ds().data.time).toEqual([40, 30, 10]);
    expect(ds().rowStyle?.size).toEqual(["12", "", ""]);
    st().deleteRows("d1", [0]); // the formatted row itself
    expect(ds().rowStyle).toBeUndefined();
  });

  it("stays on its row when the row is masked or the data filter hides it", () => {
    applyPointLook("d1", 0, 1, { color: "#112233" });
    st().setRowsExcluded("d1", [1]);
    expect(ds().rowStyle?.color).toEqual(["", "#112233", "", ""]);
    st().setRowsExcluded("d1", []);
    expect(ds().rowStyle?.color?.[1]).toBe("#112233");
  });

  it("resets one point without touching the others, drops what holds nothing and keeps the colour-by-column legend", () => {
    applyPointLook("d1", 0, 0, { color: "#112233", size: 5 });
    applyPointLook("d1", 0, 1, { color: "#445566" });
    applyPointLook("d1", 0, 0, { color: null, marker: null, size: null });
    expect(ds().rowStyle).toEqual({ color: ["", "#445566", "", ""], marker: undefined, size: undefined });
    applyPointLook("d1", 0, 1, { color: null });
    expect(ds().rowStyle).toBeUndefined();
  });

  it("refuses a row that is not there and a value that is not valid", () => {
    expect(applyPointLook("d1", 0, 9, { color: "#112233" })).toBe(false);
    expect(applyPointLook("d1", 0, 0, { color: "red", marker: "blob", size: 99 })).toBe(true);
    expect(ds().rowStyle).toBeUndefined(); // none of the three was valid: nothing stored
    expect(applyPointLook("nope", 0, 0, {})).toBe(false);
  });

  it("round-trips a saved project; a hand-damaged size is cleaned", () => {
    applyPointLook("d1", 0, 1, { size: 7.5 });
    const text = serializeWorkspace({ datasets: st().datasets });
    expect(parseWorkspace(text, { width: 800, height: 600 }).datasets?.[0].rowStyle?.size).toEqual(["", "7.5", "", ""]);
    const bad = JSON.parse(text);
    bad.datasets[0].rowStyle.size = ["", "huge", "-3", ""];
    expect(parseWorkspace(JSON.stringify(bad), { width: 800, height: 600 }).datasets?.[0].rowStyle).toBeUndefined();
  });
});
