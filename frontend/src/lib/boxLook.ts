// The look of the boxes of a statistics box plot (plan item 53, S5-S8, S10, S14-S18): style, fill, border, median and whisker lines, the
// symbols for outliers, mean, median and up to four percentiles, and the width of a box and the gap between groups. Saved on
// `StatMarks.seriesLooks` of the box mode (`statMarks.box.seriesLooks`, the place a bar chart keeps its own series looks), KEYED BY THE
// LEVEL'S NAME (the box's label), with the key `*` for every group. A level that is really called `*` (or `**`, ...) is stored with one more
// star (`levelKey`), so the key `*` can only mean "all groups". Every key is optional; absent = the plot as it was drawn before.
//
// The screen (`Stage/statBoxLookPaint.ts`) and the export (`calc/figure_box_look.py`) read ONE resolved wire object per group
// (`boxLooksWire`: every colour a hex, every width in points), and the outline of a glyph is `lib/boxGlyph.ts` (twin
// `calc/figure_box_glyph.py`), pinned by `tests/fixtures/wire/box_glyph.json`. Lazy-only: the eager sanitizer holds the object as saved
// and this module validates it where it is read (`statMarks.resolveStatMarks`).
//
// FORWARD COMPATIBILITY: the key is `seriesLooks`, SAFE-DROP (see `workspaceForwardCompatStat.ts`): v0.46.0 keeps listed keys only.

import { DASH_KINDS } from "./dashListUi";
import { dashPattern, validDashList } from "./dashList";
import { KIND_OUTLINE } from "./symbolGeometry";
import type { BoxStyle } from "./boxGlyph";
import { cleanConnect, cleanCurve, type ConnectLook, type CurveLook } from "./boxConnect";
import { cleanModeKeys, type ModeLookExtra } from "./statModeLook";

export { BOX_STYLES, type BoxStyle } from "./boxGlyph";

/** The key that means "every group". */
export const ALL_GROUPS = "*";
/** The storage key of a level: its name, except a name made of stars only, which gets one more star (so it never reads as "all groups"). */
export const levelKey = (name: string): string => (/^\*+$/.test(name) ? `*${name}` : name);

/** The symbols a mark may use: the app's marker list (`lib/markerShapes.ts`) and Origin's other kinds (`lib/symbolGeometry.ts`). */
export const MARK_SHAPES: readonly string[] = ["circle", "square", "triangle", "downtriangle", "diamond", "plus", "cross", "star", ...Object.keys(KIND_OUTLINE)];
/** The shapes with no inside: drawn with their edge colour only. */
export const OPEN_MARK_SHAPES: ReadonlySet<string> = new Set(["plus", "cross", "star", "hbar", "vbar"]);

export interface MarkLook {
  on?: boolean;
  shape?: string;
  /** Points across. */
  size?: number;
  /** Fill colour; absent = the box's colour. */
  fill?: string;
  edge?: string;
  /** The symbol's opacity, 0 to 1 (Origin's transparency of an outlier or extreme symbol, F-1160); absent = opaque. */
  opacity?: number;
}
/** Where the raw points of a box stand: over the box, or in a column beside it (left or right). */
export const POINT_PLACES = ["over", "left", "right"] as const;
export type PointPlace = (typeof POINT_PLACES)[number];
export interface PointsLook {
  where?: PointPlace;
  /** The jitter as a share of the spread (0 = on a line); absent = the plot's own jitter width. */
  jitter?: number;
  /** Points across. */
  size?: number;
  shape?: string;
  fill?: string;
  /** Edge colour; absent = the fill's. */
  edge?: string;
  opacity?: number;
}
export type PercentileKey = number | "min" | "max";
export interface PercentileLook extends MarkLook {
  p: PercentileKey;
}

/** The sizes of a look that the file imported, in Origin's points (F-887): a size is Origin's, drawn times the page scale, while it still equals its
 *  value here (`originSizedWire`); one the user changed since is drawn as typed. `markSize` is the one size of the mean and percentile symbols. */
