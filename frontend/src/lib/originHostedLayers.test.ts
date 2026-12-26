import { describe, expect, it } from "vitest";
import { figureOnHostY, hostedLayerGroup, hostedYMap, onHostY } from "./originHostedLayers";
import type { OriginFigure } from "./types";

const frame = { left: 100, top: 100, right: 900, bottom: 700 };
const layer = (n: number, over: Record<string, unknown> = {}): { figure: OriginFigure } => ({
  figure: {
    name: "G", layer: n, x_from: 0, x_to: 10, x_log: false, y_from: 0, y_to: 100, y_log: false, frame,
    curves: [{ book: "Book1", y: "B" }], ...(n > 1 ? { tick_labels_hidden: ["x", "y"] } : {}), ...over,
  } as unknown as OriginFigure,
});

describe("hostedLayerGroup (F-1173)", () => {
  it("takes three coincident layers whose upper Y axes are hidden", () => {
    const fam = [layer(3, { y_from: -9, y_to: 11 }), layer(1), layer(2, { y_from: 0, y_to: 5 })];
    const g = hostedLayerGroup(fam);
    expect(g?.host.figure.layer).toBe(1);
    expect(g?.hosted.map((m) => m.figure.layer)).toEqual([2, 3]);
  });
  it("fails closed: two layers, a shown Y axis, another X range, a log Y, error bars", () => {
    expect(hostedLayerGroup([layer(1), layer(2)])).toBeNull();
    expect(hostedLayerGroup([layer(1), layer(2), layer(3, { tick_labels_hidden: ["x"] })])).toBeNull();
    expect(hostedLayerGroup([layer(1), layer(2), layer(3, { x_to: 20 })])).toBeNull();
    expect(hostedLayerGroup([layer(1), layer(2), layer(3, { y_log: true })])).toBeNull();
    expect(hostedLayerGroup([layer(1), layer(2), layer(3, { curves: [{ book: "B", y: "C", yErr: "D" }] })])).toBeNull();
  });
});

describe("hosted Y map", () => {
  it("lines the two ranges up over the shared frame", () => {
    const host = layer(1).figure;
    const m = hostedYMap(host, layer(2, { y_from: -10, y_to: 550 }).figure);
    expect(m.scale * -10 + m.shift).toBeCloseTo(0);
    expect(m.scale * 550 + m.shift).toBeCloseTo(100);
  });
  it("maps a copy of the column and leaves the source alone", () => {
    const ds = { id: "d", data: { time: [0, 1], values: [[0, 5], [0, 10]], labels: [], units: [] } } as never;
    const [b] = onHostY([{ ds, xCh: -2, yCh: 1, label: "x", unit: "", style: null, designation: "Y" }] as never, { scale: 2, shift: 1 }, false);
    expect(b.ds.data.values.map((r: number[]) => r[1])).toEqual([11, 21]);
    expect((ds as { data: { values: number[][] } }).data.values[0][1]).toBe(5);
    expect(b.legendLabel).toBe("");
  });
  it("moves a hosted layer's notes onto the host's Y", () => {
    const host = layer(1).figure;
    const f = layer(2, { y_from: 0, y_to: 50, annotation_marks: [{ text: "t", x: 1, y: 25 }] }).figure;
    expect(figureOnHostY(host, f).annotation_marks?.[0].y).toBeCloseTo(50);
  });
  it("moves a hosted layer's data marks as it moves its drawn lines", () => {
    const at = { x1: 1, x2: 2, y1: 20, y2: 40 };
    const f = layer(2, { y_from: 0, y_to: 50, data_marks: [{ kind: "rect", ...at }], drawn_shapes: [{ kind: "line", ...at }] }).figure;
    const g = figureOnHostY(layer(1).figure, f);
    expect(g.data_marks?.[0]).toMatchObject({ x1: 1, x2: 2, y1: 40, y2: 80 });
    expect(g.data_marks?.[0].y1).toBe(g.drawn_shapes?.[0].y1);
  });
});
