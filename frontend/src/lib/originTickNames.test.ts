import { describe, expect, it } from "vitest";
import type { AxisFormat } from "./axisFormat";
import { figureTickNames, originNamesFmt } from "./originTickNames";
import type { OriginFigure } from "./types";

const fmt = { mode: "auto", digits: 0 } as unknown as AxisFormat;

describe("tick names an Origin axis takes from a dataset", () => {
  it("reads the names per axis", () => {
    expect(figureTickNames({ tick_names: { y: ["a", "b"] } } as unknown as OriginFigure)).toEqual({ y: ["a", "b"] });
    expect(figureTickNames({} as OriginFigure)).toEqual({});
  });
  it("sets typed ticks at 1..n and drops them for the next page", () => {
    const named = originNamesFmt(fmt, ["a", "b", "c"]);
    expect(named.custom).toEqual({ at: [1, 2, 3], labels: ["a", "b", "c"] });
    expect(originNamesFmt(named, undefined).custom).toBeUndefined();
  });
  it("keeps a typed list the user wrote", () => {
    const own = { ...fmt, custom: { at: [10, 20], labels: ["x", "y"] } } as AxisFormat;
    expect(originNamesFmt(own, undefined)).toBe(own);
  });
});

describe("the apply chokepoint", () => {
  it("puts a layer's names on its axis format and none on the other", async () => {
    const { figureDivides, originDividePatch } = await import("./originTickDivide");
    const fig = { tick_names: { y: ["a", "b"] } } as unknown as OriginFigure;
    const out = originDividePatch({ xFmt: fmt, yFmt: fmt, y2Fmt: null }, figureDivides(fig));
    expect(out.yFmt.custom).toEqual({ at: [1, 2], labels: ["a", "b"] });
    expect(out.xFmt.custom).toBeUndefined();
  });
});
