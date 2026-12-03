// The screen's half of the page-edge cut (F-373), against the wire cases the export asserts too.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { pageCutPx, visiblePageRect } from "./originPanels";
import { pageValidRects } from "./panelLayout";

const F = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "tests", "fixtures", "wire", "page_cut.json"), "utf8"),
) as { cases: { name: string; rect: number[]; visible: number[] | null }[] };
const rect = ([left, top, width, height]: number[]) => ({ left, top, width, height });

describe("the one cut rule, against the export's wire case", () => {
  it.each(F.cases)("$name", (c) => {
    const got = visiblePageRect(rect(c.rect));
    if (c.visible === null) return expect(got).toBeNull();
    const want = rect(c.visible);
    expect(got).not.toBeNull();
    for (const k of ["left", "top", "width", "height"] as const) expect(got![k]).toBeCloseTo(want[k], 9);
  });

  it("pageValidRects, which every reader of the page layout shares, follows the same rule", () => {
    for (const c of F.cases) {
      const ok = pageValidRects([{ pageRect: rect(c.rect) }]) !== null;
      expect(ok, c.name).toBe(c.visible !== null);
    }
  });

  it("a non-finite rect is refused", () => {
    expect(visiblePageRect({ left: NaN, top: 0, width: 0.5, height: 0.5 })).toBeNull();
  });
});

describe("pageCutPx", () => {
  const page = { left: 10, top: 5, width: 400, height: 300 };
  it("is zero for a panel on the page", () => {
    expect(pageCutPx({ left: 50, top: 20, width: 200, height: 100 }, page)).toEqual({ r: 0, b: 0 });
  });
  it("is the reach past the right and bottom edges", () => {
    expect(pageCutPx({ left: 300, top: 250, width: 200, height: 100 }, page)).toEqual({ r: 90, b: 45 });
  });
});
