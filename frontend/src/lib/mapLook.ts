// How a 2-D map's colours and colour bar are drawn beyond the four built-in colormaps (`MapViewState.look`): more named
// palettes, a palette reversed, the user's own list of colour stops, colours under the range, over it and for missing
// cells, a centre value for a diverging palette, and the colour bar's side, size, title, ticks and text.
//
// Every field is an opt-in: an absent `look` (every file saved before it) draws the map exactly as it was drawn, on the
// canvas and in the export. The saved value is untrusted when read (a `.dwk` can be hand-edited): `cleanMapLook` keeps
// what is valid and drops the rest, so a broken value never throws and never draws something other than the default.
// Pure and lazy: only the map stage and its popup import this module; the eager map-view reader keeps the object as it
// found it and `lib/mapViewClean.ts` cleans it at the file boundary.

import type { CellLabelFormat } from "./cellLabelOptions";
import { type CmapSpec, COLORMAPS, type ColormapName, type RGB, sampleColormap } from "./colormap";
import { MORE_PALETTES } from "./colormapMore";
import { cleanKind, cleanLevels, cleanLines, type MapKind, type MapLevelsLook, type MapLinesLook } from "./mapLookContour";
import { reverseBands, stepBandsOf, stepStops } from "./mapPageView";

export interface PaletteStop {
  /** Position along the ramp, 0 (low end) to 1 (high end). */
  at: number;
  /** `#rrggbb`. */
  color: string;
}

export interface MapPaletteLook {
  /** A palette by key (`PALETTE_CHOICES`). The four of `COLORMAPS` are normally `MapViewState.colormap`; named here only to
   *  take the place of an imported page's own colour list. */
  name?: string;
  reverse?: boolean;
  /** The user's own list (two or more stops, ascending): wins over `name` and the colormap. */
  stops?: PaletteStop[];
  /** The value drawn in the palette's middle colour (a diverging palette); absent = the middle of the range. */
  centre?: number;
  /** Colour of cells below the range, above it, and of missing cells; absent = the end colour / no colour. */
  under?: string;
  over?: string;
  bad?: string;
}

export const BAR_SIDES = ["right", "left", "top", "bottom"] as const;
export type BarSide = (typeof BAR_SIDES)[number];

export interface MapBarLook {
  /** Only `false` is stored: a shown bar is the default. */
  show?: boolean;
  side?: BarSide;
  /** Thickness, in percent of the bar's length (5 = the proportions of a matplotlib colour bar). */
  width?: number;
  /** Length, in percent of the plot's side along the bar. */
  length?: number;
  title?: string;
  /** Distance between tick labels, in z units (linear colour scale only). */
  step?: number;
  digits?: number;
  format?: CellLabelFormat;
  /** Tick label size in CSS px (the title is 3 px larger, as on an axis). */
  size?: number;
  bold?: boolean;
  italic?: boolean;
}

export interface MapLook {
  palette?: MapPaletteLook;
  bar?: MapBarLook;
  /** Colours, contour lines or filled contours (`lib/mapLookContour.ts`); absent = the Contour toggle decides. */
  kind?: MapKind;
  levels?: MapLevelsLook;
  lines?: MapLinesLook;
}

export const BAR_DEFAULTS = { show: true, side: "right" as BarSide, width: 5, length: 100 };
export const MAX_STOPS = 64;
export const BAR_WIDTH_RANGE = [1, 50] as const;
export const BAR_LENGTH_RANGE = [10, 100] as const;
export const BAR_SIZE_RANGE = [4, 200] as const;
export const BAR_DIGITS_MAX = 8;

/** The palettes the popup offers, in order: key, label, the colormap it is (the first four live in `COLORMAPS`). */
export const PALETTE_CHOICES: readonly { key: string; label: string; diverging?: boolean; warn?: string }[] = [
  { key: "viridis", label: "Viridis" },
  { key: "plasma", label: "Plasma" },
  { key: "inferno", label: "Inferno" },
  { key: "magma", label: "Magma" },
  { key: "cividis", label: "Cividis (colour-blind safe)" },
  { key: "gray", label: "Gray" },
  { key: "rainbow", label: "Rainbow", warn: "Rainbow bands read as features that are not in the data; prefer viridis or cividis for a figure." },
  { key: "jet", label: "Jet", warn: "Jet has bright false edges and is not grey-safe; prefer viridis or cividis for a figure." },
  { key: "rdbu", label: "RdBu (blue to red)", diverging: true },
  { key: "coolwarm", label: "Coolwarm", diverging: true },
  { key: "pig", label: "PiYG (pink to green)", diverging: true },
  { key: "terrain", label: "Terrain" },
];

