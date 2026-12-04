// The radar chart's saved options (`PlotView.chart`, kind "radar") and the ONE geometry the canvas and the export both read.
//
// What a radar chart is here: every worksheet row is a SPOKE, every plotted column is a CURVE (a closed polygon through the
// column's value on each spoke). The names at the spokes come from a text column (or the X column). Origin's Radar chart reads its
// sheet the same way, and its Axes dialog has the same two orientation fields (direction, and the angle of the first axis counted
// from 3 o'clock); the dialog's own defaults are not stated in its help, so the START is this app's choice: the first spoke up,
// the rest clockwise, as every spreadsheet's radar chart draws them. Both are fields of the popup.
//
// Scale. SHARED (the default): one range for every spoke, its rings labelled once, along the first spoke. OWN ("Rescale each axis
// independently" in Origin): each spoke has its own range, so each spoke carries its own tick labels, true for THAT spoke. A range
// always takes in zero (a polygon over a range that starts at the smallest value would show a 5 % difference as a spike); a typed
// range (shared scale only) lifts that. A value outside a typed range is drawn on the edge and COUNTED in the plot's note.
//
// LAZY: imported by the radar stage, its popups and the export builder only. `PlotView.chart` is stored as it was saved and
// VALIDATED HERE each time it is read (`readRadarOptions`): a wrong type, a value out of range or an unknown word is dropped to
// that field's default.

import { pow10 } from "./ticks";

export interface RadarOptions {
  /** The spokes run counter-clockwise; absent = clockwise. */
  counterClockwise?: true;
  /** Where the first spoke stands, in degrees counter-clockwise from 3 o'clock; absent = 90 (up). */
  start?: number;
  /** Every spoke has its own range; absent = one range for all. */
  scale?: "own";
  /** The shared range's two ends (shared scale only); absent = the data's, taking in zero. */
  rFrom?: number;
  rTo?: number;
  /** How many ring intervals (1 to 20); absent = 5. */
  rings?: number;
  /** The column the spoke names come from: -1 the X column, 0.. a channel, -2 - k the k-th text column; absent = the sheet's own choice. */
  labels?: number;
  /** "off" = no tick labels; "all" = the shared scale's labels on every spoke (absent: once on the first spoke; an own scale labels every spoke). */
  tickLabels?: "off" | "all";
}

/** Most spokes a radar chart draws: past this the names and the polygon cannot be read. */
export const RADAR_MAX_SPOKES = 60;
/** The names wrap at this many characters (both renderers; a long name is never cut). */
export const RADAR_WRAP = 18;

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** `raw` (a saved chart, or anything) as options: every field that is not well-formed is dropped. */
export function readRadarOptions(raw: unknown): RadarOptions {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return {};
  const o = raw as Record<string, unknown>;
  const out: RadarOptions = {};
  if (o.counterClockwise === true) out.counterClockwise = true;
  if (finite(o.start) && o.start >= 0 && o.start < 360 && o.start !== 90) out.start = o.start;
  if (o.scale === "own") out.scale = "own";
  if (finite(o.rFrom)) out.rFrom = o.rFrom;
  if (finite(o.rTo) && (!finite(o.rFrom) || o.rTo > o.rFrom)) out.rTo = o.rTo;
  if (finite(o.rings) && Number.isInteger(o.rings) && o.rings >= 1 && o.rings <= 20 && o.rings !== 5) out.rings = o.rings;
  if (finite(o.labels) && Number.isInteger(o.labels) && o.labels >= -1000 && o.labels <= 100000) out.labels = o.labels;
  if (o.tickLabels === "off" || o.tickLabels === "all") out.tickLabels = o.tickLabels;
  return out;
}

export interface RadarScale { from: number; to: number }

export interface RadarGeometry {
  n: number;
  /** +1 counter-clockwise, -1 clockwise. */
  sign: 1 | -1;
  /** Screen angle of each spoke, degrees counter-clockwise from 3 o'clock. */
  angles: number[];
  /** Each spoke's range (the same object per spoke on a shared scale). */
  scales: RadarScale[];
  own: boolean;
  /** Ring intervals; ring j stands at j / rings of the radius. */
  rings: number;
  /** The spokes that carry tick labels, and for each the text of ring 0..rings. */
  labelSpokes: number[];
  ringLabels: string[][];
}

