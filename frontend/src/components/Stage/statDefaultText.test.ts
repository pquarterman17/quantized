// Item 52: the statistics plots draw the shared default text sizes (16 px ticks, 19 px titles on a plot 900 px wide
// and over; smaller in a small window, never under 12 px / 15 px), and nothing the larger text needs is cut off.
import { describe, expect, it } from "vitest";

import { boxStatsClient, type BoxStat } from "../../lib/statstage";
import { draw, plotRect, type StatDrawData } from "./statRender";

type Fill = { text: string; font: string; x: number; y: number; align: string; origin: [number, number] };

function recorder() {
  const fills: Fill[] = [];
  let origin: [number, number] = [0, 0];
  const state: Record<string, unknown> = { font: "", textAlign: "left" };
  const ctx = new Proxy(state, {
    get: (t, k: string) => {
      if (k === "fillText") return (text: string, x: number, y: number) => fills.push({ text, font: String(t.font), x, y, align: String(t.textAlign), origin: origin });
      if (k === "translate") return (x: number, y: number) => { origin = [origin[0] + x, origin[1] + y]; };
      if (k === "save" || k === "restore") return () => { if (k === "restore") origin = [0, 0]; };
      if (k === "measureText") return (s: string) => ({ width: s.length * 6 });
      return (t[k] ??= () => undefined);
    },
    set: (t, k: string, v) => ((t[k] = v), true),
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, fills };
}

const box = (label: string, base: number): BoxStat => ({ ...boxStatsClient([base, base + 1, base + 2, base + 3, base + 4]), label });
const data: StatDrawData = { mode: "box", boxes: [box("Alpha", 0.00012), box("Beta", 0.0001)], valueLabel: "Magnetization", groupLabel: "Group" };

const paint = (w: number, h = 500) => {
  const { ctx, fills } = recorder();
  const canvas = { getContext: () => ctx, width: 0, height: 0 } as unknown as HTMLCanvasElement;
  draw(canvas, { clientWidth: w, clientHeight: h } as HTMLElement, data);
  return fills;
};
const px = (font: string) => Number(/(\d+)px/.exec(font)?.[1]);

describe("the statistics stage's default text", () => {
  it("draws 16 px ticks and 19 px titles on 950 px, 12 and 15 on 400 px", () => {
    for (const [w, tick, title] of [[950, 16, 19], [400, 12, 15]] as const) {
      const fills = paint(w);
      expect(px(fills.find((f) => f.text === "Alpha")!.font)).toBe(tick);
      expect(px(fills.find((f) => f.text === "Group")!.font)).toBe(title);
      expect(px(fills.find((f) => f.text === "Magnetization")!.font)).toBe(title);
      expect(px(fills.find((f) => /^n=\d+$/.test(f.text))!.font)).toBe(Math.round((tick * 13) / 16));
    }
  });

  it("the rect's margins hold the tick labels beside the Y title and everything inside the canvas", () => {
    for (const w of [950, 400]) {
      const fills = paint(w);
      const rect = plotRect(w, 500, data);
      const tickFont = px(fills.find((f) => f.text === "Alpha")!.font);
      const yTicks = fills.filter((f) => f.align === "right" && f.x === rect.x - 7);
      expect(yTicks.length).toBeGreaterThan(2);
      const widest = Math.max(...yTicks.map((f) => f.text.length * 0.6 * tickFont));
      const title = fills.find((f) => f.text === "Magnetization")!;
      // the rotated title occupies x from its translate to + its size; the tick labels end at rect.x - 7 and reach left by `widest`
      expect(title.origin[0] + px(title.font)).toBeLessThan(rect.x - 7 - widest);
      expect(title.origin[0]).toBeGreaterThanOrEqual(0);
      const group = fills.find((f) => f.text === "Group")!;
      expect(group.y + px(group.font)).toBeLessThanOrEqual(500);
    }
  });
});
