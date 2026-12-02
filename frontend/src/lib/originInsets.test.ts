// F-265..F-267: the INSET containment rule, pinned to `tests/fixtures/wire/inset_containment.json` (its Python half:
// tests/test_io_origin_frame_insets.py), and what `computePanelLayout` does with it.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import type { FrameQuad } from "./frameGeometry";
import { insetParents } from "./originInsets";
import { computePanelLayout } from "./originPanels";

const here = dirname(fileURLToPath(import.meta.url));
const fx = JSON.parse(readFileSync(join(here, "../../../tests/fixtures/wire/inset_containment.json"), "utf-8")) as {
  frames: { name: string; frames: (FrameQuad | null)[]; parents: (number | null)[] | null }[];
};

describe.each(fx.frames)("the rule: $name", (c) => {
  it("matches the shared fixture", () => {
    const all = c.frames.every((f) => f !== null);
    expect(all ? insetParents(c.frames as FrameQuad[]) : null).toEqual(c.parents);
  });

  it("is what the layout does: an inset leaves the grid, a refusal is the ordinal fallback", () => {
    const layout = computePanelLayout(c.frames);
    if (c.parents === null) {
      expect(layout.spatial).toBe(false);
      expect(layout.placements.every((p) => p.rect === undefined && p.inset === undefined)).toBe(true);
      return;
    }
    expect(layout.spatial).toBe(true);
    expect(layout.placements.map((p) => p.inset?.parent ?? null)).toEqual(c.parents);
  });
});

describe("an inset in the layout", () => {
  const parent: FrameQuad = { left: 0, top: 0, right: 1000, bottom: 800 };
  const strip: FrameQuad = { left: 0, top: 900, right: 1000, bottom: 1100 };
  const inset: FrameQuad = { left: 600, top: 400, right: 900, bottom: 700 };

  it("shares its parent's cell, is left out of the grid and the bounding box, and keeps its own rect", () => {
    const layout = computePanelLayout([parent, strip, inset]);
    expect(layout.rows).toBe(2);
    expect(layout.cols).toBe(1);
    expect(layout.placements.map((p) => [p.row, p.col])).toEqual([[0, 0], [1, 0], [0, 0]]);
    expect(layout.aspectRatio).toBeCloseTo(1000 / 1100, 12);
    expect(layout.placements[2].rect).toEqual({ left: 0.6, top: 400 / 1100, width: 0.3, height: 300 / 1100 });
  });

  it("an inset alone beside its parent adds no row or column", () => {
    const layout = computePanelLayout([parent, inset]);
    expect([layout.rows, layout.cols]).toEqual([1, 1]);
  });

  it("NEG: a partial overlap, a nested inset and an inset with no frame still stack as before", () => {
    const partial = computePanelLayout([parent, { left: 800, top: 400, right: 1100, bottom: 700 }]);
    expect(partial).toMatchObject({ spatial: false, rows: 2, cols: 1 });
    const nested = computePanelLayout([parent, { left: 100, top: 100, right: 700, bottom: 600 }, { left: 200, top: 200, right: 400, bottom: 400 }]);
    expect(nested.spatial).toBe(false);
    expect(computePanelLayout([parent, null]).spatial).toBe(false);
  });
});
