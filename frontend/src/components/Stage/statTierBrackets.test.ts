import { describe, expect, it } from "vitest";

import { axisStyleWire, resolveStatMarks } from "../../lib/statMarks";
import { sanitizeStatMarks } from "../../lib/plotviewSanitize";
import { categoryAxisLayout, drawCategoryAxis } from "./statRenderAxes";

const labels = ["lot = Anneal 450 C for two hours / w = 1", "lot = Anneal 450 C for two hours / w = 2", "lot = B / w = 1", "lot = B / w = 2"];
const rect = { x: 50, y: 10, w: 240, h: 200 };
const slots = [0, 1, 2, 3].map((i) => ({ cx: (i + 0.5) / 4 }));

function paint(brackets: boolean) {
  const calls: unknown[][] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (t, k: string) => (k in t ? t[k] : k === "measureText" ? (s: string) => ({ width: s.length * 6 }) : (...a: unknown[]) => { calls.push([k, ...a]); }),
    set: (t, k: string, v) => { t[k] = v; return true; },
  }) as unknown as CanvasRenderingContext2D;
  drawCategoryAxis(ctx, rect, slots, labels, "g", "#fff", "#888", { nestLabel: "w", ...(brackets ? { brackets: true } : {}) });
  return calls;
}

describe("group brackets on the canvas", () => {
  it("draw a bracket per outer level and no separator; untouched keeps the separators", () => {
    const plain = paint(false), looked = paint(true);
    expect(plain.filter((c) => c[0] === "lineTo").length).toBe(1); // one separator between the two lots
    expect(looked.filter((c) => c[0] === "lineTo").length).toBe(6); // two brackets, three segments each
  });
  it("a long name wraps under its bracket and reserves its own room; no name is wider than its bracket", () => {
    const flat = categoryAxisLayout(labels, { nestLabel: "w" }, undefined, 60);
    const wrapped = categoryAxisLayout(labels, { nestLabel: "w", brackets: true }, undefined, 60);
    expect(wrapped.outerLines?.[0].length).toBeGreaterThan(1);
    expect(wrapped.bottom).toBeGreaterThan(flat.bottom);
    for (const lines of wrapped.outerLines ?? []) for (const l of lines) expect(l.length * 6).toBeLessThanOrEqual(2 * 60 * 0.84 + 0.01);
  });
});

describe("saved choice and wire", () => {
  it("is kept only as a boolean; the wire carries it only on a nested axis", () => {
    expect(sanitizeStatMarks({ tierBrackets: true }).tierBrackets).toBe(true);
    expect(sanitizeStatMarks({ tierBrackets: "yes" }).tierBrackets).toBeUndefined();
    const on = resolveStatMarks("box", { tierBrackets: true }), off = resolveStatMarks("box", {});
    expect(off).not.toHaveProperty("tierBrackets");
    expect(axisStyleWire(on, labels, "w").brackets).toBe(true);
    expect(axisStyleWire(on, ["a", "b"], null)).not.toHaveProperty("brackets");
    expect(axisStyleWire(off, labels, "w")).not.toHaveProperty("brackets");
  });
});
