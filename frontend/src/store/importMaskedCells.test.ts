// Numbers outside a column's displayed rows in Origin come in as masked cells (io/origin_project/outside_rows.py).
// On the wire a blank cell is null, not NaN, so the hidden numbers must be reachable from null cells: through the
// real importFiles, then the store's unmask actions, the worksheet's Copy and the real export command.

import { beforeEach, describe, expect, it, vi } from "vitest";

import { runExportWorksheet } from "../commands/worksheetExport";
import { askParams } from "../components/overlays/ParamDialog";
import { worksheetTsvTable } from "../components/Stage/worksheet/worksheetTable";
import { uploadFile } from "../lib/api";
import { exportWorksheetTable } from "../lib/api/worksheetExport";
import { CELL_MASK_KEY, maskedCount } from "../lib/cellMask";
import { setCellsMasked, unmaskAllCells } from "./cellMask";
import { useApp } from "./useApp";

vi.mock("../lib/api", async (orig) => ({ ...(await orig<Record<string, unknown>>()), uploadFile: vi.fn() }));
vi.mock("../components/overlays/ParamDialog", () => ({ askParams: vi.fn() }));
vi.mock("../lib/api/worksheetExport", () => ({ exportWorksheetTable: vi.fn() }));

/** B = 10..60, displayed rows 3 and 4, exactly as the server sends it. */
const wire = () =>
  JSON.parse(
    JSON.stringify({
      time: [1, 2, 3, 4, 5, 6],
      values: [[null], [null], [30], [40], [null], [null]],
      labels: ["B"],
      units: [""],
      metadata: { x_column_name: "A", origin_book: "Book1", [CELL_MASK_KEY]: { "0": [10, 20, "", "", 50, 60] } },
    }),
  );
const sheet = () => useApp.getState().datasets[0]!;
const column = () => sheet().data.values.map((r) => r[0] ?? null).map((v) => (Number.isNaN(v) ? null : v));

beforeEach(async () => {
  vi.clearAllMocks();
  useApp.setState({ datasets: [], folders: [], workbooks: [], activeId: null, selectedIds: [], history: [], future: [], status: "" });
  vi.mocked(uploadFile).mockResolvedValue(wire());
  await useApp.getState().importFiles([new File(["x"], "p.opj")]);
  expect(useApp.getState().datasets).toHaveLength(1);
});

describe("masked cells of a fresh import", () => {
  it("are counted as masked", () => {
    expect(column()).toEqual([null, null, 30, 40, null, null]);
    expect(maskedCount(sheet().data)).toBe(4);
  });

  it("one cell can be unmasked", () => {
    expect(setCellsMasked(sheet().id, [{ row: 1, col: 0 }], false)).toBe(1);
    expect(column()).toEqual([null, 20, 30, 40, null, null]);
    expect(maskedCount(sheet().data)).toBe(3);
  });

  it("all cells can be unmasked, in one undo step", () => {
    expect(unmaskAllCells(sheet().id)).toBe(4);
    expect(column()).toEqual([10, 20, 30, 40, 50, 60]);
    expect(maskedCount(sheet().data)).toBe(0);
    useApp.getState().undo();
    expect(maskedCount(sheet().data)).toBe(4);
  });

  it("Copy writes the hidden numbers", () => {
    expect(worksheetTsvTable(sheet(), [0, 1, 2, 3, 4, 5]).data.map((r) => r[1])).toEqual(["10", "20", "30", "40", "50", "60"]);
  });

  it.each([
    [false, [10, 20, 30, 40, 50, 60]],
    [true, [null, null, 30, 40, null, null]],
  ])("worksheet export, leaving masked out = %s", async (skipMasked, cells) => {
    vi.mocked(askParams).mockResolvedValue({ format: "CSV (comma-separated)", header: true, comments: false, labelRows: false, skipMasked } as never);
    await runExportWorksheet(useApp.getState, { ids: [sheet().id] } as never);
    const sent = vi.mocked(exportWorksheetTable).mock.calls[0]![0];
    expect(sent.sheets[0]!.columns[1]!.cells).toEqual(cells);
  });
});
