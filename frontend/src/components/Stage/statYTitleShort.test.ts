// A long value-axis title on a SHORT Stat Stage is set smaller (whole), not ellipsized: clipped or ellipsized text is a blocking defect,
// and the export (calc/figure_title_fit.py) also shrinks before it cuts.

import { describe, expect, it } from "vitest";

import { drawValueAxis } from "./statAxisDraw";

const TITLE = "difference in sheet resistance (Ohm/sq)";

function draw(plotH: number): { texts: string[]; fonts: string[] } {
  const texts: string[] = [];
  const fonts: string[] = [];
  const o: Record<string | symbol, unknown> = { font: "14px Arimo" };
  const ctx = new Proxy(o, {
    get: (t, k) => {
      if (k in t) return t[k];
      if (k === "measureText") return (s: string) => ({ width: s.length * 7 }); // 7 px a char at 14 px
      if (k === "fillText") return (text: string) => { texts.push(text); fonts.push(String(o.font)); };
      return () => undefined;
    },
    set: (t, k, v) => { t[k] = v; return true; },
  }) as unknown as CanvasRenderingContext2D;
  drawValueAxis(ctx, { x: 80, y: 20, w: 300, h: plotH, t: { tick: 12, title: 14, legend: 12, note: 11 } } as never, [0, 10], TITLE, "#000", "#555");
  return { texts, fonts };
}

describe("a long Y title on a short Stat Stage", () => {
  it("keeps the whole title, smaller, on a ~350 px stage (plot ~250 px) where it used to be cut", () => {
    const { texts, fonts } = draw(250); // 39 chars x 7 = 273 px > 250
    expect(texts).toContain(TITLE);
    expect(texts.some((t) => t.includes("…"))).toBe(false);
    expect(fonts[texts.indexOf(TITLE)]).toMatch(/^1[0-2](\.\d+)?px/); // 14 * 0.85 = 11.9
  });
  it("keeps it whole at the smallest size on a very short plot, cutting only past that", () => {
    const whole = draw(150); // 273 * 0.6 = 164 > 150; 0.5 = 137 fits
    expect(whole.texts).toContain(TITLE);
    const cut = draw(100);
    expect(cut.texts.some((t) => t.endsWith("…"))).toBe(true);
  });
  it("draws a title that fits at full size, untouched", () => {
    const { texts, fonts } = draw(400);
    expect(texts).toContain(TITLE);
    expect(fonts[texts.indexOf(TITLE)]).toMatch(/^14px /);
  });
});
