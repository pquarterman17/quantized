// "Export worksheet…" (worksheet audit #8): the sheet goes out with every
// column — text included — in the chosen format; several selected sheets
// become one Excel workbook (a tab each); masked rows and Disregard columns
// are left out only when asked.

import { beforeEach, describe, expect, it, vi } from "vitest";

import { askParams } from "../components/overlays/ParamDialog";
import { exportWorksheetTable } from "../lib/api/worksheetExport";
import type { Dataset } from "../lib/types";
import { useApp } from "../store/useApp";
import { runExportWorksheet } from "./worksheetExport";

vi.mock("../components/overlays/ParamDialog", () => ({ askParams: vi.fn() }));
vi.mock("../lib/api/worksheetExport", () => ({ exportWorksheetTable: vi.fn() }));

function sheet(id: string, extra: Partial<Dataset> = {}): Dataset {
  return {
    id,
    name: `${id}.csv`,
    data: {
      time: [1, 2, 3],
      values: [[10], [20], [30]],
      labels: ["R"],
      units: ["Ohm"],
      metadata: { x_column_name: "T", x_column_unit: "K", text_columns: { Sample: ["a", "b", "c"] } },
    },
    ...extra,
  } as Dataset;
}

const answer = (format: string, more: Record<string, boolean> = {}) => ({
  format, header: true, skipMasked: false, skipDisregard: false, ...more,
});

beforeEach(() => {
  vi.mocked(exportWorksheetTable).mockReset().mockResolvedValue(undefined);
  vi.mocked(askParams).mockReset();
});

