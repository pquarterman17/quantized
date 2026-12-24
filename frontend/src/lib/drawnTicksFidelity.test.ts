// Screen/export fidelity (the export half: tests/test_export_drawn_ticks.py).
import { describe, expect, it, vi } from "vitest";

import type { FigureSpec } from "./api/figures";
import { withLiveTickHints } from "./liveTickStepsSpec";
import { crossFillPlugins, lostUnderFills } from "./uplotCrossFill";
import { positiveXRange } from "./uplotXRange";

const spec = (over: Partial<FigureSpec> = {}, metadata: Record<string, unknown> = {}): FigureSpec =>
  ({ dataset: { time: [0, 1], values: [[1], [2]], labels: ["a"], units: [""], metadata }, y_keys: [0], ...over }) as FigureSpec;
const drawn = { windowId: "w", xAt: [0, 5, 10], yAt: [0.1, 0.5, 0.9] };

describe("drawn tick positions on the export request", () => {
  it("are sent for a date, a clock and a probability axis", () => {
    expect(withLiveTickHints(spec({}, { time_is_datetime: true }), drawn).x_ticks_at).toEqual([0, 5, 10]);
    expect(withLiveTickHints(spec({}, { time_is_clock: true }), drawn).x_ticks_at).toEqual([0, 5, 10]);
    expect(withLiveTickHints(spec({ y_fmt: { mode: "auto", digits: 2, prob: "fraction" } }), drawn).y_ticks_at).toEqual([0.1, 0.5, 0.9]);
  });

  it("are not sent for a number axis or beside a typed step", () => {
    expect(withLiveTickHints(spec(), drawn)).not.toHaveProperty("x_ticks_at");
    expect(withLiveTickHints(spec(), drawn)).not.toHaveProperty("y_ticks_at");
    expect(withLiveTickHints(spec({ x_step: 3 }, { time_is_datetime: true }), drawn)).not.toHaveProperty("x_ticks_at");
  });
});

describe("a fill-under on a series that also edges a fill-between", () => {
  const styles = [{ fill: "under" as const }, { fill: { vs: 0 } }];

  it("is found for the partner and for the styled series itself", () => {
    expect(lostUnderFills(styles, [0, 1])).toEqual([1]);
    expect(lostUnderFills([{ fill: "under" }, undefined], [0, 1])).toEqual([]);
    expect(lostUnderFills(styles, [0])).toEqual([]);
  });

  it("is painted down to zero, one piece per run", () => {
    const ctx = { save: vi.fn(), restore: vi.fn(), beginPath: vi.fn(), rect: vi.fn(), clip: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), closePath: vi.fn(), fill: vi.fn(), fillStyle: "" };
    const u = {
      ctx, bbox: { left: 0, top: 0, width: 100, height: 100 }, scales: { y: {} },
      series: [{}, { show: true, scale: "y", fill: () => "tint" }, { show: true, scale: "y" }],
      data: [[0, 1, 2, 3, 4], [5, 6, null, 7, 8], [1, 1, 1, 1, 1]],
      valToPos: (v: number) => v,
      bands: [{ series: [1, 2] }],
    };
    const plugin = crossFillPlugins(styles, [0, 1])[0]!;
    (plugin.hooks.drawAxes as (self: unknown) => void)(u);
    expect(ctx.moveTo.mock.calls).toEqual([[0, 0], [3, 0]]);
    expect(ctx.closePath).toHaveBeenCalledTimes(2);
    expect(ctx.fillStyle).toBe("tint");
  });

  it("starts at the series' own baseline, and is left to uPlot where no band is drawn", () => {
    const ctx = { save: vi.fn(), restore: vi.fn(), beginPath: vi.fn(), rect: vi.fn(), clip: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), closePath: vi.fn(), fill: vi.fn(), fillStyle: "" };
    const u = {
      ctx, bbox: { left: 0, top: 0, width: 100, height: 100 }, scales: { y: {} },
      series: [{}, { show: true, scale: "y", fill: "tint", fillTo: 4 }, { show: true, scale: "y" }],
      data: [[0, 1], [5, 6], [1, 1]], valToPos: (v: number) => v, bands: [{ series: [1, 2] }],
    };
    const draw = crossFillPlugins(styles, [0, 1])[0]!.hooks.drawAxes as (self: unknown) => void;
    draw(u);
    expect(ctx.moveTo.mock.calls).toEqual([[0, 4]]);
    ctx.moveTo.mockClear();
    draw({ ...u, bands: [] });
    expect(ctx.moveTo).not.toHaveBeenCalled();
  });
});

describe("the x range of a log axis whose data reach zero", () => {
  const payload = (xs: number[]) => ({ data: [xs, xs.map(() => 1)], series: [{}] }) as never;

  it("is the positive x, rounded as the export rounds it", () => {
    expect(positiveXRange(payload([-2, 0, 0.5, 17.5]), undefined, "log")).toEqual([0.5, 100]);
    expect(positiveXRange(payload([-2, 0, 0.5, 17.5]), undefined, "reciprocal")).toEqual([0.5, 17.5]);
  });

  it("is one decade each side of a single positive x, as the export's", () => {
    expect(positiveXRange(payload([-2, -1, 3]), undefined, "log")).toEqual([0.3, 100]);
  });

  it("reaches the X error bars' ends", () => {
    expect(positiveXRange(payload([-2, 1, 8]), undefined, "log", payload([-2, 0.9, 1, 8, 13]))).toEqual([0.9, 100]);
  });

  it("is uPlot's own when every x is positive", () => {
    expect(positiveXRange(payload([1, 2, 3]), undefined, "log")).toBeNull();
  });
});
