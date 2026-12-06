import { describe, expect, it } from "vitest";

import { overlayLegendChannels, withoutUnnamedRight } from "./originOverlayLegendChannels";

describe("overlayLegendChannels", () => {
  it("maps the main layer's plots to the first columns of a double-Y overlay", () => {
    expect(overlayLegendChannels(3, 1, 2)).toEqual({ 0: 0, 1: 1 }); // Raman Graph2: two plots, one on the right axis
  });
  it("maps a single-layer overlay one to one", () => {
    expect(overlayLegendChannels(3, 0, 3)).toEqual({ 0: 0, 1: 1, 2: 2 });
  });
  it("gives no map when a curve did not bind or the layer's curve count is unknown", () => {
    expect(overlayLegendChannels(2, 1, 2)).toBeUndefined();
    expect(overlayLegendChannels(3, 0, undefined)).toBeUndefined();
    expect(overlayLegendChannels(1, 1, 0)).toBeUndefined();
  });

  it("leaves the right layer's curve out of the legends when the right layer names none and the boxes are split", () => {
    const split = { moreLegends: [{ id: "legend1" }], legendLook: { hide: [1] } };
    expect(withoutUnnamedRight(split, [2], false).legendLook).toEqual({ hide: [1, 2] });
    expect(withoutUnnamedRight(split, [2], true)).toBe(split); // the right layer has legend text of its own
    const merged = { moreLegends: undefined, legendLook: undefined };
    expect(withoutUnnamedRight(merged, [2], false)).toBe(merged); // merged boxes: unchanged
  });
});
