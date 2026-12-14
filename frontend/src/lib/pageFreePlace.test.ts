import { describe, expect, it } from "vitest";

import type { PageSlot } from "./figurepageActions";
import { defaultRect, freePlacementIssue, freeSlotLabels, gridLines, pageSizeIn, slotRect, snapMoveToGrid, snapResizeToGrid } from "./pageFreePlace";

const fig = (over: Partial<PageSlot> = {}): PageSlot => ({ source: { kind: "figure", id: "f", name: "f" }, label: null, title: null, ...over });
const empty = (): PageSlot => ({ source: null, label: null, title: null });

describe("free placement rules", () => {
  it("a slot with no rect of its own stands in its grid cell, less the room the axes need; a span covers its cells", () => {
    const [l, t, w, h] = defaultRect(3, 2, 2);
    expect(l).toBeGreaterThan(0.5); // column 1
    expect(t).toBeGreaterThan(0.5); // row 1
    expect(l + w).toBeLessThan(1);
    expect(t + h).toBeLessThan(1);
    const wide = defaultRect(0, 2, 2, { rows: 1, cols: 2 });
    expect(wide[2]).toBeCloseTo(2 * defaultRect(0, 2, 2)[2], 9);
    expect(slotRect(fig({ rect: [0.2, 0.3, 0.4, 0.5] }), 0, 2, 2)).toEqual([0.2, 0.3, 0.4, 0.5]);
  });

  it("sizes the page as the style's width and one style height per row, unknown style null", () => {
    const [w, h] = pageSizeIn("aps_double", 2)!;
    expect(w).toBeCloseTo(17.8 / 2.54, 9);
    expect(h).toBeCloseTo((6.5 / 2.54) * 2, 9);
    expect(pageSizeIn("nonesuch", 1)).toBeNull();
  });

  it("numbers panels top to bottom, then left to right, like the export, not by slot", () => {
    // slot 0 sits LOWER than slot 1: the export letters slot 1 first
    const slots = [fig({ rect: [0.1, 0.6, 0.3, 0.3] }), fig({ rect: [0.5, 0.1, 0.3, 0.3] }), empty(), fig({ rect: [0.1, 0.1, 0.3, 0.3], label: "Z" })];
    expect(freeSlotLabels(slots, "(a)", 2, 2)).toEqual(["(c)", "(b)", "", "Z"]);
  });

  it("names the first panel the export would refuse, and lets panels overlap", () => {
    const ok = [fig({ rect: [0.1, 0.1, 0.5, 0.5] }), fig({ rect: [0.3, 0.3, 0.5, 0.5] })]; // partly over one another: allowed
    expect(freePlacementIssue(ok, 1, 2)).toBeNull();
    expect(freePlacementIssue([fig(), fig({ rect: [0.1, 0.1, 0, 0.5] })], 1, 2)).toMatch(/^panel 2: /);
    expect(freePlacementIssue([fig({ rect: [1.2, 0.1, 0.5, 0.5] })], 1, 1)).toMatch(/start on the page/);
    expect(freePlacementIssue([empty(), empty()], 1, 2)).toBeNull();
  });

  it("snaps a moved rect's nearer edge to a grid line within the tolerance, and not beyond it", () => {
    const lines = gridLines(2, 2); // x: 0, .5, 1
    const near = snapMoveToGrid([0.1, 0.1, 0.3, 0.3], 0.395, 0, lines, { x: 0.02, y: 0.02 }); // left edge to .495 -> .5
    expect(near[0]).toBeCloseTo(0.5, 9);
    const far = snapMoveToGrid([0.1, 0.1, 0.3, 0.3], 0.3, 0, lines, { x: 0.02, y: 0.02 }); // left .4, right .7: nothing within .02
    expect(far[0]).toBeCloseTo(0.4, 9);
    const right = snapMoveToGrid([0.1, 0.1, 0.3, 0.3], 0.205, 0, lines, { x: 0.02, y: 0.02 }); // right edge .605 ... left .305: no line
    expect(right[0]).toBeCloseTo(0.305, 9);
    expect(snapMoveToGrid([0.1, 0.1, 0.3, 0.3], 0.595, 0, lines, { x: 0.02, y: 0.02 })[0]).toBeCloseTo(0.7, 9); // right edge .995 -> 1
  });

  it("resizes only the dragged edges, snapped to the grid, and never below the least size", () => {
    const lines = gridLines(1, 2);
    const grown = snapResizeToGrid([0.1, 0.1, 0.3, 0.3], ["r"], 0.095, 0, lines, { x: 0.02, y: 0.02 }); // right edge .495 -> the line at .5
    expect(grown[0]).toBe(0.1);
    expect(grown[2]).toBeCloseTo(0.4, 9);
    expect(grown[3]).toBeCloseTo(0.3, 9);
    const [l, , w] = snapResizeToGrid([0.1, 0.1, 0.3, 0.3], ["l"], 0.5, 0, lines, { x: 0, y: 0 }); // dragged past the right edge
    expect(w).toBeCloseTo(0.005, 9);
    expect(l + w).toBeCloseTo(0.4, 9);
  });
});
