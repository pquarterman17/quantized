// A page saved before layers on the same axes were drawn as one (F-1661) keeps its Origin page when the project is opened:
// the file holds a panel, and perhaps an overlay book with the user's edits, per layer, and none for the joined layer.
// The states below are what v0.61.0 leaves in a project (its own apply, run over the local corpus, gave the same shapes).

import { beforeAll, describe, expect, it, vi } from "vitest";

import type { Dataset, DataStruct, OriginFigure } from "../lib/types";
import { loadOriginApplyLibs, originApplyLibs } from "./originApplyLibs";
import { rebuildPage } from "./originPageRebuild";
import { useApp } from "./useApp";

vi.mock("../components/overlays/ConfirmDialog", () => ({ askConfirm: vi.fn() }));
beforeAll(async () => { await loadOriginApplyLibs(); });

const book = (name: string): DataStruct => ({
  time: [0, 1, 2], values: [[1], [2], [3]], labels: [`${name} y`], units: [""],
  metadata: { origin_book: name, x_column_name: "A", origin_column_names: ["B"] },
});
const books: Dataset[] = [1, 2, 3, 4].map((i) => ({ id: `d${i}`, name: `P:B${i}`, data: book(`B${i}`) }));
const TOP = { left: 100, top: 100, right: 900, bottom: 500 };
const LOW = { left: 100, top: 550, right: 900, bottom: 900 };
const layer = (n: number, frame: OriginFigure["frame"], on: number[], more: Partial<OriginFigure> = {}) => ({
  id: `L${n}`, stem: "P", datasetId: `d${on[0]}`, siblingIds: books.map((d) => d.id),
  figure: {
    name: "G", layer: n, frame, page: { width: 1000, height: 1000 }, x_from: 0, x_to: 3, x_log: false, y_from: 0, y_to: 10, y_log: false, n_curves: on.length,
    annotations: [], curves: on.map((k) => ({ book: `B${k}`, x: "A", y: "B", xRecorded: true })), ...more,
  } as unknown as OriginFigure,
});
type Layers = ReturnType<typeof layer>[];
/** An overlay an older version saved for one layer, with a value the user typed into it. */
const overlayOf = (id: string, on: number[]): Dataset => ({
  id: `o${id}`, name: `P:G ${id} (overlay)`,
  data: {
    time: [0, 1, 2], values: [on.map(() => -7), on.map(() => 2), on.map(() => 3)], labels: on.map((k) => `B${k}`), units: on.map(() => ""),
    metadata: { origin_overlay: true, origin_overlay_source: id, origin_overlay_entry: id, origin_overlay_panel: true },
  },
});
const rebuilt = (originFigures: Layers, more: Dataset[] = []) => {
  const page = rebuildPage({ originFigures, datasets: [...books, ...more] }, "L1", originApplyLibs()!);
  if ("reason" in page) throw new Error(page.reason);
  return { panels: page.composition.panels.map((p) => [p.datasetId, p.sourceFigureIds]), note: page.note };
};

describe("a page saved before its layers were joined", () => {
  it("keeps a panel per layer where the file has no overlay for the joined one", () => {
    const { panels, note } = rebuilt([layer(1, TOP, [1]), layer(2, TOP, [2]), layer(3, LOW, [3])]);
    expect(panels).toEqual([["d1", ["L1"]], ["d2", ["L2"]], ["d3", ["L3"]]]);
    expect(note).toContain("does not show every curve");
  });

  it("does not take the first layer's own overlay for the joined one", () => {
    const { panels, note } = rebuilt([layer(1, TOP, [1, 4]), layer(2, TOP, [2]), layer(3, LOW, [3])], [overlayOf("L1", [1, 4])]);
    expect(panels).toEqual([["oL1", ["L1"]], ["d2", ["L2"]], ["d3", ["L3"]]]);
    expect(note).toContain("does not show every curve");
  });

  it("falls back per joined layer: the other joined layers keep what the file holds for them", () => {
    const four = [layer(1, TOP, [1]), layer(2, TOP, [1], { curves: [{ book: "B1", x: "A", y: "C" }] as never }), layer(3, LOW, [3]), layer(4, LOW, [4])];
    const two: Dataset = { ...books[0], data: { ...book("B1"), values: [[1, 4], [2, 5], [3, 6]], labels: ["b", "c"], units: ["", ""], metadata: { origin_book: "B1", x_column_name: "A", origin_column_names: ["B", "C"] } } };
    const page = rebuildPage({ originFigures: four, datasets: [two, ...books.slice(1)] }, "L1", originApplyLibs()!);
    expect("composition" in page && page.composition.panels.map((p) => [p.datasetId, p.yKeys, p.sourceFigureIds])).toEqual([
      ["d1", [0, 1], ["L1"]], ["d3", [0], ["L3"]], ["d4", [0], ["L4"]],
    ]);
  });

  it("draws a layer that needs an overlay only by a later rule from its book, as the file was saved", () => {
    const twice = [{ book: "B1", x: "A", y: "B", xRecorded: true }, { book: "B1", x: "A", y: "B", xRecorded: true }];
    const { panels, note } = rebuilt([layer(1, TOP, [1], { curves: twice as never }), layer(3, LOW, [3])]);
    expect(panels).toEqual([["d1", ["L1"]], ["d3", ["L3"]]]);
    expect(note).toContain("does not show every curve");
  });

  it("still says so when an overlay every version needs is gone", () => {
    expect(() => rebuilt([layer(1, TOP, [1, 4]), layer(3, LOW, [3])])).toThrow("overlay book is gone");
  });
});

it("a page applied now comes back joined, from its own overlay with the user's edit, and says nothing", () => {
  const originFigures = [layer(1, TOP, [1]), layer(2, TOP, [2]), layer(3, LOW, [3])];
  useApp.setState({ datasets: books, originFigures, activeId: null, composition: null });
  useApp.getState().applyOriginFigure("L1");
  const made = useApp.getState().datasets.find((d) => d.data.metadata?.origin_overlay_source === "L1")!;
  expect(made.data.metadata?.origin_overlay_joined).toEqual([1, 2]);
  const { panels, note } = rebuilt(originFigures, [{ ...made, data: { ...made.data, values: [[-7, -7], ...made.data.values.slice(1)] } }]);
  expect(panels).toEqual([[made.id, ["L1"]], ["d3", ["L3"]]]);
  expect(note).toBeUndefined();
});
