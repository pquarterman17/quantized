// Page labels in the page export request (F-368): a panel sends the labels it carries, as fractions of its own frame,
// and a panel without any sends no key, so its request is as before. The server draws them at
// `calc.figure_page_labels.page_label_xy` (tests/test_figure_page_labels.py, same wire fixture as the screen).
import { describe, expect, it } from "vitest";

import type { SpatialPanel } from "./multipanel";
import { defaultPageSetup } from "./pageGeometry";
import { buildSpatialPageRequest } from "./spatialPageExport";
import type { DataStruct } from "./types";

const ds = (): DataStruct => ({ time: [0, 1, 2], values: [[1, 2, 3], [3, 4, 5]], labels: ["a", "b"], units: ["", ""], metadata: {} });
const panel = (col: number, pageLabels?: SpatialPanel["pageLabels"]): SpatialPanel => ({
  datasetId: "ds1", xKey: 0, yKeys: [1], xLim: [0, 1], yLim: [0, 1], xLog: false, yLog: false, row: 0, col,
  pageRect: { left: 0.1 + 0.45 * col, top: 0.1, width: 0.35, height: 0.6 },
  ...(pageLabels ? { pageLabels } : {}),
});

describe("page labels in the page export request", () => {
  it("sends each panel's labels as {text, u, v} and only the panels that have some", () => {
    const labels = [{ text: "(b)", u: -0.12, v: -0.06, figureId: "f2", index: 3 }];
    const spec = buildSpatialPageRequest([panel(0), panel(1, labels)], new Map([["ds1", ds()]]), defaultPageSetup());
    expect(spec!.panels[1].page_labels).toEqual([{ text: "(b)", u: -0.12, v: -0.06 }]);
    expect("page_labels" in spec!.panels[0]).toBe(false);
  });
});
