// A page panel's legend face on the export wire: the app's own default (the plot's background, see-through, no border) rides with `bg_auto`, so the export
// may make it readable over a curve; a face the user set is sent as set, without it (`calc/figure_legend_fit`, tests/test_export_legend_panel_face.py).
import { describe, expect, it } from "vitest";

import type { SpatialPanel } from "./multipanel";
import { defaultPageSetup } from "./pageGeometry";
import { buildSpatialPageRequest } from "./spatialPageExport";
import type { DataStruct } from "./types";

const ds = (): DataStruct => ({ time: [0, 1, 2], values: [[1, 2, 3], [3, 4, 5]], labels: ["a", "b"], units: ["", ""], metadata: {} });
const panel: SpatialPanel = {
  datasetId: "ds1", xKey: 0, yKeys: [1], xLim: [0, 1], yLim: [0, 1], xLog: false, yLog: false, row: 0, col: 0, seriesLabels: { 1: "b" },
  pageRect: { left: 0.1, top: 0.1, width: 0.4, height: 0.4 },
};

const base = { xFmt: { mode: "auto", digits: 2 }, yFmt: { mode: "auto", digits: 2 }, showGrid: false, showAxisBox: true } as const;
const legendOf = (look?: unknown) => {
  const spec = buildSpatialPageRequest([panel], new Map([["ds1", ds()]]), defaultPageSetup(), { ...base, ...(look === undefined ? {} : { legendLook: look }) });
  return spec!.panels[0].figure.text_fonts?.legend as Record<string, unknown>;
};

describe("a page panel's legend face", () => {
  it("the default face is marked as the app's", () => {
    expect(legendOf()).toMatchObject({ bg: "axes", bg_alpha: 0.2, bg_auto: true });
  });

  it("a face the user set is kept as set and is not marked", () => {
    const own = legendOf({ bg: "#ffeecc", bgOpacity: 0.9 });
    expect(own).toMatchObject({ bg: "#ffeecc", bg_alpha: 0.9 });
    expect(own.bg_auto).toBeUndefined();
  });

  it("a frame colour alone leaves the face the app's", () => {
    expect(legendOf({ frameColor: "#cc0000" })).toMatchObject({ frame_color: "#cc0000", bg_auto: true });
  });
});
