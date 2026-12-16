import { describe, expect, it } from "vitest";

import { cleanDist2Extra } from "./statDist2Extra";
import { cleanFrameSides } from "./statFrameSides";
import { statAxisSeed } from "./originStatAxes";

describe("cleanFrameSides", () => {
  it("keeps the named sides in canonical order", () => {
    expect(cleanFrameSides(["left", "bottom"])).toEqual(["bottom", "left"]);
    expect(cleanFrameSides(["left"])).toEqual(["left"]);
  });
  it("reads the full frame, an empty list and anything unknown as no setting", () => {
    expect(cleanFrameSides(["bottom", "top", "left", "right"])).toBeUndefined();
    expect(cleanFrameSides([])).toBeUndefined();
    expect(cleanFrameSides(["left", "middle"])).toBeUndefined();
    expect(cleanFrameSides("left")).toBeUndefined();
    expect(cleanFrameSides(undefined)).toBeUndefined();
  });
});

describe("the page's frame and decimals ride on the Stat picks (safe to drop)", () => {
  const fig = { axis_sides: ["left" as const], tick_decimals: { x: -1, y: 2 }, y_from: 0, y_to: 1, y_log: false, curves: [] };
  it("seeds a stat page from the figure", () => {
    const seed = statAxisSeed(fig as never, "box", undefined);
    expect(seed.dist2Extra).toMatchObject({ frameSides: ["left"], axisDecimals: { x: -1, y: 2 } });
  });
  it("seeds nothing for a boxed layer with no decimals", () => {
    expect(statAxisSeed({ ...fig, axis_sides: undefined, tick_decimals: undefined } as never, "box", undefined).dist2Extra).toBeUndefined();
  });
  it("cleans a stored value and drops what it does not know", () => {
    expect(cleanDist2Extra({ frameSides: ["bottom", "left"], axisDecimals: { x: 3, y: 99 } })).toEqual({ frameSides: ["bottom", "left"], axisDecimals: { x: 3 } });
    expect(cleanDist2Extra({ frameSides: ["top", "x"], axisDecimals: { x: 1.5 } })).toEqual({});
  });
});
