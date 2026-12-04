// A 2-D map's kind (colours, contour lines, filled contours), its contour levels and its lines (`MapLook.kind`, `.levels`,
// `.lines`), with the validation of a saved value and the ONE resolution of them into the level list both renderers draw:
// the canvas (`components/Stage/mapContourPaint.ts`) and the export (`calc/figure_map_contour.py`, which receives the
// resolved list, never the rules), so the isolines and the band edges are the same numbers on screen and in the figure.
// Pure and lazy, like `mapLook.ts`.

import { contourLevels, type LevelScale } from "./contour";
import { formatCellValue } from "./cellLabels";
import { dashPattern, validDashList } from "./dashList";

export const MAP_KINDS = ["heat", "heatLines", "filled", "filledLines", "lines"] as const;
export type MapKind = (typeof MAP_KINDS)[number];

export interface MapLevelsLook {
  /** How the major levels are given: a count, from / to / step, or a typed list. Absent = a count. */
  mode?: "count" | "step" | "list";
  count?: number;
  from?: number;
  to?: number;
  step?: number;
  list?: number[];
  /** Extra levels between two major ones (0 to 9). */
  minor?: number;
  /** Spacing of a count's levels and of the minor ones. Absent = follow the colour scale (log on a log scale). */
  scale?: LevelScale;
}

export interface MapLinesLook {
  /** One colour for every line; absent = the ink (over colours) or the palette (lines only). */
  colour?: string;
  /** Colour each line from the palette at its level (when no `colour`). */
  palette?: boolean;
  /** Width in points of a major line (a minor one is half, every n-th one double). */
  width?: number;
  dash?: string;
  dashList?: number[];
  /** Every n-th major line is thicker (0 = none). */
  every?: number;
  labels?: boolean;
  digits?: number;
  /** Label size in CSS px. */
  size?: number;
  labelColour?: string;
}

export const LINE_WIDTH_RANGE = [0.25, 6] as const;
export const LEVEL_COUNT_RANGE = [2, 200] as const;
export const MAX_LEVELS = 400;
export const MAX_MINOR = 9;
export const EVERY_RANGE = [2, 20] as const;
export const LABEL_SIZE_RANGE = [6, 40] as const;
export const DEFAULT_LINE_WIDTH = 1;
export const DEFAULT_LABEL_PX = 10;
export const DEFAULT_LABEL_DIGITS = 3;
export const MAX_BAR_TICKS = 8;

const HEX = /^#[0-9a-f]{6}$/i;
const hex = (v: unknown): string | undefined => (typeof v === "string" && HEX.test(v) ? v.toLowerCase() : undefined);
const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const within = (v: number | undefined, [lo, hi]: readonly [number, number]): number | undefined => (v === undefined ? undefined : Math.min(hi, Math.max(lo, v)));
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

export const cleanKind = (v: unknown): MapKind | undefined => MAP_KINDS.find((k) => k === v);

export function cleanLevels(raw: unknown): MapLevelsLook | undefined {
  if (!isObj(raw)) return undefined;
  // levels-allowlist: contour levels are numbers on the z axis, not a column's categories
  const list = Array.isArray(raw.list) ? raw.list.slice(0, MAX_LEVELS).filter((v): v is number => num(v) !== undefined) : [];
  const step = num(raw.step);
  const minor = num(raw.minor);
  const out: MapLevelsLook = {
    ...(raw.mode === "count" || raw.mode === "step" || raw.mode === "list" ? { mode: raw.mode } : {}),
    ...(within(num(raw.count), LEVEL_COUNT_RANGE) !== undefined ? { count: Math.round(within(num(raw.count), LEVEL_COUNT_RANGE) as number) } : {}),
    ...(num(raw.from) !== undefined ? { from: num(raw.from) } : {}),
    ...(num(raw.to) !== undefined ? { to: num(raw.to) } : {}),
    ...(step !== undefined && step > 0 ? { step } : {}),
    ...(list.length ? { list: [...new Set(list)].sort((a, b) => a - b) } : {}),
    ...(minor !== undefined && minor >= 1 ? { minor: Math.min(MAX_MINOR, Math.round(minor)) } : {}),
    ...(raw.scale === "linear" || raw.scale === "log" ? { scale: raw.scale } : {}),
  };
  return Object.keys(out).length ? out : undefined;
}

