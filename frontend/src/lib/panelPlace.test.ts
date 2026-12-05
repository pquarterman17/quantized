import { describe, expect, it } from "vitest";

import type { SpatialPanel } from "./multipanel";
import { suppressedXIndices } from "./panelLayout";
import { arrangeRefusal, applyPlaces, placeFromUnits, placeIssue, placeOf, placeToUnits, stackingOrder, type PlaceRect } from "./panelPlace";
import { nudge, snapMove, snapResize } from "./panelPlaceSnap";
import { panelRangeKey } from "./panelKey";
import { ownPanelView, resolveSpatialViews } from "./panelViews";

const ASPECT = 1.5;
const panel = (fig: string, row: number, col: number, r: [number, number, number, number], extra: Partial<SpatialPanel> = {}): SpatialPanel => ({
  datasetId: "d", xKey: null, yKeys: [0], xLim: [0, 10], yLim: [0, 1], xLog: false, yLog: false, row, col, sourceFigureIds: [fig],
  pageRect: { left: r[0], top: r[1], width: r[2], height: r[3] }, pageAspect: ASPECT, frameRect: { left: 0, top: 0, width: 0.5, height: 0.5 }, layoutAspect: 1.2, ...extra,
});
// two flush panels in one column sharing X, one beside them, and an inset in the first
const PANELS = [
  panel("a", 0, 0, [0.1, 0.1, 0.4, 0.3]),
  panel("b", 1, 0, [0.1, 0.4, 0.4, 0.3]),
  panel("c", 0, 1, [0.6, 0.1, 0.3, 0.6]),
  panel("i", 0, 0, [0.15, 0.12, 0.1, 0.1], { inset: { parent: 0 } }),
];

