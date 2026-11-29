// The marginal corner key's size marks (pass 20 C4): on screen the largest dot of a categorical size key overlapped
// its own level label. The key is drawn on a canvas, so a recording context reads back every dot and every label.
import { describe, expect, it } from "vitest";

import { drawMarginalKey } from "./statRenderMarginalKey";

interface Dot { x: number; y: number; r: number }
interface Text { text: string; x: number; y: number }

function record() {
  const dots: Dot[] = [];
  const texts: Text[] = [];
  const ctx = {
    save() {}, restore() {}, beginPath() {}, rect() {}, clip() {}, fill() {}, fillRect() {},
    arc: (x: number, y: number, r: number) => dots.push({ x, y, r }),
    fillText: (text: string, x: number, y: number) => texts.push({ text, x, y }),
    measureText: (t: string) => ({ width: 5.5 * t.length }),
  } as unknown as CanvasRenderingContext2D;
  return { ctx, dots, texts };
}

const cell = { x: 100, y: 0, w: 120, h: 160 };
const draw = (size: NonNullable<Parameters<typeof drawMarginalKey>[2]["size"]>) => {
  const rec = record();
  drawMarginalKey(rec.ctx, cell, { size }, () => "#888", "#000", "#666");
  return rec;
};

describe("the categorical size key", () => {
  const size = { label: "grp", lo: 0, hi: 2, marks: [[0, 3], [1, 8.5], [2, 14]] as [number, number][], labels: ["low", "mid", "high"] };

  it("keeps every dot clear of its own label, and inside the cell", () => {
    const { dots, texts } = draw(size);
    const rows = texts.filter((t) => size.labels.includes(t.text));
    expect(rows.map((t) => t.text)).toEqual(["low", "mid", "high"]);
    rows.forEach((t, i) => {
      const dot = dots[i];
      expect(dot.y).toBe(t.y); // one row each
      expect(dot.x + dot.r + 2).toBeLessThanOrEqual(t.x); // the largest, 14 px, ends a gap before "high" starts
      expect(dot.x - dot.r).toBeGreaterThanOrEqual(cell.x);
    });
  });

  it("spaces the rows so neighbouring dots do not touch", () => {
    const { dots } = draw(size);
    for (let i = 1; i < dots.length; i++) expect(dots[i].y - dots[i - 1].y).toBeGreaterThanOrEqual(dots[i].r + dots[i - 1].r);
  });

  it("puts the '+ n more' row clear of the dots too", () => {
    const { dots, texts } = draw({ ...size, more: 3 });
    const more = texts.find((t) => t.text === "+ 3 more")!;
    expect(more.x).toBeGreaterThanOrEqual(Math.max(...dots.map((d) => d.x + d.r)));
    expect(more.y).toBeGreaterThan(dots[dots.length - 1].y);
  });
});

describe("the magnitude size key", () => {
  it("starts each label after its own dot", () => {
    const { dots, texts } = draw({ label: "v", lo: 1, hi: 9, marks: [[1, 3], [5, 8.5], [9, 14]] });
    ["1", "5", "9"].forEach((v, i) => expect(texts.find((t) => t.text === v)!.x).toBeGreaterThanOrEqual(dots[i].x + dots[i].r));
  });
});