const HEX = /^#[0-9a-f]{6}$/i;
const hex = (v: unknown): string | undefined => (typeof v === "string" && HEX.test(v) ? v.toLowerCase() : undefined);
const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const clampTo = (v: number | undefined, [lo, hi]: readonly [number, number]): number | undefined => (v === undefined ? undefined : Math.min(hi, Math.max(lo, v)));
const NAME_KEYS = [...Object.keys(MORE_PALETTES), ...Object.keys(COLORMAPS)];

export const hexOf = ([r, g, b]: RGB): string => `#${[r, g, b].map((c) => Math.round(c).toString(16).padStart(2, "0")).join("")}`;
export const rgbOf = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

function cleanPalette(raw: unknown): MapPaletteLook | undefined {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return undefined;
  const o = raw as Record<string, unknown>;
  const stops = Array.isArray(o.stops)
    ? o.stops
        .slice(0, MAX_STOPS)
        .map((s): PaletteStop | null => {
          const r = typeof s === "object" && s !== null ? (s as Record<string, unknown>) : {};
          const at = num(r.at);
          const color = hex(r.color);
          return at !== undefined && at >= 0 && at <= 1 && color ? { at, color } : null;
        })
        .filter((s): s is PaletteStop => s !== null)
        .sort((a, b) => a.at - b.at)
    : [];
  const out: MapPaletteLook = {
    ...(typeof o.name === "string" && NAME_KEYS.includes(o.name) ? { name: o.name } : {}),
    ...(o.reverse === true ? { reverse: true } : {}),
    ...(stops.length >= 2 ? { stops } : {}),
    ...(num(o.centre) !== undefined ? { centre: num(o.centre) } : {}),
    ...(hex(o.under) ? { under: hex(o.under) } : {}),
    ...(hex(o.over) ? { over: hex(o.over) } : {}),
    ...(hex(o.bad) ? { bad: hex(o.bad) } : {}),
  };
  return Object.keys(out).length ? out : undefined;
}

function cleanBar(raw: unknown): MapBarLook | undefined {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return undefined;
  const o = raw as Record<string, unknown>;
  const digits = num(o.digits);
  const out: MapBarLook = {
    ...(o.show === false ? { show: false } : {}),
    ...(BAR_SIDES.includes(o.side as BarSide) && o.side !== "right" ? { side: o.side as BarSide } : {}),
    ...(clampTo(num(o.width), BAR_WIDTH_RANGE) !== undefined && clampTo(num(o.width), BAR_WIDTH_RANGE) !== BAR_DEFAULTS.width ? { width: clampTo(num(o.width), BAR_WIDTH_RANGE) } : {}),
    ...(clampTo(num(o.length), BAR_LENGTH_RANGE) !== undefined && clampTo(num(o.length), BAR_LENGTH_RANGE) !== BAR_DEFAULTS.length ? { length: clampTo(num(o.length), BAR_LENGTH_RANGE) } : {}),
    ...(typeof o.title === "string" && o.title.trim() ? { title: o.title.slice(0, 200) } : {}),
    ...(num(o.step) !== undefined && (num(o.step) as number) > 0 ? { step: num(o.step) } : {}),
    ...(digits !== undefined ? { digits: Math.max(0, Math.min(BAR_DIGITS_MAX, Math.round(digits))) } : {}),
    ...(o.format === "general" || o.format === "fixed" || o.format === "scientific" ? { format: o.format } : {}),
    ...(clampTo(num(o.size), BAR_SIZE_RANGE) !== undefined ? { size: clampTo(num(o.size), BAR_SIZE_RANGE) } : {}),
    ...(o.bold === true ? { bold: true } : {}),
    ...(o.italic === true ? { italic: true } : {}),
  };
  return Object.keys(out).length ? out : undefined;
}

