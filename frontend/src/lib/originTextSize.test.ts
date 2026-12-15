// The fixed size of an imported Origin text (F-1210); tests/fixtures/wire/origin_text_size.json is read by calc/figure_origin_text.py's test too.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { noteRatio, pageTitleRatio, RATIO_MAX, RATIO_MIN, ratioOf, tickOf } from "./originTextSize";

const FX = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../tests/fixtures/wire/origin_text_size.json"), "utf-8")) as {
  clamp: number[];
  ratios: { name: string; pt: number | null; tick: number | null; ratio: number }[];
  ticks: { name: string; text: Record<string, number>; tick: number | null }[];
};

describe("originTextSize", () => {
  it("clamps like the export", () => expect([RATIO_MIN, RATIO_MAX]).toEqual(FX.clamp));
  it.each(FX.ratios)("ratio: $name", (c) => expect(ratioOf(c.pt ?? undefined, c.tick ?? undefined)).toBeCloseTo(c.ratio, 9));
  it.each(FX.ticks)("tick: $name", (c) => (c.tick === null ? expect(tickOf(c.text)).toBeNaN() : expect(tickOf(c.text)).toBeCloseTo(c.tick, 9)));

  it("sizes a note from its look: tk, else tp times 0.9, else the tick size itself; not a note that is not Origin's", () => {
    expect(noteRatio({ pt: 30, fw: 617, tk: 32 })).toBeCloseTo(0.9375, 9);
    expect(noteRatio({ pt: 18, fw: 600, tp: 20 })).toBeCloseTo(1, 9); // 18 over 20 x 0.9
    expect(noteRatio({ pt: 18, fw: 600 })).toBe(1);
    expect(noteRatio({ pt: 18 })).toBeUndefined(); // a note of the popup: no frame, no page text
    expect(noteRatio(undefined)).toBeUndefined();
    expect(noteRatio({ pt: Number.NaN, fw: 600 })).toBeUndefined();
  });

  it("reads the axis title's ratio from the first series style that kept its page", () => {
    const styles = [undefined, { originPt: { page: { text: { x_title: 50, tick: 32 } } } }];
    expect(pageTitleRatio(styles)).toBeCloseTo(50 / 32, 9);
    expect(pageTitleRatio([{ originPt: { page: {} } }, undefined])).toBeUndefined();
    expect(pageTitleRatio(undefined)).toBeUndefined();
    expect(pageTitleRatio([{ originPt: { page: { text: { tick: 20 } } } }])).toBeUndefined(); // no title decoded: the app's own
  });
});
