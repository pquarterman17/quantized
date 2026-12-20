// The export side of layers in a multi-panel view: the request's layers carry their panel, the ones the view leaves out are removed
// and named, and a plot with no layers is left exactly as it was.
import { afterEach, describe, expect, it } from "vitest";

import type { FigureSpec } from "./api/figures";
import type { GraphLayer, LayerAt, TableOwner } from "./graphLayers";
import type { LinkedCurve } from "./types";
import { layersWire } from "./graphLayersWire";
import { panelLayers, withPageLayers, withPanelLayers } from "./layerPanelsSpec";
import type { Dataset } from "./types";

/** Test stand-in for a table layer's saved `owner`: remember it by id, and the builders below put it on the layer. */
const owned = new Map<string, TableOwner>();
const rememberTableOwner = (id: string, o: TableOwner): void => void owned.set(id, o);
const resetTableOwners = (): void => owned.clear();
const ownerOf = (id: string): { curves?: LinkedCurve[] } => {
  const o = owned.get(id);
  return o ? { curves: [{ datasetId: o.datasetId, xKey: null, yKey: o.yKey, label: "" }] } : {};
};

afterEach(resetTableOwners);

const table = (id: string): GraphLayer => ({ id, kind: "table", at: [0.6, 0.1, 0.3, 0.2], rows: [["p", "v"], ["m", "1"]], header: true, auto: true, ...ownerOf(id) });
const image = (id: string, at: LayerAt): GraphLayer => ({ id, kind: "image", at, src: "data:image/png;base64,iVBORw0KGgo=", name: "i" });
const spec = (over: Partial<FigureSpec>, layers: GraphLayer[]): FigureSpec => {
  const wire = layersWire(layers, [] as Dataset[]);
  return {
    dataset: { time: [0, 1, 4, 5], values: [[1], [2], [3], [4]], labels: ["A"], units: [""], metadata: {} },
    ...over,
    overrides: { ...over.overrides, ...(wire ? { layers: wire } : {}) },
  } as FigureSpec;
};

describe("withPanelLayers (an x-break row, a facet grid)", () => {
  it("leaves a single plot and a plot with no layers exactly as it was", () => {
    const flat = spec({}, [table("t")]);
    expect(withPanelLayers(flat, [table("t")])).toEqual({ spec: flat, note: null });
    const broken = spec({ overrides: { x_breaks: [[2, 3]] } }, []);
    expect(withPanelLayers(broken, [])).toEqual({ spec: broken, note: null });
  });

  it("puts the table on the last segment of the break and every layer's panel on the wire", () => {
    const layers = [table("t"), image("i", [0.05, 0.1, 0.2, 0.2])];
    const out = withPanelLayers(spec({ overrides: { x_breaks: [[2, 3]] } }, layers), layers);
    expect(out.note).toBeNull();
    expect(out.spec.overrides!.layers!.map((l) => [l.kind, l.panel])).toEqual([["table", 1], ["image", 0]]);
    // the segments span 1 and 1 (x 0..1 and 4..5): the halves
    expect(out.spec.overrides!.layers![1]!.at).toEqual([0.1, 0.1, 0.4, 0.2]);
    expect(out.spec.overrides!.layers![0]!.at).toEqual([0.6, 0.1, 0.3, 0.2]); // a table keeps its place in its panel
  });

  it("removes what a facet grid cannot place and names it", () => {
    const layers = [table("t"), image("i", [0.1, 0.1, 0.2, 0.2])];
    const flat = spec({ facets: [{}, {}, {}] as unknown as FigureSpec["facets"] }, layers);
    const out = withPanelLayers(flat, layers);
    expect(out.spec.overrides!.layers!.map((l) => l.kind)).toEqual(["image"]);
    expect(out.note).toMatch(/^Not drawn in this view: results table \(no panel of a facet grid holds the fitted curve\)\.$/);
  });

  it("names the notes, shapes and shaded regions it does not draw, with or without layers", () => {
    const flat = spec({ overrides: { x_breaks: [[2, 3]], annotations: [{ x: 1, y: 1, text: "n" }], shapes: [{ kind: "line", x1: 0, y1: 0, x2: 1, y2: 1 }] } as FigureSpec["overrides"] }, []);
    expect(withPanelLayers(flat, []).note).toMatch(/1 note .*; 1 shape /);
  });

  it("drops the layers whole when the wire no longer matches the plot's list", () => {
    const flat = spec({ overrides: { x_breaks: [[2, 3]] } }, [table("t")]);
    const out = withPanelLayers(flat, [table("t"), table("u")]);
    expect(out.spec.overrides!.layers).toBeUndefined();
    expect(out.note).toMatch(/changed/);
  });
});

describe("panelLayers (a stack)", () => {
  it("hands each panel its own list, in layer order, tables by their recorded curve", () => {
    rememberTableOwner("t", { datasetId: "d1", yKey: 2 });
    const layers = [table("t"), image("i", [0.1, 0.4, 0.2, 0.2])];
    const wire = layersWire(layers, [] as Dataset[]);
    const { lists } = panelLayers(wire, layers, { kind: "stack", datasetId: "d1", channels: [0, 2, 1] });
    expect(lists.map((l) => l.map((x) => x.kind))).toEqual([[], ["table", "image"], []]);
  });
});

describe("withPageLayers (an imported page)", () => {
  it("puts the table on the panel that plots its curve and leaves a statistics panel without layers", () => {
    rememberTableOwner("t", { datasetId: "d1", yKey: 3 });
    const page = { rows: 1, cols: 2, panels: [{ figure: {}, row: 0, col: 0 }, { figure: {}, row: 0, col: 1 }] } as unknown as Parameters<typeof withPageLayers>[0];
    const panels = [{ datasetId: "d1", yKeys: [1], row: 0, col: 0 }, { datasetId: "d1", yKeys: [3], row: 0, col: 1 }];
    const out = withPageLayers(page, [table("t")], [], panels, true);
    expect(out.spec.panels.map((p) => p.figure.overrides?.layers?.length ?? 0)).toEqual([0, 1]);
    expect(out.note).toBeNull();
    expect(out.spec.panels[1]!.figure.overrides!.layers![0]).toMatchObject({ kind: "table", inside: true }); // never beside a page's panel
    const stat = withPageLayers(page, [table("t")], [], [panels[0]!, { ...panels[1]!, stat: {} }], true);
    expect(stat.spec.panels.every((p) => !p.figure.overrides?.layers)).toBe(true);
    expect(stat.note).toMatch(/not linked|no panel/);
  });
});
