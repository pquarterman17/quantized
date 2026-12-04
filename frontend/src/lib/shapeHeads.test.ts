// A line's bar, square, circle and diamond heads (plan item 56, P69): the outline the export is pinned to
// (tests/fixtures/wire/shape_heads.json, tests/test_figure_shape_heads.py), the draw through a shape, the wire, a damaged look.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";

import { headOutline, type HeadOutline, type HeadShape, type Pt } from "./shapeHeads";
import { drawOneShape, shapeDrawStyle } from "./shapeDraw";
import { readShapeLook } from "./objectLookRead";
import { shapeLookWire } from "./shapeLookWire";
import type { Shape } from "./types";

const F = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "tests", "fixtures", "wire", "shape_heads.json"), "utf8")) as {
  cases: { name: string; kind: HeadShape; tip: Pt; from: Pt; len: number; wid: number; outline: HeadOutline | null }[];
};

describe("the outline the export shares", () => {
  it.each(F.cases)("$name", (c) => {
    const got = headOutline(c.kind, c.tip, c.from, c.len, c.wid);
    if (!c.outline || !got) return expect(got).toEqual(c.outline);
    expect(got.type).toBe(c.outline.type);
    if (got.type === "ellipse" && c.outline.type === "ellipse") {
      for (const k of ["cx", "cy", "rx", "ry", "angle"] as const) expect(got[k]).toBeCloseTo(c.outline[k], 5);
    } else if (got.type !== "ellipse" && c.outline.type !== "ellipse") {
      got.points.forEach((p, i) => { expect(p[0]).toBeCloseTo(c.outline && c.outline.type !== "ellipse" ? c.outline.points[i]![0] : 0, 5); expect(p[1]).toBeCloseTo(c.outline && c.outline.type !== "ellipse" ? c.outline.points[i]![1] : 0, 5); });
    }
  });
});

function ctxStub() {
  const calls: string[] = [];
  const ctx = new Proxy({}, { get: (_t, k) => (k === "canvas" ? {} : (..._a: unknown[]) => { calls.push(String(k)); }), set: () => true }) as unknown as CanvasRenderingContext2D;
  return { ctx, calls };
}
const L = { x1: 10, y1: 10, x2: 110, y2: 10 };
const shape = (look: Shape["look"], kind: Shape["kind"] = "line"): Shape => ({ id: "s", kind, x1: 0, y1: 0, x2: 1, y2: 1, look });

describe("drawing a head of another shape", () => {
  it("a bar strokes a segment at each end, a square fills, an open circle strokes an ellipse", () => {
    const bar = ctxStub();
    drawOneShape(bar.ctx, "line", L, shapeDrawStyle(shape({ hd: "se", hk: "bar" }), "#000"));
    expect(bar.calls.filter((c) => c === "stroke").length).toBe(3); // the shaft and two bars
    const sq = ctxStub();
    drawOneShape(sq.ctx, "line", L, shapeDrawStyle(shape({ hd: "e", hk: "sq" }), "#000"));
    expect(sq.calls).toContain("fill");
    const ci = ctxStub();
    drawOneShape(ci.ctx, "line", L, shapeDrawStyle(shape({ hd: "e", hk: "ci", ho: true }), "#000"));
    expect(ci.calls).toContain("ellipse");
    expect(ci.calls).not.toContain("fill");
  });
  it("a shape without a head kind draws as before", () => {
    const a = ctxStub();
    const b = ctxStub();
    drawOneShape(a.ctx, "arrow", L, shapeDrawStyle({ ...shape(undefined, "arrow") }, "#000"));
    drawOneShape(b.ctx, "arrow", L, shapeDrawStyle({ ...shape({ hd: "e" }, "arrow") }, "#000"));
    expect(a.calls.length).toBeGreaterThan(0);
    expect(b.calls).not.toContain("ellipse");
  });
});

describe("saved looks", () => {
  it("an unknown head name is as if absent, a known one is kept and goes on the wire", () => {
    expect(readShapeLook({ hd: "e", hk: "star" })).toEqual({ hd: "e" });
    expect(readShapeLook({ hd: "e", hk: "di" })).toEqual({ hd: "e", hk: "di" });
    expect(shapeLookWire({ hd: "se", hk: "bar" })).toEqual({ heads: "se", head_kind: "bar" });
    expect(shapeLookWire({ hd: "se", hk: "x" as never })).toEqual({ heads: "se" });
  });
  it("a head on a shape that sits on its end point never throws for a zero-length line", () => {
    const { ctx } = ctxStub();
    expect(() => drawOneShape(ctx, "line", { x1: 5, y1: 5, x2: 5, y2: 5 }, shapeDrawStyle(shape({ hd: "se", hk: "sq" }), "#000"))).not.toThrow();
    vi.restoreAllMocks();
  });
});
