// The author's own outlier symbol of an Origin box page (F-925): seeded as the look's outlier mark, its size recorded as Origin's points (so the
// export scales it with the page) until the user changes it, and the app's border-coloured dot left alone while the symbol is Origin's automatic one.

import { describe, expect, it } from "vitest";

import { boxLookWire } from "./boxLook";
import { boxLookSeed } from "./originStatMarks";

const all = (m: { box?: { seriesLooks?: unknown } } | undefined): Record<string, unknown> | undefined => (m?.box?.seriesLooks as Record<string, Record<string, unknown>> | undefined)?.["*"];
const look = { fill: "#669999", alpha: 1, edge: "#000000", whisker: "#000000", median: "#000000", outliers: "#000000" };
const mark = { shape: "triangle", edge: "#dc1e1e", fill: "#1e3cdc", size: 12 };

describe("boxLookSeed outlier mark", () => {
  it("seeds the author's shape, colours and size and records the size as Origin's", () => {
    const got = all(boxLookSeed({ ...look, outlier_mark: mark }, undefined));
    expect(got?.outliers).toEqual({ on: true, ...mark });
    expect(got?.originPt).toEqual({ outlierSize: 12 });
  });
  it("seeds Origin's automatic symbol, a filled 5 pt diamond in the border colour (F-935), as Origin's size", () => {
    const auto = { shape: "diamond", edge: "#dc1e1e", fill: "#dc1e1e", size: 5 };
    const got = all(boxLookSeed({ ...look, edge: "#dc1e1e", outlier_mark: auto }, undefined));
    expect(got?.outliers).toEqual({ on: true, ...auto });
    expect(got?.originPt).toEqual({ outlierSize: 5 });
    const w = boxLookWire(got as never, "#669999", true);
    expect(w.outliers).toMatchObject({ shape: "diamond", size: 5, fill: "#dc1e1e", edge: "#dc1e1e", origin_pt: true });
  });
  it("keeps the app's border-coloured dot where the importer proved no outlier mark", () => {
    const got = all(boxLookSeed(look, undefined));
    expect(got?.outliers).toEqual({ on: true, edge: "#000000", fill: "#000000" });
    expect(got).not.toHaveProperty("originPt");
  });
  it("leaves the size to the app and unrecorded when Origin's size is automatic", () => {
    const { size: _s, ...bare } = mark;
    const got = all(boxLookSeed({ ...look, outlier_mark: bare }, undefined));
    expect(got?.outliers).toEqual({ on: true, ...bare });
    expect(got).not.toHaveProperty("originPt");
  });
});

describe("the outlier size on the wire", () => {
  const seeded = { outliers: { on: true, ...mark }, originPt: { outlierSize: 12 } };
  it("is Origin's while it still equals the imported value", () => {
    const w = boxLookWire(seeded, "#669999", true);
    expect(w.outliers).toMatchObject({ shape: "triangle", size: 12, fill: "#1e3cdc", edge: "#dc1e1e", origin_pt: true });
  });
  it("is drawn as typed once the user changed it", () => {
    const w = boxLookWire({ ...seeded, outliers: { on: true, ...mark, size: 9 } }, "#669999", true);
    expect(w.outliers).toMatchObject({ size: 9 });
    expect(w.outliers).not.toHaveProperty("origin_pt");
  });
});
