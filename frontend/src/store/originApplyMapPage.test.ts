// A heat-map page opens as ONE window, the map (originApplyMapPage.ts), through the REAL applyOriginFigure: the Library
// row, the colour-bar layer's row and a contour page; a page with curves keeps the XY apply; classic layout opens the Map tab.
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { OriginFigureEntry } from "../lib/originFigures";
import type { Dataset, OriginFigure } from "../lib/types";
import { loadOriginApplyLibs } from "./originApplyLibs";
import { useApp } from "./useApp";

const openMapWindowFor = vi.hoisted(() => vi.fn(async (id: string) => ({ id: `map-${id}`, name: id, existed: false })));
const hidePlotPane = vi.hoisted(() => vi.fn());
vi.mock("./windowLayoutMap", () => ({ openMapWindowFor, hidePlotPane }));
vi.mock("../components/overlays/ConfirmDialog", () => ({ askConfirm: vi.fn() }));

beforeAll(async () => {
  await loadOriginApplyLibs();
});

const matrix = (id: string, book: string): Dataset => ({
  id,
  name: `P:${book}`,
  data: {
    time: [1, 2, 1, 2],
    values: [[1, 1, 0], [2, 1, 1], [1, 2, 2], [2, 2, 3]],
    labels: ["X", "Y", "Z"], units: ["", "", ""],
    metadata: { origin_book: book, is2D: true, map_shape: [2, 2], x_column_name: "X", origin_column_names: ["Y", "Z"] },
  },
});
const fig = (layer: number, over: Partial<OriginFigure> = {}): OriginFigure =>
  ({
    name: "Figure", layer, x_from: 0.5, x_to: 2.5, x_log: false, y_from: 2.5, y_to: 0.5, y_log: false, n_curves: 0,
    annotations: ["a note"], annotation_marks: [{ text: "a note", x: 1, y: 1 }], curves: [],
    x_title: "Predicted", y_title: "True", map: { book: layer === 1 ? "Matrix01" : "Matrix02", kind: "heatmap" }, ...over,
  }) as OriginFigure;
const entry = (id: string, layer: number, over: Partial<OriginFigure> = {}): OriginFigureEntry => ({
  id, stem: "P", datasetId: layer === 1 ? "d1" : "d2", siblingIds: ["d1", "d2"], figure: fig(layer, over),
});
const PAGE = [entry("L1", 1, { map_colorbar_title: "Proportion" }), entry("L2", 2, { map_colorbar_of: 1, annotations: ["Proportion"] })];

beforeEach(() => {
  openMapWindowFor.mockClear();
  hidePlotPane.mockClear();
  useApp.setState({
    datasets: [matrix("d1", "Matrix01"), matrix("d2", "Matrix02")], originFigures: PAGE, layoutMode: "windows", contourOn: true,
    activeId: "d1", history: [], future: [], macroSteps: [], annotations: [], xAxisLabel: "keep", stageTab: "plot",
    plotWindows: [{ id: "w1", kind: "plot", datasetId: "d1", z: 1, title: "" }], focusedWindowId: "w1",
  } as never);
});

const flush = () => new Promise((r) => setTimeout(r, 30));