export interface BoxOriginPt {
  edgeWidth?: number;
  medianWidth?: number;
  whiskerWidth?: number;
  capWidth?: number;
  markSize?: number;
  /** The outlier symbol's size (F-925). */
  outlierSize?: number;
  /** The extreme-outlier symbol's size (F-1012). */
  extremeSize?: number;
}

export interface BoxLook extends ModeLookExtra {
  style?: BoxStyle;
  fillColor?: string;
  fillAlpha?: number;
  edgeColor?: string;
  edgeWidth?: number;
  medianColor?: string;
  medianWidth?: number;
  whiskerColor?: string;
  whiskerWidth?: number;
  /** The caps' line width; absent = the whisker's. */
  capWidth?: number;
  /** What the import found, in Origin's points. */
  originPt?: BoxOriginPt;
  whiskerLine?: (typeof DASH_KINDS)[number];
  whiskerDash?: number[];
  /** Cap length in percent of the box width (0 = no caps). */
  capLength?: number;
  /** The box width in percent of its slot. */
  width?: number;
  /** The empty space between groups in percent of a slot (absent: the slots stay evenly spaced). */
  gap?: number;
  outliers?: MarkLook;
  /** The symbol of the outliers beyond 3 IQR of the box (Origin's "Extreme"); absent: they take `outliers` (F-1012). */
  extreme?: MarkLook;
  mean?: MarkLook;
  median?: MarkLook;
  percentiles?: PercentileLook[];
  /** The raw points of the box (shown by the plot's own Points setting): place, jitter, size, shape, colour, opacity. */
  points?: PointsLook;
  /** The connect line over the groups: the PLOT's, read from the "all groups" look only (`lib/boxConnect`). */
  connect?: ConnectLook;
  /** The curve beside this group's box (`lib/boxConnect`). */
  curve?: CurveLook;
}
export type BoxLooks = Record<string, BoxLook>;

export const MAX_LEVELS = 64;
export const MAX_LABEL = 200;
export const MAX_PERCENTILES = 4;
/** The look each part has when the user sets nothing: what the box has always been drawn with, on screen. */
export const BOX_DEFAULTS = { fillAlpha: 0.28, edgeWidth: 1.25, medianWidth: 2, whiskerWidth: 1.25, capLength: 50, width: 60 } as const;

const HEX = /^#[0-9a-fA-F]{6}$/;
const num = (v: unknown, lo: number, hi: number): v is number => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;
const colour = (v: unknown): v is string => typeof v === "string" && HEX.test(v);
const STYLES: readonly unknown[] = ["box", "ibeam", "diamond", "notched"];

function cleanMark(raw: unknown): MarkLook | undefined {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return undefined;
  const o = raw as Record<string, unknown>;
  const out: MarkLook = {};
  if (typeof o.on === "boolean") out.on = o.on;
  if (typeof o.shape === "string" && MARK_SHAPES.includes(o.shape)) out.shape = o.shape;
  if (num(o.size, 1, 30)) out.size = o.size;
  if (colour(o.fill)) out.fill = o.fill.toLowerCase();
  if (colour(o.edge)) out.edge = o.edge.toLowerCase();
  if (num(o.opacity, 0, 1)) out.opacity = o.opacity;
  return Object.keys(out).length ? out : undefined;
}

function cleanPoints(raw: unknown): PointsLook | undefined {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return undefined;
  const o = raw as Record<string, unknown>;
  const out: PointsLook = {};
  if ((POINT_PLACES as readonly unknown[]).includes(o.where)) out.where = o.where as PointPlace;
  if (num(o.jitter, 0, 1)) out.jitter = o.jitter;
  if (num(o.size, 1, 20)) out.size = o.size;
  if (typeof o.shape === "string" && MARK_SHAPES.includes(o.shape)) out.shape = o.shape;
  if (colour(o.fill)) out.fill = o.fill.toLowerCase();
  if (colour(o.edge)) out.edge = o.edge.toLowerCase();
  if (num(o.opacity, 0, 1)) out.opacity = o.opacity;
  return Object.keys(out).length ? out : undefined;
}

