import { describe, expect, it, vi } from "vitest";
import type uPlot from "uplot";

import type { AxisFormat } from "./axisFormat";
import { applyAxisExtras } from "./axisExtras";
import { hiddenFrameSides, limitFrame } from "./axisFrameSides";
import { figureTickMarks, originTicksFmt } from "./originTickMarks";
import { originDividePatch, figureDivides, originPanelFmt } from "./originTickDivide";
import type { OriginFigure } from "./types";

const AUTO: AxisFormat = { mode: "auto", digits: 2 };
type Side = "bottom" | "top" | "left" | "right";
const fig = (axis_sides?: Side[], extra: Record<string, unknown> = {}): OriginFigure =>
  ({ name: "Graph1", x_from: 0, x_to: 1, x_log: false, y_from: 0, y_to: 1, y_log: false, n_curves: 0, annotations: [], ...(axis_sides ? { axis_sides } : {}), ...extra }) as OriginFigure;
/** The sides the plot's box leaves out once `main` (and `upper`, the right axis' layer) are applied. */
const hidden = (main: OriginFigure, upper?: OriginFigure): string[] => {
  const p = originDividePatch({ xFmt: AUTO, yFmt: AUTO, y2Fmt: null }, figureDivides(main, upper));
  return [...hiddenFrameSides(p.xFmt, p.yFmt, upper ? (p.y2Fmt ?? p.yFmt) : undefined)].sort();
};

describe("the axis lines an Origin layer draws (F-1527)", () => {
  it("an open frame has no line and no ticks on the top and the right", () => {
    const marks = figureTickMarks(fig(["bottom", "left"], { tick_marks: { x: { major: "in", minor: "in" } } }));
    expect(marks).toEqual({ x: { major: "in", minor: "in", opposite: { line: false, ticks: false } }, y: { opposite: { line: false, ticks: false } } });
    expect(originTicksFmt(AUTO, marks.y).lines).toEqual({ opposite: { line: false, ticks: false } });
    expect(hidden(fig(["bottom", "left"]))).toEqual(["right", "top"]);
  });

  it("a layer that says nothing keeps the box", () => {
    expect(figureTickMarks(fig())).toEqual({});
    expect(hidden(fig())).toEqual([]);
  });

  it("an axis Origin does not draw at all has neither line nor ticks", () => {
    expect(hidden(fig(["bottom"]))).toEqual(["left", "right", "top"]);
    expect(hidden(fig([]))).toEqual(["bottom", "left", "right", "top"]);
    expect(originTicksFmt(AUTO, figureTickMarks(fig([])).y).lines).toEqual({ line: { show: false }, major: { dir: "none" }, opposite: { line: false, ticks: false } });
  });

  it("an axis drawn only on its far side keeps the box: its numbers are drawn on the near one", () => {
    expect(hidden(fig(["top", "right"]))).toEqual([]);
  });

  it("a double-Y pair is one frame: a side stays when either layer draws it", () => {
    expect(hidden(fig(["bottom", "left"]), fig(["right"]))).toEqual(["top"]);
    expect(hidden(fig(["bottom", "left"]), fig([]))).toEqual(["right", "top"]);
    expect(hidden(fig(["bottom", "left"]), fig())).toEqual([]);
    // the upper layer's axis stands on the left in Origin and on the right here: it keeps a line
    expect(hidden(fig(["bottom", "left"]), fig(["bottom", "left"]))).toEqual(["top"]);
  });

  it("the next page brings the lines back, and leaves the user's own line look", () => {
    const own: AxisFormat = { ...AUTO, lines: { line: { width: 2 } } };
    const first = originTicksFmt(own, figureTickMarks(fig([])).x);
    expect(first.lines?.line).toEqual({ width: 2, show: false });
    expect(originTicksFmt(first, undefined)).toEqual(own);
    const p = originDividePatch({ xFmt: AUTO, yFmt: AUTO, y2Fmt: null }, figureDivides(fig([]), fig([])));
    const next = originDividePatch(p, figureDivides(fig(), fig()));
    expect([next.xFmt, next.yFmt, next.y2Fmt]).toEqual([AUTO, AUTO, AUTO]);
  });

  it("a spatial panel carries its own", () => {
    expect(originPanelFmt(fig(["bottom", "left"]))).toEqual({
      x: { lines: { opposite: { line: false, ticks: false } } }, y: { lines: { opposite: { line: false, ticks: false } } }, y2: {},
    });
  });
});

describe("the canvas frame", () => {
  const plot = () => {
    const rects: number[][] = [];
    const ctx = { save: vi.fn(), restore: vi.fn(), beginPath: vi.fn(), clip: vi.fn(), rect: (...r: number[]) => rects.push(r) };
    return { rects, ctx, u: { ctx, bbox: { left: 10, top: 20, width: 100, height: 80 }, width: 200, height: 200 } as unknown as uPlot };
  };

  it("is clipped to the sides that stay", () => {
    const { rects, ctx, u } = plot();
    const draw = vi.fn();
    const box: uPlot.Plugin = { hooks: { draw } };
    limitFrame(box, new Set(["top", "right"] as const));
    (box.hooks.draw as (u: uPlot) => void)(u);
    expect(draw).toHaveBeenCalledOnce();
    expect(ctx.clip).toHaveBeenCalledOnce();
    expect(rects).toHaveLength(2);
    expect(rects[0][1] + rects[0][3] / 2).toBe(100); // the bottom edge
    expect(rects[1][0] + rects[1][2] / 2).toBe(10); // the left edge
  });

  it("is not drawn at all with every side off, and is untouched with none", () => {
    const { u } = plot();
    const draw = vi.fn();
    const box: uPlot.Plugin = { hooks: { draw } };
    limitFrame(box, new Set());
    expect(box.hooks.draw).toBe(draw);
    limitFrame(box, new Set(["top", "right", "bottom", "left"] as const));
    (box.hooks.draw as (u: uPlot) => void)(u);
    expect(draw).not.toHaveBeenCalled();
  });

  it("is limited by the plot's own build path", () => {
    const draw = vi.fn();
    const box: uPlot.Plugin = { hooks: { draw } };
    const axes = [{ scale: "x" }, { scale: "y" }] as uPlot.Axis[];
    const off: AxisFormat = { ...AUTO, lines: { opposite: { line: false, ticks: false } } };
    applyAxisExtras(axes, [off, AUTO], ["linear", "linear"], "#000", { payload: {}, scales: {}, steps: [], typed: [], box } as never);
    expect(box.hooks.draw).not.toBe(draw);
  });
});