/** A stored look, or undefined for anything that records no decision (a non-object, an empty one, only invalid fields). */
export function cleanMapLook(raw: unknown): MapLook | undefined {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return undefined;
  const o = raw as Record<string, unknown>;
  const palette = cleanPalette(o.palette);
  const bar = cleanBar(o.bar);
  const kind = cleanKind(o.kind);
  const levels = cleanLevels(o.levels);
  const lines = cleanLines(o.lines);
  const out: MapLook = { ...(palette ? { palette } : {}), ...(bar ? { bar } : {}), ...(kind ? { kind } : {}), ...(levels ? { levels } : {}), ...(lines ? { lines } : {}) };
  return Object.keys(out).length ? out : undefined;
}

/** `views` with every stored look cleaned: the one read boundary, applied by `lib/workspace.ts`. */
export const cleanMapLooks = <V extends { look?: unknown }>(views: Readonly<Record<string, V>>): Record<string, V> =>
  Object.fromEntries(
    Object.entries(views).map(([id, v]) => {
      if (v.look === undefined) return [id, v];
      const { look: stored, ...rest } = v;
      const look = cleanMapLook(stored);
      return [id, look ? { ...rest, look } : rest] as [string, V];
    }),
  );

/** Same value (a fresh object with the same fields is not a change). */
export const sameLook = (a: MapLook | undefined, b: MapLook | undefined): boolean => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** `n` evenly spaced colours along the user's stops (linear in RGB; before the first stop and after the last, its colour). */
export function expandStops(stops: readonly PaletteStop[], n = 256): RGB[] {
  const pts = stops.map((s) => ({ at: s.at, rgb: rgbOf(s.color) }));
  return Array.from({ length: n }, (_, i) => {
    const t = i / (n - 1);
    if (t <= pts[0].at) return pts[0].rgb;
    const last = pts[pts.length - 1];
    if (t >= last.at) return last.rgb;
    let k = 0;
    while (pts[k + 1].at < t) k++;
    const a = pts[k];
    const b = pts[k + 1];
    const f = b.at === a.at ? 0 : (t - a.at) / (b.at - a.at);
    return [0, 1, 2].map((c) => Math.round(a.rgb[c] + (b.rgb[c] - a.rgb[c]) * f)) as RGB;
  });
}

/** The stops of a built-in or extra palette. */
export const stopsOfName = (name: string): readonly RGB[] | undefined => (name in COLORMAPS ? COLORMAPS[name as ColormapName] : MORE_PALETTES[name]);

/** The ramp a map paints with: the user's own stops, else the named extra palette, else what the map drew before (the
 *  chosen colormap, or an imported page's own colour list while the default is chosen), then reversed on request. With
 *  no palette decision this is the value passed in, so an untouched map keeps its exact ramp. */
export function resolveCmap(colormap: ColormapName, page: readonly RGB[] | null, look: MapPaletteLook | undefined): CmapSpec {
  const base: CmapSpec = look?.stops ? expandStops(look.stops) : look?.name && stopsOfName(look.name) ? [...(stopsOfName(look.name) as RGB[])] : page && colormap === "viridis" ? page : colormap;
  if (!look?.reverse) return base;
  const bands = stepBandsOf(base);
  return bands ? stepStops(reverseBands(bands)) : [...(typeof base === "string" ? COLORMAPS[base] : base)].reverse();
}

/** The colour at ramp position `t` as the canvas paints it. */
export const rampColour = (cmap: CmapSpec, t: number): RGB => sampleColormap(typeof cmap === "string" ? COLORMAPS[cmap] : cmap, t);

/** What the heatmap paints besides the ramp. */
export interface PaintLook {
  under: RGB | null;
  over: RGB | null;
  bad: RGB | null;
  centre: number | null;
}

/** The under / over / missing colours and the centre, or null when none is set (the canvas then paints as before). */
export function paintLook(p: MapPaletteLook | undefined): PaintLook | null {
  if (!p || (p.under === undefined && p.over === undefined && p.bad === undefined && p.centre === undefined)) return null;
  return { under: p.under ? rgbOf(p.under) : null, over: p.over ? rgbOf(p.over) : null, bad: p.bad ? rgbOf(p.bad) : null, centre: p.centre ?? null };
}

