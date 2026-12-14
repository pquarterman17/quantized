import { describe, expect, it } from "vitest";

import { sideOnBarsOn } from "./barSideDefault";

describe("sideOnBarsOn (a second bar curve stands beside the first)", () => {
  it("a lone bar curve stays a plain bar", () => {
    expect(sideOnBarsOn(1, {})).toEqual({});
    expect(sideOnBarsOn(1, { 0: { color: "#f00" } })).toEqual({});
  });
  it("the second bar curve on an axis and the first both join the group", () => {
    expect(sideOnBarsOn(1, { 0: { bars: true } })).toEqual({ 1: { barSide: true }, 0: { barSide: true } });
  });
  it("a third joins the group the first two already form", () => {
    expect(sideOnBarsOn(2, { 0: { bars: true, barSide: true }, 1: { bars: true, barSide: true } })).toEqual({ 2: { barSide: true } });
  });
  it("another axis, a stacked, floating or histogram curve is no peer", () => {
    expect(sideOnBarsOn(1, { 0: { bars: true } }, [1])).toEqual({});
    expect(sideOnBarsOn(1, { 0: { bars: true, stack: true } })).toEqual({});
    expect(sideOnBarsOn(1, { 0: { bars: true, float: "low" } })).toEqual({});
    expect(sideOnBarsOn(1, { 0: { bars: true, hist: true } as never })).toEqual({});
  });
  it("a curve that is itself stacked never joins", () => {
    expect(sideOnBarsOn(1, { 0: { bars: true }, 1: { stack: true } })).toEqual({});
  });
});
