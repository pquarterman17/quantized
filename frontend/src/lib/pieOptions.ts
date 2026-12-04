// The pie chart's saved options (`PlotView.pie`): what the Pie window and its
// export draw besides the values. Absent or empty = the pie as it was drawn
// before the options existed (first slice at 12 o'clock, clockwise, the percent
// on the slices of a one-ring pie, names in the legend, the full radius).
//
// LAZY: imported only by the Pie workshop and its popup, never by eager code.
// `PlotView.pie` is stored as it was saved and VALIDATED HERE, each time it is
// read (`readPieOptions`): a wrong type, a value out of range or an unknown
// word is dropped to that field's default, never drawn.
//
// A slice is keyed by its LABEL (the legend's text), so a colour or pull-out
// stays with the category when rows are reordered; two rows with the same
// label share one slice style.

export type PieLabelPlace = "auto" | "off" | "slice" | "beside";
export type PieLabelPart = "name" | "value" | "percent";

export interface PieSlice {
  /** `#rrggbb`; absent = the theme's series colour at the slice's place. */
  color?: string;
  /** Pull-out in percent of the radius, 0 to 50. */
  pull?: number;
  /** Border colour `#rrggbb`; absent = the pie's white. */
  edgeColor?: string;
  /** Border width in points, 0 to 20; absent = 0.8. */
  edgeWidth?: number;
}

export interface PieOptions {
  /** Degrees counter-clockwise from 3 o'clock (Origin's and matplotlib's); absent = 90, 12 o'clock. */
  startAngle?: number;
  /** Absent = true. */
  clockwise?: boolean;
  /** Absent = "auto": the percent on a one-ring pie, no label on a doughnut of several rings. */
  labelPlace?: PieLabelPlace;
  /** What a label says; absent = the percent. */
  labelParts?: PieLabelPart[];
  /** Digits of a printed value; absent = the number as it is. */
  valueDecimals?: number;
  /** Digits of a printed percent; absent = 1. */
  percentDecimals?: number;
  /** A slice narrower than this many percent has no label; absent = 3. */
  minPercent?: number;
  /** Absent = true. */
  legend?: boolean;
  /** The pie's radius in percent of the room it has, 20 to 100; absent = 100. */
  size?: number;
  slices?: Record<string, PieSlice>;
}

export const PIE_DEFAULTS = {
  startAngle: 90,
  clockwise: true,
  labelPlace: "auto" as PieLabelPlace,
  labelParts: ["percent"] as PieLabelPart[],
  percentDecimals: 1,
  minPercent: 3,
  legend: true,
  size: 100,
};

const PLACES: readonly PieLabelPlace[] = ["auto", "off", "slice", "beside"];
const PARTS: readonly PieLabelPart[] = ["name", "value", "percent"];
const HEX = /^#[0-9a-fA-F]{6}$/;

const inRange = (v: unknown, lo: number, hi: number): v is number =>
  typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;
const intIn = (v: unknown, lo: number, hi: number): v is number => inRange(v, lo, hi) && Number.isInteger(v);
const hex = (v: unknown): v is string => typeof v === "string" && HEX.test(v);

function readSlice(raw: unknown): PieSlice | null {
  if (typeof raw !== "object" || raw === null) return null;
  const o = raw as Record<string, unknown>;
  const s: PieSlice = {};
  if (hex(o.color)) s.color = o.color;
  if (inRange(o.pull, 0, 50)) s.pull = o.pull;
  if (hex(o.edgeColor)) s.edgeColor = o.edgeColor;
  if (inRange(o.edgeWidth, 0, 20)) s.edgeWidth = o.edgeWidth;
  return Object.keys(s).length ? s : null;
}

/** `raw` (a saved `PlotView.pie`, or anything) as options: every field that is not well-formed is dropped. */
export function readPieOptions(raw: unknown): PieOptions {
  if (typeof raw !== "object" || raw === null) return {};
  const o = raw as Record<string, unknown>;
  const out: PieOptions = {};
  if (inRange(o.startAngle, 0, 360)) out.startAngle = o.startAngle;
  if (typeof o.clockwise === "boolean") out.clockwise = o.clockwise;
  if (PLACES.includes(o.labelPlace as PieLabelPlace)) out.labelPlace = o.labelPlace as PieLabelPlace;
  if (Array.isArray(o.labelParts)) {
    const parts = PARTS.filter((p) => (o.labelParts as unknown[]).includes(p));
    if (parts.length) out.labelParts = parts;
  }
  if (intIn(o.valueDecimals, 0, 8)) out.valueDecimals = o.valueDecimals;
  if (intIn(o.percentDecimals, 0, 6)) out.percentDecimals = o.percentDecimals;
  if (inRange(o.minPercent, 0, 100)) out.minPercent = o.minPercent;
  if (typeof o.legend === "boolean") out.legend = o.legend;
  if (inRange(o.size, 20, 100)) out.size = o.size;
  if (typeof o.slices === "object" && o.slices !== null && !Array.isArray(o.slices)) {
    const slices: Record<string, PieSlice> = {};
    for (const [label, v] of Object.entries(o.slices)) {
      const s = readSlice(v);
      if (s) slices[label] = s;
    }
    if (Object.keys(slices).length) out.slices = slices;
  }
  return out;
}

