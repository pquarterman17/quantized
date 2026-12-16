// The look of a box (plan item 53, part A): what is accepted when it is READ, the key of a level that is really called "*", the wire object
// the screen and the export both read, the outline of every box style and the layout of the boxes, the last two pinned as shared wire
// fixtures (`tests/fixtures/wire/box_glyph.json`, `box_spacing.json`) that `tests/test_figure_box_look.py` loads too.
//
// Regenerate only after a DELIBERATE rule change:  BOX_FIXTURE_WRITE=1 npx vitest run src/lib/boxLook.test.ts

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { BOX_STYLES, boxGlyph, notchFolds, notchHalf, type GlyphStat } from "./boxGlyph";
import { ALL_GROUPS, boxLooksWire, cleanBoxLook, hasGlyphLook, levelKey, lookOf, normalizeBoxLooks } from "./boxLook";
import { layoutBoxes } from "./boxSpacing";
import { resolveStatMarks } from "./statMarks";
import { pointOffset } from "../components/Stage/statBoxLookPaint";

const DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "tests", "fixtures", "wire");
const WRITE = process.env.BOX_FIXTURE_WRITE === "1";
const pinned = (name: string, value: unknown): unknown => {
  const path = join(DIR, name);
  if (WRITE) writeFileSync(path, `${JSON.stringify(value, null, 1)}\n`);
  return JSON.parse(readFileSync(path, "utf8"));
};

const STATS: GlyphStat[] = [
  { q1: 2, q3: 6, median: 4, whislo: 0.5, whishi: 9, n: 40 }, // the notch stays inside the box
  { q1: 2, q3: 3, median: 2.2, whislo: 1, whishi: 4, n: 4 }, // the notch passes the box: it folds
  { q1: 10, q3: 10, median: 10, whislo: 10, whishi: 10, n: 1 }, // a flat box
];
const round = (v: unknown): unknown => JSON.parse(JSON.stringify(v, (_k, x) => (typeof x === "number" ? Math.round(x * 1e9) / 1e9 : x)));

describe("what is accepted when a saved look is read", () => {
  it("keeps valid keys and drops a wrong type, a range violation and unknown names", () => {
    const look = cleanBoxLook({
      style: "notched", fillColor: "#AABBCC", fillAlpha: 0.5, edgeWidth: 2, medianWidth: 99, whiskerWidth: "2", capLength: 0, width: 4, gap: 500, nonsense: 1,
      whiskerLine: "dashdot", outliers: { on: true, shape: "hexagon", size: 40, fill: "red" }, mean: { shape: "triangle", size: 7 },
      percentiles: [{ p: 1, on: true }, { p: "max" }, { p: 120 }, { p: "x" }, { p: 5 }, { p: 6 }, { p: 7 }],
    });
    expect(look).toEqual({
      style: "notched", fillColor: "#aabbcc", fillAlpha: 0.5, edgeWidth: 2, capLength: 0, whiskerLine: "dashdot",
      outliers: { on: true, shape: "hexagon" }, mean: { shape: "triangle", size: 7 },
      percentiles: [{ p: 1, on: true }, { p: "max" }], // only the first four entries are read, the two invalid among them dropped
    });
  });
  it("refuses a look that is not an object, an unknown style and a custom dash with no valid list", () => {
    expect(cleanBoxLook(null)).toBeUndefined();
    expect(cleanBoxLook([1, 2])).toBeUndefined();
    expect(cleanBoxLook({ style: "round" })).toBeUndefined();
    expect(cleanBoxLook({ whiskerLine: "custom", whiskerDash: [0, 2] })).toBeUndefined();
    expect(cleanBoxLook({ whiskerLine: "custom", whiskerDash: [6, 2] })).toEqual({ whiskerLine: "custom", whiskerDash: [6, 2] });
  });
  it("caps the number of levels and the length of a name", () => {
    const many = Object.fromEntries(Array.from({ length: 80 }, (_, i) => [`g${i}`, { width: 50 }]));
    expect(Object.keys(normalizeBoxLooks(many) ?? {})).toHaveLength(64);
    expect(normalizeBoxLooks({ ["x".repeat(201)]: { width: 50 } })).toBeUndefined();
    expect(normalizeBoxLooks("no")).toBeUndefined();
  });
  it("reads only the box mode's looks into the resolved marks", () => {
    const raw = { seriesLooks: { "*": { width: 40 } } };
    expect(resolveStatMarks("box", raw).boxLooks).toEqual({ "*": { width: 40 } });
    expect(resolveStatMarks("box", raw).seriesLooks).toBeUndefined();
    expect(resolveStatMarks("violin", raw).boxLooks).toBeUndefined();
  });
});

