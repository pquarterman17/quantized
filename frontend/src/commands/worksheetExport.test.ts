// "Export worksheet…" (worksheet audit #8): the sheet goes out with every
// column — text included — in the chosen format; several selected sheets
// become one Excel workbook (a tab each); masked rows and Disregard columns
// are left out only when asked.

import { beforeEach, describe, expect, it, vi } from "vitest";

import { askParams } from "../components/overlays/ParamDialog";
import { exportWorksheetTable } from "../lib/api/worksheetExport";
import { askConfirm } from "../store/confirmDialog";
import type { Dataset } from "../lib/types";
import { useApp } from "../store/useApp";
import { runExportWorksheet } from "./worksheetExport";

vi.mock("../components/overlays/ParamDialog", () => ({ askParams: vi.fn() }));
vi.mock("../lib/api/worksheetExport", () => ({ exportWorksheetTable: vi.fn() }));
vi.mock("../store/confirmDialog", () => ({ askConfirm: vi.fn() }));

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

const realResolve = useApp.getState().resolveDataset;

const answer = (format: string, more: Record<string, boolean> = {}) => ({
  format, header: true, skipMasked: false, skipDisregard: false, ...more,
});

beforeEach(() => {
  vi.mocked(exportWorksheetTable).mockReset().mockResolvedValue(undefined);
  vi.mocked(askParams).mockReset();
  vi.mocked(askConfirm).mockReset();
  useApp.setState({ resolveDataset: realResolve });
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
    expect(useApp.getState().status).toBe('exported "a" as a.csv (includes 1 hidden column)');
    useApp.setState({ datasets: [sheet("a")], status: "" });
    await runExportWorksheet(useApp.getState);
    expect(useApp.getState().status).toBe('exported "a" as a.csv');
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
    const withFormula = sheet("f", { data: { ...sheet("f").data, values: [[10, 20], [20, 2], [30, 3]], labels: ["R", "S"], units: ["", ""], metadata: { x_column_name: "T", x_column_unit: "K", __quantized_cell_formulas: { "1": { "0": "=A1*2" } } } } });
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
    expect(useApp.getState().status).toContain("; 1 live formula");
    vi.mocked(askParams).mockClear();
    useApp.setState({ activeId: "a" });
    vi.mocked(askParams).mockResolvedValue(answer("Excel workbook (.xlsx)"));
    await runExportWorksheet(useApp.getState);
    expect((vi.mocked(askParams).mock.calls[0][1] as { key: string }[]).some((f) => f.key === "formulas")).toBe(false);
  });

  it("formulas are judged on the file's own cells, and the message says how many keep their value and why (SC1)", async () => {
    const timed = sheet("t", {
      columnProps: { 0: { format: { kind: "time", digits: 0, pattern: "HH:MM:SS" } } },
      data: { ...sheet("t").data, values: [[3600, 7200], [20, 40], [30, 60]], labels: ["R", "S"], units: ["", ""], metadata: { __quantized_cell_formulas: { "1": { "0": "=A1*2", "1": "=2*20" } } } },
    });
    const before = JSON.stringify(timed);
    useApp.setState({ datasets: [timed], activeId: "t", selectedIds: [] });
    vi.mocked(askParams).mockResolvedValue(answer("Excel workbook (.xlsx)", { formulas: true }));
    await runExportWorksheet(useApp.getState);
    const sent = vi.mocked(exportWorksheetTable).mock.calls[0][0].sheets[0];
    expect(sent.formulas).toEqual([{ row: 1, col: 2, text: "=2*20" }]);
    expect(sent.columns[2].cells[0]).toBe(7200);
    expect(useApp.getState().status).toContain("; 1 live formula, 1 written as a value (1: reads a column written as dates, times or text)");
    expect(JSON.stringify(useApp.getState().datasets[0])).toBe(before);
  });

  it("formulas with merged cells: a formula over a cell the merge drops keeps its value only when cells are merged in the file", async () => {
    const merged = sheet("m", { data: { ...sheet("m").data, values: [[1, 0], [2, 4], [3, 0]], labels: ["R", "S"], units: ["", ""], metadata: { __quantized_cell_formulas: { "1": { "1": "=A2*2" } }, __quantized_cell_merges: { 0: { 0: "m1", 1: "m1" } } } } });
    useApp.setState({ datasets: [merged], activeId: "m", selectedIds: [] });
    for (const [mergeCells, n] of [[true, 0], [false, 1]] as const) {
      vi.mocked(askParams).mockResolvedValue(answer("Excel workbook (.xlsx)", { formulas: true, mergeCells }));
      await runExportWorksheet(useApp.getState);
      expect(vi.mocked(exportWorksheetTable).mock.lastCall![0].sheets[0].formulas).toHaveLength(n);
    }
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

  describe("a selected sheet that cannot be resolved", () => {
    /** a, b, c selected; "b" fails to load (undefined) unless `fail` says otherwise. */
    function setup(fail: (id: string) => Promise<Dataset | undefined> = async () => undefined) {
      const sheets = [sheet("a"), sheet("b"), sheet("c")];
      const resolveDataset = vi.fn(async (id: string) => (id === "b" ? fail(id) : useApp.getState().datasets.find((d) => d.id === id)));
      useApp.setState({ datasets: sheets, activeId: "a", selectedIds: ["a", "b", "c"], resolveDataset, status: "" });
      vi.mocked(askParams).mockResolvedValue(answer("Excel workbook (.xlsx)"));
      return resolveDataset;
    }

    it("all sheets resolve: no question, one workbook, the status names the sheets and where", async () => {
      useApp.setState({ datasets: [sheet("a"), sheet("b")], activeId: "a", selectedIds: ["a", "b"] });
      vi.mocked(askParams).mockResolvedValue(answer("Excel workbook (.xlsx)"));
      await runExportWorksheet(useApp.getState);
      expect(askConfirm).not.toHaveBeenCalled();
      expect(vi.mocked(exportWorksheetTable).mock.calls[0][0].sheets.map((x) => x.name)).toEqual(["a", "b"]);
      expect(useApp.getState().status).toBe('exported 2 worksheets ("a", "b") as worksheets.xlsx');
    });

    it("names the sheet and the reason, writes nothing before the answer, then exports exactly the others", async () => {
      setup();
      let written = -1;
      vi.mocked(askConfirm).mockImplementation(async () => {
        written = vi.mocked(exportWorksheetTable).mock.calls.length; // what had been written when the question was asked
        return true;
      });
      await runExportWorksheet(useApp.getState);
      expect(written).toBe(0);
      const [title, message, label] = vi.mocked(askConfirm).mock.calls[0];
      expect(title).toBe("1 worksheet cannot be exported");
      expect(message).toContain('"b.csv" was not exported: its data could not be loaded.');
      expect(message).toContain('Included (2): "a.csv", "c.csv"');
      expect(message).toContain('Left out (1): "b.csv"');
      expect(label).toBe("Export the 2 others");
      expect(exportWorksheetTable).toHaveBeenCalledTimes(1);
      const body = vi.mocked(exportWorksheetTable).mock.calls[0][0];
      expect(body.sheets.map((x) => [x.name, x.columns.map((c) => c.name)])).toEqual([["a", ["T", "R", "Sample"]], ["c", ["T", "R", "Sample"]]]);
      expect(useApp.getState().status).toBe('exported 2 worksheets ("a", "c") as worksheets.xlsx; left out: "b.csv"');
    });

    it("reports a sheet that throws while loading, with its reason", async () => {
      setup(async () => { throw new Error("network drive offline"); });
      vi.mocked(askConfirm).mockResolvedValue(false);
      await runExportWorksheet(useApp.getState);
      expect(vi.mocked(askConfirm).mock.calls[0][1]).toContain("its data could not be loaded (network drive offline)");
    });

    it("Cancel writes nothing", async () => {
      setup();
      vi.mocked(askConfirm).mockResolvedValue(false);
      await runExportWorksheet(useApp.getState);
      expect(exportWorksheetTable).not.toHaveBeenCalled();
      expect(useApp.getState().status).toBe("worksheet export cancelled; nothing was written");
    });

    it("a sheet already deleted from the project is named as such", async () => {
      useApp.setState({ datasets: [sheet("a")], activeId: "a", selectedIds: [] });
      vi.mocked(askParams).mockResolvedValue(answer("CSV (comma-separated)"));
      vi.mocked(askConfirm).mockResolvedValue(true);
      await runExportWorksheet(useApp.getState, { ids: ["a", "gone"] });
      expect(vi.mocked(askConfirm).mock.calls[0][1]).toContain('"gone" was not exported: it is no longer in the project.');
      expect(vi.mocked(exportWorksheetTable).mock.calls.map((c) => c[0].filename)).toEqual(["a"]);
    });

    it("when nothing resolves there is no question and no file, just the reason", async () => {
      useApp.setState({ datasets: [sheet("a")], activeId: "a", selectedIds: ["a"], resolveDataset: async () => undefined });
      vi.mocked(askParams).mockResolvedValue(answer("CSV (comma-separated)"));
      await runExportWorksheet(useApp.getState);
      expect(askConfirm).not.toHaveBeenCalled();
      expect(exportWorksheetTable).not.toHaveBeenCalled();
      expect(useApp.getState().status).toBe('worksheet export failed: "a.csv" was not exported: its data could not be loaded.');
    });

    it("a sheet removed after the check (while the question is open) is reported and asked about again", async () => {
      setup();
      vi.mocked(askConfirm).mockImplementationOnce(async () => {
        useApp.setState({ datasets: useApp.getState().datasets.filter((d) => d.id !== "c") }); // c vanishes while the user reads the question
        return true;
      }).mockResolvedValueOnce(true);
      await runExportWorksheet(useApp.getState);
      expect(askConfirm).toHaveBeenCalledTimes(2);
      const second = vi.mocked(askConfirm).mock.calls[1];
      expect(second[0]).toBe("2 worksheets cannot be exported");
      expect(second[1]).toContain('"c.csv" was not exported: it is no longer in the project.');
      expect(second[2]).toBe("Export the 1 other");
      expect(vi.mocked(exportWorksheetTable).mock.calls.map((c) => c[0].sheets.map((x) => x.name))).toEqual([["a"]]);
    });

    it("a sheet removed while an otherwise fully loaded selection resolves is not dropped silently", async () => {
      const resolveDataset = async (id: string) => {
        if (id === "b") useApp.setState({ datasets: useApp.getState().datasets.filter((d) => d.id !== "a") }); // a vanishes mid-resolve
        return sheet(id);
      };
      useApp.setState({ datasets: [sheet("a"), sheet("b")], activeId: "a", selectedIds: ["a", "b"], resolveDataset });
      vi.mocked(askParams).mockResolvedValue(answer("Excel workbook (.xlsx)"));
      vi.mocked(askConfirm).mockResolvedValue(false);
      await runExportWorksheet(useApp.getState);
      expect(vi.mocked(askConfirm).mock.calls[0][1]).toContain('"a.csv" was not exported: it is no longer in the project.');
      expect(exportWorksheetTable).not.toHaveBeenCalled();
    });
  });
});
