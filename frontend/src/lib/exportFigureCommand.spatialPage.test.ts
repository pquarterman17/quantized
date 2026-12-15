// Export figure…, Export PDF… and Export SVG… on an imported multi-panel page all export the PAGE: its panels at the screen's layout,
// each with its own curves. They used to differ: only Plot > Export figure… routed a spatial page to the page route, while the
// palette's "Export PDF…" / "Export SVG…" posted one overlaid plot of the dataset's columns (the screen-only warning, "Export anyway").
// The dialog is mocked; the command, the page builder and the request are real.
import { beforeEach, describe, expect, it, vi } from "vitest";

import { exportFigurePage } from "./api";
import { exportFigure } from "./api/figures";
import { spatialComposition } from "./composition";
import { runExportFigureCommand } from "./exportFigureCommand";
import { computePanelLayout } from "./originPanels";
import { pageSetupFromDecoded } from "./pageGeometry";
import { PAGE_EXPORT_NOTICE, screenOnlyExportNotice } from "./screenOnlyExport";
import type { SpatialPanel } from "./multipanel";
import { usePendingOps } from "../store/pendingOps";
import { useApp } from "../store/useApp";

vi.mock("./api", async (orig) => ({ ...(await orig<typeof import("./api")>()), exportFigurePage: vi.fn().mockResolvedValue(undefined) }));
vi.mock("./api/figures", async (orig) => ({ ...(await orig<typeof import("./api/figures")>()), exportFigure: vi.fn().mockResolvedValue(undefined) }));
const ask = vi.hoisted(() => vi.fn());
const confirm = vi.hoisted(() => vi.fn());
vi.mock("../components/overlays/ParamDialog", () => ({ askParams: ask }));
vi.mock("../store/confirmDialog", () => ({ askConfirm: confirm }));

const PAGE = { width: 1000, height: 1000 };
const FRAMES = [
  { left: 100, top: 100, right: 900, bottom: 500 },
  { left: 100, top: 500, right: 900, bottom: 900 },
];

/** A page of two layers over four columns: layer 1 draws column 0, layer 2 column 2 (columns 1 and 3 are drawn by no layer). */
function seed(over: Partial<SpatialPanel> = {}): void {
  const layout = computePanelLayout(FRAMES, PAGE);
  const yKeys = [[0], [2]];
  const panels = FRAMES.map((f, i): SpatialPanel => ({
    datasetId: "d1", xKey: null, yKeys: yKeys[i], xLim: [0, 3], yLim: [0, 5], xLog: false, yLog: false,
    row: layout.placements[i].row, col: layout.placements[i].col,
    frameRect: layout.placements[i].rect, layoutAspect: layout.aspectRatio,
    pageRect: { left: f.left / PAGE.width, top: f.top / PAGE.height, width: (f.right - f.left) / PAGE.width, height: (f.bottom - f.top) / PAGE.height },
    ...(i === 1 ? over : {}),
  }));
  useApp.setState({
    datasets: [{ id: "d1", name: "book", data: { time: [0, 1, 2], values: [[1, 2, 3, 4], [2, 3, 4, 5], [3, 4, 5, 6]], labels: ["a", "b", "c", "d"], units: ["", "", "", ""], metadata: {} } }],
    activeId: "d1", composition: spatialComposition(panels), pageSetup: pageSetupFromDecoded(PAGE), stackMode: true, status: "",
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  usePendingOps.setState({ ops: [] });
  ask.mockImplementation(async (_t: string, fields: { key: string; default?: unknown }[]) =>
    Object.fromEntries(fields.map((f) => [f.key, f.default])));
  seed();
});

describe("a multi-panel page exports its panels from every opener", () => {
  it("Export SVG… sends the page route a request of one panel per layer with that layer's own curve, and asks nothing", async () => {
    await runExportFigureCommand(useApp.getState, undefined, "svg");
    expect(exportFigure).not.toHaveBeenCalled(); // not one overlaid plot of the dataset's columns
    expect(confirm).not.toHaveBeenCalled(); // no "Not what the screen shows"
    expect(exportFigurePage).toHaveBeenCalledTimes(1);
    const spec = vi.mocked(exportFigurePage).mock.calls[0][0];
    expect(spec.fmt).toBe("svg"); // the opener's format, vector
    expect(spec.panels.map((p) => p.figure.y_keys)).toEqual([[0], [2]]); // columns 1 and 3 are drawn by no layer, so not here
    expect(spec.panels.every((p) => p.page_rect !== undefined)).toBe(true);
  });

  it("Export PDF… defaults to PDF and the same panels", async () => {
    await runExportFigureCommand(useApp.getState, undefined, "pdf");
    const spec = vi.mocked(exportFigurePage).mock.calls[0][0];
    expect(spec.fmt).toBe("pdf");
    expect(spec.panels).toHaveLength(2);
  });

  it("a page with a layer that plots nothing is refused by name, not exported as one overlaid plot", async () => {
    seed({ yKeys: [], emptyNote: "Left out of this page: Book1 column J drawn as drop lines only" });
    await runExportFigureCommand(useApp.getState, undefined, "pdf");
    expect(exportFigure).not.toHaveBeenCalled();
    expect(exportFigurePage).not.toHaveBeenCalled();
    expect(confirm).not.toHaveBeenCalled();
    expect(useApp.getState().status).toContain("Left out of this page: Book1 column J");
  });

  it("a layer with no plotted channel and no note is refused for plotting no curve", async () => {
    seed({ yKeys: [] });
    await runExportFigureCommand(useApp.getState, undefined, "pdf");
    expect(exportFigurePage).not.toHaveBeenCalled();
    expect(useApp.getState().status).toContain("a layer plots no curve");
  });

  it("a page with only SOME panels decoded is refused with that reason, never exported as one plot", async () => {
    useApp.setState((s) => ({ composition: spatialComposition((s.composition!.panels as SpatialPanel[]).map(({ frameRect: _f, pageRect: _p, ...p }, i) => (i === 0 ? p : { ...p, frameRect: { left: 0, top: 0.5, width: 1, height: 0.5 }, layoutAspect: 1.5 }))), pageSetup: null }));
    await runExportFigureCommand(useApp.getState, undefined, "svg");
    expect(exportFigure).not.toHaveBeenCalled();
    expect(exportFigurePage).not.toHaveBeenCalled();
    expect(useApp.getState().status).toContain("only some of the page's panels");
  });

  it("Copy figure and Send to report say precisely that a page cannot ride one picture", () => {
    const st = useApp.getState();
    const spec = { dataset: st.datasets[0].data, y_keys: [0, 1, 2, 3] } as unknown as Parameters<typeof screenOnlyExportNotice>[1];
    expect(screenOnlyExportNotice({ ...st, polarMode: false, statMode: false, stackMode: true }, spec)).toBe(PAGE_EXPORT_NOTICE);
  });
});
