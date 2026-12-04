import { describe, expect, it } from "vitest";

import { resolveContours } from "../../lib/mapLookContour";
import type { MapPayload } from "../../lib/mapdataFetch";
import { drawLookContours } from "./mapContourPaint";

const N = 41;
const axis = Array.from({ length: N }, (_, i) => i);
const payload: MapPayload = {
  xAxis: axis, yAxis: axis, xLabel: "x", xUnit: "", yLabel: "y", yUnit: "", zLabel: "z", zUnit: "", zMin: 0, zMax: 10,
  zGrid: axis.map((j) => axis.map((i) => 10 - Math.hypot(i - 20, j - 20) / 2.2)),
};
const rect = { x: 10, y: 10, w: 400, h: 400 };

/** A recording 2-D context: every call the painter makes, in order. */
function recorder() {
  const calls: { op: string; args: unknown[] }[] = [];
  const state = { clipped: 0 };
  const rec = (op: string) => (...args: unknown[]) => { calls.push({ op, args }); };
  const ctx = new Proxy({ canvas: { width: 100, height: 100 }, measureText: (t: string) => ({ width: t.length * 6 }), getTransform: () => ({}) } as Record<string, unknown>, {
    get: (t, k: string) => (k in t ? t[k] : rec(k)),
    set: (t, k: string, v) => { t[k] = v; calls.push({ op: `set:${k}`, args: [v] }); return true; },
  });
  void state;
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
}

const spec = (lines: object) => resolveContours({ kind: "lines", levels: { mode: "list", list: [3, 6] }, lines }, { count: 5, scale: "linear" }, 0, 10, false)!;
const paint = { cmap: "viridis" as const, lo: 0, hi: 10, logZ: false, paint: null, ink: "#222222" };

describe("contour lines and their labels on the canvas", () => {
  it("a label is upright text on its line with no halo, and the line is cut under it", () => {
    const { ctx, calls } = recorder();
    drawLookContours(ctx, payload, rect, spec({ labels: true, digits: 2 }), paint);
    expect(calls.filter((c) => c.op === "strokeText")).toHaveLength(0); // no halo
    const texts = calls.filter((c) => c.op === "fillText").map((c) => c.args[0]);
    expect(texts.sort()).toEqual(["3", "6"]); // one per ring long enough, here one ring per level
    for (const r of calls.filter((c) => c.op === "rotate")) expect(Math.abs(r.args[0] as number)).toBeLessThanOrEqual(Math.PI / 2 + 1e-9);
    const cuts = calls.filter((c) => c.op === "clip" && c.args[0] === "evenodd");
    expect(cuts).toHaveLength(2); // each labelled line is clipped to everything but its label's box
  });

  it("a line too short for its text gets no label and no cut", () => {
    const { ctx, calls } = recorder();
    drawLookContours(ctx, payload, { x: 10, y: 10, w: 2, h: 2 }, spec({ labels: true }), paint);
    expect(calls.filter((c) => c.op === "fillText")).toHaveLength(0);
    expect(calls.filter((c) => c.op === "clip" && c.args[0] === "evenodd")).toHaveLength(0);
  });

  it("without labels nothing is cut and no text is drawn", () => {
    const { ctx, calls } = recorder();
    drawLookContours(ctx, payload, rect, spec({}), paint);
    expect(calls.some((c) => c.op === "fillText" || c.op === "strokeText")).toBe(false);
    expect(calls.filter((c) => c.op === "stroke").length).toBeGreaterThan(1);
  });

  it("every ring of a level that is long enough is labelled, not only the longest", () => {
    const two: MapPayload = { ...payload, zGrid: axis.map((j) => axis.map((i) => 10 - Math.min(Math.hypot(i - 10, j - 20), Math.hypot(i - 30, j - 20)) / 1.2)) };
    const { ctx, calls } = recorder();
    drawLookContours(ctx, two, rect, resolveContours({ kind: "lines", levels: { mode: "list", list: [5] }, lines: { labels: true } }, { count: 5, scale: "linear" }, 0, 10, false)!, paint);
    expect(calls.filter((c) => c.op === "fillText")).toHaveLength(2);
  });
});