describe("the key of a level", () => {
  it("never lets a level called * read as all groups", () => {
    expect(levelKey("A")).toBe("A");
    expect(levelKey("*")).toBe("**");
    expect(levelKey("**")).toBe("***");
    const looks = { [ALL_GROUPS]: { width: 40 }, "**": { width: 70 }, A: { fillAlpha: 1 } };
    expect(lookOf(looks, "*")).toEqual({ width: 70 }); // the star level's own look wins over all groups
    expect(lookOf(looks, "B")).toEqual({ width: 40 });
    expect(lookOf(looks, "A")).toEqual({ width: 40, fillAlpha: 1 });
    expect(lookOf({ "**": { width: 70 } }, "B")).toBeUndefined(); // another level never reads the star level's look
  });
  it("lets a gap alone leave the glyph as it is", () => {
    expect(hasGlyphLook({ gap: 50 })).toBe(false);
    expect(hasGlyphLook({ gap: 50, width: 40 })).toBe(true);
    expect(boxLooksWire({ "*": { gap: 50 } }, ["A"], ["#112233"], true)).toBeUndefined();
  });
});

describe("the wire object", () => {
  it("resolves every unset part to what the box was drawn with, in points", () => {
    const [w] = boxLooksWire({ A: { style: "diamond" } }, ["A"], ["#112233"], true)!;
    expect(w).toMatchObject({ style: "diamond", fill: "#112233", fill_alpha: 0.28, edge: "#112233", edge_width: 1.25, median_width: 2, whisker_width: 1.25, whisker_dash: null, cap: 50, width: 0.6 });
    expect(w!.outliers).toMatchObject({ shape: "circle", fill: "#112233" }); // the plot's points setting shows outliers
    expect(w!.mean).toBeNull();
  });
  it("uses the user's own colour over the colour-by colour and keeps open shapes open", () => {
    const [w] = boxLooksWire({ A: { fillColor: "#ff0000", mean: { on: true, shape: "cross" } } }, ["A"], ["#112233"], false)!;
    expect(w!.fill).toBe("#ff0000");
    expect(w!.edge).toBe("#112233");
    expect(w!.mean).toEqual({ shape: "cross", size: 6, fill: null, edge: "#112233" });
    expect(w!.outliers).toBeNull();
  });
});

describe("the glyph of each box style (screen == export)", () => {
  it("draws the notch as matplotlib does and says when it folds", () => {
    expect(notchHalf(STATS[0]!)).toBeCloseTo((1.57 * 4) / Math.sqrt(40), 12);
    expect(notchFolds(STATS[0]!)).toBe(false);
    expect(notchFolds(STATS[1]!)).toBe(true);
    const g = boxGlyph(STATS[1]!, 1, 0.3, "notched", 50);
    expect(g.body).toHaveLength(10);
    expect(g.median).toEqual([[0.85, 2.2], [1.15, 2.2]]); // across the notch's tips: a quarter of the box width to each side
  });
  it("gives the I-shaped box no rectangle and the plain box the default caps", () => {
    expect(boxGlyph(STATS[0]!, 1, 0.3, "ibeam", 50).body).toBeNull();
    const g = boxGlyph(STATS[0]!, 1, 0.3, "box", 50);
    expect(g.caps[0]).toEqual([[0.85, 0.5], [1.15, 0.5]]);
    expect(boxGlyph(STATS[0]!, 1, 0.3, "box", 0).caps).toEqual([]);
  });
  it("matches the pinned fixture", () => {
    const cases = BOX_STYLES.flatMap((style) => STATS.flatMap((s) => [0, 50, 100].map((cap) => ({ style, stat: s, cx: 2.5, hw: 0.3, cap, glyph: round(boxGlyph(s, 2.5, 0.3, style, cap)) }))));
    expect(round({ cases })).toEqual(pinned("box_glyph.json", { cases }));
    expect(cases).toHaveLength(54);
  });
});