/** A tick value as text: four significant digits, an exponent where it is very small or large (the polar canvas' format). */
export function radarFmt(v: number): string {
  if (!Number.isFinite(v)) return "—";
  const a = Math.abs(v);
  if (a !== 0 && (a < 1e-3 || a >= 1e5)) return v.toExponential(2);
  return Number(v.toPrecision(4)).toString();
}

/** A range that takes in zero and the data [lo, hi], cut into `n` equal round steps: the smallest step of 1, 2, 2.5, 5 x 10^k
 *  for which `n` steps reach the data's top. Nothing finite (or all zero) = 0 to 1. */
export function niceScale(lo: number, hi: number, n: number): RadarScale {
  if (!finite(lo) || !finite(hi)) return { from: 0, to: 1 };
  const a0 = Math.min(0, lo);
  const b0 = Math.max(0, hi);
  if (b0 <= a0) return { from: 0, to: 1 };
  const k0 = Math.floor(Math.log10((b0 - a0) / n)) - 1;
  for (let k = k0; k < k0 + 40; k++) {
    for (const m of [1, 2, 2.5, 5]) {
      const step = m * pow10(k);
      const from = Number((Math.floor(a0 / step + 1e-9) * step).toPrecision(12));
      const to = Number((from + n * step).toPrecision(12));
      if (to >= b0 - step * 1e-9) return { from, to };
    }
  }
  return { from: a0, to: b0 };
}

/** The data's own values on spoke `k`: [min, max] over the curves, or null where the spoke has no value. */
function spokeRange(values: readonly (readonly number[])[], k: number, channels: readonly number[]): [number, number] | null {
  let lo = Infinity, hi = -Infinity;
  for (const ch of channels) {
    const v = values[k]?.[ch];
    if (Number.isFinite(v)) { if (v < lo) lo = v; if (v > hi) hi = v; }
  }
  return lo <= hi ? [lo, hi] : null;
}

/** The geometry for `options` over the plotted rows: `values` row-major, `channels` the curves, `names` one per spoke. */
export function resolveRadar(options: unknown, values: readonly (readonly number[])[], channels: readonly number[], n: number): RadarGeometry {
  const o = readRadarOptions(options);
  const rings = o.rings ?? 5;
  const own = o.scale === "own";
  const sign = o.counterClockwise ? 1 : -1;
  const start = o.start ?? 90;
  const angles = Array.from({ length: n }, (_v, k) => start + (sign * 360 * k) / n);
  let scales: RadarScale[];
  if (own) {
    scales = Array.from({ length: n }, (_v, k) => {
      const r = spokeRange(values, k, channels);
      return r ? niceScale(r[0], r[1], rings) : { from: 0, to: 1 };
    });
  } else {
    let lo = Infinity, hi = -Infinity;
    for (let k = 0; k < n; k++) {
      const r = spokeRange(values, k, channels);
      if (r) { lo = Math.min(lo, r[0]); hi = Math.max(hi, r[1]); }
    }
    let shared = niceScale(lo, hi, rings);
    if (o.rFrom !== undefined || o.rTo !== undefined) {
      const from = o.rFrom ?? shared.from;
      let to = o.rTo ?? shared.to;
      if (!(to > from)) to = from + (shared.to > shared.from ? shared.to - shared.from : 1); // a rim at or under the centre cannot stand
      shared = { from, to };
    }
    scales = Array.from({ length: n }, () => shared);
  }
  const labelSpokes = o.tickLabels === "off" ? [] : own || o.tickLabels === "all" ? Array.from({ length: n }, (_v, k) => k) : n > 0 ? [0] : [];
  const ringLabels = labelSpokes.map((k) => Array.from({ length: rings + 1 }, (_v, j) => radarFmt(scales[k].from + (j * (scales[k].to - scales[k].from)) / rings)));
  return { n, sign, angles, scales, own, rings, labelSpokes, ringLabels };
}