export function cleanLines(raw: unknown): MapLinesLook | undefined {
  if (!isObj(raw)) return undefined;
  // a kind the dash table has (a custom one with a valid list); "solid" is no dash
  const dash = typeof raw.dash === "string" && dashPattern(raw.dash, raw.dashList) !== undefined ? raw.dash : undefined;
  const digits = num(raw.digits);
  const every = num(raw.every);
  const width = within(num(raw.width), LINE_WIDTH_RANGE);
  const out: MapLinesLook = {
    ...(hex(raw.colour) ? { colour: hex(raw.colour) } : {}),
    ...(raw.palette === true ? { palette: true } : {}),
    ...(width !== undefined && width !== DEFAULT_LINE_WIDTH ? { width } : {}),
    ...(dash && (dash !== "custom" || validDashList(raw.dashList)) ? { dash } : {}),
    ...(dash === "custom" && validDashList(raw.dashList) ? { dashList: [...(raw.dashList as number[])] } : {}),
    ...(every !== undefined && every >= EVERY_RANGE[0] ? { every: Math.min(EVERY_RANGE[1], Math.round(every)) } : {}),
    ...(raw.labels === true ? { labels: true } : {}),
    ...(digits !== undefined ? { digits: Math.max(0, Math.min(8, Math.round(digits))) } : {}),
    ...(within(num(raw.size), LABEL_SIZE_RANGE) !== undefined ? { size: within(num(raw.size), LABEL_SIZE_RANGE) } : {}),
    ...(hex(raw.labelColour) ? { labelColour: hex(raw.labelColour) } : {}),
  };
  return Object.keys(out).length ? out : undefined;
}

/** What both renderers draw: the effective kind, every level (data units) with its tier (0 minor, 1 major, 2 thick), the
 *  line style and the label texts (majors only; "" for the rest). */
export interface ResolvedContours {
  kind: MapKind;
  levels: number[];
  tiers: number[];
  colour: string | null;
  palette: boolean;
  width: number;
  /** The dash of each line in points, by its tier's width (the dash table grows the newer kinds with the width); null = solid. */
  dashes: (number[] | null)[];
  /** Line opacity (the old Contour toggle draws its lines at 0.8). */
  alpha: number;
  /** The edges of the filled bands, the data's own lowest and highest value included (so nothing is left blank); null when no fill. */
  fill: number[] | null;
  /** The major levels a band bar is ticked at, thinned to at most `MAX_BAR_TICKS`. */
  majors: number[];
  labels: { texts: string[]; sizePx: number; colour: string | null } | null;
}

function majors(look: MapLevelsLook | undefined, zMin: number, zMax: number, scale: LevelScale, count: number): number[] {
  const mode = look?.mode ?? "count";
  if (mode === "list") return look?.list ?? [];
  if (mode === "step") {
    const step = look?.step;
    const from = look?.from ?? zMin;
    const to = look?.to ?? zMax;
    if (step === undefined || !(step > 0) || !Number.isFinite(from) || !Number.isFinite(to) || to < from) return [];
    const n = Math.min(MAX_LEVELS, Math.floor((to - from) / step + 1e-9) + 1);
    return Array.from({ length: n }, (_, i) => Number((from + i * step).toPrecision(12)));
  }
  try {
    return contourLevels(zMin, zMax, look?.count ?? count, scale);
  } catch {
    return [];
  }
}

/** The kind, levels and lines of a look, or null when it names no kind (the map then keeps its Contour toggle as it was).
 *  `legacy` is the app-wide Contour card's count and spacing, the defaults of a look that sets neither. */
type Lv = { v: number; major: boolean; idx: number };

