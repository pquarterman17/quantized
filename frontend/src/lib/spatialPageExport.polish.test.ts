// A framed page export decides two things the way the screen does: which panels hide their x numbers (the shared-x
// stack, `suppressedXIndices`) and how far apart kept tick labels sit when the labels would touch (`thinnedStep`).
// tests/fixtures/wire/page_export_polish.json holds the cases; tests/test_figure_page_polish.py reads the same file.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import type { SpatialPanel } from "./multipanel";
import { defaultPageSetup } from "./pageGeometry";
import { suppressedXIndices } from "./panelLayout";
import { buildSpatialPageRequest } from "./spatialPageExport";
import { thinnedStep } from "./thinFixedStep";
import type { DataStruct } from "./types";

interface Fx {
  sharedX: { name: string; panels: { row: number; col: number; xLim: [number, number]; inset: boolean }[]; hide: boolean[] }[];
  thin: { name: string; spacingPx: number; labelPx: number; gapPx: number; every: number }[];
}
const FX: Fx = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../tests/fixtures/wire/page_export_polish.json"), "utf-8"));

const ds = (): DataStruct => ({ time: [0, 1, 2], values: [[1, 2, 3], [3, 4, 5]], labels: ["a", "b"], units: ["", ""], metadata: {} });

function panels(rows: Fx["sharedX"][number]["panels"]): SpatialPanel[] {
  return rows.map((r) => ({
    datasetId: "ds1", xKey: 0, yKeys: [1], xLim: r.xLim, yLim: [0, 1], xLog: false, yLog: false, row: r.row, col: r.col, ...(r.inset ? { inset: { parent: 0 } } : {}),
    pageRect: { left: 0.1 + 0.4 * r.col, top: 0.05 + 0.25 * r.row, width: 0.3, height: 0.25 }, // the rows meet, as on the real pages
  }));
}

describe("the shared x axis on a page export", () => {
  for (const c of FX.sharedX) {
    it(c.name, () => {
      const ps = panels(c.panels);
      expect(c.panels.map((_, i) => suppressedXIndices(ps).has(i))).toEqual(c.hide);
      const spec = buildSpatialPageRequest(ps, new Map([["ds1", ds()]]), defaultPageSetup());
      expect(spec!.panels.map((p) => p.hide_x === true)).toEqual(c.hide);
    });
  }

  it("a panel that keeps its axis carries no hide_x key, so its request is as before", () => {
    const spec = buildSpatialPageRequest(panels([{ row: 0, col: 0, xLim: [0, 1], inset: false }]), new Map([["ds1", ds()]]), defaultPageSetup());
    expect("hide_x" in spec!.panels[0]).toBe(false);
  });
});

describe("tick labels that would touch (the screen's whole-multiple thinning)", () => {
  for (const c of FX.thin) {
    it(c.name, () => {
      // thinnedStep works in step units: a step is one tick, the density bound is (label + gap) / px per tick.
      expect(thinnedStep(1, (c.labelPx + c.gapPx) / c.spacingPx)).toBe(c.every);
    });
  }
});
