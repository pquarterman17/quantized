import { describe, expect, it } from "vitest";
import { extraYOf, multiYLayerGroup, overlayHostedCount, overlayYnColumns, yAxisColumns } from "./originMultiYLayers";
import { resolveExtraYAxes } from "./multiY";
import { BLANK_TITLE } from "./sharedAxisTitle";
import type { OriginFigure } from "./types";

const frame = { left: 100, top: 100, right: 900, bottom: 700 };
const layer = (n: number, over: Record<string, unknown> = {}): { figure: OriginFigure } => ({
  figure: {
    name: "G", layer: n, x_from: 0, x_to: 10, x_log: false, y_from: n, y_to: 10 * n, y_log: false, frame, y_step: 5,
    curves: [{ book: "Book1", y: "B" }], ...over,
  } as unknown as OriginFigure,
});

describe("multiYLayerGroup (F-1174)", () => {
  it("takes three coincident layers that each show their own Y numbers: layer 2 is Y2, layer 3 is Y3", () => {
    const g = multiYLayerGroup([layer(3), layer(1), layer(2)]);
    expect(g?.host.figure.layer).toBe(1);
    expect(g?.right.figure.layer).toBe(2);
    expect(g?.extras.map((m) => m.figure.layer)).toEqual([3]);
  });
  it("takes up to eight layers and no more", () => {
    expect(multiYLayerGroup(Array.from({ length: 8 }, (_, i) => layer(i + 1)))?.extras).toHaveLength(6);
    expect(multiYLayerGroup(Array.from({ length: 9 }, (_, i) => layer(i + 1)))).toBeNull();
  });
  it("fails closed: two layers, hidden Y numbers (a hosted page), another X range, log Y, notes, error bars, another frame, row ranges", () => {
    expect(multiYLayerGroup([layer(1), layer(2)])).toBeNull();
    expect(multiYLayerGroup([layer(1), layer(2), layer(3, { tick_labels_hidden: ["x", "y"] })])).toBeNull();
    expect(multiYLayerGroup([layer(1), layer(2), layer(3, { tick_labels_hidden: ["x"] })])).not.toBeNull(); // X numbers hidden is the usual stacked page
    expect(multiYLayerGroup([layer(1), layer(2), layer(3, { x_to: 20 })])).toBeNull();
    expect(multiYLayerGroup([layer(1), layer(2), layer(3, { y_log: true })])).toBeNull();
    expect(multiYLayerGroup([layer(1, { y_log: true }), layer(2), layer(3)])).toBeNull();
    expect(multiYLayerGroup([layer(1), layer(2), layer(3, { annotation_marks: [{ text: "t", x: 1, y: 2 }] })])).toBeNull();
    expect(multiYLayerGroup([layer(1), layer(2), layer(3, { drawn_shapes: [{ kind: "line" }] })])).toBeNull();
    expect(multiYLayerGroup([layer(1), layer(2), layer(3, { curves: [{ book: "B", y: "C", yErr: "D" }] })])).toBeNull();
    expect(multiYLayerGroup([layer(1), layer(2), layer(3, { frame: { ...frame, right: 800 } })])).toBeNull();
    expect(multiYLayerGroup([layer(1), layer(2), layer(3, { row_range: { from: 0, to: 4 } })])).toBeNull();
  });
});

describe("the saved Y3+ axis", () => {
  it("carries the layer's own range, step and title, a linear scale and ink (the colour is not decoded)", () => {
    expect(extraYOf(layer(3, { y_from: 7.27, y_to: 7.46, y_step: 0.02, y2_title: "Right" }).figure)).toEqual({ lim: [7.27, 7.46], scale: "linear", step: 0.02, fmt: null, label: "Right", color: null });
  });
  it("keeps Origin's hidden title blank through the resolve (not derived from the series)", () => {
    const hidden = extraYOf(layer(3, { y_title_hidden: true, y2_title_hidden: true }).figure);
    expect(hidden.label).toBe(BLANK_TITLE);
    const r = resolveExtraYAxes([0, 1], { yAxes: [hidden], yAxisOf: { 1: 3 } }, { scale: "linear", fmt: {} as never });
    expect(r.axes[0].label).toBe(BLANK_TITLE);
    expect(r.orphans).toEqual([]);
  });
});

describe("overlay metadata", () => {
  it("numbers each extra layer's columns after the right layer's and reads them back", () => {
    expect(yAxisColumns(5, [[1, 2], [3]])).toEqual({ 3: [5, 6], 4: [7] });
    expect(overlayYnColumns({ metadata: { origin_overlay_yn: { 3: [5, 6], 4: [7] } } })).toEqual([["3", [5, 6]], ["4", [7]]]);
    expect(overlayYnColumns({ metadata: {} })).toEqual([]);
    expect(overlayYnColumns(null)).toEqual([]);
  });
  it("counts hosted columns", () => {
    expect(overlayHostedCount({ metadata: { origin_overlay_hosted: { 3: [1, 0, ""], 4: [1, 0, ""] } } })).toBe(2);
    expect(overlayHostedCount({})).toBe(0);
  });
});
