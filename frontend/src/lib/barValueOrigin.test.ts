// The data labels of an imported Origin bar plot (F-1270): the text and offset rules from the fixture the export reads too
// (`tests/fixtures/wire/bar_value_origin.json`, Python half `tests/test_calc_figure_bar_value_origin.py`), what is read from a style, and the collision rule.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { cleanBarValue } from "./barValues";
import { kindsWire } from "./barKindsWire";
import { cleanOriginLook, keepLabel, originNumberText, originPercentText, originShift, textBox, type Box } from "./barValueOrigin";
import { originBarLabelFields } from "./originBarLabels";
import type { SeriesStyle } from "./seriesStyleTypes";

const FIX = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../tests/fixtures/wire/bar_value_origin.json"), "utf8")) as {
  number: { v: number; text: string }[];
  percent: { v: number; text: string }[];
  shift: { look: { dx: number; dy: number }; size: number; value: number; turned: boolean; expect: [number, number] | null }[];
};

describe("the shared numbers", () => {
  it("the general number text is Origin's", () => {
    for (const c of FIX.number) expect(originNumberText(c.v), String(c.v)).toBe(c.text);
  });
  it("the percent text is Origin's", () => {
    for (const c of FIX.percent) expect(originPercentText(c.v), String(c.v)).toBe(c.text);
  });
  it("an offset moves the label as measured, and a dy on a negative column leaves it out", () => {
    for (const c of FIX.shift) {
      const got = originShift({ position: "outside", ratio: 1, dx: c.look.dx, dy: c.look.dy, percent: false }, c.size, c.value, c.turned);
      if (c.expect === null) expect(got).toBeNull();
      else c.expect.forEach((e, i) => expect((got as number[])[i]).toBeCloseTo(e, 4));
    }
  });
});

describe("what is read from a style", () => {
  const origin = { position: "outside" as const, ratio: 1.2, dx: 5, dy: 0 };
  it("an Origin look is a label where the user has none, and a bad one is none", () => {
    expect(cleanBarValue({ bars: true, barValueOrigin: origin })?.origin?.ratio).toBe(1.2);
    expect(cleanBarValue({ bars: "horizontal", barValueOrigin: { ...origin, percent: true } })?.origin?.percent).toBe(true);
    expect(cleanBarValue({ bars: true, barValueOrigin: { ...origin, ratio: 0.1 } })).toBeNull();
    expect(cleanBarValue({ barValueOrigin: origin })).toBeNull(); // not a bar series
    expect(cleanOriginLook({ ...origin, position: "inside" })).toBeNull();
  });
  it("the user's own label wins and drops the Origin look", () => {
    const st: SeriesStyle = { bars: true, barValue: "centre", barValueOrigin: origin };
    expect(cleanBarValue(st)?.origin).toBeUndefined();
    expect(kindsWire(st).bar_value_origin).toBeUndefined();
  });
  it("the export wire carries the look and its colour", () => {
    expect(kindsWire({ bars: true, barValueOrigin: { ...origin, percent: true }, barValueColor: "#112233" })).toMatchObject({
      bar_value_origin: { position: "outside", ratio: 1.2, dx: 5, dy: 0, percent: true },
      bar_value_color: "#112233",
    });
  });
});

describe("the decoded labels of an Origin page", () => {
  const good = { what: "y" as const, position: "end" as const, size: 22, color: "#000000", format: "#%", offset: [32, 4] as [number, number] };
  it("size is a ratio to Origin's tick size, percent and offsets ride along", () => {
    const f = originBarLabelFields({ dataLabels: good }, { text_pt: { tick: 20 }, curves: [] });
    expect(f.barValueOrigin).toEqual({ position: "outside", ratio: 1.1, dx: 32, dy: 4, percent: true });
    expect(f.barValueColor).toBe("#000000");
  });
  it("the size is judged against the VALUE axis' tick size (tick_y), not the category axis'", () => {
    const f = originBarLabelFields({ dataLabels: { ...good, format: undefined, size: 20 } }, { text_pt: { tick: 24, tick_y: 18 }, curves: [] });
    expect(f.barValueOrigin?.ratio).toBeCloseTo(20 / 18, 6); // TEA Graph13: 1.1 of the numbers, not 0.83
  });
  it("one refused plot silences its whole page", () => {
    const page = { curves: [{ dataLabels: good }, { dataLabels: { refused: true as const } }] as never };
    expect(originBarLabelFields({ dataLabels: good }, page)).toEqual({});
    expect(originBarLabelFields({ dataLabels: { refused: true } })).toEqual({});
  });
  it("a stacked plot reads only its centred label; an outside one refuses the page", () => {
    expect(originBarLabelFields({ dataLabels: good, barStack: true })).toEqual({});
    expect(originBarLabelFields({ dataLabels: { ...good, position: "centre" }, barStack: true }).barValueOrigin?.position).toBe("centre");
    expect(originBarLabelFields({ dataLabels: { ...good, position: "centre" } }, { curves: [{ dataLabels: good, barStack: true }] as never })).toEqual({});
  });
  it("labels of other forms draw none", () => {
    expect(originBarLabelFields({ dataLabels: { ...good, what: undefined } })).toEqual({});
  });
});

describe("text never stands over text or the frame", () => {
  const area: Box = { x0: 0, y0: 0, x1: 100, y1: 100 };
  it("keeps the first of two labels that touch and drops a label at the frame", () => {
    const kept: Box[] = [];
    expect(keepLabel(textBox(50, 50, 20, 10, "center", "middle"), area, kept, 1)).toBe(true);
    expect(keepLabel(textBox(55, 52, 20, 10, "center", "middle"), area, kept, 1)).toBe(false);
    expect(keepLabel(textBox(80, 50, 20, 10, "left", "middle"), area, kept, 1)).toBe(false); // runs past the frame
    expect(keepLabel(textBox(10, 20, 20, 10, "left", "bottom"), area, kept, 1)).toBe(true);
    expect(kept).toHaveLength(2);
    expect(keepLabel(textBox(10, 38, 20, 5, "left", "bottom"), area, kept, 1, 0)).toBe(true); // 38 - 5 = 33 clears the label above (20..30) with no pad
    expect(keepLabel(textBox(10, 70, 20, 5, "left", "bottom"), area, [{ x0: 10, y0: 52, x1: 30, y1: 64 }], 1, 2)).toBe(false); // a gap of 1 is under the pad of 2
  });
  it("the pad keeps two labels apart", () => {
    const kept: Box[] = [{ x0: 0, y0: 40, x1: 20, y1: 50 }];
    expect(keepLabel({ x0: 21, y0: 40, x1: 40, y1: 50 }, area, kept, 1, 3)).toBe(false);
    expect(keepLabel({ x0: 24, y0: 40, x1: 40, y1: 50 }, area, kept, 1, 3)).toBe(true);
  });
});
