// Per-panel row windows on "Export page" (ROW_RANGE_CONTRACT 3.6 P5), pinned as a shared wire fixture
// (`tests/fixtures/wire/row_range_panel_page.json`; siblings: `row_range_panels.json`, `row_range_figure.json`).
//
// THE RULE: the page export holds, for each panel, exactly the rows that panel draws on screen: its own window if it has one,
// else the plot's window when the panel is on the plot's sheet, else every row. Screen and export cut through the one
// `windowSpatialSheets`, and a window that does not fit refuses through the one `spatialWindowRefusals`. This test drives
// the real "Export page" command and compares each panel with (a) a plain selection of the sheet's rows written by hand and
// (b) the sheets the grid is handed. The backend half (`tests/test_export_row_range_panel_page.py`) renders the request and
// compares each drawn line with a numpy selection.
//
// Regenerate only after a DELIBERATE rule change:
//   ROW_RANGE_PANEL_PAGE_FIXTURE_WRITE=1 npx vitest run src/lib/rowRangePanelPageFixture.test.ts

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { askParams } from "../components/overlays/ParamDialog";
import { exportFigurePage } from "./api";
import { spatialComposition } from "./composition";
import { runExportSpatialPageCommand } from "./exportPageCommand";
import { defaultPageSetup } from "./pageGeometry";
import { panelRangeKey, spatialWindowRefusals, windowSpatialSheets } from "./panelRowRanges";
import type { Dataset } from "./types";
import { useApp } from "../store/useApp";

vi.mock("./api", () => ({ exportFigurePage: vi.fn().mockResolvedValue(undefined) }));
vi.mock("../components/overlays/ParamDialog", () => ({ askParams: vi.fn().mockResolvedValue({ fmt: "pdf", dpi: 300 }) }));
vi.mock("../store/toasts", () => ({ toast: vi.fn() }));

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "tests", "fixtures", "wire", "row_range_panel_page.json");

const N = 200;
/** Sheet d1: x = row, y = 2 * row. Sheet d2: x = row, y = 3 * row + 1. */
const sheet = (id: string, a: number, b: number): Dataset => ({
  id, name: id,
  data: { time: Array.from({ length: N }, (_v, r) => r), values: Array.from({ length: N }, (_v, r) => [a * r + b]), labels: ["y"], units: [""], metadata: {} },
});
const panel = (datasetId: string, col: number, fig: string) => ({
  datasetId, xKey: null, yKeys: [0], xLim: [0, 1] as [number, number], yLim: [1, 2] as [number, number], xLog: false, yLog: false, row: 0, col, sourceFigureIds: [fig],
  pageRect: { left: 0.05 + 0.3 * col, top: 0.2, width: 0.28, height: 0.6 },
});
const PANELS = [panel("d1", 0, "G/a"), panel("d1", 1, "G/b"), panel("d2", 2, "G/c")];
const KEYS = PANELS.map(panelRangeKey);
const rowsIn = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_v, i) => from + i);

function setup(extra: Record<string, unknown>): void {
  useApp.setState(useApp.getInitialState(), true);
  useApp.setState({
    datasets: [sheet("d1", 2, 0), sheet("d2", 3, 1)], activeId: "d1", pageSetup: defaultPageSetup(), status: "",
    composition: spatialComposition(PANELS), excludedDisplay: "hide", ...extra,
  });
}

