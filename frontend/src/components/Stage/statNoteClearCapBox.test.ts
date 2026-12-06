// A letter over a box clears the higher of its whisker end and its outliers, over a violin the top of its curve; a plot with no imported letter is untouched.
import { describe, expect, it } from "vitest";

import type { Annotation } from "../../lib/types";
import { barCaps, barOver } from "./statNoteClearCap";
import type { StatDrawData } from "./statRender";

const box = (label: string, whishi: number, fliers: number[] = []) => ({ label, q1: 1, median: 2, q3: 3, iqr: 2, whislo: 0, whishi, mean: 2, n: 5, fliers });
const BOX = { mode: "box", valueLabel: "v", groupLabel: "g", boxes: [box("A", 5), box("B", 6, [9, 7])] } as unknown as StatDrawData;
const VIOLIN = {
  mode: "violin", valueLabel: "v", groupLabel: "g",
  violins: [{ label: "A", n: 5, x: [0, 4, 8], density: [0, 1, 0], quartiles: [1, 2, 3] }, { label: "B", n: 5, x: [1, 5, 11], density: [0, 1, 0], quartiles: [1, 2, 3] }],
} as unknown as StatDrawData;
const letter = (x: number, y: number): Annotation => ({ id: "figann-x-0", x, y, text: "a", corner: true, anchor: "data" }) as Annotation;

describe("caps of a box and a violin", () => {
  it("a box's cap is its whisker end, or its highest outlier", () => {
    const caps = barCaps(BOX);
    expect(caps.map((c) => c.top)).toEqual([5, 9]);
    expect(caps[0]!.lo).toBeLessThan(1);
    expect(caps[0]!.hi).toBeGreaterThan(1);
  });
  it("a violin's cap is the top of its curve", () => expect(barCaps(VIOLIN).map((c) => c.top)).toEqual([8, 11]));
  it("a letter over a box stands over that box's cap, in its own slot", () => {
    const caps = barCaps(BOX);
    expect(barOver(letter(2, 9.5), caps)?.top).toBe(9);
    expect(barOver(letter(1, 5.5), caps)?.top).toBe(5);
  });
  it("a note that is not an imported letter has no cap to clear", () => {
    expect(barOver({ ...letter(2, 9.5), id: "n1" }, barCaps(BOX))).toBeNull();
  });
});