describe("the layout of the boxes", () => {
  it("is the even layout when the gap is what the default box leaves", () => {
    const l = layoutBoxes(["", "", ""], 0.6, 0.4, 1)!;
    expect(l.xs).toEqual([1, 2, 3]);
    expect(l.span).toBe(3);
  });
  it("widens the axis with the gap and keeps a group's boxes a pitch apart", () => {
    const l = layoutBoxes(["a", "a", "b", "b", "b"], 0.5, 1, 0.8)!;
    expect(l.span).toBeCloseTo(2 * 1 + (0.8 + 0.5) + (1.6 + 0.5), 9);
    expect(l.xs[1]! - l.xs[0]!).toBeCloseTo(0.8, 9);
    expect(l.xs[4]! - l.xs[3]!).toBeCloseTo(0.8, 9);
    expect(layoutBoxes([], 0.5, 1, 1)).toBeNull();
    expect(layoutBoxes(["a"], 0, 1, 1)).toBeNull();
  });
  it("matches the pinned fixture", () => {
    const cases = [
      { ids: ["", "", ""], w: 0.6, gap: 0.4, pitch: 1 },
      { ids: ["", "", "", ""], w: 0.3, gap: 1.2, pitch: 1 },
      { ids: ["a", "a", "b", "b", "b"], w: 0.5, gap: 1, pitch: 0.8 },
      { ids: ["a", "b", "b", "c"], w: 0.6, gap: 0, pitch: 0.6 },
    ].map((c) => ({ ...c, layout: round(layoutBoxes(c.ids, c.w, c.gap, c.pitch)) }));
    expect(round({ cases })).toEqual(pinned("box_spacing.json", { cases }));
  });
});

describe("the raw points of a box", () => {
  it("reads place, jitter, size, shape, colour and opacity, and refuses the rest", () => {
    expect(cleanBoxLook({ points: { where: "left", jitter: 0.5, size: 6, shape: "diamond", fill: "#AA0000", opacity: 0.3, junk: 1 } })).toEqual({
      points: { where: "left", jitter: 0.5, size: 6, shape: "diamond", fill: "#aa0000", opacity: 0.3 },
    });
    expect(cleanBoxLook({ points: { where: "under", jitter: 2, size: 0, shape: "blob", fill: "red", opacity: -1 } })).toBeUndefined();
    expect(cleanBoxLook({ points: "x" })).toBeUndefined();
  });
  it("resolves what the plot draws its points with and counts as a glyph look", () => {
    const [w] = boxLooksWire({ A: { points: { where: "right" } } }, ["A"], ["#112233"], false, 0.7)!;
    expect(w!.points).toEqual({ where: "right", jitter: 0.7, size: 4, shape: "circle", fill: "#112233", edge: "#112233", opacity: 0.55 });
    expect(hasGlyphLook({ points: { size: 5 } })).toBe(true);
  });
  it("places a point as the export does (shared fixture)", () => {
    const cases = (["over", "left", "right"] as const).flatMap((where) => [-1, -0.3, 0, 0.8, 1].flatMap((unit) => [0, 0.5, 1].map((jitter) => ({ where, unit, jitter, hw: 0.3, offset: pointOffset(where, unit, 0.3, jitter) }))));
    expect(round({ cases })).toEqual(pinned("box_points.json", round({ cases })));
  });
});

describe("the no-box and dots-only styles (F-1301, F-1303)", () => {
  it("draws no-box as one unbroken whisker bar with its caps, and dots-only as nothing", () => {
    const g = boxGlyph(STATS[0]!, 1, 0.3, "none", 50);
    expect(g.body).toBeNull();
    expect(g.median).toEqual([]);
    expect(g.whiskers).toEqual([[[1, 0.5], [1, 9]]]);
    expect(g.caps).toHaveLength(2);
    const d = boxGlyph(STATS[0]!, 1, 0.3, "dots", 50);
    expect([d.body, d.median, d.whiskers, d.caps]).toEqual([null, [], [], []]);
  });
});
