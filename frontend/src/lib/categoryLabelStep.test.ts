// The category-label thinning rule, against the wire fixture the export twin (`tests/test_label_step.py`) also reads.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { categoryLabelPlan, categoryLabelStep, showsLabel, withLabelHint } from "./categoryLabelStep";

const here = dirname(fileURLToPath(import.meta.url));
const FIX = JSON.parse(readFileSync(join(here, "../../../tests/fixtures/wire/stat_label_step.json"), "utf-8")) as {
  line_h: number;
  steps: { rotation: 0 | 45 | 90; widest: number; pitch: number; step: number }[];
  plans: { widest: number; pitch: number; rotation: number; step: number }[];
  hints: { caption: string; step: number; text: string }[];
  shown: { count: number; step: number; indices: number[] }[];
};

describe("categoryLabelStep (wire fixture stat_label_step.json)", () => {
  it.each(FIX.steps)("step for $rotation at pitch $pitch is $step", (c) => {
    expect(categoryLabelStep(c.rotation, c.widest, c.pitch, FIX.line_h)).toBe(c.step);
  });
  it.each(FIX.plans)("plan for widest $widest at pitch $pitch", (c) => {
    expect(categoryLabelPlan(c.widest, c.pitch, FIX.line_h)).toEqual({ rotation: c.rotation, step: c.step });
  });
  it.each(FIX.hints)("caption $caption at step $step reads $text", (c) => {
    expect(withLabelHint(c.caption, c.step)).toBe(c.text);
  });
  it.each(FIX.shown)("$count labels at step $step show $indices", (c) => {
    expect(Array.from({ length: c.count }, (_, i) => i).filter((i) => showsLabel(i, c.step))).toEqual(c.indices);
  });
});
