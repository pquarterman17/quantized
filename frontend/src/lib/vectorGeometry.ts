// Vector curves (plan item 55, Origin's XYXY and XYAM plots): the validation of a saved `SeriesStyle.vectors` and the one rule that
// turns an angle and a magnitude into an arrow. Pure and lazy (the marks chunk and the export request builder); its export twin is
// `calc/figure_vectors.py`, and `tests/fixtures/wire/vectors.json` pins both to the same ends.
//
// XYAM is read as Origin draws it (F-232, specimen `vector/xyam`, tree nodes `Vector/Multiplier`, `Vector/AngleUnits`,
// `Vector/Position`): the angle runs counter-clockwise from +X, and the arrow is `magnitude x multiplier` POINTS long on the page,
// not data units. So the default space is "screen": the arrow keeps its length and its angle on a log axis or after a zoom.
// "data" is the other reading (a displacement in data units), offered because a field of data-unit components wants it.
import type { SeriesStyle, VectorSpec } from "./seriesStyleTypes";

/** The longest arrow of an automatic factor, in points (Origin's own automatic rule is one specimen, F-232: not copied). */
export const AUTO_LONGEST_PT = 40;
const CMAPS = ["viridis", "magma", "gray", "rdbu"] as const;
const HEADS = ["tri", "bar", "sq", "ci", "di"] as const;

export type VectorLook = Required<Pick<VectorSpec, "form" | "unit" | "space" | "anchor" | "width" | "head" | "headLen" | "headWid" | "open" | "cmap">> &
  Pick<VectorSpec, "x2" | "y2" | "angle" | "mag" | "colorBy"> & { factor: number | "auto" };

const col = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0 && v < 100000;
const within = (v: unknown, lo: number, hi: number, dflt: number): number =>
  typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi ? v : dflt;

/** The validated vector spec of `style`, every default filled in, or null (none, or its columns are not valid). A value this
 *  build cannot read is unset, never a guess; the export's `read_vectors` accepts exactly the same. */
export function readVectors(style: SeriesStyle | undefined): VectorLook | null {
  const v = style?.vectors as Partial<Record<keyof VectorSpec, unknown>> | undefined;
  if (!v || typeof v !== "object") return null;
  const xy = v.form === "xyxy" && col(v.x2) && col(v.y2);
  const am = v.form === "xyam" && col(v.angle) && col(v.mag);
  if (!xy && !am) return null;
  const space = v.space === "data" ? "data" : "screen";
  const f = v.factor;
  const factor = f === "auto" && space === "screen" ? "auto" : within(f, 1e-12, 1e12, 1);
  const pick = <T extends string>(x: unknown, all: readonly T[], d: T): T => (all.includes(x as T) ? (x as T) : d);
  return {
    form: v.form as "xyxy" | "xyam",
    ...(xy ? { x2: v.x2 as number, y2: v.y2 as number } : { angle: v.angle as number, mag: v.mag as number }),
    unit: v.unit === "rad" ? "rad" : "deg",
    space,
    factor: f === undefined && space === "screen" ? "auto" : factor,
    anchor: pick(v.anchor, ["start", "centre", "end"], "start"),
    width: within(v.width, 0.25, 20, 1.5),
    head: pick(v.head, HEADS, "tri"),
    headLen: within(v.headLen, 1, 60, 9),
    headWid: within(v.headWid, 1, 60, 6),
    open: v.open === true,
    cmap: pick(v.cmap, CMAPS, "viridis"),
    ...(col(v.colorBy) ? { colorBy: v.colorBy } : {}),
  };
}

/** The factor to multiply a magnitude by: the number, or for "auto" the one that makes the longest finite magnitude `AUTO_LONGEST_PT`. */
export function vectorFactor(look: Pick<VectorLook, "factor">, longest: number): number {
  return look.factor === "auto" ? (longest > 0 ? AUTO_LONGEST_PT / longest : 1) : look.factor;
}

/** The shift of an arrow's start from its anchor point, as a multiple of the arrow itself: 0 start, -1/2 centre, -1 end. */
export const ANCHOR_SHIFT = { start: 0, centre: -0.5, end: -1 } as const;

/** One XYAM arrow in display space: from `p` (the anchor's pixels, y down), the angle `a` (counter-clockwise from +X, in
 *  `unit`), the length `len` in points and `k` pixels per point. Returns [start, end], or null for a non-finite input. */
export function screenArrow(p: readonly [number, number], a: number, len: number, unit: "deg" | "rad", anchor: keyof typeof ANCHOR_SHIFT, k: number): [[number, number], [number, number]] | null {
  const th = unit === "deg" ? (a * Math.PI) / 180 : a;
  const [dx, dy] = [len * k * Math.cos(th), -len * k * Math.sin(th)];
  const s = ANCHOR_SHIFT[anchor];
  const out: [[number, number], [number, number]] = [[p[0] + s * dx, p[1] + s * dy], [p[0] + (1 + s) * dx, p[1] + (1 + s) * dy]];
  return out.flat().every(Number.isFinite) ? out : null;
}

/** One XYAM arrow in DATA space: the displacement `len` (data units) at angle `a`; returns the start and end data points. */
export function dataArrow(p: readonly [number, number], a: number, len: number, unit: "deg" | "rad", anchor: keyof typeof ANCHOR_SHIFT): [[number, number], [number, number]] | null {
  const th = unit === "deg" ? (a * Math.PI) / 180 : a;
  const [dx, dy] = [len * Math.cos(th), len * Math.sin(th)];
  const s = ANCHOR_SHIFT[anchor];
  const out: [[number, number], [number, number]] = [[p[0] + s * dx, p[1] + s * dy], [p[0] + (1 + s) * dx, p[1] + (1 + s) * dy]];
  return out.flat().every(Number.isFinite) ? out : null;
}
