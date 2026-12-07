import { describe, expect, it } from "vitest";

import { axisStyleWire, resolveStatMarks } from "../../lib/statMarks";
import { sanitizeStatMarks } from "../../lib/plotviewSanitize";
import { categoryAxisLayout, drawCategoryAxis, labelWidth } from "./statRenderAxes";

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

describe("no text touches its neighbour (few / many / long, wide and narrow)", () => {
  const make = (lots: string[], wafers: string[]) => lots.flatMap((l) => wafers.map((w) => `lot = ${l} / w = wafer = ${w}`));
  const cases: Record<string, string[]> = {
    few: make(["Anneal 450 C", "As deposited", "Etched"], ["wafer 1", "wafer 2"]),
    many: make(Array.from({ length: 12 }, (_, i) => `Lot ${String(i + 1).padStart(2, "0")}`), ["w1", "w2"]),
    long: make(["Anneal 450 C for two hours in forming gas", "As deposited"], ["wafer 1", "wafer 2", "wafer 3"]),
  };
  it.each(Object.keys(cases).flatMap((k) => [[k, 900], [k, 240]] as const))("%s at %i px", (name, width) => {
    const labels = cases[name];
    const pitch = width / labels.length;
    const lay = categoryAxisLayout(labels, { nestLabel: "w", brackets: true, fit: "auto" }, undefined, pitch);
    const w = (t: string) => labelWidth(t) * lay.scale;
    if (lay.rotation === 0) {
      for (const lines of lay.lines) for (const l of lines) expect(w(l) + 6).toBeLessThanOrEqual(pitch + 0.01); // one character of air
    }
    const runs = lay.tiers ?? [];
    runs.forEach((r, i) => {
      const room = (r.last - r.first + 1) * pitch * 0.84 + 0.01;
      // upright names fit their bracket; turned ones (one could not wrap) are a line high across it
      for (const l of lay.outerLines?.[i] ?? []) expect(lay.outerTurned ? (l ? 11 : 0) : labelWidth(l)).toBeLessThanOrEqual(room);
    });
    const shown = (lay.outerLines ?? []).map((l) => l.join("\n"));
    expect(new Set(shown).size).toBe(shown.length); // no two names cut to the same text
    for (const r of runs) expect(r.label).not.toMatch(/^lot = /); // the repeated column name is gone
    for (const lines of lay.lines) for (const l of lines) expect(l).not.toMatch(/^w = /);
  });
});
