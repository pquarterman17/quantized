import { describe, expect, it, vi } from "vitest";

import { tickHaloPlugins } from "./uplotTickHalo";

function fakePlot(pointAt: [number, number], size: number) {
  const calls: string[] = [];
  const ctx = {
    save: () => calls.push("save"), restore: () => calls.push("restore"),
    measureText: (t: string) => ({ width: t.length * 8 }),
    strokeText: (t: string) => calls.push(`stroke:${t}`), fillText: (t: string) => calls.push(`fill:${t}`),
    font: "", textAlign: "", textBaseline: "", lineWidth: 0, strokeStyle: "", fillStyle: "", lineJoin: "",
  };
  const u = {
    ctx, bbox: { left: 100, top: 20, width: 400, height: 300 },
    data: [[pointAt[0], 2], [pointAt[1], 99]],
    series: [{}, { show: true, scale: "y", points: { show: true, size } }],
    axes: [
      { side: 2, scale: "x", font: ["12px sans-serif", 1], stroke: "#222", ticks: { size: 10 }, gap: 5, _splits: [1, 2], _values: ["1", "2"] },
      { side: 3, scale: "y", font: ["12px sans-serif", 1], stroke: "#222", ticks: { size: 10 }, gap: 5, _splits: [2, 8], _values: ["2", "8"] },
    ],
    valToPos: (v: number, key: string) => (key === "x" ? 100 + (v - 1) * 400 : 320 - (v - 2) * 25),
    root: document.createElement("div"),
  };
  return { u, calls };
}

describe("tickHaloPlugins", () => {
  it("makes no plugin for ordinary symbols", () => {
    expect(tickHaloPlugins([{ marker: true, markerSize: 6 }])).toEqual([]);
    expect(tickHaloPlugins([undefined])).toEqual([]);
  });
  it("redraws only the numbers a big symbol covers, with an outline", () => {
    const [plugin] = tickHaloPlugins([{ marker: true, markerSize: 56 }]);
    const { u, calls } = fakePlot([1, 2], 56);
    (plugin.hooks.draw as (u: unknown) => void)(u);
    expect(calls).toContain("stroke:2"); // the Y number at the corner lies under the symbol
    expect(calls).toContain("fill:2");
    expect(calls).not.toContain("stroke:8");
  });
  it("draws nothing for a symbol well inside the frame", () => {
    const [plugin] = tickHaloPlugins([{ marker: true, markerSize: 56 }]);
    const { u, calls } = fakePlot([1.5, 6], 56);
    (plugin.hooks.draw as (u: unknown) => void)(u);
    expect(calls.filter((c) => c.startsWith("stroke"))).toEqual([]);
    vi.restoreAllMocks();
  });

  it("moves the numbers outward, as the export does, when a modest symbol reaches them: no outline, the gap given back", () => {
    const [plugin] = tickHaloPlugins([{ marker: true, markerSize: 40 }]);
    const { u, calls } = fakePlot([1, 2], 40);
    const yAxis = u.axes[1];
    (plugin.hooks.drawClear as (u: unknown) => void)(u);
    // reach 20 px beyond the frame, numbers start 15 px out: 20 + 2 (the export's 1.5 pt gap) - 15 more
    expect(yAxis.gap).toBeCloseTo(5 + 7, 5);
    (plugin.hooks.draw as (u: unknown) => void)(u);
    expect(yAxis.gap).toBe(5);
    expect(calls.filter((c) => c.startsWith("stroke"))).toEqual([]);
  });
  it("outlines instead when clearing the symbol would take more than the export's 8 pt", () => {
    const [plugin] = tickHaloPlugins([{ marker: true, markerSize: 56 }]);
    const { u, calls } = fakePlot([1, 2], 56);
    (plugin.hooks.drawClear as (u: unknown) => void)(u);
    expect(u.axes[1].gap).toBe(5);
    (plugin.hooks.draw as (u: unknown) => void)(u);
    expect(calls).toContain("stroke:2");
  });
  it("leaves every gap alone when no symbol reaches a number", () => {
    const [plugin] = tickHaloPlugins([{ marker: true, markerSize: 56 }]);
    const { u } = fakePlot([1.5, 6], 56);
    (plugin.hooks.drawClear as (u: unknown) => void)(u);
    expect(u.axes.map((a) => a.gap)).toEqual([5, 5]);
  });
});

describe("tickHaloPlugins: the axis title clears a moved number", () => {
  // Y axis on the left: the numbers' outer edge is `left - (ticks + gap) - width`; the title's inner edge is `_lpos - labelGap`
  // (uPlot draws a left title at `_lpos + labelGap * -1`). The title box must not overlap the number box.
  it("moves the title by what its numbers moved, so the two boxes do not overlap, and gives it back", () => {
    const [plugin] = tickHaloPlugins([{ marker: true, markerSize: 40 }]);
    const { u } = fakePlot([1, 2], 40);
    const yAxis = u.axes[1] as Record<string, unknown>;
    yAxis.label = "Moment (emu)";
    yAxis.labelGap = 0;
    yAxis._lpos = 77; // the title's inner edge sits against the unmoved number box (100 - 15 - 8 = 77)
    const numberEdge = () => 100 - (10 + (yAxis.gap as number)) - 8;
    const titleEdge = () => (yAxis._lpos as number) - (yAxis.labelGap as number);
    expect(titleEdge()).toBeLessThanOrEqual(numberEdge()); // before: touching, clear
    (plugin.hooks.drawClear as (u: unknown) => void)(u);
    expect(numberEdge()).toBeLessThan(77); // the number moved out ...
    expect(titleEdge()).toBeLessThanOrEqual(numberEdge()); // ... and the title with it: no overlap
    (plugin.hooks.draw as (u: unknown) => void)(u);
    expect(yAxis.gap).toBe(5);
    expect(yAxis.labelGap).toBeGreaterThan(0); // a title painted after this hook still reads the moved gap
    (plugin.hooks.destroy as (u: unknown) => void)(u);
    expect(yAxis.labelGap).toBe(0);
  });
  it("leaves an unmoved axis' title alone", () => {
    const [plugin] = tickHaloPlugins([{ marker: true, markerSize: 40 }]);
    const { u } = fakePlot([1.5, 6], 40);
    (u.axes[1] as Record<string, unknown>).label = "Moment";
    (plugin.hooks.drawClear as (u: unknown) => void)(u);
    expect((u.axes[1] as Record<string, unknown>).labelGap).toBeUndefined();
  });
});
