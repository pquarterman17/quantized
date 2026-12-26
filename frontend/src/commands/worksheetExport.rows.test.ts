// Row scope of the worksheet export (usability U5): with a worksheet filter hiding rows the dialog says how many,
// and "Leave out filtered rows" writes only the rows the filter keeps. Real store, real filter mask
// (lib/rowstate.filteredOutSet); only the dialog and the file download are doubled.

import { beforeEach, describe, expect, it, vi } from "vitest";

import { askParams } from "../components/overlays/ParamDialog";
import { exportWorksheetTable } from "../lib/api/worksheetExport";
import type { Dataset } from "../lib/types";
import { useApp } from "../store/useApp";
import { runExportWorksheet } from "./worksheetExport";

vi.mock("../components/overlays/ParamDialog", () => ({ askParams: vi.fn() }));
vi.mock("../lib/api/worksheetExport", () => ({ exportWorksheetTable: vi.fn() }));

const sheet = (id: string, filtered: boolean): Dataset => ({
  id, name: `${id}.csv`,
  ...(filtered ? { filter: [{ col: 0, kind: "range", min: 3 }] } : {}),
  data: { time: [1, 2, 3, 4, 5], values: [[1], [2], [3], [4], [5]], labels: ["R"], units: ["Ohm"], metadata: { x_column_name: "T", x_column_unit: "K" } },
} as unknown as Dataset);

const FORMATS = { csv: "CSV (comma-separated)", xlsx: "Excel workbook (.xlsx)" } as const;
function answer(format: keyof typeof FORMATS, skipFiltered?: boolean) {
  vi.mocked(askParams).mockImplementation(async () => ({ format: FORMATS[format], header: true, skipMasked: false, skipDisregard: false, ...(skipFiltered === undefined ? {} : { skipFiltered }) }));
}
const dialog = () => vi.mocked(askParams).mock.calls[0]!;
const written = () => vi.mocked(exportWorksheetTable).mock.calls.map((c) => c[0].sheets.map((x) => x.columns[0]!.cells));

beforeEach(() => {
  vi.mocked(exportWorksheetTable).mockReset().mockResolvedValue(undefined);
  vi.mocked(askParams).mockReset();
  useApp.setState({
    datasets: [sheet("f", true), sheet("p", false)], selectedIds: [], activeId: "f", status: "", staleDatasets: [], analysisResults: [],
    resolveDataset: async (id: string) => useApp.getState().datasets.find((d) => d.id === id),
  });
});

/** The dialog's live "what will be written" line, as the answers stand by default. */
function summaryOf(call: number): string {
  const fields = vi.mocked(askParams).mock.calls[call]![1];
  return fields.find((f) => f.key === "what")!.preview!(Object.fromEntries(fields.map((f) => [f.key, f.default])));
}

describe("worksheet export row scope", () => {
  it("states the row count and what the filter hides, and offers the checkbox (default off)", async () => {
    answer("csv");
    await runExportWorksheet(useApp.getState);
    expect(summaryOf(0)).toContain("5 rows; a filter hides 2 (fits use 3).");
    const box = dialog()[1].find((f) => f.key === "skipFiltered")!;
    expect(box.label).toBe("Leave out filtered rows");
    expect(box.type).toBe("boolean");
    expect(box.default).toBe(false);
  });

  it("checkbox off: every row is written, in CSV and XLSX", async () => {
    for (const fmt of ["csv", "xlsx"] as const) {
      vi.mocked(exportWorksheetTable).mockClear();
      answer(fmt, false);
      await runExportWorksheet(useApp.getState);
      expect(written()).toEqual([[[1, 2, 3, 4, 5]]]);
    }
  });

  it("checkbox on: only the rows the filter keeps, in CSV and XLSX, and the status line says so", async () => {
    for (const fmt of ["csv", "xlsx"] as const) {
      vi.mocked(exportWorksheetTable).mockClear();
      answer(fmt, true);
      await runExportWorksheet(useApp.getState);
      expect(written()).toEqual([[[3, 4, 5]]]);
      expect(useApp.getState().status).toContain("2 filtered rows left out");
    }
  });

  it("no filter: no scope line, no checkbox, and the status line has no row note", async () => {
    useApp.setState({ activeId: "p" });
    answer("csv");
    await runExportWorksheet(useApp.getState);
    expect(summaryOf(0)).not.toContain("a filter hides");
    expect(dialog()[1].some((f) => f.key === "skipFiltered")).toBe(false);
    expect(useApp.getState().status).not.toContain("filtered");
    expect(written()).toEqual([[[1, 2, 3, 4, 5]]]);
  });

  it("several sheets: the line names the filtered sheet only", async () => {
    useApp.setState({ selectedIds: ["f", "p"] });
    answer("xlsx", true);
    await runExportWorksheet(useApp.getState);
    expect(summaryOf(0)).toContain('"f.csv": 5 rows; a filter hides 2 (fits use 3).');
    expect(summaryOf(0)).not.toContain('"p.csv"');
    expect(written()).toEqual([[[3, 4, 5], [1, 2, 3, 4, 5]]]);
  });
});
