// Any angle for the category labels (plan item 53, S23): the layout reserves the room the angle needs, a negative angle turns the other way,
// the painter anchors the label at the tick end, and the saved angle is validated where it is read.

import { describe, expect, it } from "vitest";

import { sanitizeStatMarks } from "../../lib/plotviewSanitize";
import { resolveStatMarks } from "../../lib/statMarks";
import { categoryAxisLayout, drawCategoryAxis } from "./statRenderAxes";

const labels = ["Anneal 450 C", "Anneal 500 C", "As grown"];

describe("layout", () => {
  it("keeps the angle and grows the depth between upright and 90 degrees", () => {
    const d = (rotation: number) => categoryAxisLayout(labels, { rotation }, undefined, undefined, 10);
    expect(d(30).rotation).toBe(30);
    expect(d(30).depth).toBeGreaterThan(d(0).depth);
    expect(d(60).depth).toBeGreaterThan(d(30).depth);
    expect(d(-30).depth).toBe(d(30).depth); // the other way round takes the same room
    expect(d(-30).rotation).toBe(-30);
    expect(d(45).depth).toBe(categoryAxisLayout(labels, { rotation: 45 }, undefined, undefined, 10).depth);
  });
  it("thins labels by the angle's own rule", () => {
    const tight = categoryAxisLayout(labels, { rotation: 20 }, undefined, 10, 10);
    const roomy = categoryAxisLayout(labels, { rotation: 20 }, undefined, 200, 10);
    expect(tight.step).toBeGreaterThan(1);
    expect(roomy.step).toBe(1);
  });
});

describe("painter", () => {
  function rec() {
    const calls: unknown[][] = [];
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (t, k: string) => (k in t ? t[k] : k === "measureText" ? (s: string) => ({ width: s.length * 6 }) : (...a: unknown[]) => { calls.push([k, ...a, t.textAlign]); }),
      set: (t, k: string, v) => { t[k] = v; return true; },
    }) as unknown as CanvasRenderingContext2D;
    return { ctx, calls };
  }
  const rect = { x: 50, y: 10, w: 300, h: 200 };
  const slots = [0, 1, 2].map((i) => ({ cx: (i + 0.5) / 3 }));
  it("turns by the angle with the end on the tick, the start for a negative one", () => {
    for (const [rotation, align] of [[30, "right"], [-30, "left"], [90, "right"]] as const) {
      const { ctx, calls } = rec();
      drawCategoryAxis(ctx, rect, slots, labels, "g", "#fff", "#888", { rotation });
      const rot = calls.find((c) => c[0] === "rotate");
      expect(rot?.[1]).toBeCloseTo((-rotation * Math.PI) / 180, 12);
      expect(calls.find((c) => c[0] === "fillText" && c[1] === "Anneal 450 C")?.at(-1)).toBe(align);
    }
  });
});

describe("saved angle", () => {
  it("any angle in -90..90 is kept; a wrong one is dropped", () => {
    for (const v of [0, 30, -45, 90, -90, 12.5]) expect(sanitizeStatMarks({ labelRotation: v }).labelRotation).toBe(v);
    for (const v of [91, -100, "45", NaN, Infinity, null]) expect(sanitizeStatMarks({ labelRotation: v }).labelRotation).toBeUndefined();
    expect(resolveStatMarks("box", { labelRotation: 30 }).labelRotation).toBe(30);
    expect(resolveStatMarks("box", {}).labelRotation).toBe(0);
  });
});
