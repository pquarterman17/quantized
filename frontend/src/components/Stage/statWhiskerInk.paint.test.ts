// A white imported bar on the dark page keeps its error whisker seen: the part on the bar is stroked again, clipped to the bar, in the
// contrast ink; a bar the ink reads on is drawn with the same calls as before.
import { describe, expect, it } from "vitest";

import { drawBar } from "./statRenderBar";
import type { StatDrawData } from "./statRender";

function ctxLog() {
  const calls: string[] = [];
  const strokes: string[] = [];
  const target = { strokeStyle: "", fillStyle: "", lineWidth: 0, globalAlpha: 1, font: "", textAlign: "", textBaseline: "" } as Record<string, unknown>;
  const ctx = new Proxy(target, {
    get: (t, k: string) => (k in t ? t[k] : (..._a: unknown[]) => { calls.push(k); if (k === "stroke") strokes.push(String(t.strokeStyle)); return k === "measureText" ? { width: 5 } : undefined; }),
    set: (t, k: string, v) => { t[k] = v; return true; },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, calls, strokes };
}

const data = (color?: string): Extract<StatDrawData, { mode: "bar" }> =>
  ({
    mode: "bar", stacked: false, valueLabel: "v", groupLabel: "g", showN: false,
    data: { seriesLabels: ["s"], groups: [{ label: "A", series: [{ mean: 5, sem: 1, n: 4, err: 1 }] }] },
    ...(color ? { marks: { seriesLooks: { s: { color } } } } : {}),
  }) as unknown as Extract<StatDrawData, { mode: "bar" }>;

const run = (d: Extract<StatDrawData, { mode: "bar" }>, ink: string) => {
  const l = ctxLog();
  drawBar(l.ctx, { x: 0, y: 0, w: 200, h: 100 }, d, ink, "#888");
  return l;
};

describe("whisker over a bar of its own ink", () => {
  it("strokes the part on a white bar again in the contrast ink, clipped to the bar", () => {
    const l = run(data("#ffffff"), "#ffffff");
    expect(l.calls.filter((c) => c === "clip").length).toBe(1);
    expect(l.strokes).toContain("#000000");
  });
  it("leaves a bar the ink reads on exactly as it was", () => {
    const l = run(data("#a785fc"), "#000000");
    expect(l.calls).not.toContain("clip");
    expect(l.strokes).not.toContain("#ffffff");
  });
});
