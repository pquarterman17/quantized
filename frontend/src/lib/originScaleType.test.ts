import { describe, expect, it } from "vitest";

import type { AxisFormat } from "./axisFormat";
import { originScaleOf, withOriginScales, withScaleType } from "./originScaleType";
import type { OriginFigure } from "./types";

const fig = (extra: Partial<OriginFigure> = {}): OriginFigure =>
  ({ name: "G", x_from: 2, x_to: 98, x_log: false, y_from: 2, y_to: 98, y_log: false, n_curves: 1, annotations: [], ...extra }) as OriginFigure;
const dir = (over: Partial<{ xStep: number | null; yStep: number | null; y2Fmt: AxisFormat | null }> = {}) => ({
  xStep: 20, yStep: 20, xFmt: { mode: "auto", digits: 2 } as AxisFormat, yFmt: { mode: "auto", digits: 2 } as AxisFormat, y2Fmt: null as AxisFormat | null, ...over,
});

describe("Origin scale types (F-831)", () => {
  it("maps each wired type to the app's scale and format key", () => {
    expect(originScaleOf(fig({ x_scale_type: "reciprocal" }), "x")).toBe("reciprocal");
    expect(originScaleOf(fig({ y_scale_type: "ln", y_log: true }), "y")).toBe("log");
    expect(originScaleOf(fig({ y_scale_type: "logit" }), "y")).toBe("linear");
    expect(originScaleOf(fig({ x_log: true }), "x")).toBe("log"); // an untyped log10 axis is as before
    expect(withScaleType({ mode: "auto", digits: 2 }, "probability").prob).toBe("percent");
    expect(withScaleType({ mode: "auto", digits: 2 }, "probit").prob).toBe("probit");
    expect(withScaleType({ mode: "auto", digits: 2 }, "log2").base).toBe("2");
    expect(withScaleType({ mode: "auto", digits: 2 }, "ln").base).toBe("e");
  });

  it("clears an earlier figure's type and keeps an untouched format identical", () => {
    const plain: AxisFormat = { mode: "auto", digits: 2 };
    expect(withScaleType(plain, undefined)).toBe(plain);
    expect(withScaleType({ mode: "auto", digits: 2, prob: "logit", recipOffset: 3 }, undefined)).toEqual(plain);
  });

  it("applies a typed X and Y, and drops the step Origin stores in another space", () => {
    const out = withOriginScales(fig({ x_scale_type: "probit", y_scale_type: "log2", y_log: true }), null, dir());
    expect(out.xScale).toBe("linear");
    expect(out.xFmt.prob).toBe("probit");
    expect(out.xStep).toBeNull();
    expect(out.yScale).toBe("log");
    expect(out.yFmt.base).toBe("2");
    expect(out.yStep).toBe(20);
  });

  it("gives a typed right axis its own format and never the left's", () => {
    const out = withOriginScales(fig({ y_scale_type: "logit" }), fig({ y_scale_type: undefined }), dir());
    expect(out.yFmt.prob).toBe("logit");
    expect(out.y2Fmt?.prob).toBeUndefined();
    const right = withOriginScales(fig(), fig({ y_scale_type: "probability" }), dir());
    expect(right.y2Scale).toBe("linear");
    expect(right.y2Fmt?.prob).toBe("percent");
    expect(right.y2Step).toBeNull();
  });

  it("leaves an untyped pair exactly as before (a null right format stays null)", () => {
    const out = withOriginScales(fig({ y_log: true }), fig(), dir());
    expect(out.yScale).toBe("log");
    expect(out.y2Fmt).toBeNull();
    expect(out.xFmt).toEqual({ mode: "auto", digits: 2 });
  });
});
