// "Color by column" beyond the four colormaps (wave 53, Origin's Symbol > Color Map): every palette of the map module
// (`lib/mapLook.ts`: the named ones, the user's own stops, reversed), a fixed minimum and maximum, a number of levels, and the
// colours above the range, below it and for a missing value, plus the key's title and whether it shows.
//
// ONE resolved object, `ResolvedColorScale`, is what the canvas paints (`colorscatterPaint.colorScatterFill`) and what the colour key
// draws; the export is sent the SAME choices as `colorScaleWire` (33 evenly spaced stops of the ramp, as hex) and applies the same
// rule in `calc/figure_color_scale.py`: `tests/fixtures/wire/color_scale.json` pins both ends (`colorScaleFixture.test.ts`).
// A style with no `colorScale` never reaches this module: it is drawn by the older named-colormap rule, to the pixel.
//
// Lazy (the marks chunk and the export builders). A saved value is validated where it is read (`cleanColorScale`).

import { type CmapSpec, type ColormapName, type RGB, sampleColormap } from "./colormap";
import { cleanMapLook, hexOf, type MapPaletteLook, rampColour, rampPosition, resolveCmap, rgbOf } from "./mapLook";

export const SCALE_STOPS = 33;
export const LEVELS_RANGE = [2, 64] as const;

export interface ColorScaleLook {
  /** Palette name, reversal, the user's own stops, and the colours under, over and for missing values (the map's own record). */
  palette?: MapPaletteLook;
  /** A fixed range of the column; absent = the column's own minimum / maximum. */
  min?: number;
  max?: number;
  /** The number of colour bands (2 to 64); absent = a smooth ramp. */
  levels?: number;
  /** The colour key: `show: false` hides it; `title` replaces the column's name. */
  bar?: { show?: false; title?: string };
}

const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);

/** A stored look, or undefined for anything that records no decision. */
export function cleanColorScale(raw: unknown): ColorScaleLook | undefined {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return undefined;
  const o = raw as Record<string, unknown>;
  const palette = cleanMapLook({ palette: o.palette })?.palette;
  let [min, max] = [num(o.min), num(o.max)];
  if (min !== undefined && max !== undefined && min >= max) [min, max] = [undefined, undefined];
  const levels = Number.isInteger(o.levels) && (o.levels as number) >= LEVELS_RANGE[0] && (o.levels as number) <= LEVELS_RANGE[1] ? (o.levels as number) : undefined;
  const b = typeof o.bar === "object" && o.bar !== null ? (o.bar as Record<string, unknown>) : {};
  const bar = { ...(b.show === false ? { show: false as const } : {}), ...(typeof b.title === "string" && b.title.trim() ? { title: b.title.slice(0, 200) } : {}) };
  const out: ColorScaleLook = {
    ...(palette ? { palette } : {}), ...(min !== undefined ? { min } : {}), ...(max !== undefined ? { max } : {}),
    ...(levels !== undefined ? { levels } : {}), ...(Object.keys(bar).length ? { bar } : {}),
  };
  return Object.keys(out).length ? out : undefined;
}

export interface ResolvedColorScale {
  stops: RGB[];
  lo: number;
  hi: number;
  levels: number | null;
  under: RGB | null;
  over: RGB | null;
  bad: RGB | null;
  /** The value drawn in the ramp's middle colour (a diverging palette), inside the range; null = the middle of the range. */
  centre: number | null;
  show: boolean;
  title: string | null;
  /** The key's gradient as CSS (hard bands when there are levels). */
  css: string;
}

/** The ramp of `look` as `SCALE_STOPS` evenly spaced colours: the palette, reversed or the user's own stops. */
export function rampStops(look: ColorScaleLook | undefined, colormap: ColormapName): RGB[] {
  const cmap: CmapSpec = resolveCmap(colormap, null, look?.palette);
  return Array.from({ length: SCALE_STOPS }, (_, i) => rampColour(cmap, i / (SCALE_STOPS - 1)));
}

const rgbCss = (c: RGB) => `rgb(${c[0]}, ${c[1]}, ${c[2]})`;

/** The colour of value `v` under `s`: the missing colour (or none) for a value that is not a finite number, the colour under / over beyond
 *  an end, else the ramp at v's place (a level's own colour when there are levels). Port: `figure_color_scale.scale_colors`. */
export function scaleRgb(s: ResolvedColorScale, v: number | null | undefined): RGB | null {
  if (v == null || !Number.isFinite(v)) return s.bad;
  if (v < s.lo && s.under) return s.under;
  if (v > s.hi && s.over) return s.over;
  let t = Math.min(1, Math.max(0, rampPosition(v, s.lo, s.hi, false, s.centre) ?? 0)); // two linear halves around a centre
  if (s.levels) {
    const k = Math.min(s.levels - 1, Math.floor(t * s.levels));
    t = s.levels === 1 ? 0.5 : k / (s.levels - 1);
  }
  return sampleColormap(s.stops, t);
}

/** `look` over the column's own range `[dataLo, dataHi]`: the object the canvas paints with. */
export function resolveColorScale(look: ColorScaleLook, colormap: ColormapName, dataLo: number, dataHi: number): ResolvedColorScale {
  const p = look.palette;
  const s: ResolvedColorScale = {
    stops: rampStops(look, colormap), lo: look.min ?? dataLo, hi: look.max ?? dataHi, levels: look.levels ?? null,
    under: p?.under ? rgbOf(p.under) : null, over: p?.over ? rgbOf(p.over) : null, bad: p?.bad ? rgbOf(p.bad) : null,
    centre: p?.centre ?? null, show: look.bar?.show !== false, title: look.bar?.title ?? null, css: "",
  };
  const at = (t: number) => rgbCss(scaleRgb({ ...s, under: null, over: null }, s.lo + t * (s.hi - s.lo)) ?? s.stops[0]); // t: place along the key
  s.css = s.levels
    ? `linear-gradient(90deg, ${Array.from({ length: s.levels }, (_, k) => `${at((k + 0.5) / s.levels!)} ${(k / s.levels!) * 100}% ${((k + 1) / s.levels!) * 100}%`).join(", ")})`
    : `linear-gradient(90deg, ${Array.from({ length: 9 }, (_, k) => at(k / 8)).join(", ")})`;
  return s;
}

/** The choices as the export request carries them (`series_styles[].color_scale`); the backend takes the column's range itself. */
export function colorScaleWire(look: ColorScaleLook, colormap: ColormapName): Record<string, unknown> {
  const p = look.palette;
  return {
    stops: rampStops(look, colormap).map(hexOf),
    ...(look.min !== undefined ? { min: look.min } : {}), ...(look.max !== undefined ? { max: look.max } : {}),
    ...(look.levels ? { levels: look.levels } : {}), ...(p?.centre !== undefined ? { centre: p.centre } : {}),
    ...(p?.under ? { under: p.under } : {}), ...(p?.over ? { over: p.over } : {}), ...(p?.bad ? { bad: p.bad } : {}),
    ...(look.bar?.show === false ? { show: false } : {}), ...(look.bar?.title ? { title: look.bar.title } : {}),
  };
}
