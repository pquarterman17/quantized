// A results table's saved `owner` (the fit curve it was made for): sanitised on load, followed through column edits, cleared when its
// dataset goes, and inferred for a table saved without one only when exactly one saved fit printed its values.
import { describe, expect, it } from "vitest";

import type { GraphLayer, TableLayer } from "./graphLayers";
import { sanitizeLayer, sanitizeLayers } from "./graphLayers";
import { layerSourcesPatch, type WindowViewIO } from "./graphLayerRemap";
import { savedOwner } from "./layerPanels";
import { clearTableOwners } from "../store/tableOwnerClear";
import { useApp } from "../store/useApp";
import { singleFitTable, DEFAULT_WANT } from "./fitTableLayer";
import { inferTableOwner } from "./tableOwnerInfer";
import type { Dataset } from "./types";

const curve = (datasetId: string, yKey: number) => ({ datasetId, xKey: null, yKey, label: "" });
const table = (over: Partial<TableLayer> = {}): TableLayer => ({ id: "t", kind: "table", at: [0.6, 0.1, 0.3, 0.2], rows: [["Parameter", "Value"], ["m", "1"]], header: true, auto: true, ...over });
const io = {
  view: (w: unknown) => (w as { view: unknown }).view,
  sync: (w: unknown, v: unknown) => ({ ...(w as object), view: v }),
} as unknown as WindowViewIO;

describe("a results table's saved curve on load", () => {
  it("keeps one valid curve and drops a malformed one, never the layer", () => {
    const ok = sanitizeLayer(table({ curves: [curve("d1", 2)] })) as TableLayer;
    expect(savedOwner(ok)).toEqual({ datasetId: "d1", yKey: 2 });
    for (const bad of [[{ datasetId: "", yKey: 1, xKey: null }], [{ datasetId: "d", yKey: "1", xKey: null }], "x", null, []]) {
      const out = sanitizeLayer({ ...table(), curves: bad }) as TableLayer;
      expect(out.kind).toBe("table");
      expect(savedOwner(out)).toBeUndefined();
    }
  });

  it("is the only addition: without it the layer is what an older release saved, and an older sanitiser reads the rest", () => {
    const { curves: _c, ...plain } = sanitizeLayer(table({ curves: [curve("d1", 0)] })) as TableLayer;
    expect(Object.keys(plain).sort()).toEqual(["at", "auto", "header", "id", "kind", "rows"]);
    expect(sanitizeLayers([table()])[0]).toEqual(table());
  });
});

describe("the saved curve follows its column and goes with its dataset", () => {
  const holder = (layers: GraphLayer[]) => ({ layers, plotWindows: [{ id: "w", kind: "plot", view: { layers } }] as never, editableFigures: [] });

  it("moves with the column, and reads as unknown when the column is deleted (never moved onto a neighbour)", () => {
    const s = holder([table({ curves: [curve("d1", 3)] }), table({ id: "u", curves: [curve("d2", 3)] })]);
    const moved = layerSourcesPatch(s, "d1", (c) => c - 1, io);
    expect(savedOwner(moved.layers![0]!)).toEqual({ datasetId: "d1", yKey: 2 });
    expect(savedOwner(moved.layers![1]!)).toEqual({ datasetId: "d2", yKey: 3 }); // another dataset's
    expect(savedOwner(layerSourcesPatch(s, "d1", () => -1, io).layers![0]!)).toBeUndefined();
  });

  it("is cleared by whichever action removes its dataset (the library is watched)", () => {
    const ds = (id: string) => ({ id, name: id, data: { time: [], values: [], labels: [], units: [], metadata: {} } }) as unknown as Dataset;
    useApp.setState({ datasets: [ds("d1"), ds("d2")], layers: [table({ curves: [curve("d1", 3)] })], plotWindows: [] });
    useApp.setState({ datasets: [ds("d2")] });
    expect((useApp.getState().layers[0] as TableLayer).curves).toBeUndefined();
  });

  it("is cleared, in the live plot and every window, when its dataset is removed", async () => {
    const layers = [table({ curves: [curve("d1", 3)] }), table({ id: "u", curves: [curve("d2", 1)] })];
    useApp.setState({ layers, plotWindows: [] });
    clearTableOwners(["d1"]);
    const after = useApp.getState().layers as TableLayer[];
    expect(after[0]!.curves).toBeUndefined();
    expect(after[1]!.curves).toEqual([curve("d2", 1)]);
  });
});

describe("inferTableOwner (a table saved without an owner)", () => {
  const fitted = (id: string, params: number[], yKey = 1): Dataset =>
    ({ id, name: id, data: { time: [], values: [], labels: [], units: [], metadata: {} }, fitSpec: { model: "Linear", yKey, params, errors: params.map(() => 0.01) } }) as unknown as Dataset;
  const result = (params: number[]) => ({ params, errors: params.map(() => 0.01), R2: 0.99, chiSqRed: 1.1 }) as never;
  const rowsOf = (params: number[]) => singleFitTable(["m", "b"], result(params), DEFAULT_WANT);

  it("is the one saved fit whose values the table prints", () => {
    const a = fitted("a", [0.363, 1.036], 2);
    const b = fitted("b", [5, 6]);
    expect(inferTableOwner(table({ rows: rowsOf([0.363, 1.036]) }), [a, b])).toEqual({ datasetId: "a", yKey: 2 });
  });

  it("is unknown when no fit, or two fits, print the same values", () => {
    const rows = rowsOf([0.363, 1.036]);
    expect(inferTableOwner(table({ rows }), [fitted("b", [5, 6])])).toBeUndefined();
    expect(inferTableOwner(table({ rows }), [fitted("a", [0.363, 1.036]), fitted("c", [0.363, 1.036])])).toBeUndefined();
    expect(inferTableOwner(table({ rows: [["x", "y"]] }), [fitted("a", [0.363, 1.036])])).toBeUndefined();
  });
});
