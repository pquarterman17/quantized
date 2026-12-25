// F-1650, the negative control at the apply: a page that draws nothing in the focused plot window (a heat-map page opens the
// map window) must not mark the plot that is already there as "one layer of ITS page". The mark is read from the styles
// the apply wrote, never from whatever styles the window happens to hold.
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { withOriginPage } from "../lib/originPageInfo";
import type { OriginFigureEntry } from "../lib/originFigures";
import type { Dataset, OriginFigure } from "../lib/types";
import { loadOriginApplyLibs } from "./originApplyLibs";
import { useApp } from "./useApp";

const openMapWindowFor = vi.hoisted(() => vi.fn(async (id: string) => ({ id: `map-${id}`, name: id, existed: false })));
vi.mock("./windowLayoutMap", () => ({ openMapWindowFor, hidePlotPane: vi.fn() }));
vi.mock("../components/overlays/ConfirmDialog", () => ({ askConfirm: vi.fn() }));

beforeAll(async () => { await loadOriginApplyLibs(); });

const PAGE = { width: 4000, height: 3000, resx: 600, resy: 600 };
const matrix = (id: string, book: string): Dataset => ({
  id, name: `P:${book}`,
  data: {
    time: [1, 2, 1, 2], values: [[1, 1, 0], [2, 1, 1], [1, 2, 2], [2, 2, 3]], labels: ["X", "Y", "Z"], units: ["", "", ""],
    metadata: { origin_book: book, is2D: true, map_shape: [2, 2], x_column_name: "X", origin_column_names: ["Y", "Z"] },
  },
});
const map = (id: string, layer: number, frame: OriginFigure["frame"], over: Partial<OriginFigure> = {}): OriginFigureEntry => ({
  id, stem: "P", datasetId: layer === 1 ? "d1" : "d2", siblingIds: ["d1", "d2"],
  figure: {
    name: "Figure", layer, frame, page: PAGE, x_from: 0.5, x_to: 2.5, x_log: false, y_from: 2.5, y_to: 0.5, y_log: false, n_curves: 0,
    annotations: [], curves: [], map: { book: layer === 1 ? "Matrix01" : "Matrix02", kind: "heatmap" }, ...over,
  } as OriginFigure,
});
/** The plot the window already shows: a whole page of its own, its frame where neither map layer stands. */
const there = { 0: withOriginPage({ width: 1, originPt: { width: 1 } }, { page: PAGE, frame: { left: 100, top: 100, right: 900, bottom: 900 }, text_pt: {} }) };

beforeEach(() => {
  openMapWindowFor.mockClear();
  useApp.setState({
    datasets: [matrix("d1", "Matrix01"), matrix("d2", "Matrix02")], layoutMode: "windows", contourOn: true,
    originFigures: [
      map("L1", 1, { left: 2000, top: 1500, right: 3200, bottom: 2700 }),
      map("L2", 2, { left: 3400, top: 1500, right: 3600, bottom: 2700 }, { map_colorbar_of: 1 }),
    ],
    activeId: "d1", history: [], future: [], macroSteps: [], annotations: [], stageTab: "plot", seriesStyles: there, composition: null,
    plotWindows: [{ id: "w1", kind: "plot", datasetId: "other", z: 1, title: "" }], focusedWindowId: "w1",
  } as never);
});

describe("an apply that draws nothing in the focused plot window", () => {
  it("opens the map and leaves the plot's styles as they were, unmarked", async () => {
    useApp.getState().applyOriginFigure("L1");
    await new Promise((r) => setTimeout(r, 30));
    expect(openMapWindowFor).toHaveBeenCalledWith("d1", "L1");
    const s = useApp.getState();
    expect(s.contourOn).toBe(false); // the apply ran and changed the state
    expect(s.seriesStyles).toBe(there);
    expect(s.seriesStyles[0]?.originPt?.page?.part).toBeUndefined();
  });
});
