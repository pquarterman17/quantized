import { describe, expect, it } from "vitest";

import type { AxisFormat } from "./axisFormat";
import { figureDivides, originDividePatch, originPanelFmt } from "./originTickDivide";
import { figurePercent, originPercentFmt } from "./originTickNumber";
import { tickNumberText } from "./tickFormats";
import type { OriginFigure } from "./types";

const auto: AxisFormat = { mode: "auto", digits: 0 };
const fig = (extra: Record<string, unknown>): OriginFigure => ({ name: "G", x_from: 0, x_to: 1, y_from: 0, y_to: 1, ...extra }) as unknown as OriginFigure;

describe("Origin percent tick numbers (F-1150)", () => {
  it("reads the axes from the figure and the pair's right axis from the upper layer", () => {
    expect(figurePercent(fig({ tick_number_format: { y: "percent" } }))).toEqual({ y: true });
    expect(figurePercent(fig({}), fig({ tick_number_format: { y: "percent" } }))).toEqual({ y2: true });
    expect(figurePercent(fig({ tick_number_format: { x: "scientific" } }))).toEqual({});
  });

  it("draws -0.2 as -20% and 0.05 steps as whole percent", () => {
    const f = originPercentFmt(auto, true);
    expect(f).toMatchObject({ mode: "fixed", percent: true });
    expect(tickNumberText(f, -0.2, 0.05)).toBe("-20%");
    expect(tickNumberText(f, 0.05, 0.05)).toBe("5%");
    expect(tickNumberText(f, 0, 0.05)).toBe("0%");
  });

  it("drops an earlier page's percent, and keeps a user's pattern", () => {
    expect(originPercentFmt(originPercentFmt(auto, true), undefined)).toEqual({ mode: "auto", digits: 0 });
    const own = { mode: "fixed", digits: 1, percent: true, pattern: "0.0%" } as AxisFormat;
    expect(originPercentFmt(own, undefined)).toBe(own);
    expect(originPercentFmt(auto, undefined)).toBe(auto);
  });

  it("applies through the page's divide patch for the axis it names only", () => {
    const d = figureDivides(fig({ tick_number_format: { y: "percent" } }));
    const out = originDividePatch({ xFmt: auto, yFmt: auto, y2Fmt: null }, d);
    expect(out.yFmt.percent).toBe(true);
    expect(out.xFmt.percent).toBeUndefined();
    const next = originDividePatch(out, figureDivides(fig({})));
    expect(next.yFmt.percent).toBeUndefined();
  });

  it("is a spatial panel's own axis override", () => {
    expect(originPanelFmt(fig({ tick_number_format: { y: "percent" } }))?.y).toMatchObject({ mode: "fixed", percent: true });
  });
});
