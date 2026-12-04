// A box nobody gave a look is painted by the same canvas calls as before (plan item 53): a plot with no look, and one whose only look is a
// gap between groups (it moves boxes, it restyles none), call the canvas identically; a looked box is painted by `paintLookedBox`.

import { describe, expect, it } from "vitest";

import { resolveStatMarks } from "../../lib/statMarks";
import { boxStatsClient } from "../../lib/statstage";
import { drawBoxesWithMarks } from "./statRenderBox";
import type { StatDrawData } from "./statRender";

function recorder(): { ctx: CanvasRenderingContext2D; log: unknown[] } {
  const log: unknown[] = [];
  const state: Record<string, unknown> = {};
  const ctx = new Proxy({}, {
    get: (_t, name: string) => (name in state ? state[name] : (...args: unknown[]) => { log.push([name, ...args]); return name === "measureText" ? { width: 5 } : undefined; }),
    set: (_t, name: string, v) => { state[name] = v; log.push(["set", name, v]); return true; },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, log };
}

const boxes = ["a", "b", "c"].map((l, i) => boxStatsClient([i, i + 1, i + 2, i + 3, i + 9], 1.5, l));
const draw = (looks?: unknown): Extract<StatDrawData, { mode: "box" }> => ({ mode: "box", boxes, valueLabel: "v", groupLabel: "g", marks: resolveStatMarks("box", looks ? { seriesLooks: looks } : null) });
const paint = (d: Extract<StatDrawData, { mode: "box" }>) => {
  const { ctx, log } = recorder();
  drawBoxesWithMarks(ctx, { x: 50, y: 20, w: 600, h: 300 }, d, "#fff", "#888");
  return log;
};

describe("painting a box", () => {
  it("calls the canvas as before for a plot with no look and for one whose only look is a gap", () => {
    const plain = paint(draw());
    expect(plain.length).toBeGreaterThan(20);
    expect(paint(draw({ "*": { gap: 80 } }))).toEqual(plain);
  });
  it("paints only the box that has a look differently", () => {
    const plain = paint(draw());
    const looked = paint(draw({ b: { style: "diamond", fillColor: "#112233" } }));
    expect(looked).not.toEqual(plain);
    expect(looked.some((c) => (c as unknown[])[0] === "set" && (c as unknown[])[2] === "#112233")).toBe(true);
    expect(plain.some((c) => (c as unknown[])[2] === "#112233")).toBe(false);
  });
});

describe("the value axis holds a notch that leaves the data", () => {
  it("grows for a notched box, on the domain the screen paints and the export posts", async () => {
    const { boxValueDomain } = await import("./statDrawMarks");
    const { canvasYDomain } = await import("./statExportDomain");
    const small = [boxStatsClient([1, 2, 3, 3.2, 3.4], 1.5, "a")]; // few values: the notch passes the whiskers
    const plain = draw();
    const mk = (looks?: unknown) => ({ ...plain, boxes: small, marks: resolveStatMarks("box", looks ? { seriesLooks: looks } : null) });
    const [lo0, hi0] = boxValueDomain(small, mk().marks!);
    const notched = mk({ "*": { style: "notched" } });
    const [lo1, hi1] = boxValueDomain(small, notched.marks!);
    expect(lo1 < lo0 || hi1 > hi0).toBe(true);
    expect(canvasYDomain(notched, notched.marks!)).toEqual([lo1, hi1]); // the export posts the screen's own range
    expect(boxValueDomain(small, mk({ "*": { style: "diamond" } }).marks!)).toEqual([lo0, hi0]);
  });
});
