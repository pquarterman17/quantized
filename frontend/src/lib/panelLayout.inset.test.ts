// F-265: an inset is not a neighbour. It shares its parent's row and column, so the shared-x "wall" logic
// (`sharesXWithPanelBelow`, `rowBoundaryGaps`, `suppressedXIndices`) must step over it.
import { describe, expect, it } from "vitest";

import { rowBoundaryGaps, sharesXWithPanelBelow, suppressedXIndices, type PanelPos } from "./panelLayout";

const top: PanelPos = { row: 0, col: 0, xLim: [0, 10] };
const below: PanelPos = { row: 1, col: 0, xLim: [0, 10] };
const inset: PanelPos = { row: 0, col: 0, xLim: [5, 6], inset: { parent: 0 } };
const belowInset: PanelPos = { row: 1, col: 0, xLim: [5, 6], inset: { parent: 1 } };

describe("insets in the shared-x wall logic", () => {
  it("a parent still shares x with the tile below it when an inset sits in its cell", () => {
    expect(sharesXWithPanelBelow(top, [inset, top, below])).toBe(true);
    expect(suppressedXIndices([inset, top, below])).toEqual(new Set([1]));
    expect(rowBoundaryGaps([inset, top, below], 2)).toEqual([0]);
  });
  it("an inset never hides its own x axis and is never taken for the panel below", () => {
    expect(sharesXWithPanelBelow(inset, [inset, top, below])).toBe(false);
    expect(sharesXWithPanelBelow(top, [top, belowInset])).toBe(false); // NEG: only an inset sits below
    expect(suppressedXIndices([top, belowInset]).size).toBe(0);
  });
});
