// The star layout rule, pinned by `tests/fixtures/wire/star_layout.json` (which `tests/test_star_layout.py` reads too).
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { layoutStars, starWidth, type LayoutStar, type StarRect } from "./statStarLayout";

const FIX = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../../tests/fixtures/wire/star_layout.json"), "utf-8")) as {
  cases: { name: string; stars: LayoutStar[]; obstacles: StarRect[]; frame: StarRect; gap: number; pad: number; expect: ({ cx: number; anchor: string; y: number } | null)[] }[];
};

describe("page star layout", () => {
  it.each(FIX.cases)("$name", (c) => {
    const got = layoutStars(c.stars, c.obstacles, c.frame, c.gap, c.pad);
    expect(got.length).toBe(c.expect.length);
    got.forEach((g, k) => {
      const e = c.expect[k];
      if (!e) return expect(g).toBeNull();
      expect(g?.anchor).toBe(e.anchor);
      expect(g?.cx).toBeCloseTo(e.cx, 9);
      expect(g?.y).toBeCloseTo(e.y, 9);
    });
  });
  it("an asterisk is narrower than a letter", () => expect(starWidth("***", 10)).toBeLessThan(starWidth("ns", 10) * 3));
});
