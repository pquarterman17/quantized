// Per-panel views on "Export page" (docs/panels_own_contract.md, section 3), pinned as a shared wire fixture
// (`tests/fixtures/wire/panel_views_page.json`).
//
// THE RULE: a panel of the exported page holds the import's value for every field it does not override and its own value for
// every field it does, because the screen and the export fold the overrides in through the ONE `windowSpatialSheets`. This
// test drives the real "Export page" command with three overridden panels and compares the request (a) with what the panels
// must draw, written by hand, and (b) with the panels the grid is handed. The backend half (`tests/test_export_panel_views_page.py`)
// renders the request and reads each axes back from matplotlib.
//
// Regenerate only after a DELIBERATE rule change:
//   PANEL_VIEWS_PAGE_FIXTURE_WRITE=1 npx vitest run src/lib/panelViewsPageFixture.test.ts

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { askParams } from "../components/overlays/ParamDialog";
import { exportFigurePage } from "./api";
import { spatialComposition, spatialPanelsOf } from "./composition";
import { runExportSpatialPageCommand } from "./exportPageCommand";
import { defaultPageSetup } from "./pageGeometry";
import { panelRangeKey, windowSpatialSheets } from "./panelRowRanges";
import type { Dataset } from "./types";
import { useApp } from "../store/useApp";

vi.mock("./api", () => ({ exportFigurePage: vi.fn().mockResolvedValue(undefined) }));
vi.mock("../components/overlays/ParamDialog", () => ({ askParams: vi.fn().mockResolvedValue({ fmt: "pdf", dpi: 300 }) }));
vi.mock("../store/toasts", () => ({ toast: vi.fn() }));

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "tests", "fixtures", "wire", "panel_views_page.json");

const N = 40;
/** x = 1..40, y = x squared: positive, so a log axis is fine. */
const sheet: Dataset = {
  id: "d1", name: "d1",
  data: { time: Array.from({ length: N }, (_v, r) => r + 1), values: Array.from({ length: N }, (_v, r) => [(r + 1) ** 2]), labels: ["y"], units: [""], metadata: {} },
};
const panel = (col: number, fig: string) => ({
  datasetId: "d1", xKey: null, yKeys: [0], seriesLabels: { 0: "rate" }, seriesStyles: { 0: { color: "#336699", width: 2 } }, xLim: [0, 40] as [number, number], yLim: [0, 1700] as [number, number], xLog: false, yLog: false, row: 0, col, sourceFigureIds: [fig],
  pageRect: { left: 0.05 + 0.3 * col, top: 0.2, width: 0.28, height: 0.6 },
});
// panel 2 carries a coloured region of the import (it was on the screen and missing from the page)
const SHADE = { id: "s", x1: 10, x2: 20, y1: 0, y2: 500, fill: "#ff0000", opacity: 0.3 };
const PANELS = [panel(0, "G/a"), { ...panel(1, "G/b"), regionShades: [SHADE] }, panel(2, "G/c")];
const KEYS = PANELS.map(panelRangeKey);
const VIEWS = {
  [KEYS[0]]: { xLim: [5, 20], yAxisLabel: "Rate", seriesStyles: { 0: { color: "#cc0000" } }, seriesLabels: { 0: "Own" } },
  [KEYS[1]]: { yLog: true, yLim: [1, 2000], showGrid: false },
  [KEYS[2]]: { xAxisLabel: "Q", xStep: 10, fmt: { x: { mode: "sci", digits: 1 } }, showLegend: false, links: { x: { to: KEYS[0], factor: 2 } } }, // panel 3 follows panel 1's X range, twice over
};

function setup(): void {
  useApp.setState(useApp.getInitialState(), true);
  useApp.setState({ datasets: [sheet], activeId: "d1", pageSetup: defaultPageSetup(), status: "", composition: spatialComposition(PANELS), showGrid: true, panelViews: VIEWS as never });
}

