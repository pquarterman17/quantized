// Arrange panels on "Export page" (docs/panels_own_contract.md, section 11), pinned as a shared wire fixture
// (`tests/fixtures/wire/panel_place_page.json`).
//
// THE RULE: the frame a panel is placed at is the `page_rect` the page request carries, and the panels the screen is handed hold the same
// rect, because both read the ONE `windowSpatialSheets`. The page here has a flush stack of two panels sharing X (a over b), a panel
// beside it (c) and an inset in a: b is moved off the stack (so a draws its own X axis and b its own), c is resized, a is moved and its
// inset follows. The backend half (`tests/test_export_panel_place_page.py`) renders the request and reads every axes box back from matplotlib.
//
// Regenerate only after a DELIBERATE rule change:
//   PANEL_PLACE_PAGE_FIXTURE_WRITE=1 npx vitest run src/lib/panelPlacePageFixture.test.ts

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { askParams } from "../components/overlays/ParamDialog";
import { exportFigurePage } from "./api";
import { spatialComposition, spatialPanelsOf } from "./composition";
import { runExportSpatialPageCommand } from "./exportPageCommand";
import type { SpatialPanel } from "./multipanel";
import { defaultPageSetup } from "./pageGeometry";
import { panelRangeKey, windowSpatialSheets } from "./panelRowRanges";
import type { Dataset } from "./types";
import { useApp } from "../store/useApp";

vi.mock("./api", () => ({ exportFigurePage: vi.fn().mockResolvedValue(undefined) }));
vi.mock("../components/overlays/ParamDialog", () => ({ askParams: vi.fn().mockResolvedValue({ fmt: "pdf", dpi: 300 }) }));
vi.mock("../store/toasts", () => ({ toast: vi.fn() }));

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "tests", "fixtures", "wire", "panel_place_page.json");

const N = 40;
const sheet: Dataset = {
  id: "d1", name: "d1",
  data: { time: Array.from({ length: N }, (_v, r) => r + 1), values: Array.from({ length: N }, (_v, r) => [(r + 1) ** 2]), labels: ["y"], units: [""], metadata: {} },
};
const panel = (fig: string, row: number, col: number, r: [number, number, number, number], extra: Partial<SpatialPanel> = {}): SpatialPanel => ({
  datasetId: "d1", xKey: null, yKeys: [0], seriesLabels: { 0: fig }, xLim: [0, 40], yLim: [0, 1700], xLog: false, yLog: false, row, col, sourceFigureIds: [fig],
  pageRect: { left: r[0], top: r[1], width: r[2], height: r[3] }, pageAspect: 1.5, ...extra,
});
const PANELS = [
  panel("G/a", 0, 0, [0.1, 0.1, 0.4, 0.3]),
  panel("G/b", 1, 0, [0.1, 0.4, 0.4, 0.3]),
  panel("G/c", 0, 1, [0.6, 0.1, 0.3, 0.6]),
  panel("G/i", 0, 0, [0.15, 0.12, 0.12, 0.1], { inset: { parent: 0 } }),
];
const KEYS = PANELS.map(panelRangeKey);
const VIEWS = {
  [KEYS[0]]: { place: [0.2, 0.15, 0.2, 0.15] }, // moved and resized to half the width and height: its inset follows
  [KEYS[1]]: { place: [0.1, 0.55, 0.4, 0.3] }, // moved down: it leaves the stack
  [KEYS[2]]: { place: [0.6, 0.1, 0.35, 0.4] }, // resized
};

/** What the page must hold: each frame as a page fraction, whether its X numbers are hidden, and whether it is an inset (painted above). */
const WANT = [
  { page_rect: [0.2, 0.15, 0.2, 0.15], hide_x: false, inset: false },
  { page_rect: [0.1, 0.55, 0.4, 0.3], hide_x: false, inset: false },
  { page_rect: [0.6, 0.1, 0.35, 0.4], hide_x: false, inset: false },
  { page_rect: [0.225, 0.16, 0.06, 0.05], hide_x: false, inset: true },
];

function setup(views: unknown): void {
  useApp.setState(useApp.getInitialState(), true);
  useApp.setState({ datasets: [sheet], activeId: "d1", pageSetup: defaultPageSetup(), status: "", composition: spatialComposition(PANELS), panelViews: views as never });
}
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(askParams).mockResolvedValue({ fmt: "pdf", dpi: 300 });
  vi.mocked(exportFigurePage).mockResolvedValue(undefined);
});
type Wire = { panels: { page_rect: number[]; hide_x?: boolean }[] };
async function request(views: unknown): Promise<Wire> {
  setup(views);
  await runExportSpatialPageCommand(useApp.getState);
  return JSON.parse(JSON.stringify(vi.mocked(exportFigurePage).mock.calls.at(-1)![0]));
}

describe("Export page with placed panels", () => {
  it("every frame is sent at its place; the stack that lost a panel draws an X axis on each", async () => {
    const got = (await request(VIEWS)).panels;
    got.forEach((p, i) => {
      WANT[i].page_rect.forEach((v, j) => expect(p.page_rect[j]).toBeCloseTo(v, 9));
      expect(!!p.hide_x).toBe(WANT[i].hide_x);
    });
  });

  it("the import's stack, untouched, still hides the upper panel's X numbers", async () => {
    const got = (await request(null)).panels;
    expect(got.map((p) => !!p.hide_x)).toEqual([true, false, false, false]);
    expect(got[0].page_rect).toEqual([0.1, 0.1, 0.4, 0.3]);
  });

  it("screen = export: the panels the stage is handed hold the rects the request holds", async () => {
    const sent = (await request(VIEWS)).panels;
    const s = useApp.getState();
    const shown = spatialPanelsOf(windowSpatialSheets(s.composition, PANELS, s.datasets, { rowRange: undefined, panelRowRanges: undefined, panelViews: s.panelViews, activeId: "d1" }).composition)!;
    shown.forEach((p, i) => [p.pageRect!.left, p.pageRect!.top, p.pageRect!.width, p.pageRect!.height].forEach((v, j) => expect(v).toBeCloseTo(sent[i].page_rect[j], 12)));
  });

  it("an untouched page exports byte for byte as before: panelViews without a place changes nothing", async () => {
    const plain = JSON.stringify(await request(null));
    const noPlace = JSON.parse(JSON.stringify(await request({ [KEYS[2]]: { place: [9, 9, 9, 9] } }))); // an invalid place is ignored: Origin's frame
    expect(JSON.stringify(noPlace)).toBe(plain);
  });

  it("matches the committed fixture the backend half reads", async () => {
    const now = { cases: [{ name: "a stack that loses a panel, a resize, a moved parent with its inset", request: await request(VIEWS), want: WANT }] };
    if (process.env.PANEL_PLACE_PAGE_FIXTURE_WRITE) writeFileSync(FIXTURE, `${JSON.stringify(now, null, 2)}\n`, "utf8");
    expect(JSON.parse(readFileSync(FIXTURE, "utf8"))).toEqual(JSON.parse(JSON.stringify(now)));
  });
});
