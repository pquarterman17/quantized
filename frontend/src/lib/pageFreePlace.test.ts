import { describe, expect, it } from "vitest";

import type { PageSlot } from "./figurepageActions";
import { defaultRect, freePlacementIssue, freeSlotLabels, gridLines, hasPinned, isPinned, pageSizeIn, panelPlaceFields, placedRect, slotRect, snapMoveToGrid, snapResizeToGrid } from "./pageFreePlace";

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

  it("a grid page pins panel by panel: a stale rect on an unpinned panel is ignored everywhere", () => {
    const stale = fig({ rect: [0.9, 0.9, 0.05, 0.05] });
    expect(isPinned(stale, false)).toBe(false);
    expect(isPinned(stale, true)).toBe(true); // every panel on a free page
    expect(isPinned(fig({ pinned: true }), false)).toBe(true);
    expect(hasPinned([stale, empty()], false)).toBe(false);
    expect(placedRect(stale, 1, 1, 2, false)).toEqual(defaultRect(1, 1, 2));
    expect(freePlacementIssue([fig({ rect: [1.2, 0.1, 0.5, 0.5] })], 1, 1, false)).toBeNull(); // not pinned: not checked
    expect(freePlacementIssue([fig({ rect: [1.2, 0.1, 0.5, 0.5], pinned: true })], 1, 1, false)).toMatch(/start on the page/);
    expect(panelPlaceFields(stale, 1, 1, 2, false)).toEqual({ row: 0, col: 1 });
    expect(panelPlaceFields(fig({ pinned: true, rect: [0.1, 0.2, 0.3, 0.4], linkX: "A", linkY: "B" }), 1, 1, 2, false)).toEqual({ row: 0, col: 1, page_rect: [0.1, 0.2, 0.3, 0.4], link_x: "A", link_y: "B" });
  });

  it("numbers a mixed page by position, a cell panel by its cell's plot area (the export's rule)", () => {
    // 1 x 2 grid: slot 0 pinned low, slot 1 in its cell at the top: the cell panel is (a), the pinned one (b)
    const slots = [fig({ pinned: true, rect: [0.1, 0.5, 0.3, 0.3] }), fig()];
    expect(freeSlotLabels(slots, "(a)", 1, 2, false)).toEqual(["(b)", "(a)"]);
    // pinned exactly where its cell stands keeps its row-major slot
    const same = [fig(), fig({ pinned: true, rect: defaultRect(1, 1, 2) })];
    expect(freeSlotLabels(same, "(a)", 1, 2, false)).toEqual(["(a)", "(b)"]);
  });
});

describe("rect_auto: which boxes the export may fit to their text", () => {
  it("is sent for a default box (no rect, or a rect the app gave) on a free page, never for one the user placed", () => {
    expect(panelPlaceFields(fig(), 0, 1, 2, true).rect_auto).toBe(true);
    expect(panelPlaceFields(fig({ rect: [0.1, 0.1, 0.3, 0.3], rectAuto: true }), 0, 1, 2, true).rect_auto).toBe(true);
    expect(panelPlaceFields(fig({ rect: [0.1, 0.1, 0.3, 0.3] }), 0, 1, 2, true).rect_auto).toBeUndefined(); // a saved page's rect: placed
    expect(panelPlaceFields(fig({ rect: [0.1, 0.1, 0.3, 0.3], rectAuto: true }), 0, 1, 2, false).rect_auto).toBeUndefined(); // grid page
  });
});
