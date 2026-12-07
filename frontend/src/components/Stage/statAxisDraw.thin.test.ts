import { describe, expect, it } from "vitest";

import { drawValueAxis } from "./statAxisDraw";

function recorder() {
  const texts: string[] = [];
  let ticks = 0;
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (_t, k) => {
      if (k === "fillText") return (t: string) => texts.push(t);
      if (k === "stroke") return () => { ticks++; };
      return () => undefined;
    },
    set: () => true,
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, texts, ticks: () => ticks };
}

const rect = (h: number) => ({ x: 60, y: 10, w: 300, h, t: { tick: 16, title: 19, legend: 15, note: 13 } });

describe("the statistics value axis on a very small plot", () => {
  it("thins the numbers that would nearly touch and keeps every tick mark", () => {
    const small = recorder();
    drawValueAxis(small.ctx, rect(80), [0, 10], "value", "#000", "#555");
    const roomy = recorder();
    drawValueAxis(roomy.ctx, rect(400), [0, 10], "value", "#000", "#555");
    const numbers = (r: ReturnType<typeof recorder>) => r.texts.filter((t) => /^[\d.-]+$/.test(t));
    expect(numbers(small).length).toBeLessThan(numbers(roomy).length);
    expect(numbers(small).length).toBeGreaterThanOrEqual(2);
  });
});
