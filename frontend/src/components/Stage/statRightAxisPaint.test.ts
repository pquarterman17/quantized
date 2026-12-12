// The right-hand value axis painter (F-967): its ticks stand where the right span puts them, the numbers are the true values,
// and the title reads downward in the right margin.
import { describe, expect, it, vi } from "vitest";

import { drawRightValueAxis } from "./statRightAxisPaint";

function recorder() {
  const texts: { s: string; x: number; y: number }[] = [];
  const lines: [number, number][] = [];
  let at: [number, number] = [0, 0];
  const rotations: number[] = [];
  const ctx = {
    save: vi.fn(), restore: vi.fn(), beginPath: vi.fn(), stroke: vi.fn(), translate: vi.fn(), rotate: (a: number) => rotations.push(a),
    moveTo: (x: number, y: number) => { at = [x, y]; }, lineTo: (x: number, y: number) => lines.push([at[0], y + 0 * x]),
    fillText: (s: string, x: number, y: number) => texts.push({ s, x, y }),
  } as unknown as CanvasRenderingContext2D;
  return { ctx, texts, lines, rotations };
}
const rect = { x: 60, y: 20, w: 400, h: 200 };

describe("drawRightValueAxis", () => {
  it("ticks a step apart over the span, bottom at the first end", () => {
    const { ctx, texts } = recorder();
    drawRightValueAxis(ctx, rect, { idx: [1], lim: [-0.1, 0.9], step: 0.1, title: "", trueBoxes: [] }, "#000", "#666");
    expect(texts.map((t) => t.s)).toEqual(["-0.1", "0", "0.1", "0.2", "0.3", "0.4", "0.5", "0.6", "0.7", "0.8", "0.9"]);
    expect(texts[0].y).toBeCloseTo(220); // the first end on the frame's bottom
    expect(texts[10].y).toBeCloseTo(20); // the last on its top
    expect(texts[0].x).toBeGreaterThan(rect.x + rect.w); // right of the frame
  });
  it("titles the axis turned to read downward, only when it has a title", () => {
    const a = recorder();
    drawRightValueAxis(a.ctx, rect, { idx: [1], lim: [0.2, 0.7], title: "SiV DWF", trueBoxes: [] }, "#000", "#666");
    expect(a.texts.at(-1)?.s).toBe("SiV DWF");
    expect(a.rotations).toEqual([Math.PI / 2]);
    const b = recorder();
    drawRightValueAxis(b.ctx, rect, { idx: [1], lim: [0.2, 0.7], title: "", trueBoxes: [] }, "#000", "#666");
    expect(b.rotations).toEqual([]);
  });
});
