// The look of each SERIES of a Stat Stage bar chart (wave 50, `bar-looks`): `StatMarks.seriesLooks`, one set of the bar look keys
// (`SeriesStyle.fillColor` ... `edgeWidth`, plus the series' own `color`) per series, KEYED BY THE SERIES' NAME (its column's label), never by
// position: a reorder, a hidden column or a reopened project keeps each look on its own series. The box, violin and histogram looks of the
// next lane read the same shape from their own mode's marks. Lazy-only: the eager sanitizer holds the object as saved and this module
// validates it where it is read (`statMarks.resolveStatMarks`), like `sigMarks`. The canvas is `Stage/statBarPaint.ts`, the export
// `calc/figure_bar_look.py` (wire `series_looks`, aligned to the request's series).

import { cleanLookKeys } from "./barLook";
import { lookWire } from "./barLookWire";
import { resolveToHex } from "./color";
import { seriesColor } from "./seriesStyleCycle";
import type { SeriesStyle } from "./seriesStyleTypes";

/** The keys one series' look may hold. */
export const SERIES_LOOK_KEYS = [
  "color", "fillColor", "fillAlpha", "fillPattern", "patternColor", "patternWidth", "patternGap", "edgeColor", "edgeWidth",
] as const satisfies readonly (keyof SeriesStyle)[];

export type SeriesLook = Pick<SeriesStyle, (typeof SERIES_LOOK_KEYS)[number]>;
export type SeriesLooks = Record<string, SeriesLook>;

const MAX_SERIES = 64;
const MAX_LABEL = 200;
const HEX = /^#[0-9a-fA-F]{6}$/;
const TOKEN = /^--[a-z0-9-]+$/;
const ownColour = (v: unknown): v is string => typeof v === "string" && (HEX.test(v) || TOKEN.test(v));

/** The looks held in a saved `statMarks`, each entry kept only with the keys that validate (what `barLookSpec` accepts); `undefined` when none is left. */
export function normalizeSeriesLooks(raw: unknown): SeriesLooks | undefined {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return undefined;
  const out: SeriesLooks = {};
  for (const [label, entry] of Object.entries(raw).slice(0, MAX_SERIES)) {
    if (label.length > MAX_LABEL || typeof entry !== "object" || entry === null) continue;
    const { barWidth: _ignored, ...clean } = cleanLookKeys(entry as SeriesStyle); // a stat bar's width follows its layout, not a per-series value
    const keep: SeriesLook = clean;
    if (ownColour((entry as SeriesStyle).color)) keep.color = (entry as SeriesStyle).color;
    if (Object.keys(keep).length) out[label] = keep;
  }
  return Object.keys(out).length ? out : undefined;
}

/** The export's `series_looks`: one wire entry per series label (null where a series has none), or `undefined` when no series has any. */
export function seriesLooksWire(looks: SeriesLooks | undefined, labels: readonly string[]): (Record<string, string | number> | null)[] | undefined {
  if (!looks) return undefined;
  const rows = labels.map((label, i) => {
    const l = looks[label];
    if (!l) return null;
    const wire = lookWire({ ...l, color: undefined }, i);
    if (l.color) {
      const hex = resolveToHex(seriesColor(i, { color: l.color }));
      if (hex) wire.color = hex;
    }
    return Object.keys(wire).length ? wire : null;
  });
  return rows.some(Boolean) ? rows : undefined;
}
