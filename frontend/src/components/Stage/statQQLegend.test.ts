// The Q-Q legend stands right of the frame, level with its top (F-1013): the layout reserves the room and the painter draws into it.
import { expect, it } from "vitest";

import { QQ_LEGEND_NAMES } from "../../lib/statQQOpts";
import { textSizes } from "../../lib/niceTicks";
import { plotRect, type StatDrawData } from "./statRender";
import { drawQQLegend, qqLegendBand } from "./statQQLegend";

type QQ = Extract<StatDrawData, { mode: "qq" }>;
const base: QQ = { mode: "qq", theo: [0, 1, 2], obs: [1, 2, 3], slope: 1, intercept: 0, dist: "norm", valueLabel: "v" };

function boxes() {
  const calls: { op: string; a: number[] }[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (t, k: string) => (k === "measureText" ? (s: string) => ({ width: s.length * 5 }) : k in t ? t[k] : (...a: number[]) => { calls.push({ op: k, a }); }),
    set: (t, k: string, v) => { t[k] = v; return true; },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, calls };
}

it("reserves nothing without a legend, and the room right of the frame with one", () => {
  const t = textSizes(900);
  expect(qqLegendBand(base, t, 900)).toBe(0);
  const withLegend = { ...base, qqLegend: QQ_LEGEND_NAMES };
  expect(qqLegendBand(withLegend, t, 900)).toBeGreaterThan(80);
  expect(plotRect(900, 500, withLegend).w).toBeLessThan(plotRect(900, 500, base).w);
});

it("a canvas too narrow for it keeps the legend inside the frame", () => {
  const d = { ...base, qqLegend: QQ_LEGEND_NAMES };
  expect(qqLegendBand(d, textSizes(300), 300)).toBe(0);
  expect(plotRect(300, 300, d).w).toBe(plotRect(300, 300, base).w);
});

it("draws its box beside the frame, level with the top", () => {
  const d = { ...base, qqLegend: QQ_LEGEND_NAMES };
  const rect = plotRect(900, 500, d);
  const { ctx, calls } = boxes();
  drawQQLegend(ctx, rect, d, "#000", "#888", "#00f");
  const frame = calls.find((c) => c.op === "strokeRect")!;
  expect(frame.a[0]).toBeGreaterThanOrEqual(rect.x + rect.w);
  expect(frame.a[1]).toBe(rect.y);
  expect(frame.a[0] + frame.a[2]).toBeLessThanOrEqual(900); // whole in the canvas, nothing clipped
});
