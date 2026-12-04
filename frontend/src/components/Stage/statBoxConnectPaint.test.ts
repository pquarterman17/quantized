// The connect line and the curve of a box draw (plan item 53, S19, S20): where the line starts anew (nested groups, an Origin page's
// sub-groups, an empty slot), what it joins, and what the painters put on the canvas.

import { describe, expect, it } from "vitest";

import { resolveStatMarks } from "../../lib/statMarks";
import { boxStatsClient } from "../../lib/statstage";
import { boxConnectOf, boxCurvesOf, connectBreaks, connectPaths, paintConnect, paintCurve } from "./statBoxConnectPaint";
import type { StatDrawData } from "./statRender";

type BoxDraw = Extract<StatDrawData, { mode: "box" }>;
const sample = (k: number): number[] => Array.from({ length: 9 }, (_, i) => k + i * 1.5 + (i % 3));
const make = (labels: string[], extra: Partial<BoxDraw> = {}): BoxDraw => {
  const boxes = labels.map((l, k) => boxStatsClient(sample(k), 1.5, l));
  return { mode: "box", boxes, valueLabel: "v", groupLabel: "g", points: labels.map((label, k) => ({ label, points: sample(k).map((value, rowIndex) => ({ rowIndex, value })) })), ...extra } as BoxDraw;
};
const marks = (looks: Record<string, unknown>) => resolveStatMarks("box", { seriesLooks: looks as never });

class Ctx {
  calls: string[] = [];
  [k: string]: unknown;
  constructor() {
    return new Proxy(this, { get: (t, p: string) => (p in t ? t[p] : (...a: unknown[]) => void t.calls.push(`${p}(${a.map((x) => (typeof x === "number" ? Math.round(x * 100) / 100 : x)).join(",")})`)), set: () => true });
  }
}
const ctx = () => new Ctx() as unknown as CanvasRenderingContext2D & { calls: string[] };

describe("the connect line of a draw", () => {
  it("is absent without the look, and under two boxes", () => {
    expect(boxConnectOf(make(["a", "b"]), marks({}))).toBeNull();
    expect(boxConnectOf(make(["a"]), marks({ "*": { connect: { what: "mean" } } }))).toBeNull();
  });
  it("starts anew at the first box, after an empty slot and where the nested outer factor changes", () => {
    const flat = make(["a", "b", "c"]);
    expect(connectBreaks(flat)).toEqual([true, false, false]);
    const nested = make(["lot = 1 / w = 1", "lot = 1 / w = 2", "lot = 2 / w = 1", "lot = 2 / w = 2"].map((l) => l.replace("lot = 1 / w", "1 / w").replace("lot = 2 / w", "2 / w")), { nestLabel: "w" });
    expect(connectBreaks(nested)).toEqual([true, false, true, false]);
    expect(boxConnectOf(nested, marks({ "*": { connect: { what: "mean" } } }))?.breaks).toEqual([true, false, true, false]);
  });
  it("starts anew where an Origin page's sub-group changes", () => {
    const d = make(["a", "b", "c", "d"], { slots: ["x", "x", "y", "y"].map((run, i) => ({ label: "abcd"[i], n: 9, run })) as never });
    expect(connectBreaks(d)).toEqual([true, false, true, false]);
  });
  it("joins the means, the medians, a percentile, or one row", () => {
    const d = make(["a", "b", "c"]);
    const w = (what: string, extra = {}) => boxConnectOf(d, marks({ "*": { connect: { what, ...extra } } }))!;
    expect(connectPaths(d, w("mean"), marks({}))[0].map((p) => p[1])).toEqual(d.boxes.map((b) => b.mean));
    expect(connectPaths(d, w("median"), marks({}))[0].map((p) => p[1])).toEqual(d.boxes.map((b) => b.median));
    const p100 = connectPaths(d, w("percentile", { p: 100 }), marks({}))[0].map((p) => p[1]);
    expect(p100).toEqual([0, 1, 2].map((k) => Math.max(...sample(k))));
    const rows = connectPaths(d, w("points"), marks({}));
    expect(rows).toHaveLength(9);
    expect(rows[0]).toEqual([[0, sample(0)[0]], [1, sample(1)[0]], [2, sample(2)[0]]]);
  });
  it("paints one stroke in the line's colour, width and dash, or the plot's ink", () => {
    const d = make(["a", "b", "c"]);
    const m = marks({ "*": { connect: { what: "mean", width: 3, line: "custom", dash: [4, 2] } } });
    const c = ctx();
    paintConnect(c, d, boxConnectOf(d, m)!, m, [10, 20, 30], (v) => 100 - v, "#eeeeee");
    expect(c.calls.filter((s) => s.startsWith("moveTo")).length).toBe(1);
    expect(c.calls.filter((s) => s.startsWith("lineTo")).length).toBe(2);
    expect(c.calls).toContain("setLineDash(4,2)");
  });
});

describe("the curve beside a box", () => {
  it("is resolved per group, in the box's own half width where the look sets one", () => {
    const d = make(["a", "b"]);
    const m = marks({ a: { curve: { kind: "kernel" } }, b: { width: 40, curve: { kind: "normal", fillAlpha: 0 } } });
    const c = boxCurvesOf(d, m)!;
    expect(c[0]).toMatchObject({ kind: "kernel", fill_alpha: 0.25 });
    expect(c[1]).toMatchObject({ kind: "normal", half: 0.2, fill_alpha: 0 });
    expect(boxCurvesOf(d, marks({ a: { whiskerWidth: 2 } }))).toBeUndefined();
  });
  it("is painted to the right of the baseline, and not at all without a spread", () => {
    const w = { kind: "normal" as const, color: "#336699", fill: "#336699", fill_alpha: 0.25, width: 1.25, half: 0.3 };
    const c = ctx();
    paintCurve(c, w, sample(0), 100, 100, (v) => 200 - v);
    const xs = c.calls.filter((s) => s.startsWith("lineTo")).map((s) => Number(s.slice(7, -1).split(",")[0]));
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(130);
    expect(Math.max(...xs)).toBeCloseTo(130 + 1.2 * 30, 0);
    const none = ctx();
    paintCurve(none, w, [2, 2, 2], 100, 100, (v) => v);
    expect(none.calls).toEqual([]);
  });
});
