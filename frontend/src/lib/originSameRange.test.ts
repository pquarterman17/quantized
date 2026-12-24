import { hostedLayerGroup } from "./originHostedLayers";
import { describe, expect, it } from "vitest";

import { overlayDoubleYPair, overlayTopXPair } from "./originOverlayFigure";
import { sameAxisRange } from "./originSameRange";
import type { OriginFigure } from "./types";

const lin = (a: number, b: number, c: number, d: number): boolean => sameAxisRange(a, b, false, c, d, false);

describe("sameAxisRange", () => {
  it("is relative to the spans, not to 1", () => {
    expect(lin(0, 1e-7, 0, 5e-7)).toBe(false);
    expect(lin(1e-12, 3e-12, 1e-12, 4e-12)).toBe(false);
    expect(lin(1e-12, 3e-12, 1e-12, 3e-12)).toBe(true);
    expect(lin(0, 1, 0, 1.0000001)).toBe(true);
    expect(lin(0, 1, 0, 1.00001)).toBe(false);
  });
  it("tells a log axis from a linear one and compares log axes in decades", () => {
    expect(sameAxisRange(1, 100, false, 1, 100, true)).toBe(false);
    expect(sameAxisRange(1, 100, true, 1, 100, true)).toBe(true);
    expect(sameAxisRange(1e-9, 1e3, true, 1e-10, 1e3, true)).toBe(false);
  });
  it("has a stated answer for zero-span, reversed and non-finite ranges", () => {
    expect(lin(2, 2, 2, 2)).toBe(true);
    expect(lin(2, 2, 2, 2.0000000001)).toBe(false);
    expect(lin(0, 1, 1, 0)).toBe(false);
    expect(lin(1, 0, 1, 0)).toBe(true);
    expect(lin(Number.NaN, 1, Number.NaN, 1)).toBe(false);
  });
});

const frame = { left: 0, top: 0, right: 100, bottom: 100 };
const layer = (n: number, over: Partial<OriginFigure>): { figure: OriginFigure } => ({
  figure: {
    name: "G", layer: n, frame, n_curves: 1, annotations: [], curves: [{ book: "B", x: "A", y: "B" }],
    x_from: 0, x_to: 1e-7, x_log: false, y_from: 0, y_to: 1e-7, y_log: false, ...over,
  },
});

describe("the pairs that use it", () => {
  it("pairs a second Y axis of small numbers, and a log one over the same limits", () => {
    expect(overlayDoubleYPair([layer(1, {}), layer(2, { y_to: 5e-7 })])).not.toBeNull();
    const a = layer(1, { y_from: 1, y_to: 100 });
    expect(overlayDoubleYPair([a, layer(2, { y_from: 1, y_to: 100, y_log: true })])).not.toBeNull();
    expect(overlayDoubleYPair([a, layer(2, { y_from: 1, y_to: 100 })])).toBeNull();
  });
  it("does not take two small X ranges for one", () => {
    expect(overlayDoubleYPair([layer(1, {}), layer(2, { y_to: 5e-7, x_to: 5e-7 })])).toBeNull();
    expect(overlayTopXPair([layer(1, {}), layer(2, { x_to: 5e-7 })])).not.toBeNull();
    expect(overlayTopXPair([layer(1, {}), layer(2, {})])).toBeNull();
  });
});

describe("the hosted-layer group (F-1173) reads X ranges by the same rule", () => {
  const layer = (n: number, xTo: number): { figure: OriginFigure } => ({
    figure: {
      layer: n, frame: { left: 0, top: 0, right: 10, bottom: 10 }, x_from: 0, x_to: xTo, x_log: false, y_from: 0, y_to: n, y_log: false,
      curves: [{ book: "B", x: "A", y: "B" }], ...(n > 1 ? { tick_labels_hidden: ["y"] } : {}),
    } as OriginFigure,
  });

  it("small X ranges five times apart are not one axis", () => {
    expect(hostedLayerGroup([layer(1, 1e-7), layer(2, 5e-7), layer(3, 5e-7)])).toBeNull();
    expect(hostedLayerGroup([layer(1, 1e-7), layer(2, 1e-7), layer(3, 1e-7)])).not.toBeNull();
  });
});
