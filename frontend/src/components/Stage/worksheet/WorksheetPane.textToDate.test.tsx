// A text column of a CSV import that reads as dates becomes a date column: the real menu and dialog, the cells it cannot
// read listed and made missing only after a yes, one undo step that gives the text back.

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { makeEpoch } from "../../../lib/formulaCalendar";
import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { clickMenuItem } from "../../../test/contextMenuNav";
import ParamDialog from "../../overlays/ParamDialog";
import WorksheetPane from "./WorksheetPane";

const sheet = (): Dataset => ({
  id: "w",
  name: "log.csv",
  data: {
    time: [1, 2, 3], values: [[5], [6], [7]], labels: ["Reading"], units: [""],
    metadata: { text_columns: { Stamp: ["24.03.2026", "25.03.2026 12:00", "31.02.2026"] }, all_column_names: ["Stamp", "Reading"] },
  },
});
const st = () => useApp.getState();
const textHeader = () => [...document.querySelectorAll<HTMLElement>('[role="columnheader"]')].find((h) => h.textContent?.includes("Stamp"))!;

beforeEach(() => {
  useApp.setState({ datasets: [sheet()], activeId: "w", worksheetId: null, history: [], future: [], status: "" });
});

async function open() {
  render(<><WorksheetPane datasetId="w" /><ParamDialog /></>);
  fireEvent.contextMenu(textHeader());
  clickMenuItem(/^Format/);
  await screen.findByRole("dialog");
  fireEvent.change(screen.getByLabelText("Date pattern"), { target: { value: "DD.MM.YYYY" } });
}

describe("a text column read as dates", () => {
  it("lists the cell it cannot read, converts after a yes into a new date column, and Undo gives the text back", async () => {
    await open();
    expect(screen.getByRole("status", { name: "Sample" }).textContent).toBe("Sample: 24.03.2026, 25.03.2026; 1 cell cannot be read");
    fireEvent.click(screen.getByRole("button", { name: "Convert" }));
    const ask = await screen.findByRole("dialog", { name: "Cells that cannot be read" });
    expect(ask.textContent).toMatch(/row 3: "31.02.2026" — that day does not exist/);
    fireEvent.click(screen.getByRole("button", { name: "Make them missing" }));
    await waitFor(() => expect(st().datasets[0].data.labels).toEqual(["Reading", "Stamp"]));
    const d = st().datasets[0];
    expect(d.data.values.map((r) => r[1])).toEqual([makeEpoch(2026, 3, 24), makeEpoch(2026, 3, 25, 12), Number.NaN]);
    expect(d.data.metadata?.["text_columns"]).toBeUndefined();
    expect(d.columnProps?.[1]?.format).toEqual({ kind: "date", digits: 0, pattern: "DD.MM.YYYY" });
    expect(st().history).toHaveLength(1);
    act(() => st().undo());
    expect(st().datasets[0].data.labels).toEqual(["Reading"]);
    expect(st().datasets[0].data.metadata?.["text_columns"]).toEqual({ Stamp: ["24.03.2026", "25.03.2026 12:00", "31.02.2026"] });
    expect(st().datasets[0].columnProps).toBeUndefined();
  });

  it("a No at the list changes nothing", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Convert" }));
    await screen.findByRole("dialog", { name: "Cells that cannot be read" });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(st().datasets[0].data.labels).toEqual(["Reading"]);
    expect(st().history).toHaveLength(0);
  });
});
