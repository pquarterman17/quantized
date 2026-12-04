// What the violin, strip, Q-Q and paired painters call on the canvas (plan item 53): an untouched plot is painted by the same calls whatever
// the looks bucket holds when it is empty, a look changes exactly the parts it names, and the Q-Q line is solid.

import { describe, expect, it } from "vitest";

import { MARK_PT, markScale } from "../../lib/statMarkRule";
import { resolveStatMarks } from "../../lib/statMarks";
import { boxStatsClient } from "../../lib/statstage";
import { drawStrip } from "./statRenderBox";
import { drawQQ } from "./statRenderQQ";
import { drawPaired } from "./statRenderDist3";
import { drawViolins } from "./statRender";
import type { StatDrawData } from "./statRender";

function recorder(): { ctx: CanvasRenderingContext2D; log: unknown[][] } {
  const log: unknown[][] = [];
  const state: Record<string, unknown> = {};
  const ctx = new Proxy({}, {
    get: (_t, name: string) => (name in state ? state[name] : (...args: unknown[]) => { log.push([name, ...args]); return name === "measureText" ? { width: 5 } : undefined; }),
    set: (_t, name: string, v) => { state[name] = v; log.push(["set", name, v]); return true; },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, log };
}
const rect = { x: 50, y: 20, w: 720, h: 300 };
const has = (log: unknown[][], name: string, ...rest: unknown[]) => log.some((c) => c[0] === name && rest.every((r, i) => c[i + 1] === r));

const vals = (k: number) => Array.from({ length: 15 }, (_, i) => k + i + (i % 3));
const groups = ["a", "b"].map((label, k) => ({ label, values: vals(k * 4) }));

function violin(looks?: unknown): Extract<StatDrawData, { mode: "violin" }> {
  const x = Array.from({ length: 40 }, (_, i) => i * 0.5);
  const density = x.map((v) => Math.exp(-((v - 10) ** 2) / 20));
  return {
    mode: "violin", valueLabel: "v", groupLabel: "g",
    violins: groups.map((g) => ({ label: g.label, x, density, quartiles: [7, 10, 13] as [number, number, number], n: 15 })),
    boxes: groups.map((g) => boxStatsClient(g.values, 1.5, g.label)),
    marks: resolveStatMarks("violin", looks ? { seriesLooks: looks } : null),
  };
}

describe("the violin", () => {
  it("draws the inner bar and dot at the shared rule's size, scaled to the plot", () => {
    const { ctx, log } = recorder();
    drawViolins(ctx, rect, violin(), "#fff", "#888");
    expect(has(log, "set", "lineWidth", MARK_PT.violinBar * markScale(rect.w))).toBe(true);
    expect(log.some((c) => c[0] === "arc" && Math.abs((c[3] as number) - (MARK_PT.violinDot * markScale(rect.w)) / 2) < 1e-9)).toBe(true);
  });
  it("draws what the look names: body colour, median line, no inner box", () => {
    const plain = recorder();
    drawViolins(plain.ctx, rect, violin(), "#fff", "#888");
    const looked = recorder();
    drawViolins(looked.ctx, rect, violin({ "*": { fillColor: "#112233", inner: "median", innerColor: "#445566", innerWidth: 4 } }), "#fff", "#888");
    expect(has(looked.log, "set", "fillStyle", "#112233")).toBe(true);
    expect(has(plain.log, "set", "fillStyle", "#112233")).toBe(false);
    expect(has(looked.log, "set", "strokeStyle", "#445566")).toBe(true);
    expect(has(looked.log, "set", "lineWidth", 4)).toBe(true);
    expect(looked.log.some((c) => c[0] === "arc")).toBe(false); // the median dot of the inner box is gone
  });
  it("an empty looks bucket paints as no bucket", () => {
    const a = recorder();
    drawViolins(a.ctx, rect, violin(), "#fff", "#888");
    const b = recorder();
    drawViolins(b.ctx, rect, violin({ "*": { bandwidth: "0.3" } }), "#fff", "#888"); // the kernel restyles no violin
    expect(b.log).toEqual(a.log);
  });
});

describe("the strip", () => {
  const strip = (looks?: unknown): Extract<StatDrawData, { mode: "strip" }> => ({
    mode: "strip", valueLabel: "v", groupLabel: "g",
    boxes: groups.map((g) => boxStatsClient(g.values, 1.5, g.label)),
    points: groups.map((g) => ({ label: g.label, points: g.values.map((value, rowIndex) => ({ rowIndex, value })) })),
    marks: resolveStatMarks("strip", looks ? { seriesLooks: looks } : null),
  });
  it("draws the plain dot as a share of the plot, and a looked group in its own symbol", () => {
    const plain = recorder();
    drawStrip(plain.ctx, rect, strip(), "#fff", "#888");
    expect(plain.log.some((c) => c[0] === "arc" && Math.abs((c[3] as number) - (4 / 700) * rect.w / 2) < 1e-9)).toBe(true);
    const looked = recorder();
    drawStrip(looked.ctx, rect, strip({ b: { points: { shape: "square", size: 9, fill: "#ff0000", opacity: 0.9 } } }), "#fff", "#888");
    expect(has(looked.log, "set", "fillStyle", "#ff0000")).toBe(true);
    expect(has(looked.log, "set", "globalAlpha", 0.9)).toBe(true);
    expect(has(plain.log, "set", "fillStyle", "#ff0000")).toBe(false);
  });
});

describe("the Q-Q plot", () => {
  it("draws its reference line solid and its points at the shared rule's size", () => {
    const { ctx, log } = recorder();
    const theo = [-1, 0, 1];
    drawQQ(ctx, rect, { mode: "qq", theo, obs: [1, 2, 3.5], slope: 1, intercept: 2, dist: "norm", valueLabel: "v" }, "#fff", "#888");
    expect(log.filter((c) => c[0] === "setLineDash").every((c) => (c[1] as number[]).length === 0)).toBe(true);
    expect(log.some((c) => c[0] === "arc" && Math.abs((c[3] as number) - (MARK_PT.qqPoint * markScale(rect.w)) / 2) < 1e-9)).toBe(true);
  });
});

describe("the paired plot", () => {
  const series = { before: [1, 2, 3], after: [2, 1, 3], ids: [0, 1, 2] } as never;
  const paired = (looks?: unknown): Extract<StatDrawData, { mode: "paired" }> => ({ mode: "paired", series, ci: false, direction: true, labels: ["b", "a"], valueLabel: "v", ...(looks ? { looks } : {}) } as never);
  it("draws no line when the look turns them off, and the look's colour and width otherwise", () => {
    const on = recorder();
    drawPaired(on.ctx, rect, paired({ lines: true, width: 3, colors: ["#123456", null, null] }), "#fff", "#888");
    expect(has(on.log, "set", "lineWidth", 3)).toBe(true);
    expect(has(on.log, "set", "strokeStyle", "#123456")).toBe(true);
    const off = recorder();
    drawPaired(off.ctx, rect, paired({ lines: false, width: 3, colors: [null, null, null] }), "#fff", "#888");
    expect(has(off.log, "set", "strokeStyle", "#123456")).toBe(false);
    expect(off.log.filter((c) => c[0] === "lineTo").length).toBeLessThan(on.log.filter((c) => c[0] === "lineTo").length);
  });
  it("draws its points at the shared rule's size", () => {
    const { ctx, log } = recorder();
    drawPaired(ctx, rect, paired(), "#fff", "#888");
    expect(log.some((c) => c[0] === "arc" && Math.abs((c[3] as number) - (MARK_PT.pairedPoint * markScale(rect.w)) / 2) < 1e-9)).toBe(true);
  });
});
