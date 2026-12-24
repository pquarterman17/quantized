// Page labels clear every panel's tick numbers: the wire cases the export asserts too (tests/fixtures/wire/page_labels.json,
// tests/test_figure_page_labels.py), and the measured property: after the rule no label box overlaps a number box or a title box.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { numberBoxesOf } from "./pageLabelNumbers";
import { clearOfNumbers } from "./pageLabelNumbersEdit";
import { clearLabelOfNumbers, numberBoxes } from "./pageLabelNumbersEdit";
import type { FrameRect } from "./panelLayout";

const F = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "tests", "fixtures", "wire", "page_labels.json"), "utf8"),
) as {
  numbers: { w: number; h: number; gap: number; cases: { name: string; x: number; y: number; numbers: number[][]; avoid?: number[][]; to_x: number; to_y: number }[] };
};
const rect = ([left, top, width, height]: number[]): FrameRect => ({ left, top, width, height });
const touch = (a: FrameRect, b: FrameRect) => a.left < b.left + b.width && b.left < a.left + a.width && a.top < b.top + b.height && b.top < a.top + a.height;

describe("clearOfNumbers: the export's wire cases", () => {
  it.each(F.numbers.cases)("$name", (c) => {
    const { w, h, gap } = F.numbers;
    const got = clearOfNumbers({ x: c.x, y: c.y }, { w, h }, gap, c.numbers.map(rect), (c.avoid ?? []).map(rect));
    expect(got).toEqual({ x: c.to_x, y: c.to_y });
  });
  it.each(F.numbers.cases)("$name: the label box overlaps no number and no title afterwards", (c) => {
    const { w, h, gap } = F.numbers;
    const got = clearOfNumbers({ x: c.x, y: c.y }, { w, h }, gap, c.numbers.map(rect), (c.avoid ?? []).map(rect));
    const box = { left: got.x, top: got.y, width: w, height: h };
    expect([...c.numbers, ...(c.avoid ?? [])].map(rect).filter((n) => touch(box, n))).toEqual([]);
  });
});

describe("clearLabelOfNumbers: a label over a neighbouring panel's numbers, measured", () => {
  // a column of right-axis numbers 16 px apart, each 14 px tall and 20 px wide, at x 200
  const column = [0, 1, 2, 3, 4].map((i) => rect([200, 40 + i * 16, 20, 14]));
  it.each([45, 60, 75, 95])("a 16 px label with its corner at y = %d is clear of every number", (y) => {
    const em = 16;
    const text = "(b)";
    const at = { x: 195, y };
    const w = text.length * em * 0.6;
    const h = em * 1.3;
    expect(column.some((n) => touch({ left: at.x, top: at.y, width: w, height: h }, n))).toBe(true); // on a number to begin with
    const got = clearLabelOfNumbers(at, text, em, column);
    expect(column.filter((n) => touch({ left: got.x, top: got.y, width: w, height: h }, n))).toEqual([]);
  });
  it("leaves a label that touches no number where it is", () => {
    expect(clearLabelOfNumbers({ x: 20, y: 20 }, "(a)", 16, column)).toEqual({ x: 20, y: 20 });
  });
});

describe("numberBoxesOf: the numbers uPlot drew, as boxes", () => {
  it("boxes the numbers off the left and bottom axes, in the canvas's CSS px, and the page layer reads them back", () => {
    const ctx = { font: "", measureText: (t: string) => ({ width: t.length * 7 }), canvas: document.createElement("canvas") };
    const u = {
      ctx, bbox: { left: 60, top: 10, width: 300, height: 200 },
      valToPos: (v: number, key: string) => (key === "x" ? v * 100 : 200 - v * 50),
      axes: [
        { side: 2, scale: "x", font: ["12px sans-serif", 1], ticks: { size: 6 }, gap: 4, _splits: [1, 2], _values: ["1", "2"] },
        { side: 3, scale: "y", font: ["12px sans-serif", 1], ticks: { size: 6 }, gap: 4, _splits: [2], _values: ["2.0"] },
      ],
    };
    const boxes = numberBoxesOf(u as never);
    expect(boxes).toHaveLength(3);
    const yBox = boxes[2];
    expect(yBox.left + yBox.width).toBeCloseTo(60 - 10, 5); // its right edge is ticks + gap off the plot
    expect(boxes[0].top).toBeCloseTo(10 + 200 + 10, 5); // an X number starts ticks + gap under the plot
    expect(numberBoxes(document.createElement("div"), { left: 0, top: 0 })).toEqual([]);
  });
});
