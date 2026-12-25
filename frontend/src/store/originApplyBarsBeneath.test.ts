// A layer split over its two Y scales whose bars Origin lists before its lines: every production path that puts the two
// halves on one plot (the apply onto the book itself, the overlay of two books, a page panel) plots the bars first, so
// the lines lie over them on screen and in the export (`lib/originPanelPairs.barsBeneath`).

import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { resolveSpatialPanels } from "../lib/originSpatialPanels";
import type { Dataset, DataStruct, OriginFigure } from "../lib/types";
import { loadOriginApplyLibs } from "./originApplyLibs";
import { useApp } from "./useApp";
import { mainWindow } from "./windowDefaults";

vi.mock("../components/overlays/ConfirmDialog", () => ({ askConfirm: vi.fn() }));
beforeAll(async () => { await loadOriginApplyLibs(); });

const book = (name: string): DataStruct => ({
  time: [1, 2, 3], values: [[1, 10], [2, 20], [3, 30]], labels: ["B", "C"], units: ["", ""],
  metadata: { origin_book: name, x_column_name: "", origin_column_names: ["B", "C"], column_designations: { A: "X", B: "Y", C: "Y" } },
});
const ds = (id: string, name: string): Dataset => ({ id, name: `P:${name}`, data: book(name) });
const half = (layer: number, curve: OriginFigure["curves"], yTo: number): OriginFigure =>
  ({
    name: "G", layer, x_from: 0, x_to: 4, x_log: false, y_from: 0, y_to: yTo, y_log: false, n_curves: 1, annotations: [], curves: curve,
    frame: { left: 10, top: 10, right: 90, bottom: 90 }, second_y_pair: true, bars_beneath_lines: true,
  }) as OriginFigure;
const entry = (id: string, datasetId: string, fig: OriginFigure) => ({ id, stem: "P", datasetId, siblingIds: ["d1", "d2"], figure: fig });
const line = (bk: string) => [{ book: bk, x: "", y: "B" }];
const bars = (bk: string) => [{ book: bk, x: "", y: "C", plotType: "column" as const }];

beforeEach(() => {
  useApp.setState({ datasets: [ds("d1", "Book1"), ds("d2", "Book2")], activeId: null, history: [], future: [], macroSteps: [], refLines: [], plotWindows: [mainWindow(null, "w1")], focusedWindowId: "w1" });
});

/** The bars' channel is the one on Y2; it must stand first in the plotted order. */
function barsFirst(): void {
  const { y2Keys, yKeys } = useApp.getState();
  expect(y2Keys).toHaveLength(1);
  expect(yKeys).toHaveLength(2);
  expect(yKeys?.[0]).toBe(y2Keys?.[0]);
}

describe("bars beneath the lines of a split layer", () => {
  it("on the apply onto one book", () => {
    useApp.setState({ originFigures: [entry("a", "d1", half(1, line("Book1"), 130)), entry("b", "d1", half(2, bars("Book1"), 6))] });
    useApp.getState().applyOriginFigure("a");
    expect(useApp.getState().yKeys).toEqual([1, 0]);
    barsFirst();
  });

  it("on the overlay of two books", () => {
    useApp.setState({ originFigures: [entry("a", "d1", half(1, line("Book1"), 130)), entry("b", "d2", half(2, bars("Book2"), 6))] });
    useApp.getState().applyOriginFigure("a");
    expect(useApp.getState().activeId).not.toBe("d1"); // the built overlay
    barsFirst();
  });

  it("on a panel of a page", () => {
    const other = { ...half(3, line("Book1"), 5), second_y_pair: undefined, bars_beneath_lines: undefined, frame: { left: 10, top: 100, right: 90, bottom: 180 } } as OriginFigure;
    const res = resolveSpatialPanels(
      [entry("a", "d1", half(1, line("Book1"), 130)), entry("b", "d1", half(2, bars("Book1"), 6)), entry("c", "d1", other)] as never,
      [ds("d1", "Book1")],
    );
    const pair = res?.panels.find((p) => p.y2Keys?.length);
    expect(pair?.yKeys).toEqual([1, 0]);
  });
});
