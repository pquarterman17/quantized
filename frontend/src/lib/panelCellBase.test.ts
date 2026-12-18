// A panel cell starts from the view a single plot of the same sheet starts from: a bound error column is whiskers, never a curve
// or a cell of its own; unlike units split to Y1/Y2 as the first plot picked them. Pinned to datasetViewDefaults (which this file
// may import; the lib module itself cannot, the workspace worker reaches it).
import { describe, expect, it } from "vitest";

import { datasetViewDefaults } from "../store/windowDefaults";
import { cellCurves } from "./panelCellBase";
import { cellBaseView } from "./panelCellView";
import { cellPanels, resolvedCells } from "./panelCells";
import { initialPanelCells, splitChannelCells } from "./panelChannelCells";
import type { Dataset } from "./types";

const decay: Dataset = {
  id: "d", name: "decay.csv",
  data: { time: [0, 1, 2, 3], values: [[5, 0.1], [3, 0.1], [2, 0.1], [1, 0.1]], labels: ["Signal", "Err"], units: ["V", "V"], metadata: {} },
  errorRoles: [{ channel: 1, target: 0, axis: "y", side: "both" }],
};
const freq: Dataset = {
  id: "f", name: "freq.csv",
  data: {
    time: [10, 100, 1000, 1e4, 1e5, 1e6], values: [[1000, -1], [990, -10], [700, -45], [100, -80], [20, -89], [10, -90]],
    labels: ["|Z|", "Phase"], units: ["Ohm", "deg"], metadata: { first_plot: { of: ["|Z|", "Phase"], y: [0, 1], y2: [1] } },
  },
};

describe("a cell starts from the single plot's view", () => {
  it.each([decay, freq])("agrees with datasetViewDefaults for %#", (ds) => {
    const want = datasetViewDefaults(ds);
    const got = cellBaseView(ds);
    expect(got.errKeys).toEqual(want.errKeys);
    expect(got.hiddenChannels).toEqual(want.hiddenChannels);
    expect(got.y2Keys).toEqual(want.y2Keys);
    expect(got.yKeys).toEqual(want.yKeys);
    expect(got.xKey).toEqual(want.xKey);
    expect(got.yScale).toEqual(want.yScale ?? "linear");
  });

  it("a bound error column draws as whiskers on its signal: not a curve, not a cell", () => {
    expect(cellBaseView(decay).errKeys).toEqual({ 0: 1 });
    expect(cellBaseView(decay).hiddenChannels).toContain(1);
    expect(cellCurves(decay)).toEqual([0]);
    expect(splitChannelCells(["d"], [decay]).datasetIds).toEqual(["d"]);
    expect(initialPanelCells(["d"], [decay], "grid").datasetIds).toEqual(["d"]);
    expect(cellPanels({ id: "w", panel: { datasetIds: ["d"], layout: "grid" } }, [decay])[0].yKeys).toEqual([0]);
  });

  it("unlike units: Phase on Y2 in the sheet's cell; one cell each (Y1 only) when split", () => {
    expect(cellBaseView(freq).y2Keys).toEqual([1]);
    expect(cellCurves(freq)).toEqual([0, 1]);
    const split = splitChannelCells(["f"], [freq]);
    expect(split.datasetIds).toEqual(["f", "f"]);
    expect(split.cellChannels).toEqual([0, 1]);
    expect(cellBaseView(freq, 1)).toMatchObject({ yKeys: [1], y2Keys: null });
    expect(resolvedCells({ id: "w", panel: { datasetIds: ["f", "f"], layout: "grid", cellChannels: [0, 1] } }, [freq]).panels.map((p) => p.yKeys)).toEqual([[0], [1]]);
  });
});
