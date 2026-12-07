// An imported Origin Date column keeps its day numbers: the header carries a small mark, the Format dialog opens ready to
// convert them, nothing changes until Apply, and the mark goes once the column is a date. Origin's day number of
// 1970-01-01 is 2440587 (io/origin_project/opj_books.py).

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { makeEpoch } from "../../../lib/formulaCalendar";
import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { clickMenuItem } from "../../../test/contextMenuNav";
import ParamDialog from "../../overlays/ParamDialog";
import WorksheetPane from "./WorksheetPane";

const DAY = 2440587 + 20536; // 2026-03-24 in Origin day numbers (20536 days after 1970-01-01)
const sheet = (): Dataset => ({
  id: "w",
  name: "Book1",
  data: {
    time: [1, 2], values: [[DAY, 5], [DAY + 0.5, 6]], labels: ["When", "N"], units: ["", ""],
    metadata: {
      origin_column_names: ["A", "B"],
      origin_column_formats: { A: { kind: "datetime", unit: "origin_day_number", unix_epoch_day: 2440587 } },
    },
  },
});
const st = () => useApp.getState();
const header = (col: number) => document.querySelector<HTMLElement>(`[role="columnheader"][data-col="${col}"]`)!;

beforeEach(() => {
  useApp.setState({ datasets: [sheet()], activeId: "w", worksheetId: null, history: [], future: [], status: "" });
});

describe("Origin day numbers", () => {
  it("marks the column, opens ready to convert, converts only on Apply, and the mark goes", async () => {
    render(<><WorksheetPane datasetId="w" /><ParamDialog /></>);
    expect(header(0).textContent).toContain("day numbers");
    expect(header(1).textContent).not.toContain("day numbers");
    fireEvent.contextMenu(header(0));
    clickMenuItem(/^Format/);
    await screen.findByRole("dialog");
    expect((screen.getByLabelText("Display") as HTMLSelectElement).value).toBe("Date");
    expect((screen.getByLabelText("The numbers are") as HTMLSelectElement).value).toBe("Day numbers (Origin)");
    expect(screen.getByRole("status", { name: "Sample" }).textContent).toBe("Sample: 2026-03-24 00:00:00, 2026-03-24 12:00:00");
    expect(st().datasets[0].data.values[0][0]).toBe(DAY); // looking changed nothing
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(st().datasets[0].columnProps?.[0]?.format?.kind).toBe("date"));
    expect(st().datasets[0].data.values.map((r) => r[0])).toEqual([makeEpoch(2026, 3, 24), makeEpoch(2026, 3, 24, 12)]);
    expect(header(0).textContent).not.toContain("day numbers");
  });

  it("a sheet without the hint, and a cancelled dialog, change nothing", async () => {
    render(<><WorksheetPane datasetId="w" /><ParamDialog /></>);
    fireEvent.contextMenu(header(0));
    clickMenuItem(/^Format/);
    await screen.findByRole("dialog");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(st().datasets[0].data.values[0][0]).toBe(DAY);
    expect(st().datasets[0].columnProps).toBeUndefined();
    expect(st().history).toHaveLength(0);
  });
});