interface Built { name: string; request: unknown; want: { panels: { x: number[]; y: number[] }[] } }
const CASES: { name: string; run: () => Promise<Built> }[] = [
  {
    name: "panel 3 (sheet d2) holds its own rows 21-44, panel 2 (sheet d1) its own rows 6-10 over the plot's rows 1-100, panel 1 the plot's rows",
    async run() {
      setup({ rowRange: { from: 0, to: 99 }, panelRowRanges: { [KEYS[2]]: { from: 20, to: 43 }, [KEYS[1]]: { from: 5, to: 9 } } });
      await runExportSpatialPageCommand(useApp.getState);
      const request = vi.mocked(exportFigurePage).mock.calls.at(-1)![0];
      const want = [rowsIn(0, 99), rowsIn(5, 9), rowsIn(20, 43)];
      return { name: this.name, request: JSON.parse(JSON.stringify(request)), want: { panels: want.map((rs, i) => ({ x: rs, y: rs.map((r) => (i < 2 ? 2 * r : 3 * r + 1)) })) } };
    },
  },
];

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(askParams).mockResolvedValue({ fmt: "pdf", dpi: 300 });
  vi.mocked(exportFigurePage).mockResolvedValue(undefined);
});

describe("Export page with per-panel row windows", () => {
  it("each panel holds exactly the rows it draws: its own window, else the plot's on the plot's sheet, else every row", async () => {
    const { request, want } = await CASES[0].run();
    const panels = (request as { panels: { figure: { dataset: { time: number[]; values: number[][] } } }[] }).panels;
    expect(panels.map((p) => ({ x: p.figure.dataset.time, y: p.figure.dataset.values.map((v) => v[0]) }))).toEqual(want.panels);
  });

  it("with no window of its own a panel on another sheet exports every row, and the plot's window never carries to it", async () => {
    setup({ rowRange: { from: 0, to: 9 } });
    await runExportSpatialPageCommand(useApp.getState);
    const panels = vi.mocked(exportFigurePage).mock.calls[0][0].panels;
    expect(panels.map((p) => p.figure.dataset.time.length)).toEqual([10, 10, N]);
  });

  it("screen = export: the grid is handed the same rows the request holds", async () => {
    const { request } = await CASES[0].run();
    const { sheets, composition } = windowSpatialSheets(useApp.getState().composition, PANELS, useApp.getState().datasets, { rowRange: useApp.getState().rowRange, panelRowRanges: useApp.getState().panelRowRanges, activeId: "d1" });
    const cut = (composition as unknown as { panels: { datasetId: string }[] }).panels.map((p) => sheets.find((d) => d.id === p.datasetId)!.data.time);
    expect((request as { panels: { figure: { dataset: { time: number[] } } }[] }).panels.map((p) => p.figure.dataset.time)).toEqual(cut);
  });

  it("a window the panel's sheet does not hold refuses the export and exports nothing, with the predicate the grid reports", async () => {
    setup({ panelRowRanges: { [KEYS[2]]: { from: 20, to: 999 } } });
    await runExportSpatialPageCommand(useApp.getState);
    expect(exportFigurePage).not.toHaveBeenCalled();
    expect(useApp.getState().status).toMatch(/export page: panel 3 row range: rows 21-1,?000 is beyond the worksheet's 200 rows/);
    const s = useApp.getState();
    expect(spatialWindowRefusals(PANELS, s.datasets, { rowRange: s.rowRange, panelRowRanges: s.panelRowRanges, activeId: s.activeId })).toEqual([expect.stringMatching(/^panel 3 row range: /)]);
  });

  it("an unreadable entry (not a window at all) refuses too, never exports every row", async () => {
    setup({ panelRowRanges: { [KEYS[2]]: "rows 21-44" } });
    await runExportSpatialPageCommand(useApp.getState);
    expect(exportFigurePage).not.toHaveBeenCalled();
    expect(useApp.getState().status).toMatch(/panel 3 row range: The row range is not valid/);
  });

  it("matches the committed fixture the backend half reads", async () => {
    const now = { cases: [await CASES[0].run()] };
    if (process.env.ROW_RANGE_PANEL_PAGE_FIXTURE_WRITE) writeFileSync(FIXTURE, `${JSON.stringify(now, null, 2)}\n`, "utf8");
    expect(JSON.parse(readFileSync(FIXTURE, "utf8"))).toEqual(JSON.parse(JSON.stringify(now)));
  });
});
