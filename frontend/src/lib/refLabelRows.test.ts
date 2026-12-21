// The export reads the same cases: `tests/test_figure_refline_labels.py`.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { refLabelRows } from "./refLabelRows";

interface Case { name: string; lines: [number, number][]; blocked?: [number, number, number][]; out: [number, number][] }
const FIX = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../tests/fixtures/wire/refline_label_rows.json"), "utf8")) as { frame: [number, number]; gap: number; cases: Case[] };

describe("labels of reference lines without a place (shared fixture)", () => {
  it.each(FIX.cases)("$name", (c) => {
    const hits = c.blocked ? (i: number, left: number, row: number) => c.blocked!.some(([x0, x1, r]) => r === row && left < x1 && x0 < left + c.lines[i][1]) : undefined;
    const got = refLabelRows(c.lines.map(([x, width]) => ({ x, width })), FIX.frame, FIX.gap, hits);
    expect(got.map((p) => [p.left, p.row])).toEqual(c.out);
  });
});
