// F-1236: the paired plot of an imported dots-plus-a-line-per-row page: its markers in each column's own shape, its line, its key.
import { describe, expect, it } from "vitest";

import type { PairedImportLook } from "../../lib/statPairedLook";
import { drawPaired } from "./statRenderDist3";
import { drawImportedKey, importedLine, markPath } from "./statPairedImport";
import { pairedSeries } from "../../lib/statDist3";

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
const look: PairedImportLook = {
  marks: [{ shape: "square", rel: 0.02, color: "#515151" }, { shape: "circle", rel: 0.02, color: "#f14040" }, { shape: "triangle", rel: 0.02, color: "#1a6fdf" }],
  line: { color: "#000000", rel: 0.002 }, key: { labels: ["C", "D", "E"] }, noXLabels: true,
};
const series = pairedSeries([1, 2, 3], [2, 3, 1], [3, 1, 2]);
const draw = (imported?: PairedImportLook) => ({ mode: "paired", series, ci: false, labels: ["C", "D", "E"], valueLabel: "v", ...(imported ? { imported } : {}) }) as never;

describe("the imported paired plot", () => {
  it("draws a square, a circle and a triangle, each in its own colour, with the page's line", () => {
    const { ctx, log } = recorder();
    drawPaired(ctx, rect, draw(look), "#fff", "#888");
    expect(has(log, "rect")).toBe(true); // the square marker (and the plot's own clip rect)
    expect(has(log, "set", "fillStyle", "#515151") && has(log, "set", "fillStyle", "#f14040") && has(log, "set", "fillStyle", "#1a6fdf")).toBe(true);
    expect(has(log, "set", "strokeStyle", "#000000")).toBe(true);
    expect(has(log, "set", "lineWidth", 0.002 * rect.w) || has(log, "set", "lineWidth", Math.max(0.75, 0.002 * rect.w))).toBe(true);
    expect(has(log, "set", "globalAlpha", 1)).toBe(true);
  });
  it("sizes a marker as its share of the plot width", () => {
    const { ctx, log } = recorder();
    markPath(ctx, "square", 100, 100, 0.02 * rect.w);
    expect(log.find((c) => c[0] === "rect")).toEqual(["rect", 100 - 7.2, 100 - 7.2, 14.4, 14.4]);
  });
  it("labels no X ticks when the page hides them, and keeps them otherwise", () => {
    const hidden = recorder();
    drawPaired(hidden.ctx, rect, draw(look), "#fff", "#888");
    const shown = recorder();
    drawPaired(shown.ctx, rect, draw({ ...look, noXLabels: undefined }), "#fff", "#888");
    const named = (log: unknown[][]) => log.filter((c) => c[0] === "fillText" && c[1] === "D").length; // the tick name and the key's row
    expect(named(shown.log)).toBe(2);
    expect(named(hidden.log)).toBe(1);
  });
  it("draws its key (one row per column in a frame) unless the legend is switched off", () => {
    const on = recorder();
    drawPaired(on.ctx, rect, draw(look), "#fff", "#888");
    expect(on.log.filter((c) => c[0] === "strokeRect")).toHaveLength(1);
    expect(on.log.filter((c) => c[0] === "fillText" && ["C", "D", "E"].includes(c[1] as string)).length).toBe(3);
    const off = recorder();
    drawPaired(off.ctx, rect, { ...(draw(look) as object), showLegend: false } as never, "#fff", "#888");
    expect(off.log.filter((c) => c[0] === "strokeRect")).toHaveLength(0);
  });
  it("is the plot as it was without an imported look", () => {
    const { ctx, log } = recorder();
    drawPaired(ctx, rect, draw(), "#fff", "#888");
    expect(has(log, "arc")).toBe(true);
    expect(has(log, "strokeRect")).toBe(false);
  });
  it("gives a width no thinner than a hairline, and none without a look", () => {
    expect(importedLine(look, 100)?.width).toBe(0.75);
    expect(importedLine(undefined, 100)).toBeNull();
    const { ctx, log } = recorder();
    drawImportedKey(ctx, rect, { ...look, key: undefined }, "#fff", []);
    expect(log).toHaveLength(0);
  });
});
