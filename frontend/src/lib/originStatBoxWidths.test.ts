// Line widths and symbol sizes of an Origin box page, in Origin's points (F-885, F-887): seeded only where the file states them, recorded as what the
// import found, and listed as Origin's on the wire (so the export scales them with the page) only while the user has not changed them.

import { describe, expect, it } from "vitest";

import { boxLookWire, cleanBoxLook } from "./boxLook";
import { boxLookSeed } from "./originStatMarks";

const all = (m: { box?: { seriesLooks?: unknown } } | undefined): Record<string, unknown> | undefined => (m?.box?.seriesLooks as Record<string, Record<string, unknown>> | undefined)?.["*"];
const look = { fill: "#669999", alpha: 1, edge: "#000000", whisker: "#000000", median: "#000000", outliers: "#000000", mean: { shape: "fivestar", edge: "#ff0000", fill: "#ff0000", size: 10 } };

describe("boxLookSeed widths", () => {
  it("seeds the stated widths and symbol size and records them as Origin's", () => {
    const got = all(boxLookSeed({ ...look, widths: { whisker: 2, caps: 1, median: 0.5, edge: 1.5 } }, undefined));
    expect(got).toMatchObject({ whiskerWidth: 2, capWidth: 1, medianWidth: 0.5, edgeWidth: 1.5, mean: { size: 10 } });
    expect(got?.originPt).toEqual({ whiskerWidth: 2, capWidth: 1, medianWidth: 0.5, edgeWidth: 1.5, markSize: 10 });
  });
  it("leaves an automatic width to the app and a layer without any width unrecorded", () => {
    const got = all(boxLookSeed({ ...look, widths: { edge: 1.5 } }, undefined));
    expect(got).not.toHaveProperty("whiskerWidth");
    expect(got).not.toHaveProperty("medianWidth");
    expect(got?.originPt).toEqual({ edgeWidth: 1.5, markSize: 10 });
    const { mean: _m, ...bare } = look;
    const none = all(boxLookSeed(bare, undefined));
    expect(none).not.toHaveProperty("originPt");
    expect(none).not.toHaveProperty("edgeWidth");
  });
});

describe("sizes that are Origin's on the wire", () => {
  const seeded = {
    whiskerWidth: 2, medianWidth: 0.5, edgeWidth: 1.5, capWidth: 1,
    mean: { on: true, size: 10 }, percentiles: [{ p: "max" as const, on: true, size: 10 }],
    originPt: { whiskerWidth: 2, medianWidth: 0.5, edgeWidth: 1.5, capWidth: 1, markSize: 10 },
  };
  it("lists every width and symbol that still equals the imported value", () => {
    const w = boxLookWire(seeded, "#669999", false);
    expect(w.origin_sized).toEqual(["edge_width", "median_width", "whisker_width", "cap_width"]);
    expect(w.cap_width).toBe(1);
    expect(w.mean).toMatchObject({ size: 10, origin_pt: true });
    expect(w.percentiles[0]).toMatchObject({ size: 10, origin_pt: true });
  });
  it("draws a size the user changed as typed", () => {
    const w = boxLookWire({ ...seeded, whiskerWidth: 3, mean: { on: true, size: 8 } }, "#669999", false);
    expect(w.origin_sized).not.toContain("whisker_width");
    expect(w.origin_sized).toContain("edge_width");
    expect(w.mean).not.toHaveProperty("origin_pt");
    expect(w.percentiles[0].origin_pt).toBe(true);
  });
  it("sends nothing of it for a look that did not come from Origin, and keeps the record when read", () => {
    const w = boxLookWire({ whiskerWidth: 2 }, "#669999", false);
    expect(w).not.toHaveProperty("origin_sized");
    expect(w).not.toHaveProperty("cap_width");
    expect(cleanBoxLook({ originPt: { edgeWidth: 1.5, markSize: 99, nonsense: 1 }, capWidth: 2 })).toEqual({ originPt: { edgeWidth: 1.5 }, capWidth: 2 });
    // the ranges of the look's own numbers: widths 0.1 to 10, the symbol 1 to 30
    expect(cleanBoxLook({ originPt: { edgeWidth: 11, medianWidth: 0.05, whiskerWidth: 10, capWidth: 0.1, markSize: 0.5 } })).toEqual({ originPt: { whiskerWidth: 10, capWidth: 0.1 } });
    expect(cleanBoxLook({ originPt: { markSize: 30 } })).toEqual({ originPt: { markSize: 30 } });
  });
});