describe("applying a heat-map page", () => {
  it("opens the dataset's map window and leaves the XY stage's axes, titles and notes alone", async () => {
    useApp.getState().applyOriginFigure("L1");
    await flush();
    expect(openMapWindowFor).toHaveBeenCalledExactlyOnceWith("d1", "L1");
    const s = useApp.getState();
    expect(s.annotations).toEqual([]); // the page's 100 cell notes are the map's, not the zigzag plot's
    expect(s.xAxisLabel).toBe("keep");
    expect(s.contourOn).toBe(false);
  });

  it("hides the plot window that showed the matrix by default (its record stays)", async () => {
    useApp.getState().applyOriginFigure("L1");
    await flush();
    expect(hidePlotPane).toHaveBeenCalledExactlyOnceWith("w1");
    expect(useApp.getState().plotWindows.map((w) => w.id)).toEqual(["w1"]); // the record stays
  });

  it("leaves a plot window that shows other data where it is", async () => {
    useApp.setState({ plotWindows: [{ id: "w1", kind: "plot", datasetId: "other", z: 1, title: "" }] } as never);
    useApp.getState().applyOriginFigure("L1");
    await flush();
    expect(openMapWindowFor).toHaveBeenCalledWith("d1", "L1");
    expect(hidePlotPane).not.toHaveBeenCalled();
  });

  it("treats the colour-bar layer's row as its map: the same window, never the bar's matrix", async () => {
    useApp.getState().applyOriginFigure("L2");
    await flush();
    expect(openMapWindowFor).toHaveBeenCalledExactlyOnceWith("d1", "L1");
  });

  it("keeps a contour page's contours on", async () => {
    useApp.setState({ originFigures: [entry("L1", 1, { map: { book: "Matrix01", kind: "contour" } })] } as never);
    useApp.getState().applyOriginFigure("L1");
    await flush();
    expect(useApp.getState().contourOn).toBe(true);
    expect(openMapWindowFor).toHaveBeenCalledWith("d1", "L1");
  });

  it("opens the Map tab in classic layout", () => {
    useApp.setState({ layoutMode: "classic" } as never);
    useApp.getState().applyOriginFigure("L1");
    expect(useApp.getState().stageTab).toBe("map");
    expect(openMapWindowFor).not.toHaveBeenCalled();
  });

  it("fails closed for a page with another layer: it keeps the XY apply", async () => {
    const extra = entry("L3", 3, { map: undefined, curves: [{ book: "Matrix01", x: "X", y: "Y" }] as never });
    useApp.setState({ originFigures: [...PAGE, extra] } as never);
    useApp.getState().applyOriginFigure("L1");
    await flush();
    expect(openMapWindowFor).not.toHaveBeenCalled();
  });

  it("opens a page of several maps as one map window per layer, each bound to its own layer's look", async () => {
    // two map layers, neither the colour bar of the other: a multi-panel map page
    const two = [entry("L1", 1), entry("L2", 2)];
    useApp.setState({ originFigures: two } as never);
    useApp.getState().applyOriginFigure("L2"); // any row of the page opens the whole page
    await flush();
    expect(openMapWindowFor.mock.calls).toEqual([["d1", "L1"], ["d2", "L2"]]);
    expect(hidePlotPane).toHaveBeenCalledExactlyOnceWith("w1");
  });

  it("fails closed for a page of two maps when one of them cannot be drawn as a map", async () => {
    const two = [entry("L1", 1), entry("L2", 2)];
    useApp.setState({ originFigures: two, datasets: [matrix("d1", "Matrix01")] } as never);
    useApp.getState().applyOriginFigure("L1");
    await flush();
    expect(openMapWindowFor).not.toHaveBeenCalled();
  });

  it("records no undo step of its own in a windows layout: the map window's own is the step", () => {
    useApp.getState().applyOriginFigure("L1");
    expect(useApp.getState().history.length).toBe(0); // createDocumentWindow records "create map window"
  });

  it("is one undo step in classic layout, where it changes the active dataset and the tab", () => {
    useApp.setState({ layoutMode: "classic", activeId: null } as never);
    useApp.getState().applyOriginFigure("L1");
    expect(useApp.getState().history.length).toBe(1);
    expect(useApp.getState().activeId).toBe("d1");
  });

  it("renames no plot window for a map page, and names the map window it opened after the page", async () => {
    // the focused plot window shows OTHER data under a computed title: the page must not rename it
    useApp.setState({
      datasets: [matrix("d1", "Matrix01"), matrix("d2", "Matrix02"), matrix("d9", "Other")],
      plotWindows: [
        { id: "w1", kind: "plot", datasetId: "d9", z: 1, title: "P:Other" },
        { id: "map-d1", kind: "map", datasetId: "d1", z: 2, title: "P:Matrix01" },
      ],
      focusedWindowId: "w1",
    } as never);
    useApp.getState().applyOriginFigure("L1");
    await flush();
    const titles = Object.fromEntries(useApp.getState().plotWindows.map((w) => [w.id, w.title]));
    expect(titles.w1).toBe("P:Other");
    expect(titles["map-d1"]).toBe("Figure");
  });

  it("names the map window the import opened (a computed title) and keeps one the user typed", async () => {
    openMapWindowFor.mockResolvedValueOnce({ id: "map-d1", name: "d1", existed: true });
    useApp.setState({ plotWindows: [{ id: "w1", kind: "plot", datasetId: "d1", z: 1, title: "" }, { id: "map-d1", kind: "map", datasetId: "d1", z: 2, title: "P:Matrix01 (2)" }] } as never);
    useApp.getState().applyOriginFigure("L1");
    await flush();
    expect(useApp.getState().plotWindows.find((w) => w.id === "map-d1")?.title).toBe("Figure");
  });

  it("leaves the title of a map window that was already open", async () => {
    openMapWindowFor.mockResolvedValueOnce({ id: "map-d1", name: "d1", existed: true });
    useApp.setState({ plotWindows: [{ id: "w1", kind: "plot", datasetId: "d1", z: 1, title: "" }, { id: "map-d1", kind: "map", datasetId: "d1", z: 2, title: "mine" }] } as never);
    useApp.getState().applyOriginFigure("L1");
    await flush();
    expect(useApp.getState().plotWindows.find((w) => w.id === "map-d1")?.title).toBe("mine");
  });
});
