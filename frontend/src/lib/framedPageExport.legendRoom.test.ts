// "Export figure" gives a legend above the top row's frames the room the screen gives it: the band over the frames was a fixed quarter
// inch, so a legend of two lines stood above on screen and inside the plot in the export.
import { describe, expect, it } from "vitest";

import { framedPage, FRAMED_BANDS_IN } from "./framedPageExport";
import type { SpatialPanel } from "./multipanel";

const panel = (row: number, col: number, extra: Partial<SpatialPanel> = {}): SpatialPanel => ({
  datasetId: "d", xKey: null, yKeys: [0, 1, 2, 3], xLim: [0, 1], yLim: [0, 1], xLog: false, yLog: false, row, col,
  frameRect: { left: col * 0.55, top: row * 0.6, width: 0.45, height: 0.4 }, layoutAspect: 1.4,
  seriesLabels: { 0: "Nuclear profile", 1: "Magnetization parallel", 2: "Magnetization perpendicular", 3: "Total SLD" }, legendColumns: 2, ...extra,
});
const above = { legendFrameXY: [0, -1] as [number, number] };
/** Inches over the top row's frames, and a frame's height. */
const inches = (panels: SpatialPanel[], w?: number, h?: number) => {
  const at = framedPage(panels, w, h)!;
  return { over: at.panels[0]!.pageRect!.top * at.pageSetup.height, frame: at.panels[0]!.pageRect!.height * at.pageSetup.height, size: [at.pageSetup.width, at.pageSetup.height] };
};

describe("room for a legend above the frames of an exported page", () => {
  const page = (extra?: Partial<SpatialPanel>) => [panel(0, 0, extra), panel(0, 1, extra), panel(1, 0), panel(1, 1)];

  it("is added over the top row, and the figure grows by it when its size is left open", () => {
    const none = inches(page()), with_ = inches(page(above));
    expect(none.over).toBeCloseTo(FRAMED_BANDS_IN.t, 9);
    expect(with_.over).toBeGreaterThan(none.over + 0.2);
    expect(with_.frame).toBeCloseTo(none.frame, 9);
    expect(with_.size[1]! - none.size[1]!).toBeCloseTo(with_.over - none.over, 9);
  });

  it("comes out of the frames on a figure of the size asked for", () => {
    const with_ = inches(page(above), 8, 6);
    expect(with_.size).toEqual([8, 6]);
    expect(with_.over).toBeGreaterThan(FRAMED_BANDS_IN.t + 0.2);
  });

  it("is not taken for a lower row's legend, a hidden one, or one too tall to stand above", () => {
    const lower = page();
    lower[2] = panel(1, 0, above);
    const many = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [i, `name ${i}`]));
    for (const p of [lower, page({ ...above, showLegend: false }), page({ ...above, seriesLabels: many, legendColumns: 1 })]) expect(inches(p).over).toBeCloseTo(FRAMED_BANDS_IN.t, 9);
  });
});
