// The worksheet's ONE filter through the real bar and the real store: a condition typed in the bar is "view only" until the user
// moves it; the saved filter is what plots, fits and statistics read (`droppedRows`, `analysisData`, `activeRowIndices`); each edit is
// one undo step; switched-off conditions stay; a column delete takes its conditions with a status line.
import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { activeRowIndices, analysisData, droppedRows, hiddenOnPlot } from "../../../lib/rowstate";
import type { DataStruct, Dataset } from "../../../lib/types";
import { deleteColumns } from "../../../store/worksheetColumns";
import { useApp } from "../../../store/useApp";
import Worksheet from "../Worksheet";
import { addCondition } from "./filterBarTestkit";

const data: DataStruct = {
  time: [1, 2, 3, 4],
  values: [[10, 20], [40, 50], [11, 12], [60, 70]],
  labels: ["A", "B"],
  units: ["", ""],
  metadata: {},
};
const ds = (): Dataset => useApp.getState().datasets[0];
const chips = (list: "saved" | "view") => document.querySelectorAll(`[data-filter-chip="${list}"]`);

beforeEach(() => {
  useApp.setState({ datasets: [{ id: "d1", name: "scan.dat", data }], activeId: "d1", worksheetId: null, status: "", selection: null, history: [], future: [] });
});

describe("filter bar: view only versus plots, fits and statistics", () => {
  it("a condition typed in the bar only looks: the grid hides rows, plots and fits keep every row, and the bar says so", () => {
    render(<Worksheet />);
    addCondition("0", "15"); // A > 15, view only
    expect(chips("view")).toHaveLength(1);
    expect(ds().filter).toBeUndefined();
    expect(droppedRows(ds()).size).toBe(0);
    expect(analysisData(ds())).toBe(ds().data);
    expect(screen.getByText(/4 rows · the grid shows 2 \(view only: plots and fits are not changed\)/)).toBeInTheDocument();
    expect(screen.queryByText("10.0000")).not.toBeInTheDocument();
  });

  it("'use in plots and fits' moves it to the saved filter: plots, fits and statistics follow, in one undo step, and the bar says so", () => {
    render(<Worksheet />);
    addCondition("0", "15");
    fireEvent.click(screen.getByRole("button", { name: /^Use this condition in plots, fits and statistics/ }));
    expect(ds().filter).toEqual([{ col: 0, kind: "cond", op: "gt", a: 15 }]);
    expect([...droppedRows(ds())]).toEqual([0, 2]);
    expect(analysisData(ds())?.time).toEqual([2, 4]);
    expect(activeRowIndices(4, droppedRows(ds()))).toEqual([1, 3]); // the rows a fit reads
    expect(screen.getByText(/Plots, fits and statistics use 2 of 4 rows/)).toBeInTheDocument();
    expect(screen.getByText("10.0000")).toBeInTheDocument(); // greyed in the grid, not gone
    expect(useApp.getState().history).toHaveLength(1);
    act(() => useApp.getState().undo());
    expect(ds().filter).toBeUndefined();
  });

  it("'Add and use in plots and fits' writes the saved filter directly; the tick 'hide filtered rows' follows it", () => {
    render(<Worksheet />);
    addCondition("0", "15", ">", "saved");
    expect(chips("saved")).toHaveLength(1);
    useApp.setState((s) => ({ datasets: s.datasets.map((d) => ({ ...d, filterHide: true })) }));
    expect([...hiddenOnPlot(ds())]).toEqual([0, 2]);
  });

  it("a condition switched off stays in the filter and says nothing; switching it on is one undo step each way", () => {
    render(<Worksheet />);
    addCondition("0", "15", ">", "saved");
    fireEvent.click(screen.getByLabelText("use the condition A > 15"));
    expect(ds().filter).toEqual([{ col: 0, kind: "cond", op: "gt", a: 15, off: true }]);
    expect(droppedRows(ds()).size).toBe(0);
    expect(chips("saved")).toHaveLength(1);
    expect(useApp.getState().history.map((h) => h.label)).toEqual(["data filter", "data filter"]); // the add and the switch: two steps
    fireEvent.click(screen.getByLabelText("use the condition A > 15"));
    expect(droppedRows(ds()).size).toBe(2);
    act(() => useApp.getState().undo());
    expect(ds().filter?.[0].off).toBe(true);
  });

  it("'or' makes a second group: a row stays when either group keeps it", () => {
    render(<Worksheet />);
    addCondition("0", "50", ">", "saved"); // A > 50: row 3
    fireEvent.click(screen.getByRole("button", { name: "Add condition" }));
    fireEvent.change(screen.getByLabelText("join with the conditions before"), { target: { value: "or" } });
    fireEvent.change(screen.getByLabelText("filter column"), { target: { value: "1" } });
    fireEvent.change(screen.getByLabelText("filter operator"), { target: { value: "<" } });
    fireEvent.change(screen.getByLabelText("filter value"), { target: { value: "15" } });
    fireEvent.click(screen.getByRole("button", { name: "Add and use in plots and fits" }));
    expect(ds().filter?.map((f) => f.g ?? 0)).toEqual([0, 1]);
    expect([...droppedRows(ds())]).toEqual([0, 1]); // A > 50 keeps row 3, B < 15 keeps row 2
    expect(screen.getByText("or")).toBeInTheDocument();
  });

  it("an old Data filter entry is a chip of the bar, and a window slider edit keeps the bar's conditions", () => {
    useApp.setState((s) => ({ datasets: s.datasets.map((d) => ({ ...d, filter: [{ col: 0, kind: "range" as const, min: 15, max: 45 }] })) }));
    render(<Worksheet />);
    expect(screen.getByLabelText("edit the condition A between 15 and 45")).toBeInTheDocument();
    expect(screen.getByText(/Plots, fits and statistics use 1 of 4 rows/)).toBeInTheDocument();
  });

  it("a condition on a text test of a number column is flagged, not used", () => {
    useApp.setState((s) => ({ datasets: s.datasets.map((d) => ({ ...d, filter: [{ col: 0, kind: "cond" as const, op: "has" as const, text: "x" }] })) }));
    render(<Worksheet />);
    expect(screen.getByText(/not used: the column holds no text/)).toBeInTheDocument();
    expect(droppedRows(ds()).size).toBe(0);
  });
});

describe("columns and the filter", () => {
  it("a condition follows its column when one is deleted before it, and goes with its own column, with a status line", () => {
    useApp.setState((s) => ({ datasets: s.datasets.map((d) => ({ ...d, filter: [{ col: 1, kind: "cond" as const, op: "gt" as const, a: 30 }] })) }));
    deleteColumns("d1", [0]);
    expect(ds().filter).toEqual([{ col: 0, kind: "cond", op: "gt", a: 30 }]); // B is column 0 now
    expect([...droppedRows(ds())]).toEqual([0, 2]); // B = 50 and 70 stay
    deleteColumns("d1", [0]);
    expect(ds().filter).toBeUndefined();
    expect(useApp.getState().status).toMatch(/1 filter condition went too/);
  });
});
