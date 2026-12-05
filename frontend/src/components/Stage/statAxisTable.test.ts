import { describe, expect, it } from "vitest";

import { axisTable } from "../../lib/axisTable";
import type { BoxStat } from "../../lib/statstage";
import { categoryAxisLayout, drawCategoryAxis, labelWidth } from "./statRenderAxes";

const stat = (n: number, mean: number): BoxStat => ({ label: "g", q1: 0, median: mean, q3: 0, iqr: 0, whislo: 0, whishi: 0, mean, sd: 1.234, sem: 0.4, n, fliers: [] });
const names = (n: number) => Array.from({ length: n }, (_, i) => `Lot ${String(i + 1).padStart(2, "0")}`);
const tableFor = (n: number) => axisTable(["n", "mean", "sd"], Array.from({ length: n }, (_, i) => stat(10 + i, 4.5 + i / 7)))!;

/** Every drawn text, with its x, y and alignment: a recording canvas whose text width is the app's own measure. */
function paint(labels: string[], width: number, withTable: boolean) {
  const texts: { s: string; x: number; y: number; align: string }[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (t, k: string) => (k in t ? t[k] : k === "measureText" ? (s: string) => ({ width: labelWidth(s) }) : k === "fillText" ? (s: string, x: number, y: number) => void texts.push({ s, x, y, align: String(t.textAlign) }) : () => {}),
    set: (t, k: string, v) => { t[k] = v; return true; },
  }) as unknown as CanvasRenderingContext2D;
  const rect = { x: 70, y: 10, w: width, h: 200 };
  const slots = labels.map((_, i) => ({ cx: (i + 0.5) / labels.length }));
  drawCategoryAxis(ctx, rect, slots, labels, "group", "#fff", "#888", { fit: "auto", ...(withTable ? { table: tableFor(labels.length) } : {}) });
  const layout = categoryAxisLayout(labels, { fit: "auto", ...(withTable ? { table: tableFor(labels.length) } : {}) }, undefined, width / labels.length);
  return { texts, rect, layout };
}

describe("the group table on the canvas", () => {
  it("reserves its rows under the labels and moves the title below them", () => {
    const plain = paint(names(3), 600, false).layout;
    const withT = paint(names(3), 600, true).layout;
    expect(withT.captionY - plain.captionY).toBe(3 * 11 + 4);
    expect(withT.bottom).toBeGreaterThan(plain.bottom);
  });
  it("an untouched axis is as before: no table, same layout", () => {
    const a = categoryAxisLayout(names(3), {}, undefined, 200);
    expect(a.table).toBeNull();
    expect(a.tableStep).toBe(1);
  });
  it.each([[3, 600], [12, 600], [12, 300]])("no two texts touch: %i groups at %i px", (n, width) => {
    const { texts, rect } = paint(names(n), width, true);
    const box = (t: { s: string; x: number; y: number; align: string }) => {
      const w = labelWidth(t.s);
      const x0 = t.align === "center" ? t.x - w / 2 : t.align === "right" ? t.x - w : t.x;
      return { x0, x1: x0 + w, y0: t.y, y1: t.y + 11 };
    };
    const boxes = texts.map(box);
    boxes.forEach((a, i) => {
      expect(a.x0).toBeGreaterThanOrEqual(0); // never cut at the canvas' left edge
      for (let j = i + 1; j < boxes.length; j++) {
        const b = boxes[j];
        const overlap = a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
        expect(overlap, `${texts[i].s} / ${texts[j].s}`).toBe(false);
      }
    });
    texts.forEach((t, i) => {
      if (t.align !== "right") return;
      const row = texts.filter((c, k) => k !== i && c.y === t.y && /^[\d<-]/.test(c.s)).map((c) => box(c).x0);
      if (row.length) expect(Math.min(...row) - boxes[i].x1, `${t.s} keeps air to its row`).toBeGreaterThanOrEqual(3); // the name never touches the first cell
    });
    const cells = texts.filter((t) => /^\d/.test(t.s));
    expect(cells.length).toBeGreaterThan(0);
    for (const t of texts) if (/^(n|mean|SD)$/.test(t.s)) expect(t.x).toBeLessThan(rect.x); // names in the left margin
  });
  it("thins its columns by the shared rule and says so in the title", () => {
    const { layout, texts } = paint(names(12), 300, true);
    expect(layout.tableStep).toBeGreaterThan(1);
    expect(texts.some((t) => /table: 1 in \d+ groups/.test(t.s))).toBe(true);
  });
});