describe("runExportWorksheet", () => {
  it("exports the active sheet's every column, text included", async () => {
    useApp.setState({ datasets: [sheet("a")], activeId: "a", selectedIds: [] });
    vi.mocked(askParams).mockResolvedValue(answer("CSV (comma-separated)"));
    await runExportWorksheet(useApp.getState);
    const body = vi.mocked(exportWorksheetTable).mock.calls[0][0];
    expect(body.fmt).toBe("csv");
    expect(body.filename).toBe("a");
    expect(body.sheets[0].columns.map((c) => [c.name, c.unit, c.cells])).toEqual([
      ["T", "K", [1, 2, 3]],
      ["R", "Ohm", [10, 20, 30]],
      ["Sample", "", ["a", "b", "c"]],
    ]);
  });

  it("says hidden columns are written too (hiding is view-only), and says nothing when none are hidden", async () => {
    useApp.setState({ datasets: [sheet("a", { hiddenCols: [0] })], activeId: "a", selectedIds: [] });
    vi.mocked(askParams).mockResolvedValue(answer("CSV (comma-separated)"));
    await runExportWorksheet(useApp.getState);
    expect(vi.mocked(exportWorksheetTable).mock.calls[0][0].sheets[0].columns.map((c) => c.name)).toContain("R"); // the hidden column is exported
    expect(useApp.getState().status).toBe('exported "a" as CSV (includes 1 hidden column)');
    useApp.setState({ datasets: [sheet("a")], status: "" });
    await runExportWorksheet(useApp.getState);
    expect(useApp.getState().status).toBe('exported "a" as CSV');
  });

  it("puts several selected sheets into ONE Excel workbook, leaving masked rows out when asked", async () => {
    useApp.setState({ datasets: [sheet("a", { excludedRows: [1] }), sheet("b")], activeId: "a", selectedIds: ["a", "b"] });
    vi.mocked(askParams).mockResolvedValue(answer("Excel workbook (.xlsx)", { skipMasked: true }));
    await runExportWorksheet(useApp.getState);
    expect(exportWorksheetTable).toHaveBeenCalledTimes(1);
    const body = vi.mocked(exportWorksheetTable).mock.calls[0][0];
    expect(body.fmt).toBe("xlsx");
    expect(body.sheets.map((s) => s.name)).toEqual(["a", "b"]);
    expect(body.sheets[0].columns[0].cells).toEqual([1, 3]);
    expect(body.sheets[1].columns[0].cells).toEqual([1, 2, 3]);
  });

  it("puts several selected sheets into ONE PDF, without cell notes (a page has no place for them)", async () => {
    useApp.setState({ datasets: [sheet("a"), sheet("b")], activeId: "a", selectedIds: ["a", "b"] });
    vi.mocked(askParams).mockResolvedValue(answer("PDF table (.pdf)"));
    await runExportWorksheet(useApp.getState);
    expect(exportWorksheetTable).toHaveBeenCalledTimes(1);
    const body = vi.mocked(exportWorksheetTable).mock.calls[0][0];
    expect([body.fmt, body.filename, body.sheets.map((x) => x.name)]).toEqual(["pdf", "worksheets", ["a", "b"]]);
    expect(body.sheets.every((x) => (x.notes ?? []).length === 0)).toBe(true);
  });

  it("exports only the worksheet's selected rows when it passes them", async () => {
    useApp.setState({ datasets: [sheet("a")], activeId: "a", selectedIds: [] });
    vi.mocked(askParams).mockResolvedValue(answer("TSV (tab-separated)"));
    await runExportWorksheet(useApp.getState, { ids: ["a"], rows: [2, 0] });
    const body = vi.mocked(exportWorksheetTable).mock.calls[0][0];
    expect(body.fmt).toBe("tsv");
    expect(body.sheets[0].columns[2].cells).toEqual(["c", "a"]);
  });

  it("writes the values of cell formulas by default and the formulas only on the explicit choice, offered only when the sheet holds one", async () => {
    const withFormula = sheet("f", { data: { ...sheet("f").data, values: [[10, 1], [20, 2], [30, 3]], labels: ["R", "S"], units: ["", ""], metadata: { x_column_name: "T", x_column_unit: "K", __quantized_cell_formulas: { "1": { "0": "=A1*2" } } } } });
    useApp.setState({ datasets: [withFormula, sheet("a")], activeId: "f", selectedIds: [] });
    vi.mocked(askParams).mockResolvedValue(answer("Excel workbook (.xlsx)"));
    await runExportWorksheet(useApp.getState);
    expect(vi.mocked(exportWorksheetTable).mock.calls[0][0].sheets[0].formulas).toEqual([]);
    const field = (vi.mocked(askParams).mock.calls[0][1] as { key: string; default?: unknown; hint?: string }[]).find((f) => f.key === "formulas");
    expect(field).toMatchObject({ default: false });
    expect(field?.hint).toMatch(/no computed values until Excel opens/);
    vi.mocked(askParams).mockResolvedValue(answer("Excel workbook (.xlsx)", { formulas: true }));
    await runExportWorksheet(useApp.getState);
    expect(vi.mocked(exportWorksheetTable).mock.calls[1][0].sheets[0].formulas).toEqual([{ row: 0, col: 2, text: "=B1*2" }]);
    vi.mocked(askParams).mockClear();
    useApp.setState({ activeId: "a" });
    vi.mocked(askParams).mockResolvedValue(answer("Excel workbook (.xlsx)"));
    await runExportWorksheet(useApp.getState);
    expect((vi.mocked(askParams).mock.calls[0][1] as { key: string }[]).some((f) => f.key === "formulas")).toBe(false);
  });

  it("merged cells: the choice is offered only when the sheet has merges, off by default (every value is written), and sends the ranges only when ticked", async () => {
    const merged = sheet("m");
    merged.data.metadata = { ...merged.data.metadata, __quantized_cell_merges: { 0: { 0: "m1", 1: "m1" }, "-1": { 0: "m1", 1: "m1" } } };
    useApp.setState({ datasets: [sheet("a")], activeId: "a", selectedIds: [] });
    vi.mocked(askParams).mockResolvedValue(answer("Excel workbook (.xlsx)"));
    await runExportWorksheet(useApp.getState);
    expect(vi.mocked(askParams).mock.calls[0][1].map((f) => f.key)).not.toContain("mergeCells");
    useApp.setState({ datasets: [merged], activeId: "m", selectedIds: [] });
    await runExportWorksheet(useApp.getState);
    const field = vi.mocked(askParams).mock.calls[1][1].find((f) => f.key === "mergeCells");
    expect(field).toMatchObject({ default: false });
    expect(field?.hint).toMatch(/only the first value/);
    expect(vi.mocked(exportWorksheetTable).mock.calls[1][0].sheets[0].looks).toBeUndefined(); // default: no merged range, every cell's value
    expect(vi.mocked(exportWorksheetTable).mock.calls[1][0].sheets[0].columns[0].cells).toEqual([1, 2, 3]);
    vi.mocked(askParams).mockResolvedValue(answer("Excel workbook (.xlsx)", { mergeCells: true }));
    await runExportWorksheet(useApp.getState);
    expect(vi.mocked(exportWorksheetTable).mock.calls[2][0].sheets[0].looks?.merges).toEqual([[0, 0, 1, 1]]);
  });

  it("does nothing on Cancel", async () => {
    useApp.setState({ datasets: [sheet("a")], activeId: "a", selectedIds: [] });
    vi.mocked(askParams).mockResolvedValue(null);
    await runExportWorksheet(useApp.getState);
    expect(exportWorksheetTable).not.toHaveBeenCalled();
  });
});
