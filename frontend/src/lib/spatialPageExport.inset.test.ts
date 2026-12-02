// F-265: the page export REQUEST of a scatter with an inset histogram carries each panel's own page rect, as the
// `page` case of `tests/fixtures/wire/inset_containment.json` says (its Python half renders those rects, inset above
// its parent: tests/test_figure_page_inset.py). The rects come from the decoded frames through the real layout.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { defaultPageSetup } from "./pageGeometry";
import type { FrameQuad } from "./frameGeometry";
import type { SpatialPanel } from "./multipanel";
import { computePanelLayout, pageNormalizedRect } from "./originPanels";
import { buildSpatialPageRequest } from "./spatialPageExport";
import type { DataStruct } from "./types";

const here = dirname(fileURLToPath(import.meta.url));
const { page } = JSON.parse(readFileSync(join(here, "../../../tests/fixtures/wire/inset_containment.json"), "utf-8")) as {
  page: { page: { width: number; height: number }; frames: FrameQuad[]; page_rects: number[][]; time: number[]; columns: Record<string, number[]> };
};

describe("the page export of a scatter with an inset", () => {
  it("sends the inset at its own page rect, after its parent, both as the fixture says", () => {
    const names = Object.keys(page.columns);
    const data: DataStruct = {
      time: page.time, values: page.time.map((_, r) => names.map((n) => page.columns[n][r])),
      labels: names, units: names.map(() => ""), metadata: {},
    };
    const layout = computePanelLayout(page.frames, page.page);
    expect(layout.placements.map((p) => p.inset?.parent ?? null)).toEqual([null, 0]);
    const panels = page.frames.map((f, i): SpatialPanel => ({
      datasetId: "d", xKey: null, yKeys: [i], xLim: [0, 1], yLim: [0, 1], xLog: false, yLog: false,
      row: layout.placements[i].row, col: layout.placements[i].col,
      ...(layout.placements[i].inset ? { inset: layout.placements[i].inset } : {}),
      pageRect: pageNormalizedRect(f, page.page)!,
    }));
    const spec = buildSpatialPageRequest(panels, new Map([["d", data]]), defaultPageSetup())!;
    expect(spec.panels).toHaveLength(2);
    spec.panels.forEach((p, i) => {
      expect(p.page_rect).toHaveLength(4);
      p.page_rect!.forEach((v, k) => expect(v).toBeCloseTo(page.page_rects[i][k], 10));
    });
    expect([spec.panels[0].row, spec.panels[0].col]).toEqual([spec.panels[1].row, spec.panels[1].col]); // one cell
  });
});
