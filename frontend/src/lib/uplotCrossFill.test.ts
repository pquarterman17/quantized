import { describe, expect, it } from "vitest";
import type uPlot from "uplot";

import { crossBand, crossFillPlugins, rowBand } from "./uplotCrossFill";
import { xMonotone } from "./uplotXOrder";

const N = NaN;
/** The overlay layout: the first curve in block one, the second in block two, NaN elsewhere. */
const blocks = (a: [number[], number[]], b: [number[], number[]]) => ({
  x: [...a[0], ...b[0]],
  own: [...a[1], ...b[1].map(() => N)],
  other: [...a[0].map(() => N), ...b[1]],
});
const area = (pieces: { pts: [number, number][] }[]) =>
  pieces.reduce((t, { pts }) => t + Math.abs(pts.reduce((s, [x, y], i) => s + x * pts[(i + 1) % pts.length][1] - pts[(i + 1) % pts.length][0] * y, 0)) / 2, 0);

describe("crossBand", () => {
  it("is null for two curves that share a row (uPlot's own band draws them)", () => {
    expect(crossBand([0, 1, 2], [1, 2, 3], [0, 0, 0])).toBeNull();
  });

  it("fills the rectangle between two flat cells", () => {
    const { x, own, other } = blocks([[0, 4], [3, 3]], [[0, 4], [1, 1]]);
    const pieces = crossBand(x, own, other)!;
    expect(area(pieces)).toBe(8);
    expect(pieces.every((p) => p.above)).toBe(true);
  });

  it("invents no area beyond either curve", () => {
    const { x, own, other } = blocks([[0, 4], [2, 2]], [[1, 3], [0, 0]]);
    const pieces = crossBand(x, own, other)!;
    expect(area(pieces)).toBe(4);
    const xs = pieces.flatMap((p) => p.pts.map(([px]) => px));
    expect([Math.min(...xs), Math.max(...xs)]).toEqual([1, 3]);
  });

  it("reads a descending X ascending", () => {
    const { x, own, other } = blocks([[4, 0], [3, 3]], [[4, 0], [1, 1]]);
    expect(area(crossBand(x, own, other)!)).toBe(8);
  });

  it("splits crossing curves into both sides", () => {
    const { x, own, other } = blocks([[0, 2], [0, 2]], [[0, 2], [2, 0]]);
    const pieces = crossBand(x, own, other)!;
    expect(new Set(pieces.map((p) => p.above))).toEqual(new Set([true, false]));
    expect(area(pieces)).toBe(2);
  });

  it("draws nothing for a gap, a non-monotone X, a single point or no common range", () => {
    const ok: [number[], number[]] = [[0, 4], [1, 1]];
    expect(crossBand(...Object.values(blocks([[0, 1, 2], [1, N, 1]], ok)) as [number[], number[], number[]])).toEqual([]);
    expect(crossBand(...Object.values(blocks([[0, 2, 1], [1, 1, 1]], ok)) as [number[], number[], number[]])).toEqual([]);
    expect(crossBand(...Object.values(blocks([[0], [1]], ok)) as [number[], number[], number[]])).toEqual([]);
    expect(crossBand(...Object.values(blocks([[5, 6], [1, 1]], ok)) as [number[], number[], number[]])).toEqual([]);
  });
});

describe("crossFillPlugins", () => {
  const styles = [{ fill: { vs: 5, above: "#00FF00ff", below: "#FF0000ff" } }, undefined];
  it("makes one plugin for a fill whose partner is plotted, none otherwise", () => {
    expect(crossFillPlugins(styles, [3, 5])).toHaveLength(1);
    expect(crossFillPlugins(styles, [3, 4])).toEqual([]);
    expect(crossFillPlugins([{ fill: "under" }, undefined], [3, 5])).toEqual([]);
  });

  it("paints each colour once, under the curves, clipped to the plot", () => {
    const { x, own, other } = blocks([[0, 4], [3, 3]], [[0, 4], [1, 1]]);
    const calls: string[] = [];
    const ctx = new Proxy({}, { get: (_t, k) => (k === "fillStyle" ? undefined : () => void calls.push(String(k))), set: (_t, k, v) => (calls.push(`${String(k)}=${v}`), true) });
    const u = {
      ctx, bbox: { left: 0, top: 0, width: 100, height: 100 }, data: [x, own, other],
      series: [{}, { show: true, scale: "y" }, { show: true, scale: "y" }],
      valToPos: (v: number) => v * 10,
    } as unknown as uPlot;
    const [plugin] = crossFillPlugins(styles, [3, 5]);
    (plugin.hooks.drawAxes as (u: uPlot) => void)(u);
    expect(calls).toContain("clip");
    expect(calls.filter((c) => c.startsWith("fillStyle="))).toEqual(["fillStyle=#FF0000ff"]); // the series lies above: the region below it
    expect(calls.filter((c) => c === "fill")).toHaveLength(1);
  });
});

describe("two curves of one block whose X goes back (XPS_in_situ Cl_2p, F-1430)", () => {
  // rows 0-2 run down in X, then the X jumps up and runs down again: two Bi-grid rows then the Cl rows
  const xs = [3, 2, 1, 9, 8];
  it("is not safe for uPlot's band: a turn, or a row missing from either curve; a tie is not a turn", () => {
    expect(xMonotone([1, 2, 3], [1, null, 1], [0, 0, 0])).toBe(false); // another block's rows sit between (a cross-book overlay)
    expect(xMonotone(xs, [1, 1, 1, 1, 1], [0, 0, 0, 0, 0])).toBe(false);
    expect(xMonotone([1, 1, 2, 3], [1, 1, 1, 1], [0, 0, 0, 0])).toBe(true);
    expect(xMonotone([3, 2, 1], [1, 1, 1], [0, 0, 0])).toBe(true);
  });
  it("fills each pair of consecutive rows, and none where the curves coincide", () => {
    const apart = rowBand(xs, [2, 2, 2, 2, 2], [1, 1, 1, 1, 1]);
    expect(apart).toHaveLength(4); // 4 row pairs, the jump from x 1 to 9 included (a straight edge, as Origin draws)
    expect(apart.every((q) => q.above)).toBe(true);
    expect(rowBand(xs, [1, 2, 3, 4, 5], [1, 2, 3, 4, 5])).toEqual([]); // the same curve twice: no area (D against E)
    expect(rowBand(xs, [2, 2, null, 2, 2], [1, 1, 1, 1, 1])).toHaveLength(2); // a missing row breaks the run
  });
});
