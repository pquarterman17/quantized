// The export reads the same cases: `tests/test_figure_refline_labels.py`.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { refLabelRows } from "./refLabelRows";

interface Case { name: string; lines: [number, number][]; out: [number, number][] }
const FIX = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../tests/fixtures/wire/refline_label_rows.json"), "utf8")) as { frame: [number, number]; gap: number; cases: Case[] };

describe("labels of reference lines without a place (shared fixture)", () => {
  it.each(FIX.cases)("$name", (c) => {
    const got = refLabelRows(c.lines.map(([x, width]) => ({ x, width })), FIX.frame, FIX.gap);
    expect(got.map((p) => [p.left, p.row])).toEqual(c.out);
  });
});
