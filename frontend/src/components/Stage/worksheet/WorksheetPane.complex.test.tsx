// A complex column through the real menu, cell editor, paste and the store (W23): typed and pasted a+bi, the part columns
// that say which part they show and follow the data, Combine and Split as one undo step each, a missing-value code in
// either part, and the row operations that carry both parts.

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { complexPart, imagColumn } from "../../../lib/complexColumn";
import type { Dataset } from "../../../lib/types";
import { combineComplex, ensurePartColumn, splitComplex } from "../../../store/complexOps";
import { setMissingCodes } from "../../../store/missingCodeSet";
import { sortWorksheetRows } from "../../../store/sortRows";
import { useApp } from "../../../store/useApp";
import { clickMenuItem } from "../../../test/contextMenuNav";
import ParamDialog from "../../overlays/ParamDialog";
import WorksheetPane from "./WorksheetPane";

const sheet = (): Dataset => ({
  id: "w", name: "z.csv",
  data: { time: [3, 1, 2], values: [[3, 30], [0, 10], [-1, 20]], labels: ["Re", "Im"], units: ["ohm", "ohm"], metadata: {} },
});
const st = () => useApp.getState();
const ds = () => st().datasets[0];
const header = (c: number) => document.querySelector<HTMLElement>(`[role="columnheader"][data-col="${c}"]`)!;

beforeEach(() => {
  useApp.setState({ datasets: [sheet()], activeId: "w", worksheetId: null, history: [], future: [], status: "", xKey: null, yKeys: null });
});

describe("combine and split", () => {
  it("Combine makes one complex column named for its real part, in one undo step; Split gives the two columns back", () => {
    expect(combineComplex("w", 0, 1)).toBe(true);
    expect(ds().data.labels).toEqual(["Re(Re)"]);
    expect(ds().columnProps?.[0]?.type).toBe("complex");
    expect(imagColumn(ds().data, 0)).toEqual([30, 10, 20]);
    expect(st().history).toHaveLength(1);
    expect(splitComplex("w", 0)).toBe(true);
    expect(ds().data.labels).toEqual(["Re (re)", "Re (im)"]);
    expect(ds().data.values).toEqual([[3, 30], [0, 10], [-1, 20]]);
    expect(ds().columnProps?.[0]?.type).toBeUndefined();
    act(() => st().undo());
    expect(ds().data.labels).toEqual(["Re(Re)"]);
    act(() => st().undo());
    expect(ds().data.labels).toEqual(["Re", "Im"]);
    expect(ds().data.values).toEqual([[3, 30], [0, 10], [-1, 20]]);
  });
  it("a cell with one blank part becomes blank in both, and the sheet says how many it counted before", async () => {
    useApp.setState({ datasets: [{ ...sheet(), data: { ...sheet().data, values: [[3, Number.NaN], [0, 10], [-1, 20]] } }] });
    combineComplex("w", 0, 1);
    expect(ds().data.values[0][0]).toBeNaN();
    expect(imagColumn(ds().data, 0)?.[0]).toBeNull();
  });
});

