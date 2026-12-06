// The least room between an axis' tick numbers and its title: one rule for the canvas and the export (`tests/test_export_title_gap.py`
// reads the same fixture).
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { scaledAxis, titleClear } from "./panelBandScale";

const WIRE = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../tests/fixtures/wire/title_gap.json"), "utf8")) as {
  min_px: number;
  em: number;
  cases: { title_px: number; gap_px: number }[];
};

describe("the room between tick numbers and title", () => {
  it("follows the fixture's floor and share of the title", () => {
    for (const c of WIRE.cases) expect(titleClear(c.title_px), `${c.title_px}px`).toBeCloseTo(c.gap_px, 6);
    expect(titleClear(1)).toBe(WIRE.min_px);
  });

  it("keeps a small panel's bottom band as high as its numbers and the gap need", () => {
    const axis = { size: 20, labelSize: 20, gap: 5, font: "12px sans-serif", labelFont: "24px sans-serif", ticks: { size: 10 } };
    const out = scaledAxis(axis, 0.3, 0, null, undefined, true);
    expect(out.size as number).toBeGreaterThanOrEqual(Math.ceil(out.ticks!.size! + (out.gap ?? 0) + 6 + titleClear(7.2)));
  });
});
