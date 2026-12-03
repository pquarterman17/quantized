// F-483: a curve Origin draws against ROW NUMBERS (record X id 0, `OriginCurve.xRows`) opens through the overlay, from a copy of
// its book whose X is 1..n (Origin's X, COM-read), never against the importer's 0-based index.

import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { Dataset, DataStruct, OriginCurve, OriginFigure } from "../lib/types";
import { loadOriginApplyLibs } from "./originApplyLibs";
import { useApp } from "./useApp";
import { mainWindow } from "./windowDefaults";

vi.mock("../components/overlays/ConfirmDialog", () => ({ askConfirm: vi.fn() }));
beforeAll(async () => { await loadOriginApplyLibs(); });

const N = 8;
// a book with NO X column: every column is a Y, the importer's X is the 0-based row index
const book: DataStruct = {
  time: Array.from({ length: N }, (_, i) => i),
  values: Array.from({ length: N }, (_, i) => [100 + i, 200 + i, 300 + i]),
  labels: ["A", "B", "C"],
  units: ["", "", ""],
  metadata: { origin_book: "Cycle", x_column_name: "", origin_column_names: ["A", "B", "C"], column_designations: { A: "Y", B: "Y", C: "Y" } },
};
const ds: Dataset = { id: "d1", name: "P:Cycle", data: book };
const rows = (y: string): OriginCurve => ({ book: "Cycle", x: "", y, xRows: true });

const entry = (name: string, curves: OriginCurve[], extra: Partial<OriginFigure> = {}) => ({
  id: name, stem: "P", datasetId: "d1", siblingIds: ["d1"],
  figure: { name, x_from: 0, x_to: N, x_log: false, y_from: 0, y_to: 400, y_log: false, n_curves: curves.length, annotations: [], curves, ...extra } as OriginFigure,
});

beforeEach(() => {
  useApp.setState({
    datasets: [ds], activeId: null, history: [], future: [], macroSteps: [], xKey: null, yKeys: null, hiddenChannels: [], errKeys: {}, rowRange: undefined,
    plotWindows: [mainWindow(null, "w1")], focusedWindowId: "w1",
    originFigures: [
      entry("one", [rows("C")]),
      entry("two", [rows("A"), rows("C")]),
      entry("ranged", [rows("B")], { row_range: { from: 2, to: 4 } }),
      entry("plain", [{ book: "Cycle", x: "A", y: "C" }]),
    ],
  });
});

const overlay = () => useApp.getState().datasets.find((d) => d.data.metadata?.origin_overlay)!;

describe("applyOriginFigure: Origin's Row Numbers X", () => {
  it("draws one curve against 1..n through an overlay, with the book's own values", () => {
    useApp.getState().applyOriginFigure("one");
    const { data } = overlay();
    expect(data.time).toEqual(Array.from({ length: N }, (_, i) => i + 1));
    expect(data.values.map((r) => r[0])).toEqual(Array.from({ length: N }, (_, i) => 300 + i));
    expect(useApp.getState().yKeys).toEqual([0]);
  });

  it("keeps two curves of one book on ONE block (one X for both)", () => {
    useApp.getState().applyOriginFigure("two");
    const { data } = overlay();
    expect(data.time).toHaveLength(N);
    expect(data.values[3]).toEqual([103, 303]);
  });

  it("leaves the book itself untouched (its X is still the 0-based index)", () => {
    useApp.getState().applyOriginFigure("one");
    expect(useApp.getState().datasets.find((d) => d.id === "d1")!.data.time).toEqual(book.time);
  });

  it("composes with Origin's plot range: rows outside it have no x and no value", () => {
    useApp.getState().applyOriginFigure("ranged");
    const { data } = overlay();
    expect(data.time.map((v) => (Number.isFinite(v) ? v : null))).toEqual([null, null, 3, 4, 5, null, null, null]);
    expect(data.values.map((r) => (Number.isFinite(r[0]) ? r[0] : null))).toEqual([null, null, 202, 203, 204, null, null, null]);
  });

  it("a page without row-number curves is drawn as before (no overlay)", () => {
    useApp.getState().applyOriginFigure("plain");
    expect(useApp.getState().datasets.some((d) => d.data.metadata?.origin_overlay)).toBe(false);
  });
});

// A page of two layers, each with ITS OWN plot range of the same book (SOP_meas Graph47: 18 zoomed layers of one cycle).
describe("applyOriginFigure: a layer's own plot range on a page of panels", () => {
  const layer = (n: number, from: number, to: number) => {
    const e = entry("pg", [rows("C")], { row_range: { from, to }, layer: n, frame: { left: 0.1, top: n === 1 ? 0.1 : 0.55, right: 0.9, bottom: n === 1 ? 0.45 : 0.9 } });
    return { ...e, id: `pg-${n}` };
  };
  beforeEach(() => {
    useApp.setState({ originFigures: [layer(1, 1, 3), layer(2, 5, 6)] });
  });

  it("builds one overlay per layer and blanks the rows outside that layer's own range", () => {
    useApp.getState().applyOriginFigure("pg-1");
    const panels = useApp.getState().datasets.filter((d) => d.data.metadata?.origin_overlay_panel);
    expect(panels).toHaveLength(2);
    const finite = (d: Dataset) => d.data.values.map((r, i) => (Number.isFinite(r[0]) ? i : -1)).filter((i) => i >= 0);
    const byLayer = panels.map(finite).sort((a, b) => a[0] - b[0]);
    expect(byLayer).toEqual([[1, 2, 3], [5, 6]]);
    // the x of a panel is Origin's row number, not the importer's index
    expect(panels.map((d) => d.data.time[finite(d)[0]]).sort()).toEqual([2, 6]);
  });

  it("a range one layer's sheet cannot hold opens neither panel page: this layer alone, with the reason", () => {
    useApp.setState({ originFigures: [layer(1, 1, 3), layer(2, 5, N + 9)] });
    useApp.getState().applyOriginFigure("pg-1");
    const s = useApp.getState();
    expect(s.datasets.filter((d) => d.data.metadata?.origin_overlay_panel)).toHaveLength(0);
    const alone = s.datasets.find((d) => d.data.metadata?.origin_overlay);
    expect(alone?.data.values.map((r, i) => (Number.isFinite(r[0]) ? i : -1)).filter((i) => i >= 0)).toEqual([1, 2, 3]);
  });
});
