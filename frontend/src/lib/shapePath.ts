// The drawn shapes made of many points (plan item 56, P75): a polyline, a polygon, a smooth curve through the clicked points and a
// freehand stroke. Pure and uPlot-free: the path of a shape is a function of its points IN THE UNIT OF THE CANVAS (px), so the screen
// (`lib/uplotPolyShapes.ts`) and the export (`calc/figure_shape_path.py`, in display px) draw one path. `tests/fixtures/wire/shape_path.json`
// pins both to the same segments, end tangents and thinning.
//
// A curve is ONE uniform Catmull-Rom spline through the points (its ends repeat their own point), written as cubic Beziers so that
// the canvas (`bezierCurveTo`) and matplotlib (`Path.CURVE4`) draw exactly the same curve, whatever they sample.
import type { Shape } from "./types";

export type Pt = readonly [number, number];
export type PolyKind = "polyline" | "polygon" | "curve" | "freehand";
export type Seg =
  | { t: "M" | "L"; p: Pt }
  | { t: "C"; c1: Pt; c2: Pt; p: Pt }
  | { t: "Z" };

export const POLY_KINDS: readonly PolyKind[] = ["polyline", "polygon", "curve", "freehand"];
export const isPolyKind = (k: string | null | undefined): k is PolyKind => POLY_KINDS.includes(k as PolyKind);
/** The fewest points that make the shape (a polygon needs an inside). */
export const minPoints = (k: PolyKind): number => (k === "polygon" ? 3 : 2);
/** The most points a shape keeps: a long freehand stroke is thinned to this at most (`thinStroke`). */
export const MAX_POINTS = 300;

/** The path of `pts` as segments: lines for a polyline, a freehand stroke and a polygon (closed), Beziers for a curve. */
export function pathSegments(kind: PolyKind, pts: readonly Pt[]): Seg[] {
  if (pts.length === 0) return [];
  const out: Seg[] = [{ t: "M", p: pts[0]! }];
  if (kind === "curve" && pts.length > 2) {
    for (let i = 0; i < pts.length - 1; i++) {
      const [p0, p1, p2, p3] = [pts[Math.max(i - 1, 0)]!, pts[i]!, pts[i + 1]!, pts[Math.min(i + 2, pts.length - 1)]!];
      out.push({
        t: "C",
        c1: [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6],
        c2: [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6],
        p: p2,
      });
    }
    return out;
  }
  for (let i = 1; i < pts.length; i++) out.push({ t: "L", p: pts[i]! });
  if (kind === "polygon") out.push({ t: "Z" });
  return out;
}

/** The two ends of an open path with the point each is approached from (the head's direction): `tip` is the end, `from` the
 *  previous point, or the last control point of a Bezier when that is not the end itself. Null for an empty path. */
export function pathEnds(segs: readonly Seg[]): { start: { tip: Pt; from: Pt }; end: { tip: Pt; from: Pt } } | null {
  const first = segs[0];
  if (!first || first.t !== "M" || segs.length < 2) return null;
  const nxt = segs[1]!;
  const awayFrom = nxt.t === "C" ? (same(nxt.c1, first.p) ? nxt.c2 : nxt.c1) : nxt.t === "L" ? nxt.p : first.p;
  const last = segs[segs.length - 1]!;
  if (last.t === "Z" || last.t === "M") return null;
  const before = segs[segs.length - 2]!;
  const prevPt = last.t === "C" ? (same(last.c2, last.p) ? last.c1 : last.c2) : "p" in before ? before.p : last.p;
  return { start: { tip: first.p, from: awayFrom }, end: { tip: last.p, from: prevPt } };
}
const same = (a: Pt, b: Pt): boolean => a[0] === b[0] && a[1] === b[1];

/** A freehand stroke in canvas px thinned for storage: points closer than `minGap` to the one kept before are dropped, and a stroke
 *  still over `max` points is simplified (Douglas-Peucker at a growing tolerance) until it fits. The two ends always stay. */
export function thinStroke(pts: readonly Pt[], minGap = 2, max = MAX_POINTS): Pt[] {
  const kept: Pt[] = [];
  for (const p of pts) {
    const q = kept[kept.length - 1];
    if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) >= minGap) kept.push(p);
  }
  const last = pts[pts.length - 1];
  if (last && kept.length > 1 && !same(kept[kept.length - 1]!, last)) kept[kept.length - 1] = last;
  let tol = 0.5;
  let out = kept;
  while (out.length > max) {
    out = simplify(kept, tol);
    tol *= 1.5;
  }
  return out;
}

function simplify(pts: readonly Pt[], tol: number): Pt[] {
  const keep = new Array<boolean>(pts.length).fill(false);
  keep[0] = keep[pts.length - 1] = true;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    let worst = -1;
    let far = tol;
    for (let i = a + 1; i < b; i++) {
      const d = distToSegment(pts[i]!, pts[a]!, pts[b]!);
      if (d > far) [worst, far] = [i, d];
    }
    if (worst >= 0) {
      keep[worst] = true;
      stack.push([a, worst], [worst, b]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

/** Distance from `p` to the segment `a`-`b`. */
export function distToSegment(p: Pt, a: Pt, b: Pt): number {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

/** The points of a shape that has any, else its two ends: the one reader every consumer goes through. */
export function shapePts(s: Pick<Shape, "pts" | "x1" | "y1" | "x2" | "y2">): [number, number][] {
  return s.pts && s.pts.length >= 2 ? s.pts : [[s.x1, s.y1], [s.x2, s.y2]];
}

/** The segments as a polyline of canvas points for hit testing (Beziers sampled in 12 steps). */
export function flatten(segs: readonly Seg[]): Pt[] {
  const out: Pt[] = [];
  let cur: Pt | null = null;
  for (const s of segs) {
    if (s.t === "M" || s.t === "L") out.push((cur = s.p));
    else if (s.t === "C" && cur) {
      for (let i = 1; i <= 12; i++) {
        const t = i / 12;
        const m = 1 - t;
        out.push([
          m * m * m * cur[0] + 3 * m * m * t * s.c1[0] + 3 * m * t * t * s.c2[0] + t * t * t * s.p[0],
          m * m * m * cur[1] + 3 * m * m * t * s.c1[1] + 3 * m * t * t * s.c2[1] + t * t * t * s.p[1],
        ]);
      }
      cur = s.p;
    }
  }
  return out;
}

/** Whether canvas point `p` lies inside the closed polygon `poly` (even-odd). */
export function insidePolygon(p: Pt, poly: readonly Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [a, b] = [poly[i]!, poly[j]!];
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}
