// Where a date axis puts its ticks: the first AT the axis start (its From value, as Origin's date axis does), the rest one
// increment apart from it -- not at round multiples of the increment, which uPlot's own calendar splits choose. The
// increment is still uPlot's (`foundIncr`, from its `timeIncrsS` table and our label-width `space`); a month or a year steps
// by calendar months from the start's day. The export's twin is `calc/date_ticks.py` (`_splits`), pinned by
// `tests/fixtures/wire/date_ticks.json`. Eager and tiny: every date axis needs it on first paint.

import type uPlot from "uplot";

const DAY = 86_400;
const MONTH = 30 * DAY;
const YEAR = 365 * DAY;
const MAX = 2000;

/** `base` (epoch seconds) moved `months` calendar months on: same day and time of day, the day clamped to the month's last. */
function addMonths(base: number, months: number): number {
  const d = new Date(base * 1000);
  const total = d.getUTCFullYear() * 12 + d.getUTCMonth() + months;
  const y = Math.floor(total / 12);
  const m = total - y * 12;
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const out = new Date(d.getTime());
  out.setUTCFullYear(y, m, Math.min(d.getUTCDate(), last));
  return out.getTime() / 1000;
}

/** The ticks of a date axis over `lo..hi` (epoch seconds) at increment `incr`: `lo` first, then `lo + n * incr`. */
export function dateAxisTicks(lo: number, hi: number, incr: number): number[] {
  if (!(Number.isFinite(lo) && Number.isFinite(hi) && incr > 0)) return [];
  const out: number[] = [];
  if (incr >= MONTH) {
    const months = incr < YEAR ? Math.round(incr / MONTH) : 12 * Math.round(incr / YEAR);
    for (let i = 0; i < MAX; i++) {
      const t = i === 0 ? lo : addMonths(lo, months * i);
      if (t > hi + 1e-9) break;
      out.push(t);
    }
    return out;
  }
  for (let j = 0; j < MAX && lo + j * incr <= hi + 1e-9; j++) out.push(Math.round((lo + j * incr) * 1000) / 1000);
  return out;
}

/** uPlot's `axis.splits` for a date axis: the ticks from the scale's start. */
export const dateAxisSplits: uPlot.Axis.Splits = (_u, _axisIdx, scaleMin, scaleMax, foundIncr) => dateAxisTicks(scaleMin, scaleMax, foundIncr);
