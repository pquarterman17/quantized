// F-373: SOP_meas Graph30 stands 10.6 % past the right edge of its page (two layers of the right-hand column). Its page
// used to refuse "Export page" and the page fit; now every panel keeps its true place and the page edge cuts the two.
import { describe, expect, it } from "vitest";

import type { FrameQuad } from "./frameGeometry";
import { framedRects } from "./framedLayout";
import type { SpatialPanel } from "./multipanel";
import { computePanelLayout, pageNormalizedRect } from "./originPanels";
import { pageCutPx } from "./originPanels";
import { pageValidRects } from "./panelLayout";
import { buildSpatialPageRequest, canExportSpatialPage } from "./spatialPageExport";
import type { DataStruct } from "./types";

const PAGE = { width: 4134, height: 3755 };
// the nine layers of SOP_meas Graph30 (page units), as the decode gives them
const FRAMES: FrameQuad[] = [
  [1746, 2520, 2691, 3465], [244, 1327, 1189, 2272], [248, 2520, 1193, 3465], [1777, 1327, 2722, 2272],
  [244, 158, 1189, 1103], [1595, 158, 2540, 1103], [2970, 158, 3915, 1103], [3627, 1331, 4572, 2276],
  [3627, 2539, 4572, 3484],
].map(([left, top, right, bottom]) => ({ left, top, right, bottom }));

const tiled = computePanelLayout(FRAMES, null); // the resolver hands it no page when a frame overshoots by over 10 %
const panels: SpatialPanel[] = FRAMES.map((f, i) => ({
  datasetId: "d", xKey: 0, yKeys: [1], xLim: [0, 1], yLim: [0, 1], xLog: false, yLog: false,
  row: tiled.placements[i].row, col: tiled.placements[i].col,
  frameRect: tiled.placements[i].rect, layoutAspect: tiled.aspectRatio,
  pageRect: pageNormalizedRect(f, PAGE) ?? undefined, pageAspect: PAGE.width / PAGE.height,
}));
const ds: DataStruct = { time: [0, 1], values: [[1, 2], [3, 4]], labels: ["a", "b"], units: ["", ""], metadata: {} };
const pageSetup = { width: 6, height: 5.45, unit: "in" as const, margins: { left: 0, right: 0, top: 0, bottom: 0 }, aspectDerived: true };

describe("a page with layers partly past its right edge", () => {
  it("every layer has its page position, the two past the edge reaching 1.106", () => {
    expect(panels.every((p) => p.pageRect)).toBe(true);
    expect(Math.max(...panels.map((p) => p.pageRect!.left + p.pageRect!.width))).toBeCloseTo(4572 / 4134, 9);
    expect(pageValidRects(panels)).not.toBeNull();
  });

  it("Export page is offered and sends each panel at its TRUE place, cut or not", () => {
    expect(canExportSpatialPage(panels, pageSetup)).toBe(true);
    const spec = buildSpatialPageRequest(panels, new Map([["d", ds]]), pageSetup)!;
    expect(spec).not.toBeNull();
    const last = spec.panels[7].page_rect!;
    expect(last[0]).toBeCloseTo(3627 / 4134, 9);
    expect(last[0] + last[2]).toBeGreaterThan(1);
  });

  it("negative control: a layer that would lose over half its plot keeps the refusal", () => {
    const far = panels.map((p, i) => (i === 7 ? { ...p, pageRect: { ...p.pageRect!, left: 0.95 } } : p));
    expect(canExportSpatialPage(far, pageSetup)).toBe(false);
    expect(buildSpatialPageRequest(far, new Map([["d", ds]]), pageSetup)).toBeNull();
  });

  it("the page fit hands the stage the page box, and the cut layers reach past it", () => {
    const out = panels.map(() => ({ l: 40, t: 10, r: 10, b: 30 }));
    const placed = framedRects(800, 700, panels, "page", pageSetup, out)!;
    expect(placed.page).not.toBeNull();
    const cuts = placed.rects.map((r, i) =>
      pageCutPx({ left: r.left + placed.ml - out[i].l, top: r.top + placed.mt - out[i].t, width: r.width + out[i].l + out[i].r, height: r.height + out[i].t + out[i].b },
        { left: placed.page!.left + placed.ml, top: placed.page!.top + placed.mt, width: placed.page!.width, height: placed.page!.height }));
    expect(cuts.filter((c) => c.r > 0).length).toBeGreaterThanOrEqual(2);
    expect(cuts[0]).toEqual({ r: 0, b: 0 });
    // the layers' plot areas keep their page fractions inside the page box
    const r7 = placed.rects[7];
    expect((r7.left - placed.page!.left) / placed.page!.width).toBeCloseTo(3627 / 4134, 2);
  });

  it("the other fits carry no page box", () => {
    expect(framedRects(800, 700, panels, "frames", pageSetup, panels.map(() => ({ l: 0, t: 0, r: 0, b: 0 })))!.page).toBeNull();
  });
});