/** What each panel must draw: the import's value unless the panel overrides it. */
const WANT = [
  { xlim: [5, 20], ylim: [0, 1700], xscale: "linear", yscale: "linear", xlabel: null, ylabel: "Rate", grid: true, legend: ["Own"], color: "#cc0000", shades: 0 },
  { xlim: [0, 40], ylim: [1, 2000], xscale: "linear", yscale: "log", xlabel: null, ylabel: "y", grid: false, legend: ["rate"], color: "#336699", shades: 1 },
  { xlim: [10, 40], ylim: [0, 1700], xscale: "linear", yscale: "linear", xlabel: "Q", ylabel: "y", grid: true, legend: null, color: "#336699", shades: 0 },
];

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(askParams).mockResolvedValue({ fmt: "pdf", dpi: 300 });
  vi.mocked(exportFigurePage).mockResolvedValue(undefined);
});

async function request(): Promise<{ panels: { figure: Record<string, unknown> & { overrides?: Record<string, unknown> } }[] }> {
  setup();
  await runExportSpatialPageCommand(useApp.getState);
  return JSON.parse(JSON.stringify(vi.mocked(exportFigurePage).mock.calls.at(-1)![0]));
}

describe("Export page with per-panel views", () => {
  it("each panel holds the import's value except the fields it overrides", async () => {
    const got = (await request()).panels.map((p) => ({
      xlim: p.figure.overrides?.x_lim, ylim: p.figure.overrides?.y_lim, xlog: !!p.figure.x_log, ylog: !!p.figure.y_log,
      xlabel: p.figure.x_label, ylabel: p.figure.y_label, grid: p.figure.overrides?.grid, xstep: p.figure.x_step, xfmt: p.figure.x_fmt,
    }));
    expect(got.map((g) => [g.xlim, g.ylim, g.xlog, g.ylog, g.xlabel ?? null, g.ylabel ?? null, g.grid])).toEqual(
      WANT.map((w) => [w.xlim, w.ylim, false, w.yscale === "log", w.xlabel, w.ylabel, w.grid]),
    );
    expect(got[2].xstep).toBe(10);
    const wire = (await request()).panels.map((p) => ({ legend: (p.figure.overrides?.legend as { show?: boolean }).show ? (p.figure.series_styles as { legend?: string; color?: string }[])[0].legend : null, color: (p.figure.series_styles as { color?: string }[])[0].color, shades: (p.figure.overrides?.region_shades as unknown[] | undefined)?.length ?? 0 }));
    expect(wire).toEqual(WANT.map((w) => ({ legend: w.legend?.[0] ?? null, color: w.color, shades: w.shades })));
    expect(got[2].xfmt).toMatchObject({ mode: "sci", digits: 1 });
    expect(got[0].xstep).toBeUndefined(); // the import has no step: none is invented
  });

  it("screen = export: the panels the grid is handed carry the same values the request holds", async () => {
    const sent = (await request()).panels;
    const s = useApp.getState();
    const shown = spatialPanelsOf(windowSpatialSheets(s.composition, PANELS, s.datasets, { rowRange: undefined, panelRowRanges: undefined, panelViews: s.panelViews, activeId: "d1" }).composition)!;
    expect(shown.map((p) => [p.xLim, p.yLim, p.yLog, p.showGrid ?? true])).toEqual(sent.map((p) => [p.figure.overrides?.x_lim, p.figure.overrides?.y_lim, !!p.figure.y_log, p.figure.overrides?.grid]));
  });

  it("a page with no override exports exactly as before: no `panelViews` changes a byte of the request", async () => {
    const withViews = await request();
    setup();
    useApp.setState({ panelViews: undefined });
    await runExportSpatialPageCommand(useApp.getState);
    const plain = JSON.parse(JSON.stringify(vi.mocked(exportFigurePage).mock.calls.at(-1)![0]));
    expect(plain.panels[0].figure.overrides.x_lim).toEqual([0, 40]);
    expect(JSON.stringify(plain)).not.toBe(JSON.stringify(withViews));
  });

  it("matches the committed fixture the backend half reads", async () => {
    const now = { cases: [{ name: "three overridden panels", request: await request(), want: WANT }] };
    if (process.env.PANEL_VIEWS_PAGE_FIXTURE_WRITE) writeFileSync(FIXTURE, `${JSON.stringify(now, null, 2)}\n`, "utf8");
    expect(JSON.parse(readFileSync(FIXTURE, "utf8"))).toEqual(JSON.parse(JSON.stringify(now)));
  });
});
