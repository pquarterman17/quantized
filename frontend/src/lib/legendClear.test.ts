// The arithmetic that keeps a legend after the first off the legends before it: boxes in, offsets out, from the table the export's twin reads
// too (`tests/test_figure_legend_clear.py`).
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { clearOffsets, type ClearBox } from "./legendClear";

const TABLE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "tests", "fixtures", "wire", "legend_clear.json");
const CASES = JSON.parse(readFileSync(TABLE, "utf8")).cases as { name: string; frame: number[]; gap: number; boxes: number[][]; expect: number[][] }[];
const box = ([x, y, w, h]: number[]): ClearBox => ({ x: x!, y: y!, w: w!, h: h! });

describe("clearOffsets", () => {
  it.each(CASES)("$name", (c) => {
    expect(clearOffsets(c.boxes.map(box), box(c.frame), c.gap)).toEqual(c.expect);
  });
});