describe("a panel's place", () => {
  it("is read valid or not at all", () => {
    expect(placeOf([0.1, 0.1, 0.4, 0.3])).toEqual([0.1, 0.1, 0.4, 0.3]);
    expect(placeOf([0.1, 0.1, 0, 0.3])).toBeUndefined(); // no width
    expect(placeOf([0.1, 0.1, 3, 0.3])).toBeUndefined(); // wider than twice the page
    expect(placeOf([-0.2, 0.1, 0.4, 0.3])).toBeUndefined(); // starts left of the page
    expect(placeOf([0.9, 0.1, 0.4, 0.3])).toBeUndefined(); // less than half of it is on the page
    expect(placeOf([0.8, 0.1, 0.3, 0.3])).toEqual([0.8, 0.1, 0.3, 0.3]); // past the right edge, over half on it
    expect(placeOf("x")).toBeUndefined();
    expect(placeOf([1, 2, 3])).toBeUndefined();
    expect(placeOf([0.1, "a", 0.3, 0.3])).toBeUndefined();
    expect(placeIssue([0.1, 0.1, Number.NaN, 0.3])).toMatch(/numbers/);
  });

  it("converts to and from percent and the page's unit", () => {
    const p: PlaceRect = [0.25, 0.1, 0.5, 0.4];
    expect(placeToUnits(p, { unit: null, width: 0, height: 0 })).toEqual([25, 10, 50, 40]);
    const u = { unit: "mm", width: 200, height: 100 };
    const t = placeToUnits(p, u);
    expect(t).toEqual([50, 10, 100, 40]);
    expect(placeFromUnits(t, u)).toEqual(p);
  });

  it("is laid over the import by the one resolver, and an untouched page comes back as the same array", () => {
    expect(resolveSpatialViews(PANELS, undefined)).toBe(PANELS);
    expect(resolveSpatialViews(PANELS, {})).toBe(PANELS);
    expect(applyPlaces(PANELS, [undefined, undefined, undefined, undefined])).toBe(PANELS);
    const keys = PANELS.map(panelRangeKey);
    const out = resolveSpatialViews(PANELS, { [keys[2]]: { place: [0.55, 0.2, 0.3, 0.5] } });
    expect(out[2].pageRect).toEqual({ left: 0.55, top: 0.2, width: 0.3, height: 0.5 });
    expect(out[2].placed).toBe(true);
    expect(out[0].placed).toBeUndefined(); // not touched: its page rect is Origin's (its frame box is derived, below)
    expect(out[0].pageRect).toBe(PANELS[0].pageRect);
  });

  it("derives the frames' box from the places for every panel, so Fit and Fill show the same arrangement", () => {
    const keys = PANELS.map(panelRangeKey);
    const out = resolveSpatialViews(PANELS, { [keys[2]]: { place: [0.7, 0.05, 0.25, 0.9] } });
    const x0 = 0.1, y0 = 0.05, bw = 0.95 - 0.1, bh = 0.95 - 0.05;
    const f = out[0].frameRect!;
    expect([f.left, f.top, f.width, f.height].map((v) => Math.round(v * 1e9))).toEqual([0, (0.1 - y0) / bh, 0.4 / bw, 0.3 / bh].map((v) => Math.round(v * 1e9)));
    expect(out[2].frameRect!.left).toBeCloseTo((0.7 - x0) / bw, 12);
    expect(out[2].layoutAspect).toBeCloseTo((bw * ASPECT) / bh, 12);
    expect(new Set(out.map((p) => p.layoutAspect)).size).toBe(1);
  });

  it("an inset with no place of its own keeps its spot in its parent's frame when the parent moves and is resized", () => {
    const keys = PANELS.map(panelRangeKey);
    const out = resolveSpatialViews(PANELS, { [keys[0]]: { place: [0.2, 0.3, 0.2, 0.15] } }); // half the width and height, moved
    const i = out[3].pageRect!;
    expect(i.left).toBeCloseTo(0.2 + (0.15 - 0.1) * 0.5, 12);
    expect(i.top).toBeCloseTo(0.3 + (0.12 - 0.1) * 0.5, 12);
    expect(i.width).toBeCloseTo(0.05, 12);
    expect(i.height).toBeCloseTo(0.05, 12);
    expect(out[3].placed).toBe(true);
    // an inset placed by hand does not follow
    const own = resolveSpatialViews(PANELS, { [keys[0]]: { place: [0.2, 0.3, 0.2, 0.15] }, [keys[3]]: { place: [0.7, 0.7, 0.1, 0.1] } });
    expect(own[3].pageRect).toEqual({ left: 0.7, top: 0.7, width: 0.1, height: 0.1 });
  });

  it("is not applied on a page whose panels do not all have a page position", () => {
    const loose = [...PANELS.slice(0, 3), { ...PANELS[3], pageRect: undefined }];
    expect(arrangeRefusal(loose)).toMatch(/no decoded place/);
    expect(arrangeRefusal(null)).toMatch(/imported page/);
    expect(arrangeRefusal(PANELS)).toBeNull();
    const keys = PANELS.map(panelRangeKey);
    const got = resolveSpatialViews(loose, { [keys[0]]: { place: [0.2, 0.3, 0.2, 0.15] } });
    expect(got[0].pageRect).toEqual(loose[0].pageRect);
  });

  it("is validated where it is read: a bad one is ignored, the panel keeps Origin's place", () => {
    const keys = PANELS.map(panelRangeKey);
    expect(ownPanelView({ [keys[0]]: { place: [5, 5, 1, 1] } as never }, keys[0])).toBeUndefined();
    expect(resolveSpatialViews(PANELS, { [keys[0]]: { place: [5, 5, 1, 1] as never } })).toBe(PANELS);
  });
});

describe("a flush stack when one panel leaves it", () => {
  const keys = PANELS.map(panelRangeKey);
  it("the import's stack shares one X axis; a panel moved off the stack draws its own", () => {
    expect([...suppressedXIndices(PANELS)]).toEqual([0]); // panel a hides its X: b draws it for both
    const moved = resolveSpatialViews(PANELS, { [keys[1]]: { place: [0.1, 0.5, 0.4, 0.3] } }); // b leaves, a gap opens
    expect([...suppressedXIndices(moved)]).toEqual([]);
  });
  it("a panel moved along the stack's own line stays in it", () => {
    const same = resolveSpatialViews(PANELS, { [keys[0]]: { place: [0.1, 0.1, 0.4, 0.3 + 1e-4] } }); // within the tolerance of touching
    expect([...suppressedXIndices(same)]).toEqual([0]);
  });
  it("a panel resized narrower leaves the stack", () => {
    const narrow = resolveSpatialViews(PANELS, { [keys[0]]: { place: [0.1, 0.1, 0.3, 0.3] } });
    expect([...suppressedXIndices(narrow)]).toEqual([]);
  });
});