const validP = (p: unknown): p is PercentileKey => p === "min" || p === "max" || num(p, 0, 100);

function cleanPercentiles(raw: unknown): PercentileLook[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: PercentileLook[] = [];
  for (const e of raw.slice(0, MAX_PERCENTILES)) {
    const m = cleanMark(e);
    const p = (e as { p?: unknown } | null)?.p;
    if (validP(p)) out.push({ p, ...m });
  }
  return out.length ? out : undefined;
}

const NUMBERS: readonly (readonly [keyof BoxLook, number, number])[] = [
  ["fillAlpha", 0, 1], ["edgeWidth", 0.1, 10], ["medianWidth", 0.1, 10], ["whiskerWidth", 0.1, 10], ["capWidth", 0.1, 10], ["capLength", 0, 100], ["width", 5, 100], ["gap", 0, 300],
];
const ORIGIN_PT_KEYS = ["edgeWidth", "medianWidth", "whiskerWidth", "capWidth", "markSize", "outlierSize", "extremeSize"] as const;

function cleanOriginPt(raw: unknown): BoxOriginPt | undefined {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return undefined;
  const o = raw as Record<string, unknown>;
  const out: BoxOriginPt = {};
  for (const k of ORIGIN_PT_KEYS) {
    const v = o[k];
    if (num(v, k === "markSize" || k === "outlierSize" || k === "extremeSize" ? 1 : 0.1, k === "markSize" || k === "outlierSize" || k === "extremeSize" ? 30 : 10)) out[k] = v;
  }
  return Object.keys(out).length ? out : undefined;
}

const COLOURS = ["fillColor", "edgeColor", "medianColor", "whiskerColor"] as const;

/** One level's look, keeping only the keys that validate (a wrong type, an out-of-range number or an unknown name is dropped). */
export function cleanBoxLook(raw: unknown): BoxLook | undefined {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return undefined;
  const o = raw as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  if (STYLES.includes(o.style)) out.style = o.style;
  for (const k of COLOURS) if (colour(o[k])) out[k] = (o[k] as string).toLowerCase();
  for (const [k, lo, hi] of NUMBERS) if (num(o[k], lo, hi)) out[k] = o[k];
  if (typeof o.whiskerLine === "string" && (DASH_KINDS as readonly string[]).includes(o.whiskerLine)) {
    if (o.whiskerLine !== "custom") out.whiskerLine = o.whiskerLine;
    else if (validDashList(o.whiskerDash)) Object.assign(out, { whiskerLine: "custom", whiskerDash: [...o.whiskerDash] });
  }
  for (const k of ["outliers", "extreme", "mean", "median"] as const) {
    const m = cleanMark(o[k]);
    if (m) out[k] = m;
  }
  const pt = cleanOriginPt(o.originPt);
  if (pt) out.originPt = pt;
  const pcts = cleanPercentiles(o.percentiles);
  if (pcts) out.percentiles = pcts;
  const pts = cleanPoints(o.points);
  if (pts) out.points = pts;
  const connect = cleanConnect(o.connect);
  if (connect) out.connect = connect;
  const curve = cleanCurve(o.curve);
  if (curve) out.curve = curve;
  Object.assign(out, cleanModeKeys(o)); // the violin's, strip's and paired plot's own keys (`lib/statModeLook`)
  return Object.keys(out).length ? (out as BoxLook) : undefined;
}

/** The looks held in a saved `statMarks.box.seriesLooks`; `undefined` when none is left. */
export function normalizeBoxLooks(raw: unknown): BoxLooks | undefined {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return undefined;
  const out: BoxLooks = {};
  for (const [key, entry] of Object.entries(raw).slice(0, MAX_LEVELS)) {
    const look = key.length <= MAX_LABEL ? cleanBoxLook(entry) : undefined;
    if (look) out[key] = look;
  }
  return Object.keys(out).length ? out : undefined;
}