/** Position on the ramp of value `v` over [lo, hi] with `centre` at the ramp's middle (two linear halves; log scale: on
 *  the logarithms, centre and range alike). Null for a value a log scale cannot place. A centre outside (lo, hi) is
 *  ignored, as the export's `TwoSlopeNorm` needs it inside. Not clamped: below 0 / above 1 is under / over the range. */
export function rampPosition(v: number, lo: number, hi: number, log: boolean, centre: number | null): number | null {
  if (!Number.isFinite(v)) return null;
  if (log && v <= 0) return null;
  const g = (x: number) => (log ? Math.log(x) : x);
  if (log ? lo <= 0 || hi <= lo : hi <= lo) return 0;
  const [a, b, x] = [g(lo), g(hi), g(v)];
  if (centre === null || !(centre > lo && centre < hi)) return (x - a) / (b - a);
  const c = g(centre);
  return x <= c ? (0.5 * (x - a)) / (c - a) : 0.5 + (0.5 * (x - c)) / (b - c);
}

/** The colour bar's settings with every default filled in; undefined when no bar option is saved (the legacy bar). */
export interface ResolvedBar {
  show: boolean;
  side: BarSide;
  width: number;
  length: number;
  title: string | null;
  step: number | null;
  digits: number | null;
  format: CellLabelFormat | null;
  size: number | null;
  bold: boolean;
  italic: boolean;
}

export function resolveBar(b: MapBarLook | undefined): ResolvedBar | undefined {
  if (!b) return undefined;
  return {
    show: b.show !== false,
    side: b.side ?? BAR_DEFAULTS.side,
    width: b.width ?? BAR_DEFAULTS.width,
    length: b.length ?? BAR_DEFAULTS.length,
    title: b.title ?? null,
    step: b.step ?? null,
    digits: b.digits ?? null,
    format: b.format ?? null,
    size: b.size ?? null,
    bold: b.bold === true,
    italic: b.italic === true,
  };
}

/** The imported page's own colour list when the map draws it: while the default colormap is chosen and the look names no
 *  palette, no stops of its own and no reversal (then the list is rebuilt reversed or replaced, not drawn as it is). */
export function pagePaletteInUse(colormap: ColormapName, page: readonly RGB[] | null | undefined, look: MapLook | undefined): readonly RGB[] | undefined {
  if (!page || colormap !== "viridis" || look?.palette?.name || look?.palette?.stops) return undefined;
  // a reversed ramp goes out as the look's own stops; reversed bands stay the page's scale (their stops are too many)
  const bands = stepBandsOf(page);
  if (!look?.palette?.reverse) return page;
  return bands ? stepStops(reverseBands(bands)) : undefined;
}

/** The colour the canvas paints for value `v` over [lo, hi]: the ramp at its position (centre applied), the under / over
 *  colour beyond an end, the missing colour for a value a log scale cannot place; null = no colour (transparent). */
export function paintRgb(v: number | null, lo: number, hi: number, log: boolean, cmap: CmapSpec, paint: PaintLook | null): RGB | null {
  const t = v === null ? null : rampPosition(v, lo, hi, log, paint?.centre ?? null);
  if (t === null || v === null) return paint?.bad ?? null;
  if (v < lo && paint?.under) return paint.under;
  if (v > hi && paint?.over) return paint.over;
  return rampColour(cmap, t);
}

export const MPL_CMAP: Record<string, string> = {
  viridis: "viridis", magma: "magma", gray: "gray", rdbu: "RdBu_r", plasma: "plasma", inferno: "inferno", cividis: "cividis",
  rainbow: "rainbow", jet: "jet", coolwarm: "coolwarm", pig: "PiYG", terrain: "terrain",
};

/** matplotlib's name for palette `key`, reversed on request (`name` <-> `name_r`). */
export function mplName(key: string, reverse: boolean): string {
  const base = MPL_CMAP[key] ?? "viridis";
  return !reverse ? base : base.endsWith("_r") ? base.slice(0, -2) : `${base}_r`;
}
