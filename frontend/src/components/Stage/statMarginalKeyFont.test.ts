// The marginal corner key's colour bar and size marks under a legend font (#1310 leftovers). The cases are the wire
// fixture `tests/fixtures/wire/stat_marginal_key_font.json` (Python half: `tests/test_stat_marginal_key_font.py`):
// the export draws the colour bar's tick labels and title at the font's size, the canvas draws them at the same size, and the
// key's fixed pixel offsets grow with the rows so a very large font does not run the bar into its labels.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { drawMarginalKey } from "./statRenderMarginalKey";
import { keyCtxFont, paintWithLegendFont } from "./statLegendFont";
import { FIGURE_FAMILY } from "../../lib/figureFont";

const here = dirname(fileURLToPath(import.meta.url));
const CASES = (JSON.parse(readFileSync(join(here, "../../../../tests/fixtures/wire/stat_marginal_key_font.json"), "utf-8")) as {
  cases: { name: string; legend: { size: number; bold?: boolean; italic?: boolean }; colorbar_text_px: number; bold: boolean; italic: boolean; row: number; offset_scale: number }[];
}).cases;

interface Text { text: string; font: string; y: number }
function record() {
  const texts: Text[] = [];
  const bars: number[] = [];
  let font = "";
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (t, k: string) =>
      k in t ? t[k]
      : k === "measureText" ? () => ({ width: 5 })
      : k === "fillText" ? (text: string, _x: number, y: number) => texts.push({ text, font, y })
      : k === "fillRect" ? (_x: number, _y: number, _w: number, h: number) => bars.push(h)
      : () => undefined,
    set: (t, k: string, v) => { t[k] = v; if (k === "font") font = String(v); return true; },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, texts, bars };
}
const cell = { x: 0, y: 0, w: 120, h: 400 };
const KEY = { color: { lo: 1, hi: 9, label: "temp" }, size: { label: "mass", lo: 1, hi: 9, marks: [[1, 3], [9, 14]] as [number, number][] } };
const draw = (legend?: { size: number; bold?: boolean; italic?: boolean }) => {
  const r = record();
  const paint = () => drawMarginalKey(r.ctx, cell, KEY, () => "#888", "#000", "#666");
  if (legend) paintWithLegendFont(legend, paint);
  else paint();
  return r;
};

describe.each(CASES)("the key under the legend font: $name", (c) => {
  it("reads the fixture's row pitch and offset scale", () => {
    const got = paintWithLegendFont(c.legend, () => keyCtxFont());
    expect(got.row).toBe(c.row);
    expect(got.scale).toBeCloseTo(c.offset_scale, 12);
  });

  it("draws the colour bar's tick labels and title at the fixture's size, weight and style", () => {
    const { texts } = draw(c.legend);
    for (const t of ["1", "9", "temp"]) {
      const at = texts.find((x) => x.text === t)!;
      expect(at.font).toBe(`${c.italic ? "italic " : ""}${c.bold ? "bold " : ""}${c.colorbar_text_px}px ${FIGURE_FAMILY}`);
    }
  });

  it("scales the fixed offsets with the rows: the bar's height, the label gaps and the size marks' baseline", () => {
    const { texts, bars } = draw(c.legend);
    const k = c.offset_scale;
    const y0 = cell.h * 0.3;
    expect(bars[0]).toBeCloseTo(7 * k, 9);
    expect(texts.find((x) => x.text === "1")!.y).toBeCloseTo(y0 + 7 * k + 6 * k, 9); // the tick labels sit a scaled gap below the bar
    expect(texts.find((x) => x.text === "temp")!.y).toBeCloseTo(y0 - 5 * k, 9); // the title a scaled gap above it
    expect(texts.find((x) => x.text === "mass")!.y).toBeCloseTo(cell.h - 9 * k - 14 * k, 9); // the size key's title over its marks
    // The labels are clear of the bar: the tick row never reaches into it, whatever the size.
    expect(texts.find((x) => x.text === "1")!.y - bars[0]! - y0).toBeGreaterThan(0);
  });
});

describe("with no legend font the key is exactly as it was", () => {
  it("keeps the fixed offsets (7 px bar, 13 px tick baseline, 5 px title gap, 9 and 14 px at the foot)", () => {
    const { texts, bars } = draw();
    const y0 = cell.h * 0.3;
    expect(bars[0]).toBe(7);
    expect(texts.find((x) => x.text === "1")!.y).toBe(y0 + 13);
    expect(texts.find((x) => x.text === "temp")!.y).toBe(y0 - 5);
    expect(texts.find((x) => x.text === "mass")!.y).toBe(cell.h - 9 - 14);
  });
});
