// A page of several heat maps opens one map window per layer, and ONE undo step takes the whole page back (through the real
// applyOriginFigure and the real window store, not a mock): opening the same page again opens nothing new.
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { EMPTY_MAP_VIEWS } from "../lib/mapView";
import type { OriginFigureEntry } from "../lib/originFigures";
import type { Dataset, OriginFigure } from "../lib/types";
import { dock, emptyLayout } from "../lib/windowLayout/ops";
import { loadOriginApplyLibs } from "./originApplyLibs";
import { useApp } from "./useApp";

vi.mock("../components/overlays/ConfirmDialog", () => ({ askConfirm: vi.fn() }));
beforeAll(async () => {
  await loadOriginApplyLibs();
});

const matrix = (id: string, book: string): Dataset => ({
  id, name: `P:${book}`,
  data: {
    time: [1, 2, 1, 2], values: [[1, 1, 0], [2, 1, 1], [1, 2, 2], [2, 2, 3]], labels: ["X", "Y", "Z"], units: ["", "", ""],
    metadata: { origin_book: book, is2D: true, map_shape: [2, 2], x_column_name: "X", origin_column_names: ["Y", "Z"] },
  },
});
const layer = (n: number): OriginFigureEntry => ({
  id: `L${n}`, stem: "P", datasetId: `d${n}`, siblingIds: ["d1", "d2", "d3", "d4"],
  figure: {
    name: "Page", layer: n, x_from: 0.5, x_to: 2.5, x_log: false, y_from: 0.5, y_to: 2.5, y_log: false, n_curves: 0,
    annotations: [], curves: [], map: { book: `M${n}`, kind: "heatmap" },
  } as unknown as OriginFigure,
});
const s = () => useApp.getState();
const maps = () => s().plotWindows.filter((w) => w.kind === "map");
/** Long enough for a second opening to have done what it does (it must do nothing). */
const flush = () => new Promise<void>((r) => setTimeout(r, 80));
/** The four windows are in: a lazy chunk may take longer than any fixed wait on a busy machine. */
const opened = () => vi.waitFor(() => expect(maps()).toHaveLength(4), { timeout: 5000 });

beforeEach(() => {
  vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")));
  useApp.setState({
    datasets: [1, 2, 3, 4].map((n) => matrix(`d${n}`, `M${n}`)), originFigures: [1, 2, 3, 4].map(layer),
    layoutMode: "windows", activeId: "d1", plotWindows: [], focusedWindowId: null, history: [], future: [], macroSteps: [],
    windowLayout: dock(emptyLayout(), "plot:none", "centre"), mapViews: EMPTY_MAP_VIEWS,
  } as never);
});

describe("a page of four maps", () => {
  it("opens four windows, each on its own layer, and is ONE undo step", async () => {
    s().applyOriginFigure("L1");
    await opened();
    expect(maps().map((w) => [w.datasetId, w.pageId])).toEqual([["d1", "L1"], ["d2", "L2"], ["d3", "L3"], ["d4", "L4"]]);
    expect(s().history.map((h) => h.label)).toEqual(["create map window"]);
    s().undo();
    expect(maps()).toHaveLength(0);
  });

  it("opens no fifth window when the same row is opened again", async () => {
    s().applyOriginFigure("L1");
    await opened();
    const steps = s().history.length;
    s().applyOriginFigure("L1");
    await flush();
    expect(maps()).toHaveLength(4);
    expect(s().history.length).toBe(steps);
  });
});
