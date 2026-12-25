// The note under an Origin page's empty statistics panel: only a plot whose values all lie outside the layer's saved axis range.
import { describe, expect, it } from "vitest";

import { emptyPanelNote } from "./statPanelEmpty";
import type { StatDrawData } from "./statRender";

const box = (label: string, lo: number, hi: number) => ({ label, q1: lo + 1, median: lo + 2, q3: hi - 1, iqr: hi - lo - 2, whislo: lo, whishi: hi, mean: lo + 2, n: 9, fliers: [] });
const draw = (lo: number, hi: number, view?: { y: [number, number] }): StatDrawData =>
  ({ mode: "box", boxes: [box("a", lo, hi)], valueLabel: "v", groupLabel: "g", ...(view ? { view } : {}) }) as StatDrawData;

describe("empty statistics panel", () => {
  it("says why when every value lies above the saved axis range", () => {
    expect(emptyPanelNote(draw(0.3, 1, { y: [-0.05, 0.2] }))).toMatch(/^Nothing is drawn here: this graph's values \(0\.\d+ to 1\.\d+\) lie outside the axis range the page saved for this layer \(-0\.05 to 0\.2\)\.$/);
  });
  it("says why when every value lies below it", () => expect(emptyPanelNote(draw(0, 0.1, { y: [0.2, 1.1] }))).toMatch(/outside the axis range/));
  it("says nothing when any value is inside the range", () => expect(emptyPanelNote(draw(0.1, 1, { y: [-0.05, 0.2] }))).toBeNull());
  it("says nothing without a saved range, or for a graph that is not a box or violin", () => {
    expect(emptyPanelNote(draw(5, 9))).toBeNull();
    expect(emptyPanelNote(null)).toBeNull();
  });
});
