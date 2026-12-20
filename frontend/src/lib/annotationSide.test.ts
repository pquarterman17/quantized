// A label's side of its point: the cases the export reads too (`tests/fixtures/wire/annotation_side.json`,
// Python half `tests/test_figure_note_side.py`).
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { annotationLabelX, labelOver } from "./annotationSide";

interface Case { name: string; px: number; width: number; offset: number; page: number; frame: [number, number] | null; left: number; over: boolean }
const FIX = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../tests/fixtures/wire/annotation_side.json"), "utf8")) as { cases: Case[] };

describe("the side a label stands on (shared fixture)", () => {
  it.each(FIX.cases)("$name", (c) => {
    const { x, align } = annotationLabelX(c.px, c.width, c.offset, c.page, c.frame);
    expect(align === "left" ? x : x - c.width).toBe(c.left);
    expect(labelOver(c.px, { x, align }, c.width, c.offset)).toBe(c.over);
  });
});