export function resolveContours(
  look: { kind?: MapKind; levels?: MapLevelsLook; lines?: MapLinesLook } | undefined,
  legacy: { count: number; scale: LevelScale },
  zMin: number | null,
  zMax: number | null,
  logZ: boolean,
): ResolvedContours | null {
  if (!look?.kind) return null;
  const hasLines = look.kind === "heatLines" || look.kind === "filledLines" || look.kind === "lines";
  const fills = look.kind === "filled" || look.kind === "filledLines";
  const lo = zMin ?? Number.NaN;
  const hi = zMax ?? Number.NaN;
  const lv = look.levels;
  const scale: LevelScale = lv?.scale ?? (logZ ? "log" : legacy.scale);
  // levels-allowlist: contour levels are numbers on the z axis, not a column's categories
  let big = [...new Set(majors(lv, lo, hi, scale, legacy.count).filter((v) => Number.isFinite(v) && (!logZ || v > 0)))].sort((a, b) => a - b);
  const minor = lv?.minor ?? 0;
  let all: Lv[] = big.map((v, idx) => ({ v, major: true, idx }));
  if (minor > 0 && big.length > 1 && big.length * (minor + 1) <= MAX_LEVELS) {
    all = [];
    big.forEach((v, idx) => {
      all.push({ v, major: true, idx });
      const next = big[idx + 1];
      if (next === undefined) return;
      for (let k = 1; k <= minor; k++) all.push({ v: scale === "log" && v > 0 ? v * (next / v) ** (k / (minor + 1)) : v + ((next - v) * k) / (minor + 1), major: false, idx });
    });
  }
  big = big.slice(0, MAX_LEVELS);
  all = all.slice(0, MAX_LEVELS);
  const ln = look.lines;
  const every = ln?.every ?? 0;
  const tierOf = (l: Lv) => (!l.major ? 0 : every >= 2 && l.idx % every === every - 1 ? 2 : 1);
  // the band bar is ticked at every major level, the data's extremes included
  const majorValues = all.filter((l) => l.major).map((l) => l.v);
  // a line at the data's own lowest or highest value is no contour (matplotlib traces the plateau, d3 nothing): none is drawn
  const inside = (v: number) => !(Number.isFinite(lo) && v - lo <= 1e-9 * Math.max(1, Math.abs(lo))) && !(Number.isFinite(hi) && hi - v <= 1e-9 * Math.max(1, Math.abs(hi)));
  const drawn = all.filter((l) => inside(l.v));
  const tiers = drawn.map(tierOf);
  const levels = drawn.map((l) => l.v);
  const fill = hasFill(look.kind) ? fillEdges(all.map((l) => l.v), zMin, zMax) : null;
  // a fill needs a level and a range to fill: without them the map keeps its colours (and its lines, if it has them)
  const kind: MapKind = fills && !fill ? (hasLines ? "heatLines" : "heat") : look.kind;
  const digits = ln?.digits ?? DEFAULT_LABEL_DIGITS;
  const kindLines = hasLinesOf(kind);
  const width = ln?.width ?? DEFAULT_LINE_WIDTH;
  const stride = Math.max(1, Math.ceil(majorValues.length / MAX_BAR_TICKS));
  return {
    kind,
    levels,
    tiers,
    colour: ln?.colour ?? null,
    palette: ln?.colour === undefined && (ln?.palette === true || kind === "lines"),
    width,
    dashes: tiers.map((t) => (ln?.dash ? (dashPattern(ln.dash, ln.dash === "custom" ? ln.dashList : undefined, tierWidth(width, t)) ?? null) : null)),
    alpha: 1,
    fill: hasFill(kind) ? fill : null,
    majors: majorValues.filter((_, i) => i % stride === 0),
    labels: hasLines && ln?.labels === true && kindLines ? { texts: drawn.map((l) => (l.major ? formatCellValue(l.v, "general", digits) : "")), sizePx: ln?.size ?? DEFAULT_LABEL_PX, colour: ln?.labelColour ?? null } : null,
  };
}

/** The band edges of a fill: the levels, with the data's lowest value before the first and its highest after the last
 *  when they lie beyond it (one more band on each side, so no cell with data is left blank); null with no level or range. */
function fillEdges(levels: readonly number[], zMin: number | null, zMax: number | null): number[] | null {
  if (!levels.length || zMin === null || zMax === null || !Number.isFinite(zMin) || !Number.isFinite(zMax)) return null;
  // an extreme only counts as beyond a level when it is by more than rounding (10 ** log10(z) is not exactly z)
  const beyond = (a: number, b: number) => a - b > 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
  const edges = [...(beyond(levels[0], zMin) ? [zMin] : []), ...levels, ...(beyond(zMax, levels[levels.length - 1]) ? [zMax] : [])];
  return edges.length >= 2 ? edges : null;
}

/** What the old Contour toggle draws (no kind saved): the heat map with the card's count of ink lines at 0.8 opacity.
 *  The export draws these lines too (the canvas is unchanged); null when the range gives no level. */
export function legacyContours(count: number, scale: LevelScale, zMin: number | null, zMax: number | null, logZ: boolean): ResolvedContours | null {
  let levels: number[];
  try {
    levels = contourLevels(zMin ?? Number.NaN, zMax ?? Number.NaN, count, scale);
  } catch {
    return null;
  }
  const [lo, hi] = [zMin ?? Number.NaN, zMax ?? Number.NaN];
  // a log colour scale goes out as log10(z); a line at the data's own extreme is no contour (see `resolveContours`)
  levels = levels.filter((v) => Number.isFinite(v) && (!logZ || v > 0) && v - lo > 1e-9 * Math.max(1, Math.abs(lo)) && hi - v > 1e-9 * Math.max(1, Math.abs(hi)));
  return levels.length ? { kind: "heatLines", levels, tiers: levels.map(() => 1), colour: null, palette: false, width: 1, dashes: levels.map(() => null), alpha: 0.8, fill: null, majors: [], labels: null } : null;
}

/** A line's width in points by tier (a minor line is half, a thick one double). */
export const tierWidth = (width: number, tier: number): number => width * (tier === 2 ? 2 : tier === 1 ? 1 : 0.5);

export const hasFill = (k: MapKind): boolean => k === "filled" || k === "filledLines";
export const hasLinesOf = (k: MapKind): boolean => k === "heatLines" || k === "filledLines" || k === "lines";
export const hasHeat = (k: MapKind): boolean => k === "heat" || k === "heatLines";
