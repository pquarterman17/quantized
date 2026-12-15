// "Export page" of an imported Origin page at ANY size (F-470 to F-479), through the command the user runs: the dialog offers
// the page's TRUE size, the request carries Origin's own numbers and the reference the backend scales them by, a size the
// user set after the import is not listed as Origin's, and a page that is not Origin's is sent as it always was.

import { beforeEach, describe, expect, it, vi } from "vitest";

import { askParams } from "../components/overlays/ParamDialog";
import { exportFigurePage } from "./api";
import { spatialComposition } from "./composition";
import { runExportSpatialPageCommand } from "./exportPageCommand";
import type { SpatialPanel } from "./multipanel";
import { pageSetupFromDecoded } from "./pageGeometry";
import { useApp } from "../store/useApp";
import type { Annotation, SeriesStyle } from "./types";

vi.mock("./api", () => ({ exportFigurePage: vi.fn().mockResolvedValue(undefined) }));
vi.mock("../components/overlays/ParamDialog", () => ({ askParams: vi.fn() }));
const toastSpy = vi.fn();
vi.mock("../store/toasts", () => ({ toast: (...args: unknown[]) => toastSpy(...args) }));

const defaultResolveDataset = useApp.getState().resolveDataset;
const TRUE_IN = 4134 / 600; // SOP_meas Graph27: 6.89 in at 600 per inch

const note = (extra: Partial<Annotation> = {}): Annotation => ({
  id: "n1", x: 1, y: 1, text: "Delay = 6 h", corner: true, look: { pt: 18, color: "#FF0000", fw: 400 }, ...extra,
});

function panel(styles: Record<number, SeriesStyle>, extra: Partial<SpatialPanel> = {}): SpatialPanel {
  return {
    datasetId: "d1", xKey: null, yKeys: [0, 1], xLim: [0, 1], yLim: [0, 1], xLog: false, yLog: false, row: 0, col: 0,
    pageRect: { left: 0.1, top: 0.1, width: 0.8, height: 0.8 },
    seriesStyles: styles,
    originWidthIn: TRUE_IN,
    originText: { x_title: 22, y_title: 22, legend: 20 },
    annotations: [note(), note({ id: "n2", size: 16, text: "mine" })],
    ...extra,
  };
}

function setup(p: SpatialPanel[]): void {
  useApp.setState({
    resolveDataset: defaultResolveDataset,
    datasets: [{ id: "d1", name: "book", data: { time: [0, 1], values: [[1, 2], [2, 3]], labels: ["a", "b"], units: ["", ""], metadata: {} } }],
    activeId: "d1",
    composition: spatialComposition(p),
    pageSetup: pageSetupFromDecoded({ width: 4134, height: 2539 }),
  });
}

describe("Export page of an imported Origin page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(exportFigurePage).mockResolvedValue(undefined);
    vi.mocked(askParams).mockImplementation(async (_t, fields) => ({
      fmt: "svg", dpi: 300, ...Object.fromEntries(fields.map((f) => [f.key, f.default])),
    }));
  });

  it("offers the page's true size and sends Origin's own numbers with the scale reference", async () => {
    setup([panel({ 0: { width: 1.5, originPt: { width: 1.5 } }, 1: { marker: true, markerSize: 7, width: 0, originPt: { markerSize: 7 } } })]);
    await runExportSpatialPageCommand(useApp.getState);
    const fields = vi.mocked(askParams).mock.calls[0][1];
    expect(fields.find((f) => f.key === "width")?.default).toBeCloseTo(TRUE_IN, 3);
    const body = vi.mocked(exportFigurePage).mock.calls[0][0];
    expect(body.width_in).toBeCloseTo(TRUE_IN, 2);
    expect(body.origin_page).toEqual({ ref_width_in: TRUE_IN, ref_frac: 1 });
    const fig = body.panels[0];
    expect(fig.origin_text).toEqual({ x_title: 22, y_title: 22, legend: 20 });
    expect(fig.figure.series_styles?.map((s) => (s as { origin_sized?: string[] } | null)?.origin_sized)).toEqual([["width"], ["marker_size"]]);
    const notes = fig.figure.overrides?.annotations as { size?: number; origin_pt?: boolean; color?: string }[];
    expect(notes[0]).toMatchObject({ size: 18, origin_pt: true, color: "#FF0000" });
    expect(notes[1].origin_pt).toBeUndefined(); // a size the user set is the user's
    expect(notes[1].size).toBeCloseTo(12, 5); // 16 px as points
  });

  it("does not list a size the user set after the import as Origin's", async () => {
    setup([panel({ 0: { width: 3, originPt: { width: 1.5 } }, 1: { marker: true, markerSize: 9, width: 0, originPt: { markerSize: 7 } } })]);
    await runExportSpatialPageCommand(useApp.getState);
    const styles = vi.mocked(exportFigurePage).mock.calls[0][0].panels[0].figure.series_styles as ({ origin_sized?: string[] } | null)[];
    expect(styles.map((s) => s?.origin_sized)).toEqual([undefined, undefined]);
  });

  it("sends the size the user typed, and the scale follows it", async () => {
    setup([panel({ 0: { width: 1.5, originPt: { width: 1.5 } } })]);
    vi.mocked(askParams).mockResolvedValue({ fmt: "svg", dpi: 300, width: 3.445, height: "", unit: "in" });
    await runExportSpatialPageCommand(useApp.getState);
    const body = vi.mocked(exportFigurePage).mock.calls[0][0];
    expect(body.width_in).toBeCloseTo(3.445, 3);
    expect(body.height_in).toBeCloseTo((3.445 * 2539) / 4134, 3); // the page's own aspect
    expect(body.origin_page).toEqual({ ref_width_in: TRUE_IN, ref_frac: 1 });
  });

  it("does not warn about small text at a small size: text is FIXED (F-1210), never under 0.6 of the preset's tick size", async () => {
    setup([panel({ 0: { width: 1.5, originPt: { width: 1.5 } } })]);
    vi.mocked(askParams).mockResolvedValue({ fmt: "svg", dpi: 300, width: 1.5, height: "", unit: "in" });
    await runExportSpatialPageCommand(useApp.getState);
    expect(toastSpy.mock.calls.some(([m]) => /smallest text comes out/.test(String(m)))).toBe(false); // 9.1 pt: the 18 pt note beside 19.8 pt ticks
    expect(vi.mocked(exportFigurePage).mock.calls[0][0].width_in).toBeCloseTo(1.5, 3);
  });

  it("sends a page that is not Origin's, or whose resolution did not decode, as it always was", async () => {
    setup([panel({ 0: { width: 1.5, originPt: { width: 1.5 } } }, { originWidthIn: undefined })]);
    await runExportSpatialPageCommand(useApp.getState);
    const body = vi.mocked(exportFigurePage).mock.calls[0][0];
    expect(body.origin_page).toBeUndefined();
    expect(body.panels[0].origin_text).toBeUndefined();
    expect(JSON.stringify(body)).not.toMatch(/origin_sized|origin_pt/);
    expect(vi.mocked(askParams).mock.calls[0][1].map((f) => f.key)).not.toContain("width");
  });
});