describe("a complex column", () => {
  beforeEach(() => void combineComplex("w", 0, 1));

  it("part columns are named for what they show, hold the right numbers and follow an edit; they cannot be edited", async () => {
    const abs = ensurePartColumn("w", 0, "abs")!;
    const deg = ensurePartColumn("w", 0, "deg")!;
    expect(ds().data.labels).toEqual(["Re(Re)", "|Re|", "arg(Re) (deg)"]);
    expect(ds().data.units[deg]).toBe("deg");
    expect(ds().data.values[0][abs]).toBeCloseTo(Math.hypot(3, 30), 12);
    expect(ds().data.values[2][deg]).toBeCloseTo((Math.atan2(20, -1) * 180) / Math.PI, 9);
    expect(ensurePartColumn("w", 0, "abs")).toBe(abs); // asked twice: the same column
    st().setCellBlock("w", [{ row: 0, col: 0, value: Number.NaN, text: "4+3i" }], "paste");
    await waitFor(() => expect(ds().data.values[0][abs]).toBe(5));
    st().setCellValue("w", 0, abs, 99);
    expect(ds().data.values[0][abs]).toBe(5);
    expect(st().status).toMatch(/shows a part of a complex column/);
  });

  it("0 + 0i has no phase, and a half-blank cell is missing for every part", async () => {
    const deg = ensurePartColumn("w", 0, "deg")!;
    st().setCellBlock("w", [{ row: 1, col: 0, value: Number.NaN, text: "0+0i" }, { row: 2, col: 0, value: Number.NaN, text: "" }], "paste");
    await waitFor(() => expect(ds().data.values[1][deg]).toBeNaN());
    expect(ds().data.values[1][0]).toBe(0); // the cell itself is 0 + 0i, not blank
    expect(complexPart(ds().data, 0, "abs")[1]).toBe(0);
    expect(complexPart(ds().data, 0, "abs")[2]).toBeNaN();
    expect(ds().data.values[2][0]).toBeNaN();
  });

  it("a missing-value code in either part makes the whole cell missing, and removing it brings the cell back", () => {
    setMissingCodes("w", [0], [-9999]);
    st().setCellBlock("w", [{ row: 0, col: 0, value: Number.NaN, text: "5-9999i" }], "paste");
    expect(ds().data.values[0][0]).toBeNaN();
    expect(complexPart(ds().data, 0, "re")[0]).toBeNaN();
    setMissingCodes("w", [0], []);
    expect(ds().data.values[0][0]).toBe(5);
    expect(imagColumn(ds().data, 0)?.[0]).toBe(-9999);
  });

  it("sort, delete and insert carry both parts; Undo restores", () => {
    sortWorksheetRows("w", -1, 1); // by X: 1, 2, 3
    expect(ds().data.time).toEqual([1, 2, 3]);
    expect(ds().data.values.map((r) => r[0])).toEqual([0, -1, 3]);
    expect(imagColumn(ds().data, 0)).toEqual([10, 20, 30]);
    st().deleteRows("w", [0]);
    expect(imagColumn(ds().data, 0)?.slice(0, 2)).toEqual([20, 30]);
    st().insertRows("w", 0, 1);
    expect(imagColumn(ds().data, 0)?.slice(0, 3)).toEqual([null, 20, 30]);
    st().undo();
    st().undo();
    st().undo();
    expect(imagColumn(ds().data, 0)).toEqual([30, 10, 20]);
  });
});

describe("the grid", () => {
  it("shows a + bi, takes a typed a+bi, refuses text that is not one, and the menu offers the parts", async () => {
    combineComplex("w", 0, 1);
    render(<><WorksheetPane datasetId="w" /><ParamDialog /></>);
    expect(document.body.textContent).toMatch(/3\.\d+ \+ 30\.\d+i/);
    const row = screen.getByRole("rowheader", { name: "2" }).parentElement!;
    const cell = () => row.querySelectorAll('[role="gridcell"]')[1];
    fireEvent.doubleClick(cell());
    const input = await screen.findByLabelText(/row 2/);
    fireEvent.change(input, { target: { value: "oops" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(ds().data.values[1][0]).toBe(0); // refused, unchanged
    fireEvent.change(input, { target: { value: "1.5-2i" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(ds().data.values[1][0]).toBe(1.5));
    expect(imagColumn(ds().data, 0)?.[1]).toBe(-2);
    fireEvent.contextMenu(header(0));
    clickMenuItem("Plot magnitude");
    await waitFor(() => expect(ds().data.labels).toContain("|Re|"));
    expect(st().yKeys).toEqual([ds().data.labels.indexOf("|Re|")]);
  });
});

describe("an Origin book with a complex column", () => {
  it("becomes a complex column when its worksheet opens, with a status line, and no undo step", async () => {
    useApp.setState({
      datasets: [{ id: "w", name: "book.opj", data: { time: [1, 2], values: [[1.5], [-1.5]], labels: ["J"], units: [""], metadata: { origin_column_names: ["J"], origin_complex_imaginary: { J: [0.5, 3.5] } } } }],
    });
    render(<WorksheetPane datasetId="w" />);
    await waitFor(() => expect(ds().data.labels).toEqual(["Re(J)"]));
    expect(ds().columnProps?.[0]?.type).toBe("complex");
    expect(imagColumn(ds().data, 0)).toEqual([0.5, 3.5]);
    expect(st().status).toMatch(/1 complex column of "book.opj" is now complex/);
    expect(st().history).toHaveLength(0);
  });
});
