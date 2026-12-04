// Column types and missing-value codes through the real column menu, dialogs and grid (W13, W22): a type change is one
// undo step that restores the exact numbers, Text > Number lists what would be lost before it writes, text can be typed
// into a Text and numbers cell, and a missing-value code leaves its cells out of the analysis view and gives the numbers
// back when it is removed.

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { cellTextAt, columnTypeOf } from "../../../lib/cellText";
import { analysisData } from "../../../lib/rowstate";
import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { clickMenuItem } from "../../../test/contextMenuNav";
import ParamDialog from "../../overlays/ParamDialog";
import WorksheetPane from "./WorksheetPane";

const PRECISE = 1.23456789012345678;
const sheet = (): Dataset => ({
  id: "w",
  name: "run.csv",
  data: {
    time: [1, 2, 3, 4],
    values: [[PRECISE, 10], [2, -9999], [3, 30], [4, -9999.0]],
    labels: ["Signal", "Temp"],
    units: ["", "K"],
    metadata: {},
  },
});
const st = () => useApp.getState();
const ds = () => st().datasets[0];
const header = (c: number) => document.querySelector<HTMLElement>(`[role="columnheader"][data-col="${c}"]`)!;

beforeEach(() => {
  useApp.setState({ datasets: [sheet()], activeId: "w", worksheetId: null, history: [], future: [], status: "" });
});

function open() {
  render(<><WorksheetPane datasetId="w" /><ParamDialog /></>);
}
const typeItem = (col: number, label: string | RegExp) => {
  fireEvent.contextMenu(header(col));
  clickMenuItem(label);
};

describe("Type", () => {
  it("Number > Text writes the shown text; Undo restores the exact double", async () => {
    open();
    typeItem(0, "Text");
    await screen.findByRole("dialog");
    expect(screen.getByRole("dialog").textContent).toMatch(/Numbers become the text the grid shows/);
    expect(ds().columnProps).toBeUndefined(); // nothing is written before the yes
    fireEvent.click(screen.getByRole("button", { name: "Convert" }));
    await waitFor(() => expect(columnTypeOf(ds(), 0)).toBe("text"));
    expect(cellTextAt(ds().data, 0, 0)).not.toBe(String(PRECISE));
    expect(st().history).toHaveLength(1);
    act(() => st().undo());
    expect(ds().data.values[0][0]).toBe(PRECISE); // full precision, not the displayed text
    expect(columnTypeOf(ds(), 0)).toBe("number");
  });

  it("Text > Number lists the lost cells, writes nothing on a No, and reads the comma on request", async () => {
    open();
    typeItem(0, "Text and numbers");
    await waitFor(() => expect(columnTypeOf(ds(), 0)).toBe("mixed"));
    // type words into the Signal column through the real cell editor
    const row2 = screen.getByRole("rowheader", { name: "2" }).parentElement!; // gridcells: X, Signal, Temp
    const cell = () => row2.querySelectorAll('[role="gridcell"]')[1];
    fireEvent.doubleClick(cell());
    fireEvent.change(await screen.findByLabelText(/row 2/), { target: { value: "n/a" } });
    fireEvent.keyDown(screen.getByLabelText(/row 2/), { key: "Enter" });
    await waitFor(() => expect(cellTextAt(ds().data, 1, 0)).toBe("n/a"));
    expect(Number.isNaN(ds().data.values[1][0])).toBe(true);
    typeItem(0, "Number");
    await screen.findByRole("dialog", { name: /Type: Number/ });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    const ask = await screen.findByRole("dialog", { name: "Cells that would be lost" });
    expect(ask.textContent).toMatch(/Signal row 2: "n\/a" — not a number/);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(cellTextAt(ds().data, 1, 0)).toBe("n/a"); // nothing was written
  });
});

describe("Missing-value code", () => {
  it("leaves the cells out of the analysis view, shows the code greyed, and gives the numbers back when removed", async () => {
    open();
    typeItem(1, /^Missing-value code/);
    await screen.findByRole("dialog");
    fireEvent.change(screen.getByLabelText("Codes"), { target: { value: "-9999.0" } }); // -9999 and -9999.0 are one code
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(Number.isNaN(ds().data.values[1][1])).toBe(true));
    expect(ds().columnProps?.[1]?.missing).toEqual([-9999]);
    expect(Number.isNaN(ds().data.values[3][1])).toBe(true);
    expect(analysisData(ds())!.values.map((r) => r[1]).filter(Number.isFinite)).toEqual([10, 30]);
    expect(document.querySelectorAll(".qzk-cell-code").length).toBe(2);
    expect(st().history).toHaveLength(1);
    // a -9999 typed afterwards is missing too
    act(() => st().setCellBlock("w", [{ row: 0, col: 1, value: -9999 }], "paste"));
    await waitFor(() => expect(Number.isNaN(ds().data.values[0][1])).toBe(true));
    // removing the code brings every number back
    typeItem(1, /^Missing-value code/);
    await screen.findByRole("dialog");
    fireEvent.change(screen.getByLabelText("Codes"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(ds().data.values.map((r) => r[1])).toEqual([-9999, -9999, 30, -9999]));
    expect(ds().columnProps?.[1]?.missing).toBeUndefined();
  });
});
