// The canvas fill of a waterfall / stack (lib/uplotWaterfallFill.ts): back-to-front by `destination-over`, one fill per curve, the composite
// mode restored after the last series, and the refusals that leave the view as it was.

import { describe, expect, it } from "vitest";
import type uPlot from "uplot";

import { withFillOverride } from "./waterfallFill";
import { waterfallFillPlugin } from "./uplotWaterfallFill";

const payload = (yShift?: number[]) => ({ series: [{ label: "a", unit: "" }, { label: "b", unit: "" }], yShift });

function fakePlot() {
  const log: string[] = [];
  const ctx = {
    globalCompositeOperation: "source-over",
    fillStyle: "",
    save: () => log.push("save"), restore: () => log.push("restore"), beginPath: () => undefined, rect: () => undefined, clip: () => undefined,
    moveTo: (x: number, y: number) => log.push(`M${x},${y}`), lineTo: (x: number, y: number) => log.push(`L${x},${y}`), closePath: () => undefined,
    fill: () => log.push(`fill:${ctx.globalCompositeOperation}`),
  };
  const u = {
    ctx, bbox: { left: 0, top: 0, width: 100, height: 50 },
    series: [{ scale: "x" }, { show: true, scale: "y" }, { show: true, scale: "y" }],
    data: [[0, 1, 2], [1, 2, 3], [4, null, 6]],
    scales: { x: { distr: 1, min: 0, max: 10, dir: 1 }, y: { distr: 1, min: 0, max: 10, dir: 1 } },
    valToPos: (v: number, s: string) => (s === "x" ? v * 10 : 50 - v * 5),
  } as unknown as uPlot;
  return { u, ctx, log };
}

describe("waterfallFillPlugin", () => {
  it("switches to destination-over after the axes, fills each series and restores after the last", () => {
    const plugin = waterfallFillPlugin(payload([0, 0, 5]), [{}, {}])!;
    const { u, ctx, log } = fakePlot();
    (plugin.hooks.drawAxes as (u: uPlot) => void)(u);
    expect(ctx.globalCompositeOperation).toBe("destination-over");
    (plugin.hooks.drawSeries as (u: uPlot, si: number) => void)(u, 1);
    expect(ctx.globalCompositeOperation).toBe("destination-over"); // still behind: more series follow
    expect(log).toContain("fill:destination-over");
    (plugin.hooks.drawSeries as (u: uPlot, si: number) => void)(u, 2);
    expect(ctx.globalCompositeOperation).toBe("source-over"); // before any other plugin paints
  });

  it("curves at one height (the cross sections of one measurement) are filled after the last of them, never one over another", () => {
    const plugin = waterfallFillPlugin({ ...payload([0, 5, 5]), series: payload().series.map((s) => ({ ...s })) }, [{}, {}])!;
    const { u, log } = fakePlot();
    (u as unknown as { data: unknown[] }).data = [[0, 1, 2], [1, 2, 3], [4, 5, 6]];
    const draw = (si: number) => (plugin.hooks.drawSeries as (u: uPlot, si: number) => void)(u, si);
    (plugin.hooks.drawAxes as (u: uPlot) => void)(u);
    draw(1);
    expect(log.filter((l) => l.startsWith("fill"))).toEqual([]); // series 2 is at its height: series 1 waits for it
    draw(2);
    expect(log.filter((l) => l.startsWith("fill"))).toHaveLength(2); // both fills, behind both curves
  });

  it("a missing value breaks the fill into runs (a lone point fills nothing)", () => {
    const plugin = waterfallFillPlugin(payload([0, 0, 5]), [{}, {}])!;
    const { u, log } = fakePlot();
    (plugin.hooks.drawAxes as (u: uPlot) => void)(u);
    (plugin.hooks.drawSeries as (u: uPlot, si: number) => void)(u, 2); // 4, null, 6: two single points
    expect(log.filter((l) => l.startsWith("fill"))).toEqual([]);
  });

  it("is absent with nothing stacked and with a curve it cannot paint in this order", () => {
    expect(waterfallFillPlugin(payload(), [{}, {}])).toBeNull(); // no waterfall, no offset
    const plain = { fill: "none" as const, colorBy: null, sizeBy: null, width: 1.5 }; // what an unstyled curve's style can carry
    expect(waterfallFillPlugin(payload([0, 0, 5]), [plain, plain])).not.toBeNull();
    expect(waterfallFillPlugin(payload([0, 0, 5]), [{}, { bars: true }])).toBeNull();
    expect(waterfallFillPlugin(payload([0, 0, 5]), [{ step: "post" }, {}])).toBeNull();
    expect(waterfallFillPlugin(payload(), [{ yOffset: 5 }, { yOffset: 1 }])).toBeNull(); // a later curve below an earlier one: Origin puts the lower in front
    expect(waterfallFillPlugin(payload(), [{ yOffset: 1 }, { yOffset: 5 }])).not.toBeNull();
    expect(waterfallFillPlugin({ series: payload().series.map((s) => ({ ...s, aff: [1, 5] as [number, number] })) }, [{}, {}])).not.toBeNull(); // a stack by offsets
  });
});

