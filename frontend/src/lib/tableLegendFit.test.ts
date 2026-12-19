import { describe, expect, it } from "vitest";

import { planTableAndLegend } from "./tableLegendFit";

const frame = { width: 200, height: 140 };
const at = [0.5, 0.05, 0.45, 0.4] as const; // 90 x 56 px: the table's place, top right
const sizeOf = (scale: number, cols: number) => ({ w: (cols === 2 ? 90 : 50) * scale, h: (cols === 2 ? 40 : 80) * scale });
const apart = (a: { l: number; t: number; w: number; h: number }, b: { x0: number; y0: number; x1: number; y1: number }) =>
  a.l + a.w <= b.x0 || a.l >= b.x1 || a.t + a.h <= b.y0 || a.t >= b.y1;

describe("planTableAndLegend", () => {
  it("leaves both where they are when they do not meet", () => {
    const p = planTableAndLegend({ frame, at: [...at], legend: { x0: 8, y0: 90, x1: 58, y1: 132 }, auto: true, sizeOf });
    expect(p).toMatchObject({ k: 1, legend: null, covers: false });
    expect(p.at).toEqual([...at]);
  });

  it("moves the table first (a clear place, even over more data), never the legend", () => {
    const p = planTableAndLegend({ frame, at: [...at], legend: { x0: 100, y0: 0, x1: 192, y1: 60 }, auto: true, sizeOf });
    expect(p.legend).toBeNull();
    expect(p.k).toBe(1);
    expect(apart({ l: p.at[0] * 200, t: p.at[1] * 140, w: p.at[2] * 200, h: p.at[3] * 140 }, { x0: 100, y0: 0, x1: 192, y1: 60 })).toBe(true);
  });

  it("a user-placed legend never moves: the table gives way, or its text shrinks, or both stay", () => {
    const big = { x0: 0, y0: 0, x1: 200, y1: 140 };
    const p = planTableAndLegend({ frame, at: [...at], legend: big, auto: false, sizeOf });
    expect(p).toMatchObject({ legend: null, covers: true, k: 1 });
  });

  it("moves or shrinks an app-placed legend when no place for the table is clear of it", () => {
    const p = planTableAndLegend({ frame, at: [...at], legend: { x0: 4, y0: 4, x1: 196, y1: 136 }, auto: true, sizeOf });
    expect(p.covers).toBe(false);
    expect(p.legend).not.toBeNull();
    expect(p.legend!.scale).toBeLessThanOrEqual(1);
  });

  it("then drops the table's text before it gives up", () => {
    const tall = (scale: number) => ({ w: 150 * scale, h: 120 * scale });
    const p = planTableAndLegend({ frame, at: [0.4, 0.05, 0.55, 0.5], legend: { x0: 4, y0: 4, x1: 196, y1: 136 }, auto: true, sizeOf: tall });
    expect(p.covers || p.k < 1 || p.legend !== null).toBe(true);
  });

  it("skips a legend size the caller says cuts a label (infinite)", () => {
    const cut = (scale: number, cols: number) => (cols === 2 ? { w: Infinity, h: Infinity } : sizeOf(scale, cols));
    const p = planTableAndLegend({ frame, at: [...at], legend: { x0: 4, y0: 4, x1: 196, y1: 136 }, auto: true, sizeOf: cut });
    expect(p.legend?.cols ?? 1).toBe(1);
  });
});
