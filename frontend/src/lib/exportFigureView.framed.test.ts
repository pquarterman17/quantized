// browser-look37 B2: Plot > Export figure... on a multi-panel page whose PAGE SIZE did not decode (SOP_meas Graph4) used to
// open the flat quick dialog, which exports one plot; "Export page" refuses such a page. Export figure now sends the
// whole page, the panels at the decoded frames' layout, on the figure size the dialog answered; Export page still
// refuses. The dialog is mocked; everything else (view router, lazy command, request builder) is real.
import { beforeEach, describe, expect, it, vi } from "vitest";

import { exportFigurePage } from "./api";
import { spatialComposition } from "./composition";
import { pageSetupFromDecoded } from "./pageGeometry";
import { runExportSpatialPageCommand } from "./exportPageCommand";
import { runExportFigureView } from "./exportFigureView";
import { computePanelLayout } from "./originPanels";
import type { SpatialPanel } from "./multipanel";
import { usePendingOps } from "../store/pendingOps";
import { useApp } from "../store/useApp";

vi.mock("./api", async (orig) => ({ ...(await orig<typeof import("./api")>()), exportFigurePage: vi.fn().mockResolvedValue(undefined) }));
const ask = vi.hoisted(() => vi.fn());
vi.mock("../components/overlays/ParamDialog", () => ({ askParams: ask }));

const FRAMES = [
  { left: 186, top: 148, right: 1084, bottom: 1046 }, // SOP_meas Graph4: a scatter ...
  { left: 186, top: 1271, right: 1084, bottom: 1507 }, // ... over its histogram strip
];

