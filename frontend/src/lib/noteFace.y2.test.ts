// The canvas half of a shared case: a label keeps off the curves of every Y axis. The export reads the same file:
// `tests/test_figure_refline_label_y2_curve.py`.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type uPlot from "uplot";
import { describe, expect, it } from "vitest";

import { noteCrossed } from "./noteFace";
import { refLabelRows } from "./refLabelRows";

const CASE = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../tests/fixtures/wire/refline_label_y2_curve.json"), "utf8")) as { x: number[]; left: number[]; right: number[]; line_x: number };

describe("a reference line's label and the right-axis curve (shared fixture)", () => {
  it("counts the right-axis curve as data, like the left's", () => {
    // A 300 x 200 px plot; x 0..10, y and y2 0..1.
    const u = {
      data: [CASE.x, CASE.left, CASE.right],
      series: [{}, { scale: "y", width: 1.5 }, { scale: "y2", width: 1.5 }],
      valToPos: (v: number, scale: string) => (scale === "x" ? v * 30 : (1 - v) * 200),
    } as unknown as uPlot;
    const row = (r: number) => ({ left: CASE.line_x * 30 + 4, top: 6 + r * 18, width: 36, height: 14 });
    expect(noteCrossed(u, row(0))).toBe(true);
    const [spot] = refLabelRows([{ x: CASE.line_x * 30, width: 36 }], [0, 300], 4, (_i, left, r) => noteCrossed(u, { ...row(r), left }));
    expect(noteCrossed(u, { ...row(spot.row), left: spot.left })).toBe(false);
    expect(spot.row).toBeGreaterThan(0);
  });
});
