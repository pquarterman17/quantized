// F-268: a recipe keeps an INSET panel an inset. `parent` indexes the panel list, so it is re-pointed when a panel
// before it is dropped (a missing dataset or column), and a dropped parent leaves a plain panel at its own frame.
import { describe, expect, it } from "vitest";

import { spatialComposition } from "./composition";
import type { SpatialPanel } from "./multipanel";
import { capturePanels, resolvePanels } from "./plotRecipePanels";
import { sanitizePanels } from "./plotRecipeMigrate";
import { defaultPlotView } from "./plotview";
import type { Dataset } from "./types";

const ds = (id: string, name: string): Dataset => ({
  id, name,
  data: { time: [0, 1], values: [[1, 2], [3, 4]], labels: ["x", "y"], units: ["", ""], metadata: {} },
});
const panel = (datasetId: string, over: Partial<SpatialPanel>): SpatialPanel => ({
  datasetId, xKey: 0, yKeys: [1], xLim: [0, 1], yLim: [0, 1], xLog: false, yLog: false, row: 0, col: 0, ...over,
});
const view = { ...defaultPlotView(), panelFit: "frames" as const };
const datasets = [ds("d1", "a"), ds("d2", "b"), ds("d3", "c")];
// panel 0: a stray tile whose dataset will be missing from the recipe's world, 1: the parent, 2: its inset
const live = [panel("dX", {}), panel("d1", { row: 1 }), panel("d2", { row: 1, inset: { parent: 1 } })];

describe("an inset in a recipe", () => {
  it("is captured with its parent's index among the CAPTURED panels (a panel with no dataset is dropped)", () => {
    const rec = capturePanels(spatialComposition(live), "d1", datasets, view)!;
    expect(rec.panels).toHaveLength(2);
    expect(rec.panels[0].inset).toBeUndefined();
    expect(rec.panels[1].inset).toEqual({ parent: 0 });
  });

  it("survives the recipe sanitiser and resolves against the datasets with the parent re-pointed", () => {
    const rec = capturePanels(spatialComposition(live), "d1", datasets, view)!;
    const clean = sanitizePanels(JSON.parse(JSON.stringify(rec)))!;
    expect(clean.panels[1].inset).toEqual({ parent: 0 });
    const out = resolvePanels(clean, datasets[0], { datasets })!;
    expect(out.panels!.panels.map((p) => p.inset ?? null)).toEqual([null, { parent: 0 }]);
  });

  it("NEG: a dropped parent leaves a plain panel, and a malformed parent is no inset", () => {
    const rec = capturePanels(spatialComposition(live), "d1", datasets, view)!;
    const lost = resolvePanels(rec, datasets[0], { datasets: [datasets[0], ds("d9", "z")] })!;
    expect(lost.panels?.panels.every((p) => p.inset === undefined)).toBe(true);
    const bad = JSON.parse(JSON.stringify(rec));
    bad.panels[1].inset = { parent: -1 };
    expect(sanitizePanels(bad)!.panels[1].inset).toBeUndefined();
    bad.panels[1].inset = { parent: "0" };
    expect(sanitizePanels(bad)!.panels[1].inset).toBeUndefined();
  });
});
