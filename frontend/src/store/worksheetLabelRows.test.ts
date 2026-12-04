import { beforeEach, describe, expect, it } from "vitest";

import type { Dataset } from "../lib/types";
import { setUserParam } from "./userParamActions";
import { useApp } from "./useApp";
import { insertColumn, deleteColumns, moveColumn } from "./worksheetColumns";
import { moveLabelRow, setLabelRows, toggleLabelRow } from "./worksheetLabelRows";

const sheet = (extra: Partial<Dataset> = {}): Dataset => ({
  id: "s", name: "S", data: { time: [0, 1], values: [[1, 2, 3], [4, 5, 6]], labels: ["A", "B", "C"], units: ["", "", ""], metadata: {} }, ...extra,
});
const st = () => useApp.getState();
const ds = () => st().datasets[0];

beforeEach(() => {
  useApp.setState({ datasets: [sheet()], activeId: "s", history: [], future: [], status: "" });
  setUserParam("s", "T", 0, "1");
  setUserParam("s", "U", 1, "2");
  useApp.setState({ history: [], future: [] });
});

describe("worksheet label rows", () => {
  it("the first toggle starts from the default rows; each change is one undo step", () => {
    toggleLabelRow("s", "param:T");
    expect(ds().labelRows).toEqual(["longName", "units", "comments", "param:U"]);
    toggleLabelRow("s", "param:T");
    expect(ds().labelRows).toEqual(["longName", "units", "comments", "param:U", "param:T"]);
    expect(st().history).toHaveLength(2);
    st().undo();
    expect(ds().labelRows).toEqual(["longName", "units", "comments", "param:U"]);
    st().undo();
    expect(ds().labelRows).toBeUndefined();
  });

  it("moves a line row among the line rows only; the long name and units keep their place", () => {
    moveLabelRow("s", "param:U", -1);
    expect(ds().labelRows).toEqual(["longName", "units", "comments", "param:U", "param:T"]);
    moveLabelRow("s", "param:U", -1);
    moveLabelRow("s", "param:U", -1); // already first of the line rows: no change
    expect(ds().labelRows).toEqual(["longName", "units", "param:U", "comments", "param:T"]);
    moveLabelRow("s", "units", 1); // not a line row: nothing
    expect(st().history).toHaveLength(2);
  });

  it("unknown keys are dropped, a repeat is not an undo step, null returns to the default", () => {
    setLabelRows("s", ["units", "bogus", "units"]);
    expect(ds().labelRows).toEqual(["units"]);
    setLabelRows("s", ["units"]);
    expect(st().history).toHaveLength(1);
    setLabelRows("s", null);
    expect(ds().labelRows).toBeUndefined();
  });

  it("works on a lazy book and a protected sheet (a view setting, nothing is edited)", () => {
    useApp.setState({ datasets: [sheet({ pending: { rows: 9, cols: 3 } as never, protectedSheet: true })] });
    toggleLabelRow("s", "units");
    expect(ds().labelRows).toEqual(["longName", "comments"]);
  });

  it("survives a column insert, delete and move: it names kinds, never columns, and the parameter cells follow their column", () => {
    setLabelRows("s", ["param:T", "param:U"]);
    insertColumn("s", 1);
    moveColumn("s", 0, 2);
    deleteColumns("s", [3]);
    expect(ds().labelRows).toEqual(["param:T", "param:U"]);
  });

  it("a new parameter added in the header editor joins a customised list, last", async () => {
    setLabelRows("s", ["param:T"]);
    const { applyHeaderEdit } = await import("./userParamActions");
    applyHeaderEdit("s", 0, {}, { values: {}, removed: [], added: { name: "New", value: "x" } });
    expect(ds().labelRows).toEqual(["param:T", "param:New"]);
  });
});