/** The key of each slice's style: its name, and for a later slice with a name an earlier one has, the name
 *  plus `#` and its occurrence number (`a`, `a#2`, `a#3`), so equal names never share a style by accident.
 *  The Nth row of a name keeps its key while rows of other names move; a key is made unique even against a
 *  row literally named `a#2`. */
export function pieKeys(names: readonly string[]): string[] {
  const seen = new Map<string, number>();
  const taken = new Set<string>();
  return names.map((name) => {
    let n = (seen.get(name) ?? 0) + 1;
    seen.set(name, n);
    let key = n === 1 ? name : `${name}#${n}`;
    while (taken.has(key)) key = `${name}#${++n}`;
    taken.add(key);
    return key;
  });
}

/** The request fields for the options (`/api/export/pie-figure`): only what differs from the default is sent,
 *  so an untouched pie posts the body it always did. `labels` are the slices' KEYS (`pieKeys`) in order; `colors` the colour
 *  each takes without an override (null = matplotlib's own cycle). */
export function pieWire(
  options: unknown,
  labels: readonly string[],
  colors: string[] | null,
): Record<string, unknown> {
  const o = readPieOptions(options);
  const w: Record<string, unknown> = {};
  if (o.startAngle !== undefined && o.startAngle !== PIE_DEFAULTS.startAngle) w.start_angle = o.startAngle;
  if (o.clockwise === false) w.clockwise = false;
  if (o.labelPlace && o.labelPlace !== "auto") w.label_place = o.labelPlace;
  if (o.labelParts && o.labelParts.join() !== PIE_DEFAULTS.labelParts.join()) w.label_parts = o.labelParts;
  if (o.valueDecimals !== undefined) w.value_decimals = o.valueDecimals;
  if (o.percentDecimals !== undefined && o.percentDecimals !== PIE_DEFAULTS.percentDecimals) w.percent_decimals = o.percentDecimals;
  if (o.minPercent !== undefined && o.minPercent !== PIE_DEFAULTS.minPercent) w.min_percent = o.minPercent;
  if (o.legend === false) w.legend = false;
  if (o.size !== undefined && o.size !== PIE_DEFAULTS.size) w.size = o.size / 100;
  const sl = labels.map((l) => o.slices?.[l]);
  if (sl.some((s) => s?.color)) {
    w.colors = sl.map((s, i) => s?.color ?? (colors ? colors[i % colors.length] : `C${i % 10}`));
  }
  if (sl.some((s) => s?.pull)) w.pull = sl.map((s) => (s?.pull ?? 0) / 100);
  if (sl.some((s) => s?.edgeColor)) w.edge_colors = sl.map((s) => s?.edgeColor ?? null);
  if (sl.some((s) => s?.edgeWidth !== undefined)) w.edge_widths = sl.map((s) => s?.edgeWidth ?? null);
  return w;
}

/** `options` with `slice` merged into the slice named `label`; an empty slice and empty options are removed. */
export function withPieSlice(options: PieOptions, label: string, slice: PieSlice): PieOptions {
  const slices = { ...(options.slices ?? {}) };
  if (Object.keys(slice).length) slices[label] = slice;
  else delete slices[label];
  const { slices: _drop, ...rest } = options;
  return Object.keys(slices).length ? { ...rest, slices } : rest;
}

/** One wedge of the preview, as `/api/export/pie-figure-map` reports it: pixels of the image (y down), degrees
 *  counter-clockwise from 3 o'clock as drawn. */
export interface PieWedge {
  ring: number;
  index: number;
  cx: number;
  cy: number;
  r0: number;
  r1: number;
  a0: number;
  a1: number;
}

/** The wedge under image pixel (`x`, `y`), the outer ring first when several overlap (a pulled slice); null for none. */
export function wedgeAt(wedges: readonly PieWedge[], x: number, y: number): PieWedge | null {
  let best: PieWedge | null = null;
  for (const w of wedges) {
    const dx = x - w.cx;
    const dy = w.cy - y;
    const r = Math.hypot(dx, dy);
    if (r < w.r0 || r > w.r1) continue;
    const span = w.a1 - w.a0;
    const turn = ((((Math.atan2(dy, dx) * 180) / Math.PI - w.a0) % 360) + 360) % 360;
    if (turn <= span && (!best || w.ring >= best.ring)) best = w;
  }
  return best;
}
