// The path of a polyline, polygon, curve or freehand shape (plan item 56, P75): the segments, end tangents and arrow heads the export
// is pinned to (tests/fixtures/wire/shape_path.json, tests/test_figure_shape_path.py), thinning, hit geometry and the saved list.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { headOutline, type HeadShape, type Pt } from "./shapeHeads";
import { cleanPts, sanitizeShapes } from "./plotviewDecor";
import { distToSegment, insidePolygon, MAX_POINTS, pathEnds, pathSegments, thinStroke, type PolyKind } from "./shapePath";

const F = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "tests", "fixtures", "wire", "shape_path.json"), "utf8")) as {
  paths: { name: string; kind: PolyKind; pts: Pt[]; segments: unknown; ends: unknown }[];
  arrow_heads: { name: string; kind: HeadShape; tip: Pt; from: Pt; len: number; wid: number; outline: unknown }[];
};
const round = (v: unknown): unknown => JSON.parse(JSON.stringify(v, (_k, x) => (typeof x === "number" ? Math.round(x * 1e6) / 1e6 : x)));

describe("the path the export shares", () => {
  it.each(F.paths)("$name", (c) => {
    const segs = pathSegments(c.kind, c.pts);
    expect(round(segs)).toEqual(c.segments);
    expect(round(pathEnds(segs))).toEqual(c.ends);
  });
  it.each(F.arrow_heads)("$name", (c) => expect(round(headOutline(c.kind, c.tip, c.from, c.len, c.wid))).toEqual(c.outline));
});

describe("a curve", () => {
  it("passes through every point and is a line for two", () => {
    const pts: Pt[] = [[0, 0], [10, 6], [20, 0], [30, 6]];
    const ends = pathSegments("curve", pts).flatMap((s) => (s.t === "C" || s.t === "M" ? [s.p] : []));
    expect(ends).toEqual(pts);
    expect(pathSegments("curve", [[0, 0], [5, 5]]).map((s) => s.t)).toEqual(["M", "L"]);
  });
});

describe("thinning a freehand stroke", () => {
  it("keeps at most 300 points of a long stroke, with both ends, and leaves a short one alone", () => {
    const long: Pt[] = Array.from({ length: 5000 }, (_, i) => [i / 4, 50 + 40 * Math.sin(i / 80) + ((i * 13) % 5) / 5] as Pt);
    const thin = thinStroke(long);
    expect(thin.length).toBeLessThanOrEqual(MAX_POINTS);
    expect(thin[0]).toEqual(long[0]);
    expect(thin[thin.length - 1]).toEqual(long[long.length - 1]);
    const short: Pt[] = [[0, 0], [10, 0], [20, 5]];
    expect(thinStroke(short)).toEqual(short);
  });
  it("drops points closer than the gap", () => {
    expect(thinStroke([[0, 0], [0.5, 0], [1, 0], [10, 0]]).length).toBe(2);
  });
});

describe("geometry", () => {
  it("the distance to a segment and the inside of a polygon", () => {
    expect(distToSegment([5, 3], [0, 0], [10, 0])).toBe(3);
    expect(distToSegment([-4, 3], [0, 0], [10, 0])).toBe(5);
    const sq: Pt[] = [[0, 0], [10, 0], [10, 10], [0, 10]];
    expect(insidePolygon([5, 5], sq)).toBe(true);
    expect(insidePolygon([15, 5], sq)).toBe(false);
  });
});

describe("the saved list", () => {
  const ok = { id: "s", kind: "curve", x1: 0, y1: 0, x2: 2, y2: 2, pts: [[0, 0], [1, 3], [2, 2]] };
  it("keeps a good one, and drops a many-point kind without points, with one point, or with a point that is not finite", () => {
    expect(sanitizeShapes([ok])[0]?.pts).toEqual(ok.pts);
    for (const pts of [undefined, [[0, 0]], [[0, 0], [NaN, 1]], [[0, 0], "x"], Array(1001).fill([0, 0])]) {
      expect(sanitizeShapes([{ ...ok, pts }])).toEqual([]);
    }
  });
  it("a polygon needs three points", () => {
    expect(sanitizeShapes([{ ...ok, kind: "polygon", pts: [[0, 0], [1, 1]] }])).toEqual([]);
  });
  it("an unknown kind is dropped and a plain shape keeps no points", () => {
    expect(sanitizeShapes([{ ...ok, kind: "spiral" }])).toEqual([]);
    expect(sanitizeShapes([{ ...ok, kind: "line" }])[0]).not.toHaveProperty("pts");
  });
  it("a saved shape reads back as it was written, for every many-point kind (a .dwk, a recipe, a copied window)", () => {
    const shapes = (["polyline", "polygon", "curve", "freehand"] as const).map((kind, i) => ({
      id: `s${i}`, kind, x1: 0, y1: 1, x2: 5, y2: 6, pts: [[0, 1], [2, 3], [5, 6]] as [number, number][], stroke: "#336699", width: 2, look: { hd: "se" as const, hk: "sq" as const },
    }));
    expect(sanitizeShapes(JSON.parse(JSON.stringify(shapes)))).toEqual(shapes);
  });
  it("a point list is read once: pairs copied, anything else refused", () => {
    expect(cleanPts([[1, 2, 99], [3, 4]])).toEqual([[1, 2], [3, 4]]);
    expect(cleanPts("12")).toBeUndefined();
    expect(cleanPts([[0, 0], null])).toBeUndefined();
  });
});
