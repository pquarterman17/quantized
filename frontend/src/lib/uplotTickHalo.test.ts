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
});
