// The first plot of a freshly imported dataset (UX audit 8, lane UX8-A):
// which columns go on Y1 / Y2, and whether Y opens on a log scale. Run once
// at import / re-import (store/firstPlotNotice.ts's `withFirstPlot`, lazy),
// stored as `metadata.first_plot`, and read by store/windowDefaults.ts's
// `datasetViewDefaults` below technique memory. Never for an Origin book or
// a parser-flagged 2-D map, and never over a user's, a saved project's or an
// imported Origin graph's choice: those are explicit view fields, and the
// defaults only seed a fresh binding.
//
// Channels: a VSM export (Field / Moment / Temperature) used to plot Moment
// (1e-3 emu) and Temperature (300 K) on one axis, flattening the loop. Now:
// - a monitor column is never auto-plotted: a temperature against a
//   non-temperature X, a status/chamber/motor/setpoint column, a readback in
//   X's own unit, or a constant column. Against a time X (a logger: s, min,
//   hr, days, or a Time/Date/Elapsed label) nothing is a monitor;
// - Y1 is the unit group of the first remaining column; a second unit group
//   goes on Y2 only when it is a single column; the rest stay unplotted but
//   listed in Channels (one click away).
// A parser's `default_value_channels` hint, a categorical column, or columns
// that are ALL monitors leave the density default (`defaultDenseChannels`)
// unchanged. A table without units is one (blank) unit, so one group: only
// its monitor columns can be left off.
//
// Log Y: when every finite Y1 value is positive and they span more than
// three decades (XRR, R(T) through a transition). The import toast says so
// and offers "Linear Y" (store/firstPlotNotice.ts).
import { flagKind, xFlagTime } from "./columnTimeKinds";
import { defaultDenseChannels } from "./plotdata";
import type { DataStruct } from "./types";

/** Why a column was left off the first plot: a `monitor` channel (temperature against another X, a status / setpoint /
 *  constant column), a quantity in `unit` beyond the one right axis, or the `cap` on how many series are drawn (those
 *  are only counted, `FirstPlotHint.capped`: a 49-channel file must not store 37 entries). */
export type OmitReason = "monitor" | "unit" | "cap";

export interface FirstPlot {
  /** The Y set when columns were left off; null = the density default. */
  yKeys: number[] | null;
  y2Keys: number[] | null;
  /** Decades Y1 spans when it should open on log Y; 0 = stay linear. */
  logDecades: number;
  /** Why each column of `live` that was left off was (column -> reason); empty when nothing was. */
  omitted: Record<number, OmitReason>;
}

/** What `datasetViewDefaults` reads (store/windowDefaults.ts) and the plot's "How this was plotted" line shows
 *  (lib/firstPlotSummary.ts): the column labels the pick was made for (`of`: a dataset whose labels differ ignores
 *  it), the Y set when columns were left off, the Y2 set, the decades that open Y on log, and `why` (column -> reason
 *  for each left off; display only, absent in a file saved before it existed). Stored as `metadata.first_plot`. */
export interface FirstPlotHint {
  of: string[];
  y?: number[];
  y2?: number[];
  log?: number;
  why?: Record<number, Exclude<OmitReason, "cap">>;
  /** Plain-language reason (with the column's range) for each `monitor` column, written at import (display only;
   *  lib/firstPlotMonitorWhy.ts). Absent in a file saved before it existed: the summary then says it generically. */
  detail?: Record<number, string>;
  /** How many columns the series cap left off (display only). */
  capped?: number;
}

const TEMP_UNIT = /^(m?K|°C|degC|℃)$/;
// Word starts only: "Sample Temp" and "T_temp" are temperatures, "Attempt"
// and "Template" are not. Pressure is NOT here: against T it is often the
// measurement (vapour pressure); a chamber gauge says "Chamber".
export const MONITOR = /(^|[^a-z])(status|chamber|motor|set ?point)/i;
// A name that says it is a measured quantity is data, never a monitor via the
// pattern above: "Motor Current (A)", "Chamber Signal". (Constant and
// readback-in-X's-unit columns are still left off.)
export const DATA_NAME = /current|voltage|resistance|moment|signal|intensity/i;
export const isTemp = (label: string, unit: string): boolean => /(^|[^a-z])temp/i.test(label) || TEMP_UNIT.test(unit);
const TIME_UNIT = /^(s|secs?|ms|us|µs|min|mins|h|hrs?|hours?|days?)$/i;

/** A column whose finite values (≤ ~2000 strided rows) never move. */
function flat(ds: DataStruct, c: number): boolean {
  const step = Math.max(1, Math.floor(ds.values.length / 2000));
  let lo = Infinity;
  let hi = -Infinity;
  for (let r = 0; r < ds.values.length; r += step) {
    const v = ds.values[r][c];
    if (Number.isFinite(v)) [lo, hi] = [Math.min(lo, v), Math.max(hi, v)];
  }
  return hi >= lo && hi - lo <= 1e-6 * Math.max(Math.abs(lo), Math.abs(hi));
}

/** Decades `chs` span against a finite X when every value is positive, else 0.
 *  Measured from the 1st to 99th percentile of the values, so one outlier
 *  (a 1e4 spike among values of 1-3) cannot open log on its own. */