/** The look of the group named `name`: the look of "all groups" with the group's own keys laid over it. */
export function lookOf(looks: BoxLooks | undefined, name: string): BoxLook | undefined {
  if (!looks) return undefined;
  const all = looks[ALL_GROUPS];
  const own = looks[levelKey(name)];
  return all && own ? { ...all, ...own } : (own ?? all);
}

/** The keys that change how the glyph is drawn (the gap between groups moves boxes, the connect line and the curve are drawn beside the
 *  glyph: none of them restyles a box). */
export function hasGlyphLook(look: BoxLook | undefined): look is BoxLook {
  return !!look && Object.keys(look).some((k) => k !== "gap" && k !== "connect" && k !== "curve");
}

// ---- the wire: one resolved object per group ----

export interface MarkWire {
  shape: string;
  size: number;
  fill: string | null;
  edge: string;
  /** The size is Origin's (points of its page): the export draws it times the page scale. */
  origin_pt?: true;
  /** The whole symbol's opacity where below 1 (F-1160). */
  opacity?: number;
}
export interface BoxLookWire {
  style: BoxStyle;
  fill: string;
  fill_alpha: number;
  edge: string;
  edge_width: number;
  median: string;
  median_width: number;
  whisker: string;
  whisker_width: number;
  whisker_dash: number[] | null;
  /** The caps' width where the look sets one (else the whisker's). */
  cap_width?: number;
  /** The widths above that are still Origin's, in its points: the export draws them times the page scale (`calc/figure_page_scale.py`, F-887). */
  origin_sized?: ("edge_width" | "median_width" | "whisker_width" | "cap_width")[];
  /** Half of a cap in percent of the half box width. */
  cap: number;
  /** The box width in slot units (the screen's `slot.halfWidth * 2`). */
  width: number;
  outliers: MarkWire | null;
  /** The mark of the outliers past 3 IQR of the box, or null: they take `outliers` (F-1012). */
  extreme: MarkWire | null;
  mean: MarkWire | null;
  median_mark: MarkWire | null;
  percentiles: (MarkWire & { p: PercentileKey })[];
  /** The raw points' own look, or null: the plot's default points (`jitter`, `size` in points; `opacity` 0 to 1). */
  points: { where: PointPlace; jitter: number; size: number; shape: string; fill: string | null; edge: string; opacity: number } | null;
}

const MARK_DEFAULT: Record<"outliers" | "extreme" | "mean" | "median", { shape: string; size: number }> = {
  outliers: { shape: "circle", size: 5 }, extreme: { shape: "circle", size: 5 }, mean: { shape: "square", size: 6 }, median: { shape: "circle", size: 6 },
};

export function markWire(m: MarkLook | undefined, def: { shape: string; size: number }, base: string, visible: boolean, originSize?: number): MarkWire | null {
  if (!(m?.on ?? visible)) return null;
  const shape = m?.shape ?? def.shape;
  const edge = m?.edge ?? base;
  const own = originSize != null && m?.size === originSize ? { origin_pt: true as const } : {};
  const opacity = m?.opacity != null && m.opacity < 1 ? { opacity: m.opacity } : {};
  return { shape, size: m?.size ?? def.size, fill: OPEN_MARK_SHAPES.has(shape) ? null : (m?.fill ?? base), edge, ...own, ...opacity };
}

/** The line widths of `look` that are still the imported ones (F-887). */
function originSizedWidths(look: BoxLook): NonNullable<BoxLookWire["origin_sized"]> {
  const o = look.originPt;
  if (!o) return [];
  return [
    ...(o.edgeWidth != null && look.edgeWidth === o.edgeWidth ? ["edge_width" as const] : []),
    ...(o.medianWidth != null && look.medianWidth === o.medianWidth ? ["median_width" as const] : []),
    ...(o.whiskerWidth != null && look.whiskerWidth === o.whiskerWidth ? ["whisker_width" as const] : []),
    ...(o.capWidth != null && look.capWidth === o.capWidth ? ["cap_width" as const] : []),
  ];
}