describe("what follows the curves (fit, selection mark, excluded ghosts)", () => {
  const withFit = { series: [{ label: "a", unit: "" }, { label: "b", unit: "" }, { label: "fit", unit: "", overlay: true }, { label: "a (selected)", unit: "", selected: true }], yShift: [0, 0, 5] };

  it("returns to normal painting after the last CURVE, so a fit and a selection mark land above every fill", () => {
    const plugin = waterfallFillPlugin(withFit, [{}, {}])!;
    const { u, ctx } = fakePlot();
    (u as unknown as { series: unknown[] }).series = [{ scale: "x" }, { show: true, scale: "y" }, { show: true, scale: "y" }, { show: true, scale: "y" }, { show: true, scale: "y" }];
    (u as unknown as { data: unknown[] }).data = [[0, 1, 2], [1, 2, 3], [2, 3, 4], [1, 2, 3], [1, null, null]];
    (plugin.hooks.drawAxes as (u: uPlot) => void)(u);
    (plugin.hooks.drawSeries as (u: uPlot, si: number) => void)(u, 1);
    expect(ctx.globalCompositeOperation).toBe("destination-over");
    (plugin.hooks.drawSeries as (u: uPlot, si: number) => void)(u, 2);
    expect(ctx.globalCompositeOperation).toBe("source-over"); // series 3 (the fit) and 4 (the mark) paint on top
  });

  it("a selected curve keeps its fill: only the curves are filled, once each", () => {
    const plugin = waterfallFillPlugin(withFit, [{}, {}])!;
    const { u, log } = fakePlot();
    (u as unknown as { series: unknown[] }).series = [{ scale: "x" }, { show: true, scale: "y" }, { show: true, scale: "y" }, { show: true, scale: "y" }, { show: true, scale: "y" }];
    (u as unknown as { data: unknown[] }).data = [[0, 1, 2], [1, 2, 3], [2, 3, 4], [1, 2, 3], [1, 2, 3]];
    (plugin.hooks.drawAxes as (u: uPlot) => void)(u);
    for (const si of [1, 2, 3, 4]) (plugin.hooks.drawSeries as (u: uPlot, si: number) => void)(u, si);
    expect(log.filter((l) => l.startsWith("fill")).length).toBe(2);
  });
});

describe("withFillOverride", () => {
  const view = { waterfall: 0.3, waterfallDx: 0, waterfallFill: true, groupKey: null, facetKey: null, stackMode: false, polarMode: false, statMode: false, exchangeXY: false, y2Keys: null, seriesStyles: {} };
  it("adds waterfall_fill only for a plain stacked overlay", () => {
    expect(withFillOverride(undefined, view, [0, 1], false)).toEqual({ waterfall_fill: true });
    expect(withFillOverride({ grid: true }, view, [0, 1], false)).toEqual({ grid: true, waterfall_fill: true });
  });
  it("is silent when off, idle, refused, or the figure is transparent", () => {
    expect(withFillOverride(undefined, { ...view, waterfallFill: false }, [0], false)).toBeUndefined();
    expect(withFillOverride(undefined, { ...view, waterfall: 0 }, [0], false)).toBeUndefined();
    expect(withFillOverride(undefined, { ...view, y2Keys: [1] }, [0, 1], false)).toBeUndefined();
    expect(withFillOverride(undefined, { ...view, seriesStyles: { 0: { bars: true } } }, [0], false)).toBeUndefined();
    expect(withFillOverride(undefined, view, [0], true)).toBeUndefined();
  });
  it("offsets that fall from curve to curve are refused with the reason", () => {
    expect(withFillOverride(undefined, { ...view, waterfall: 0, seriesStyles: { 0: { yOffset: 5 }, 1: { yOffset: 1 } } }, [0, 1], false)).toBeUndefined();
  });
  it("a curve offset alone is a stack", () => {
    expect(withFillOverride(undefined, { ...view, waterfall: 0, seriesStyles: { 1: { yOffset: 3 } } }, [0, 1], false)).toEqual({ waterfall_fill: true });
  });
});
