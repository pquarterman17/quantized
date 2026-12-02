// browser-look37 B2: "Export figure" on a multi-panel page whose PAGE SIZE did not decode lays the decoded frames out
// the way the screen does, on a figure of the user's size. The rects are `tests/fixtures/wire/strip_layout.json`'s
// `page_rects`; its Python half (tests/test_figure_page_strip_layout.py) renders them and checks each axes IS its frame.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { canExportFramedPage, framedPage, FRAMED_BANDS_IN } from "./framedPageExport";
import type { FrameQuad } from "./frameGeometry";
import type { SpatialPanel } from "./multipanel";
import { computePanelLayout } from "./originPanels";
import { spatialPixelRects } from "./panelLayout";
import { buildSpatialPageRequest, canExportSpatialPage } from "./spatialPageExport";
import type { DataStruct } from "./types";

const here = dirname(fileURLToPath(import.meta.url));
const FX = JSON.parse(readFileSync(join(here, "../../../tests/fixtures/wire/strip_layout.json"), "utf-8")) as {
  frames: FrameQuad[]; figure: { width_in: number; height_in: number }; bands_in: number[]; page_rects: number[][];
  scatter: { x: number[]; y: number[] };
};
const layout = computePanelLayout(FX.frames, null); // no page: the Graph4 situation
const panels = FX.frames.map((_, i): SpatialPanel => ({
  datasetId: "d", xKey: null, yKeys: [i], xLim: [0, 1], yLim: [0, 1], xLog: false, yLog: false,
  row: layout.placements[i].row, col: layout.placements[i].col,
  frameRect: layout.placements[i].rect, layoutAspect: layout.aspectRatio,
}));

describe("Export figure for a page without a decoded size", () => {
  it("the decoded frames have no page position, so Export page keeps refusing", () => {
    expect(layout.spatial).toBe(true);
    expect(canExportSpatialPage(panels, null)).toBe(false);
    expect(canExportFramedPage(panels)).toBe(true);
  });

  it("lays the frames on the user's figure size, as the wire fixture says", () => {
    const { l, t, r, b } = FRAMED_BANDS_IN;
    expect([l, t, r, b]).toEqual(FX.bands_in);
    const framed = framedPage(panels, FX.figure.width_in, FX.figure.height_in)!;
    expect(framed.pageSetup).toMatchObject({ width: 4, height: 6, unit: "in" });
    framed.panels.forEach((p, i) => {
      const rect = p.pageRect!;
      [rect.left, rect.top, rect.width, rect.height].forEach((v, k) => expect(v).toBeCloseTo(FX.page_rects[i][k], 10));
    });
    const [a, c] = framed.panels.map((p) => p.pageRect!);
    expect(c.height / a.height).toBeCloseTo((FX.frames[1].bottom - FX.frames[1].top) / (FX.frames[0].bottom - FX.frames[0].top), 10);
  });

  it("sends those rects through the page export request, the figure's size being the user's", () => {
    const framed = framedPage(panels, FX.figure.width_in, FX.figure.height_in)!;
    const data: DataStruct = {
      time: FX.scatter.x, values: FX.scatter.x.map((_, i) => [FX.scatter.y[i], FX.scatter.y[i]]),
      labels: ["a", "b"], units: ["", ""], metadata: {},
    };
    const spec = buildSpatialPageRequest(framed.panels, new Map([["d", data]]), framed.pageSetup)!;
    expect([spec.width_in, spec.height_in]).toEqual([4, 6]);
    spec.panels.forEach((p, i) => p.page_rect!.forEach((v, k) => expect(v).toBeCloseTo(FX.page_rects[i][k], 10)));
  });

  it("derives the size from the frames' own aspect when left blank, and never invents a page", () => {
    const { l, t, r, b } = FRAMED_BANDS_IN;
    const aspect = panels[0].layoutAspect!;
    const f = framedPage(panels)!;
    expect((f.pageSetup.width - l - r) / (f.pageSetup.height - t - b)).toBeCloseTo(aspect, 10);
    const onlyWidth = framedPage(panels, 5)!;
    expect(onlyWidth.pageSetup.width).toBe(5);
    expect((5 - l - r) / (onlyWidth.pageSetup.height - t - b)).toBeCloseTo(aspect, 10);
  });

  it("refuses panels whose frames are not trusted", () => {
    expect(framedPage([{ ...panels[0], frameRect: undefined }, panels[1]])).toBeNull();
    expect(canExportFramedPage([])).toBe(false);
    expect(canExportFramedPage(null)).toBe(false);
  });

  it("agrees with the screen: the same frames in the same box land on the same rectangles", () => {
    // The screen letterboxes the frames' bounding box in the host MINUS the axis bands (spatialPixelRects), the export
    // in the figure MINUS the band inches: with the same inner box the two are the same rectangles.
    const { l, t, r, b } = FRAMED_BANDS_IN;
    const W = FX.figure.width_in;
    const H = FX.figure.height_in;
    const inner = spatialPixelRects(panels, (W - l - r) * 1000, (H - t - b) * 1000)!;
    const framed = framedPage(panels, W, H)!;
    framed.panels.forEach((p, i) => {
      const pr = p.pageRect!;
      expect(pr.left * W - l).toBeCloseTo(inner[i].left / 1000, 2);
      expect(pr.top * H - t).toBeCloseTo(inner[i].top / 1000, 2);
      expect(pr.width * W).toBeCloseTo(inner[i].width / 1000, 2);
      expect(pr.height * H).toBeCloseTo(inner[i].height / 1000, 2);
    });
  });
});