/** The raw points' wire object: the unset parts are what the plot draws its points with (a 4 pt circle in the box's colour at 55 % opacity). */
export function pointsWire(p: PointsLook, base: string, jitter: number): NonNullable<BoxLookWire["points"]> {
  const shape = p.shape ?? "circle";
  return { where: p.where ?? "over", jitter: p.jitter ?? jitter, size: p.size ?? 4, shape, fill: OPEN_MARK_SHAPES.has(shape) ? null : (p.fill ?? base), edge: p.edge ?? p.fill ?? base, opacity: p.opacity ?? 0.55 };
}

/** The wire object of a group drawn in `base` (a hex): every unset part takes the screen's long-standing default. `outliersShown`: the
 *  plot's own points setting shows outliers, so the group's outlier symbol is on unless the look says otherwise. */
export function boxLookWire(look: BoxLook, base: string, outliersShown: boolean, jitter = 0.7): BoxLookWire {
  const D = BOX_DEFAULTS;
  const width = (look.width ?? D.width) / 100;
  const edgeW = look.edgeWidth ?? D.edgeWidth;
  const whiskerWidth = look.whiskerWidth ?? D.whiskerWidth;
  const dash = dashPattern(look.whiskerLine, look.whiskerDash, whiskerWidth);
  const sized = originSizedWidths(look);
  const pt = look.originPt?.markSize;
  return {
    style: look.style ?? "box",
    fill: look.fillColor ?? base,
    fill_alpha: look.fillAlpha ?? D.fillAlpha,
    edge: look.edgeColor ?? base,
    edge_width: edgeW,
    median: look.medianColor ?? base,
    median_width: look.medianWidth ?? D.medianWidth,
    whisker: look.whiskerColor ?? base,
    whisker_width: whiskerWidth,
    whisker_dash: dash && dash.length ? dash : null,
    ...(look.capWidth != null ? { cap_width: look.capWidth } : {}),
    ...(sized.length ? { origin_sized: sized } : {}),
    cap: look.capLength ?? D.capLength,
    width,
    outliers: markWire(look.outliers, MARK_DEFAULT.outliers, base, outliersShown, look.originPt?.outlierSize),
    extreme: look.extreme ? markWire(look.extreme, MARK_DEFAULT.extreme, base, outliersShown, look.originPt?.extremeSize) : null,
    mean: markWire(look.mean, MARK_DEFAULT.mean, base, false, pt),
    median_mark: markWire(look.median, MARK_DEFAULT.median, base, false),
    points: look.points ? pointsWire(look.points, base, jitter) : null,
    percentiles: (look.percentiles ?? []).flatMap((p) => {
      const w = markWire(p, typeof p.p === "number" ? { shape: "cross", size: 6 } : { shape: "hbar", size: 8 }, base, false, pt);
      return w ? [{ ...w, p: p.p }] : [];
    }),
  };
}

/** The export's `box_looks`: one wire object per plotted group (null where the group has no glyph look), or `undefined` when none has. */
export function boxLooksWire(looks: BoxLooks | undefined, labels: readonly string[], bases: readonly string[], outliersShown: boolean, jitter = 0.7): (BoxLookWire | null)[] | undefined {
  if (!looks) return undefined;
  const rows = labels.map((label, i) => {
    const look = lookOf(looks, label);
    return hasGlyphLook(look) ? boxLookWire(look, bases[i] ?? "#000000", outliersShown, jitter) : null;
  });
  return rows.some(Boolean) ? rows : undefined;
}

/** The nominal width of a box in percent of its slot, the one the width field starts from. */
export const DEFAULT_WIDTH = BOX_DEFAULTS.width;

/** Do the looks ask for a percentile symbol, a curve, or a connect line of percentiles or points (which need the group's raw values, not only its box statistics)? */
export const looksNeedValues = (looks: BoxLooks | undefined): boolean =>
  Object.values(looks ?? {}).some((l) => !!l.percentiles?.length || !!l.curve || l.connect?.what === "percentile" || l.connect?.what === "points");
