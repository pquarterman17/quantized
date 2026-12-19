import { describe, expect, it } from "vitest";

import { emptySlots, filledCount, slotLabels, type PageSlot } from "./figurepageActions";
import { resizeGrid } from "./figurepageReflow";

const src = (id: string) => ({ kind: "window" as const, id, name: id });
function page(rows: number, cols: number, ids: string[], extra: Record<number, Partial<PageSlot>> = {}): PageSlot[] {
  const s = emptySlots(rows, cols);
  ids.forEach((id, i) => { s[i] = { ...s[i]!, source: src(id), ...extra[i] }; });
  return s;
}
const idsOf = (s: PageSlot[]): (string | null)[] => s.map((x) => x.source?.id ?? null);

describe("resizeGrid", () => {
  it("2x3 with four panels, columns to 2: panel c is not lost (reflowed into 2x2)", () => {
    const r = resizeGrid(page(2, 3, ["a", "b", "c", "d"]), 3, 2, 2, "rows");
    expect(idsOf(r.slots)).toEqual(["a", "b", "c", "d"]);
    expect([r.rows, r.cols]).toEqual([2, 2]);
    expect(r.note).toMatch(/reflowed/);
    expect(slotLabels(r.slots, "(a)")).toEqual(["(a)", "(b)", "(c)", "(d)"]);
  });

  it("a resize that loses nothing keeps positions and says nothing", () => {
    const s = page(2, 3, ["a", "b"]);
    const r = resizeGrid(s, 3, 3, 3, "cols");
    expect(r.note).toBeNull();
    expect(idsOf(r.slots).slice(0, 2)).toEqual(["a", "b"]);
    expect(r.slots).toHaveLength(9);
  });

  it("an empty slot beyond the new grid is simply dropped (nothing filled is lost)", () => {
    const r = resizeGrid(page(2, 3, ["a", "b"]), 3, 2, 2, "rows");
    expect(r.note).toBeNull();
    expect(idsOf(r.slots)).toEqual(["a", "b", null, null]);
  });

  it("grows the untouched dimension when the grid has fewer cells than panels", () => {
    const r = resizeGrid(page(2, 3, ["a", "b", "c", "d", "e"]), 3, 2, 2, "rows");
    expect([r.rows, r.cols]).toEqual([3, 2]);
    expect(filledCount(r.slots)).toBe(5);
    expect(r.note).toMatch(/grew/);
  });

  it("refuses, changing nothing, when even the maximum grid cannot hold them", () => {
    const many = Array.from({ length: 17 }, (_, i) => `p${i}`);
    const r = resizeGrid(page(4, 5, many), 5, 1, 1, "rows");
    expect(r.refused).toMatch(/cannot hold the 17 panels/);
  });

  it("keeps label, title, link group, pinned frame and a span that still fits", () => {
    const rect: [number, number, number, number] = [0.1, 0.1, 0.3, 0.3];
    const s = page(2, 3, [], {});
    s[0] = { source: src("a"), label: "(A)", title: null, span: { rows: 1, cols: 2 } }; // covers slot 1
    s[2] = { source: src("c"), label: "(z)", title: "T", linkX: "g", pinned: true, rect };
    s[3] = { source: src("b"), label: null, title: null };
    const r = resizeGrid(s, 3, 2, 2, "rows");
    expect(idsOf(r.slots).filter(Boolean)).toEqual(["a", "c", "b"]);
    const a = r.slots.find((x) => x.source?.id === "a")!;
    expect(a.span).toEqual({ rows: 1, cols: 2 });
    expect(a.label).toBe("(A)");
    const c = r.slots.find((x) => x.source?.id === "c")!;
    expect(c).toMatchObject({ label: "(z)", title: "T", linkX: "g", pinned: true, rect });
  });

  it("drops a span that no longer fits and says so, still keeping the panel", () => {
    const r = resizeGrid(page(2, 3, ["a", "b", "c", "d"], { 0: { span: { rows: 1, cols: 3 } } }), 3, 2, 2, "rows");
    expect(filledCount(r.slots)).toBe(4);
    expect(r.slots.every((x) => !x.span)).toBe(true);
    expect(r.note).toMatch(/span/);
  });
});