/** A value's place on its spoke, 0 at the centre and 1 at the rim; null where there is no value (a missing cell is never zero). A value
 *  outside the range is on the edge (`outside` counts them). */
export function radarPlace(g: RadarGeometry, k: number, v: number | undefined): number | null {
  if (v === undefined || !Number.isFinite(v)) return null;
  const { from, to } = g.scales[k];
  const t = (v - from) / (to - from);
  return t < 0 ? 0 : t > 1 ? 1 : t;
}

/** How many plotted values lie outside their spoke's range. */
export function radarOutside(g: RadarGeometry, values: readonly (readonly number[])[], channels: readonly number[]): number {
  let c = 0;
  for (let k = 0; k < g.n; k++) {
    const { from, to } = g.scales[k];
    for (const ch of channels) {
      const v = values[k]?.[ch];
      if (Number.isFinite(v) && (v < from || v > to)) c++;
    }
  }
  return c;
}

/** The runs of drawn spokes of one curve, each a list of spoke indexes in order. A gap (a missing cell) ends a run; with no gap the
 *  curve is ONE closed run (the first spoke repeated at the end); a run that reaches the last spoke joins the one that starts at the
 *  first, across the wrap. */
export function radarRuns(places: readonly (number | null)[]): { spokes: number[]; closed: boolean }[] {
  const n = places.length;
  if (n === 0) return [];
  if (places.every((p) => p !== null)) return [{ spokes: places.map((_p, k) => k), closed: true }];
  const runs: number[][] = [];
  let cur: number[] = [];
  for (let k = 0; k < n; k++) {
    if (places[k] === null) { if (cur.length) runs.push(cur); cur = []; } else cur.push(k);
  }
  if (cur.length) runs.push(cur);
  if (runs.length > 1 && places[0] !== null && places[n - 1] !== null) { // the wrap joins the last run to the first
    const last = runs.pop()!;
    runs[0] = [...last, ...runs[0]];
  }
  return runs.map((spokes) => ({ spokes, closed: false }));
}

/** A name over several lines: break at spaces so no line passes `RADAR_WRAP` characters; a word longer than that stays whole
 *  (never cut). Both renderers use this rule (pinned by the wire fixture). */
export function wrapName(name: string, width = RADAR_WRAP): string[] {
  const out: string[] = [];
  let line = "";
  for (const word of name.split(/\s+/).filter(Boolean)) {
    if (line && line.length + 1 + word.length > width) { out.push(line); line = word; } else line = line ? `${line} ${word}` : word;
  }
  if (line) out.push(line);
  return out.length ? out : [name];
}

/** Why no radar chart can be drawn from `rows` spokes and `curves` columns, or null. */
export function radarRefusal(rows: number, curves: number): string | null {
  if (curves < 1) return "A radar chart needs at least one numeric column.";
  if (rows < 3) return `A radar chart needs at least 3 rows (one spoke each); this sheet has ${rows}.`;
  if (rows > RADAR_MAX_SPOKES) return `A radar chart draws at most ${RADAR_MAX_SPOKES} spokes, and this one has ${rows} rows: narrow "Plot only these rows" or filter the sheet.`;
  return null;
}

/** The sentence under the plot that says what it leaves out or moves, or null when it is all there. */
export function radarNote(dropped: number, outside: number): string | null {
  const parts: string[] = [];
  if (dropped > 0) parts.push(`${dropped} row${dropped === 1 ? "" : "s"} left out (excluded or filtered)`);
  if (outside > 0) parts.push(`${outside} value${outside === 1 ? "" : "s"} outside the range, drawn on its edge`);
  return parts.length ? parts.join("; ") : null;
}

/** The renderer's own fields (`RadarSpec`): the same numbers the canvas draws with, every text already made. */
export function radarWire(g: RadarGeometry): Record<string, unknown> {
  return {
    direction: g.sign === -1 ? "cw" : "ccw",
    spoke_deg: g.angles,
    scales: g.scales.map((s) => [s.from, s.to]),
    rings: g.rings,
    label_spokes: g.labelSpokes,
    ring_labels: g.ringLabels,
  };
}