function logSpan(ds: DataStruct, xKey: number | null, chs: readonly number[]): number {
  const vals: number[] = [];
  for (let r = 0; r < ds.values.length; r++) {
    const row = ds.values[r];
    if (!Number.isFinite(xKey == null ? ds.time[r] : row[xKey])) continue;
    for (const c of chs) {
      const v = row[c];
      if (!Number.isFinite(v)) continue;
      if (v <= 0) return 0;
      vals.push(v);
    }
  }
  return decadesOf(vals);
}

function decadesOf(vals: readonly number[]): number {
  if (vals.length === 0) return 0;
  const sorted = Float64Array.from(vals).sort();
  const n = sorted.length - 1;
  // Difference of logs, not log of the ratio: 1e300 / 1e-300 overflows to Infinity ("spans Infinity decades").
  const decades = Math.log10(sorted[Math.ceil(0.99 * n)]) - Math.log10(sorted[Math.floor(0.01 * n)]);
  return decades > 3 ? Math.round(decades * 10) / 10 : 0;
}

/** Decades the X column spans when every finite value is positive and they cover more than three (1st-99th
 *  percentile, the Y rule above), else 0. A linear 1..1e6 ramp has 99% of its points in the top two decades,
 *  so only a log-spaced sweep qualifies. The import toast OFFERS "Log X"; it is never applied on its own. */
export function xLogSpan(ds: DataStruct, xKey: number | null): number {
  const vals: number[] = [];
  for (let r = 0; r < ds.values.length; r++) {
    const v = xKey == null ? ds.time[r] : ds.values[r][xKey];
    if (!Number.isFinite(v)) continue;
    if (v <= 0) return 0;
    vals.push(v);
  }
  return decadesOf(vals);
}

/** The first plot of `ds` against `xKey`; `skip` = channels already hidden
 *  (error columns), kept in `yKeys` as they were and never grouped;
 *  `maxSeries` caps how many curves it plots (an Origin worksheet). */
export function firstPlot(ds: DataStruct, xKey: number | null, skip: readonly number[] = [], maxSeries = Infinity): FirstPlot {
  const md = ds.metadata ?? {};
  const base = defaultDenseChannels(ds, xKey);
  // A date or time-of-day column is never drawn as a curve by itself: its numbers are seconds, and Y has no date axis.
  const timeCol = (c: number) => flagKind(md, ds.labels, c) !== null;
  const live = base.filter((c) => !skip.includes(c) && !timeCol(c));
  let y1 = live;
  let y2: number[] = [];
  const monitors = new Set<number>();
  if (!Array.isArray(md["default_value_channels"]) && !live.some((c) => ds.cat_levels?.[c])) {
    const xLabel = xKey == null ? String(md["x_column_long"] || md["x_column_name"] || "") : ds.labels[xKey];
    const xUnit = (xKey == null ? String(md["x_column_unit"] ?? "") : (ds.units[xKey] ?? "")).trim();
    const timeX =
      (xKey == null && xFlagTime(md)?.kind === "date") || TIME_UNIT.test(xUnit) || /^(time|date|elapsed)/i.test(xLabel);
    const unit = (c: number) => (ds.units[c] ?? "").trim();
    const monitor = (c: number) =>
      (isTemp(ds.labels[c], unit(c)) && !isTemp(xLabel, xUnit)) ||
      (MONITOR.test(ds.labels[c]) && !DATA_NAME.test(ds.labels[c])) ||
      (unit(c) !== "" && unit(c) === xUnit) ||
      flat(ds, c);
    const data = timeX ? live : live.filter((c) => !monitor(c));
    for (const c of live) if (!data.includes(c)) monitors.add(c);
    if (data.length > 0) {
      const key = (c: number) => unit(c).toLowerCase();
      y1 = data.filter((c) => key(c) === key(data[0]));
      const rest = data.filter((c) => key(c) !== key(data[0]));
      const g2 = rest.filter((c) => key(c) === key(rest[0]));
      if (g2.length === 1) y2 = g2;
    }
  }
  // A cap keeps the first `maxSeries` of Y1 (then Y2): the rest stay in Channels.
  const capped = new Set<number>();
  if (y1.length + y2.length > maxSeries) {
    const all = [...y1, ...y2];
    y1 = y1.slice(0, maxSeries);
    y2 = y2.slice(0, Math.max(0, maxSeries - y1.length));
    for (const c of all) if (!y1.includes(c) && !y2.includes(c)) capped.add(c);
  }
  const shown = new Set([...y1, ...y2]);
  const omitted: Record<number, OmitReason> = {};
  for (const c of live) if (!shown.has(c)) omitted[c] = monitors.has(c) ? "monitor" : capped.has(c) ? "cap" : "unit";
  return {
    yKeys: live.every((c) => shown.has(c)) && !base.some(timeCol) ? null : base.filter((c) => shown.has(c) || (!live.includes(c) && !timeCol(c))),
    y2Keys: y2.length > 0 ? y2 : null,
    logDecades: logSpan(ds, xKey, y1),
    omitted,
  };
}
