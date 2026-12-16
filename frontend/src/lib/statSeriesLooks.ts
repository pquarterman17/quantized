// The look of each SERIES of a Stat Stage bar chart (wave 50, `bar-looks`): `StatMarks.seriesLooks`, one set of the bar look keys
// (`SeriesStyle.fillColor` ... `edgeWidth`, plus the series' own `color`) per series, KEYED BY THE SERIES' NAME (its column's label), never by
// position: a reorder, a hidden column or a reopened project keeps each look on its own series. The box, violin and histogram looks of the
// next lane read the same shape from their own mode's marks. Lazy-only: the eager sanitizer holds the object as saved and this module
// validates it where it is read (`statMarks.resolveStatMarks`), like `sigMarks`. The canvas is `Stage/statBarPaint.ts`, the export
// `calc/figure_bar_look.py` (wire `series_looks`, aligned to the request's series).

import { cleanLookKeys } from "./barLook";
import { cleanOriginLook } from "./barValueOrigin";
import { cleanBarValue } from "./barValues";
import { lookWire } from "./barLookWire";
import { resolveToHex } from "./color";
import { seriesColor } from "./seriesStyleCycle";
import type { SeriesStyle } from "./seriesStyleTypes";

/** The keys one series' look may hold. */
export const SERIES_LOOK_KEYS = [
  "color", "fillColor", "fillGradient", "fillAlpha", "fillPattern", "patternColor", "patternWidth", "patternGap", "edgeColor", "edgeWidth",
] as const satisfies readonly (keyof SeriesStyle)[];

/** The value written on each bar of the series (`lib/barValues.ts`, the X-Y plot's "value on the bar"; the rule is `lib/statBarValueRule.ts`). */
export const SERIES_VALUE_KEYS = ["barValue", "barValueFmt", "barValueDigits", "barValueSize", "barValueColor", "barValueTurn", "barValueOrigin"] as const satisfies readonly (keyof SeriesStyle)[];

export type SeriesLook = Pick<SeriesStyle, (typeof SERIES_LOOK_KEYS)[number] | (typeof SERIES_VALUE_KEYS)[number]>;
export type SeriesLooks = Record<string, SeriesLook>;

const MAX_SERIES = 64;
const MAX_LABEL = 200;
const HEX = /^#[0-9a-fA-F]{6}$/;
const TOKEN = /^--[a-z0-9-]+$/;
const ownColour = (v: unknown): v is string => typeof v === "string" && (HEX.test(v) || TOKEN.test(v));

/** The value-on-the-bar keys of an entry that validate (`cleanBarValue`'s rules); none when the position is not one. A statistics bar chart writes the plotted value, so there is no percent. */
function valueKeys(entry: SeriesStyle): Partial<SeriesStyle> {
  const v = cleanBarValue({ ...entry, bars: true });
  if (!v) return {};
  if (v.origin) { // the labels an imported Origin page carried (F-1270): their own key, size ratio and placement
    const { position, ratio, dx, dy, percent } = v.origin;
    return { barValueOrigin: { position, ratio, dx, dy, ...(percent ? { percent: true as const } : {}) }, ...(v.color ? { barValueColor: v.color } : {}) };
  }
  return {
    barValue: v.position,
    ...(v.fmt !== "auto" ? { barValueFmt: v.fmt } : {}),
    ...(v.digits !== undefined ? { barValueDigits: v.digits } : {}),
    ...(typeof entry.barValueSize === "number" && v.size === entry.barValueSize ? { barValueSize: v.size } : {}),
    ...(v.color ? { barValueColor: v.color } : {}),
    ...(v.turn ? { barValueTurn: true } : {}),
  };
}

/** The looks held in a saved `statMarks`, each entry kept only with the keys that validate (what `barLookSpec` accepts); `undefined` when none is left. */
export function normalizeSeriesLooks(raw: unknown): SeriesLooks | undefined {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return undefined;
  const out: SeriesLooks = {};
  for (const [label, entry] of Object.entries(raw).slice(0, MAX_SERIES)) {
    if (label.length > MAX_LABEL || typeof entry !== "object" || entry === null) continue;
    const { barWidth: _ignored, ...clean } = cleanLookKeys(entry as SeriesStyle); // a stat bar's width follows its layout, not a per-series value
    const keep: SeriesLook = clean;
    if (ownColour((entry as SeriesStyle).color)) keep.color = (entry as SeriesStyle).color;
    Object.assign(keep, valueKeys(entry as SeriesStyle));
    if (Object.keys(keep).length) out[label] = keep;
  }
  return Object.keys(out).length ? out : undefined;
}

/** The export's `series_looks`: one wire entry per series label (null where a series has none), or `undefined` when no series has any. */
export function seriesLooksWire(looks: SeriesLooks | undefined, labels: readonly string[]): (Record<string, string | number | boolean | object> | null)[] | undefined {
  if (!looks) return undefined;
  const rows = labels.map((label, i) => {
    const l = looks[label];
    if (!l) return null;
    const wire: Record<string, string | number | boolean | object> = { ...lookWire({ ...l, color: undefined }, i), ...valueWire(l) };
    if (l.color) {
      const hex = resolveToHex(seriesColor(i, { color: l.color }));
      if (hex) wire.color = hex;
    }
    return Object.keys(wire).length ? wire : null;
  });
  return rows.some(Boolean) ? rows : undefined;
}

/** The value-on-the-bar keys of a look as wire keys (`calc/figure_bar_values.read_bar_value` reads them). */
function valueWire(l: SeriesLook): Record<string, string | number | boolean | object> {
  if (!l.barValue) {
    const o = cleanOriginLook(l.barValueOrigin);
    if (!o) return {};
    const colour = l.barValueColor ? resolveToHex(l.barValueColor) ?? l.barValueColor : undefined;
    return { bar_value_origin: { position: o.position, ratio: o.ratio, dx: o.dx, dy: o.dy, ...(o.percent ? { percent: true } : {}) }, ...(colour ? { bar_value_color: colour } : {}) };
  }
  return {
    bar_value: l.barValue,
    ...(l.barValueFmt ? { bar_value_fmt: l.barValueFmt } : {}),
    ...(l.barValueDigits !== undefined ? { bar_value_digits: l.barValueDigits } : {}),
    ...(l.barValueSize !== undefined ? { bar_value_size: l.barValueSize } : {}),
    ...(l.barValueColor ? { bar_value_color: resolveToHex(l.barValueColor) ?? l.barValueColor } : {}),
    ...(l.barValueTurn ? { bar_value_turn: true } : {}),
  };
}
