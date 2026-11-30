// The polygon outline on a PNG map export: the vertices land where the screen overlay puts them (`dataToPx` on the live
// payload and the host's CSS size), scaled to the canvas' device pixels, drawn solid over a dark halo, closed; a polygon
// that cannot be projected is refused with its reason.
import { describe, expect, it } from "vitest";

import type { MapPayload } from "../../lib/mapdataFetch";
import { canvasWithOutline } from "./mapPngOutline";
import { dataToPx } from "./mapRender";

const payload = { xAxis: [0, 1, 2, 3], yAxis: [0, 1, 2, 3], xUnit: "mm", yUnit: "mm" } as unknown as MapPayload;
const host = { w: 600, h: 400 };

function fake(width: number, height: number) {
  const calls: string[] = [];
  const path: [number, number][] = [];
  const strokes: { style: string; width: number }[] = [];
  let scale: [number, number] = [1, 1];
  const state = { strokeStyle: "", lineWidth: 0, lineJoin: "" };
  const ctx = {
    drawImage: () => calls.push("drawImage"),
    scale: (x: number, y: number) => { scale = [x, y]; },
    beginPath: () => path.splice(0),
    moveTo: (x: number, y: number) => path.push([x, y]),
    lineTo: (x: number, y: number) => path.push([x, y]),
    stroke: () => strokes.push({ style: state.strokeStyle, width: state.lineWidth }),
    set strokeStyle(v: string) { state.strokeStyle = v; }, get strokeStyle() { return state.strokeStyle; },
    set lineWidth(v: number) { state.lineWidth = v; }, get lineWidth() { return state.lineWidth; },
    set lineJoin(v: string) { state.lineJoin = v; }, get lineJoin() { return state.lineJoin; },
  };
  const out = { width: 0, height: 0, getContext: () => ctx } as unknown as HTMLCanvasElement;
  const src = { width, height } as unknown as HTMLCanvasElement;
  return { src, out, calls, path, strokes, scale: () => scale };
}

const TRI: [number, number][] = [[0.5, 0.5], [2.5, 0.5], [0.5, 2.5]];

describe("canvasWithOutline", () => {
  it("strokes the closed outline at the overlay's projected vertices, in the canvas' device pixels", () => {
    const f = fake(1200, 800); // a 2x display
    const r = canvasWithOutline(f.src, payload, TRI, host, () => f.out);
    expect(r).toBe(f.out);
    expect(f.out.width).toBe(1200);
    expect(f.calls).toEqual(["drawImage"]);
    expect(f.scale()).toEqual([2, 2]);
    const want = [...TRI, TRI[0]!].map(([x, y]) => dataToPx(payload, host.w, host.h, x, y)!);
    expect(f.path).toHaveLength(4);
    f.path.forEach((p, i) => { expect(p[0]).toBeCloseTo(want[i]![0], 9); expect(p[1]).toBeCloseTo(want[i]![1], 9); });
    expect(f.path[3]).toEqual(f.path[0]); // closed
    expect(f.strokes).toEqual([{ style: "black", width: 3 }, { style: "white", width: 1.5 }]); // halo, then the line
  });

  it("refuses a polygon with a vertex outside the plot area, naming why", () => {
    const f = fake(600, 400);
    const r = canvasWithOutline(f.src, payload, [[0.5, 0.5], [9, 0.5], [0.5, 2.5]], host, () => f.out);
    expect(r).toEqual({ problem: expect.stringMatching(/outside the plot area.*PDF or SVG/) });
    expect(f.calls).toEqual([]); // nothing was drawn
  });

  it("refuses an outline that is not a closed polygon", () => {
    const f = fake(600, 400);
    expect(canvasWithOutline(f.src, payload, [[0.5, 0.5], [2.5, 0.5]], host, () => f.out)).toEqual({ problem: expect.stringMatching(/not a closed outline/) });
  });
});