function seed(page: { width: number; height: number } | null = null): void {
  const layout = computePanelLayout(FRAMES, page);
  const panels = FRAMES.map((_, i): SpatialPanel => ({
    datasetId: "d1", xKey: null, yKeys: [0], xLim: [0, 2], yLim: [1, 3], xLog: false, yLog: false,
    row: layout.placements[i].row, col: layout.placements[i].col,
    frameRect: layout.placements[i].rect, layoutAspect: layout.aspectRatio,
    ...(page ? { pageRect: { left: FRAMES[i].left / page.width, top: FRAMES[i].top / page.height,
      width: (FRAMES[i].right - FRAMES[i].left) / page.width, height: (FRAMES[i].bottom - FRAMES[i].top) / page.height } } : {}),
  }));
  useApp.setState({
    datasets: [{ id: "d1", name: "book", data: { time: [0, 1, 2], values: [[1], [2], [3]], labels: ["s"], units: [""], metadata: {} } }],
    activeId: "d1", composition: spatialComposition(panels), pageSetup: pageSetupFromDecoded(page), status: "",
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  usePendingOps.setState({ ops: [] });
  ask.mockResolvedValue({ fmt: "png", dpi: 300, width: 4, height: 6, unit: "in", greyscale: false });
  seed();
});

describe("Export figure on a page without a decoded size", () => {
  it("exports every panel at the frames' layout on the answered figure size", async () => {
    await runExportFigureView(useApp.getState);
    expect(exportFigurePage).toHaveBeenCalledTimes(1); // the awaited view runs the whole export
    const spec = vi.mocked(exportFigurePage).mock.calls[0][0];
    expect([spec.width_in, spec.height_in]).toEqual([4, 6]);
    expect(spec.panels).toHaveLength(2);
    const [a, b] = spec.panels.map((p) => p.page_rect!);
    expect(b[3] / a[3]).toBeCloseTo(236 / 898, 9); // the strip keeps its decoded share of the scatter's height
    expect(a[0]).toBeCloseTo(b[0], 12); // one column
    expect(spec.fmt).toBe("png");
    expect(String(ask.mock.calls[0][0])).toBe("Export figure");
  });

  it("derives the figure from the layout when the size is left blank", async () => {
    ask.mockResolvedValue({ fmt: "pdf", dpi: 300, width: "", height: "", unit: "in", greyscale: false });
    await runExportFigureView(useApp.getState);
    expect(exportFigurePage).toHaveBeenCalledTimes(1); // the awaited view runs the whole export
    const spec = vi.mocked(exportFigurePage).mock.calls[0][0];
    expect(spec.width_in).toBeGreaterThan(0);
    expect(spec.height_in).toBeGreaterThan(0);
    expect(spec.panels.every((p) => p.page_rect!.every((v) => v >= 0 && v <= 1))).toBe(true);
  });

  it("Export page keeps refusing the same page and says why: no page size, so no panel position, the frames decoded", async () => {
    await runExportSpatialPageCommand(useApp.getState);
    expect(exportFigurePage).not.toHaveBeenCalled();
    const msg = useApp.getState().status;
    expect(msg).toContain("this page's size did not decode, so no panel has a page position");
    expect(msg).toContain("use Export figure"); // the way out, which the test above takes
  });

  it("a page whose size is known but whose layer has no page position (or stands too far off it) says that instead", async () => {
    useApp.setState({ pageSetup: pageSetupFromDecoded({ width: 1000, height: 1600 }) }); // the frames reach 1084: no panel has a page position
    await runExportSpatialPageCommand(useApp.getState);
    expect(exportFigurePage).not.toHaveBeenCalled();
    expect(useApp.getState().status).toBe("export page: a layer has no page position, or stands so far off this page that its y axis or over half its plot would be cut: use Export figure, which lays them out as the screen does");
  });

  it("a page with neither a page position nor frames keeps the plain refusal", async () => {
    const panels = (useApp.getState().composition as { panels: SpatialPanel[] }).panels;
    useApp.setState({ composition: spatialComposition(panels.map((p) => ({ ...p, frameRect: undefined, layoutAspect: undefined }))) });
    await runExportSpatialPageCommand(useApp.getState);
    expect(exportFigurePage).not.toHaveBeenCalled();
    expect(useApp.getState().status).toBe("export page: this page's layout was not stored in the Origin file, so it has no page to draw: use Export figure, which lays it out as the screen does");
  });
});

// Nearly every 2026b page decodes its size (F-356). The size is Origin's ASPECT only, carried at a 6 in default width, so it
// must not turn "Export figure" into a 6 in page with the titles cut off: the figure stays what the screen shows.
describe("a page whose size decoded", () => {
  const PAGE = { width: 1270, height: 1900 };
  const spec = () => vi.mocked(exportFigurePage).mock.calls[0][0];

  it("Export figure still lays the frames out as the screen does, on the answered size", async () => {
    seed(PAGE);
    await runExportFigureView(useApp.getState);
    expect([spec().width_in, spec().height_in]).toEqual([4, 6]);
    seed(); // the same frames with no page size
    vi.mocked(exportFigurePage).mockClear();
    const withPage = vi.mocked(ask).mock.calls[0][1];
    await runExportFigureView(useApp.getState);
    expect(vi.mocked(ask).mock.calls[1][1]).toEqual(withPage); // the same dialog, the size fields included
  });

  it("gives the same panel rectangles with and without the page size", async () => {
    const rects: number[][][] = [];
    for (const page of [PAGE, null]) {
      vi.mocked(exportFigurePage).mockClear();
      seed(page);
      await runExportFigureView(useApp.getState);
      rects.push(spec().panels.map((p) => [...p.page_rect!]));
    }
    rects[0].flat().forEach((v, i) => expect(v).toBeCloseTo(rects[1].flat()[i], 9));
  });

  it("a page size the USER set is honoured by both exports: true page position, exactly that size", async () => {
    for (const run of [() => runExportFigureView(useApp.getState), () => runExportSpatialPageCommand(useApp.getState)]) {
      vi.mocked(exportFigurePage).mockClear();
      seed(PAGE);
      useApp.setState({ pageSetup: { ...pageSetupFromDecoded(PAGE)!, width: 3, height: 4.5, aspectDerived: false } });
      await run();
      expect([spec().width_in, spec().height_in]).toEqual([3, 4.5]);
      expect(spec().panels[0].page_rect![0]).toBeCloseTo(186 / PAGE.width, 12);
    }
  });

  it("Export page keeps the page position and aspect, and is wide enough for the axis labels", async () => {
    seed(PAGE);
    await runExportSpatialPageCommand(useApp.getState);
    expect(spec().panels[0].page_rect![0]).toBeCloseTo(186 / PAGE.width, 12);
    expect(spec().width_in! / spec().height_in!).toBeCloseTo(PAGE.width / PAGE.height, 9);
    expect(spec().width_in).toBeGreaterThanOrEqual(6); // never smaller than it was
  });

  it("a three-column page gets the width per column the figure export uses, never past half as wide again", async () => {
    const page = { width: 4134, height: 2160 };
    const frames = [0, 1, 2].map((i) => ({ left: 230 + i * 1250, top: 300, right: 1180 + i * 1250, bottom: 1600 }));
    const layout = computePanelLayout(frames, page);
    const base = (useApp.getState().composition as { panels: SpatialPanel[] }).panels[0];
    const panels = frames.map((f, i): SpatialPanel => ({
      ...base, row: layout.placements[i].row, col: layout.placements[i].col, frameRect: layout.placements[i].rect, layoutAspect: layout.aspectRatio,
      pageRect: { left: f.left / page.width, top: f.top / page.height, width: (f.right - f.left) / page.width, height: (f.bottom - f.top) / page.height },
    }));
    useApp.setState({ composition: spatialComposition(panels), pageSetup: pageSetupFromDecoded(page) });
    await runExportSpatialPageCommand(useApp.getState);
    const columns = 9 / ((frames[2].right - frames[0].left) / page.width);
    expect(spec().width_in).toBeGreaterThanOrEqual(columns);
    expect(spec().width_in).toBeLessThanOrEqual(columns * 1.5 + 1e-9);
    expect((230 / page.width) * spec().width_in!).toBeGreaterThan(0.7); // inches left of the first frame, for its title
  });
});
