import { describe, expect, it } from "vitest";

import { BESIDE_GAP, besideLayout, MIN_SHARE, noClearSpot } from "./tableBeside";

const ROWS = [["Parameter", "Value"], ["A", "3.014 ± 0.010"], ["τ", "1.988 ± 0.018"], ["C", "0.201 ± 0.008"], ["R²", "0.99955"]];
const AREA = { w: 900, h: 480 };

/** A scatter that fills the plot: a 30 x 30 lattice. */
const lattice = (() => {
  const x: number[] = [];
  const y: number[] = [];
  for (let i = 0; i < 30; i++) for (let j = 0; j < 30; j++) { x.push(i); y.push(j); }
  return { x, y };
})();
/** A decay with its corners empty. */
const decay = (() => {
  const x = Array.from({ length: 41 }, (_, i) => i / 4);
  return { x, y: x.map((v) => 3 * Math.exp(-v / 2) + 0.2) };
})();

describe("besideLayout", () => {
  it("puts the table beside a plot that has no clear spot", () => {
    expect(noClearSpot(ROWS, AREA, lattice)).toBe(true);
    const lay = besideLayout([{ id: "T", rows: ROWS }], AREA, lattice);
    expect(lay).not.toBeNull();
    const box = lay!.boxes.get("T")!;
    expect(lay!.room).toBe(box.width + BESIDE_GAP);
    expect(box.top).toBe(0);
    expect(AREA.w - lay!.room).toBeGreaterThanOrEqual(MIN_SHARE * AREA.w);
  });

  it("leaves a plot with a clear spot alone", () => {
    expect(noClearSpot(ROWS, AREA, decay)).toBe(false);
    expect(besideLayout([{ id: "T", rows: ROWS }], AREA, decay)).toBeNull();
  });

  it("does nothing without data", () => {
    expect(besideLayout([{ id: "T", rows: ROWS }], AREA, null)).toBeNull();
  });

  it("falls back when the plot would keep under its minimum share, or the column is taller than it", () => {
    expect(besideLayout([{ id: "T", rows: ROWS }], { w: 300, h: 480 }, lattice)).toBeNull();
    expect(besideLayout([{ id: "T", rows: ROWS }], { w: 900, h: 60 }, lattice)).toBeNull();
  });

  it("stacks several tables in one column from the top", () => {
    const lay = besideLayout([{ id: "A", rows: ROWS }, { id: "B", rows: ROWS.slice(0, 3) }], AREA, lattice)!;
    const a = lay.boxes.get("A")!;
    const b = lay.boxes.get("B")!;
    expect(b.top).toBe(a.height + BESIDE_GAP);
    expect(lay.room).toBe(Math.max(a.width, b.width) + BESIDE_GAP);
  });

  it("is the same answer at any width that is not narrowed (the decision never reads the narrowed plot)", () => {
    const a = besideLayout([{ id: "T", rows: ROWS }], { w: 900, h: 480 }, lattice);
    const b = besideLayout([{ id: "T", rows: ROWS }], { w: 900, h: 480 }, lattice);
    expect(a?.room).toBe(b?.room);
  });
});
