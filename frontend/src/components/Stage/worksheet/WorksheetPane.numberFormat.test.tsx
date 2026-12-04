// Number format... from the column header menu through the real dialog (W12): pick a kind, watch the live sample,
// Apply, and the grid cells and the copied text follow; Undo takes it back; a bad pattern is refused with a reason.

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { gridFormatters } from "./cellFormat";
import ParamDialog from "../../overlays/ParamDialog";
import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { clickMenuItem } from "../../../test/contextMenuNav";
import WorksheetPane from "./WorksheetPane";

const sheet = (): Dataset => ({
  id: "w",
  name: "Sizes",
  data: { time: [1, 2], values: [[1234567.891, 0.5], [2.5, 0.25]], labels: ["Area", "Frac"], units: ["", ""], metadata: {} },
});
const st = () => useApp.getState();
const header = (col: number) => document.querySelector<HTMLElement>(`[role="columnheader"][data-col="${col}"]`)!;
const cell = (pos: number, col: number) => document.querySelector<HTMLElement>(`[role=gridcell][id$="-r${pos}-c${col + 1}"]`)!;

beforeEach(() => {
  useApp.setState({ datasets: [sheet()], activeId: "w", worksheetId: null, history: [], future: [], status: "" });
});

async function openDialog(col: number) {
  fireEvent.contextMenu(header(col));
  clickMenuItem(/^Number format/);
  return screen.findByRole("dialog");
}

describe("Number format dialog", () => {
  it("thousands separators on a decimal format: live sample, then the grid and Copy follow, Undo restores", async () => {
    render(<><WorksheetPane datasetId="w" /><ParamDialog /></>);
    const dlg = await openDialog(0);
    fireEvent.change(screen.getByLabelText("Display"), { target: { value: "Decimal places" } });
    fireEvent.change(screen.getByLabelText("Digits"), { target: { value: "2" } });
    fireEvent.click(screen.getByLabelText("Thousands separators"));
    expect(screen.getByRole("status", { name: "Sample" }).textContent).toBe("Sample: 1,234,567.89");
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(st().datasets[0].columnProps?.[0]?.format).toEqual({ kind: "decimal", digits: 2, thousands: true }));
    expect(dlg).toBeTruthy();
    expect(cell(0, 0).textContent).toBe("1,234,567.89");
    expect(gridFormatters(st().datasets[0].data.time, st().datasets[0].data.values, st().datasets[0].columnProps)(0)(2.5)).toBe("2.50");
    act(() => st().undo());
    expect(st().datasets[0].columnProps).toBeUndefined();
  });

  it("a custom pattern shows its sample, applies, and a bad one is refused with the reason", async () => {
    render(<><WorksheetPane datasetId="w" /><ParamDialog /></>);
    await openDialog(1);
    fireEvent.change(screen.getByLabelText("Display"), { target: { value: "Custom pattern" } });
    fireEvent.change(screen.getByLabelText("Custom pattern"), { target: { value: "0.0%" } });
    expect(screen.getByRole("status", { name: "Sample" }).textContent).toBe("Sample: 50.0%");
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(st().datasets[0].columnProps?.[1]?.format?.pattern).toBe("0.0%"));
    expect(cell(0, 1).textContent).toBe("50.0%");

    await openDialog(0);
    fireEvent.change(screen.getByLabelText("Display"), { target: { value: "Custom pattern" } });
    fireEvent.change(screen.getByLabelText("Custom pattern"), { target: { value: "#.##" } });
    expect(screen.getByRole("status", { name: "Sample" }).textContent).toMatch(/not a pattern/);
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(st().status).toMatch(/number format not applied/));
    expect(st().datasets[0].columnProps?.[0]).toBeUndefined();
  });

  it("engineering reads as a multiple-of-three exponent", async () => {
    render(<><WorksheetPane datasetId="w" /><ParamDialog /></>);
    await openDialog(0);
    fireEvent.change(screen.getByLabelText("Display"), { target: { value: "Engineering" } });
    fireEvent.change(screen.getByLabelText("Digits"), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(cell(0, 0).textContent).toBe("1.235e+6"));
  });
});