describe("overlap and the page's edge", () => {
  it("paints the lower one on top, the larger first on a tie, an inset above the rest", () => {
    const z = stackingOrder(PANELS);
    expect(z[0]).toBeLessThan(z[1]); // a is above b on the page: a first, b on top
    expect(z[3]).toBeGreaterThan(Math.max(z[0], z[1], z[2])); // the inset (inside a) is on top of all
    const tie = stackingOrder([panel("x", 0, 0, [0.1, 0.1, 0.2, 0.2]), panel("y", 0, 0, [0.1, 0.1, 0.4, 0.4])]);
    expect(tie[1]).toBeLessThan(tie[0]); // the larger is drawn first (behind)
  });
  it("keeps a panel pushed past the right edge, drawn where it is placed", () => {
    const keys = PANELS.map(panelRangeKey);
    const out = resolveSpatialViews(PANELS, { [keys[2]]: { place: [0.85, 0.1, 0.3, 0.6] } });
    expect(out[2].pageRect!.left + out[2].pageRect!.width).toBeGreaterThan(1);
  });
});

describe("snapping", () => {
  const others: PlaceRect[] = [[0.1, 0.1, 0.4, 0.3], [0.6, 0.1, 0.3, 0.3]];
  const tol = { x: 0.01, y: 0.01 };
  it("a moved frame snaps its edge to another's edge, and its centre to the page's", () => {
    const s = snapMove([0.1, 0.5, 0.3, 0.2], 0.005, 0, others, tol, true);
    expect(s.rect[0]).toBeCloseTo(0.1, 12); // left edge onto the left edge above
    expect(s.guides.x).toContain(0.1);
    const c = snapMove([0.3, 0.5, 0.3, 0.2], 0.004, 0, [], tol, true); // nothing within reach: where the pointer put it
    expect(c.rect[0]).toBeCloseTo(0.304, 12);
    const d = snapMove([0.34, 0.5, 0.3, 0.2], 0.004, 0, [], tol, true); // centre 0.494 -> the page's centre
    expect(d.rect[0]).toBeCloseTo(0.35, 12);
  });
  it("Shift: no snapping", () => {
    expect(snapMove([0.1, 0.5, 0.3, 0.2], 0.005, 0, others, tol, false).rect[0]).toBeCloseTo(0.105, 12);
  });
  it("snaps to the gap the others already leave between themselves", () => {
    // two frames 0.2 apart (0.3 to 0.5): a third in the same row stands 0.2 from the second's right edge, at 0.9
    const row: PlaceRect[] = [[0.1, 0.5, 0.2, 0.2], [0.5, 0.5, 0.2, 0.2]];
    const s = snapMove([0.89, 0.5, 0.05, 0.2], 0.005, 0, row, tol, true);
    expect(s.rect[0]).toBeCloseTo(0.9, 12);
    // not in the same row: no gap to keep
    expect(snapMove([0.89, 0.8, 0.05, 0.1], 0.005, 0, row, tol, true).rect[0]).toBeCloseTo(0.895, 12);
  });
  it("a resize moves only its edges, and never below the least size", () => {
    const r = snapResize([0.1, 0.5, 0.3, 0.2], ["r"], 0.1995, 0, others, tol, true); // right edge to 0.5995 -> 0.6
    expect(r.rect[0]).toBe(0.1);
    expect(r.rect[1]).toBe(0.5);
    expect(r.rect[0] + r.rect[2]).toBeCloseTo(0.6, 12);
    const tiny = snapResize([0.1, 0.5, 0.3, 0.2], ["l"], 0.5, 0, [], tol, false);
    expect(tiny.rect[2]).toBeGreaterThanOrEqual(0.005);
  });
  it("arrow keys move by the same distance on both axes", () => {
    const r = nudge([0.1, 0.1, 0.2, 0.2], "ArrowRight", 0.01, 1.5)!;
    expect(r[0] - 0.1).toBeCloseTo(0.01, 12); // the longer side is the width
    const d = nudge([0.1, 0.1, 0.2, 0.2], "ArrowDown", 0.01, 1.5)!;
    expect(d[1] - 0.1).toBeCloseTo(0.01 * 1.5, 12); // the same length in page fractions of the height
    expect(nudge([0.1, 0.1, 0.2, 0.2], "a", 0.01, 1.5)).toBeNull();
  });
});
