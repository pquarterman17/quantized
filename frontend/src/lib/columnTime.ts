// A worksheet column that holds a date, a time of day, a month or a weekday: the kinds, the closed list of patterns
// each one is shown in, and the one formatter. Pure, and in UTC throughout (calendar arithmetic, never `Date`, so a
// time zone or a daylight-saving day cannot move a cell).
//
// THE MEANING OF THE NUMBER (one, never a second encoding):
//   date     epoch seconds, UTC (what `metadata.time_is_datetime` means: every date function of the formulas reads it)
//   time     seconds since midnight (`metadata.time_is_clock`)
//   month    1 to 12
//   weekday  1 = Sunday to 7 = Saturday (what `weekday()` returns)
// Whoever brings other numbers (Excel days, Origin day numbers, a fraction of a day) converts them on the way in:
// lib/columnTimeParse.ts. The reader of which column is which is lib/columnKind.ts.
//
// A pattern is one of the closed lists below, never a free format string. A value that cannot be drawn in its pattern
// (a month of 13, a date past year 9999) shows as the plain number, never as a guess.

import { civilFromDays } from "./formulaCalendar";

import { AUTO, type ColumnTime, DEFAULT_PATTERN } from "./columnTimeKinds";
export * from "./columnTimeKinds";

export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"] as const;
export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;

const MS_PER_DAY = 86400000;
const FIRST_DAY = -719162; // 0001-01-01
const END_DAY = 2932897; // 10000-01-01
const p2 = (n: number): string => String(n).padStart(2, "0");

/** `v` seconds in milliseconds: rounded to the millisecond first, then cut to the whole second unless `withMs`. A number that
 *  came from a fraction of a day lies a hair below its second (12:20:59.9999999), and must not show the minute before. */
function wholeMs(v: number, withMs: boolean): number {
  const ms = Math.round(v * 1000);
  return withMs ? ms : Math.floor(ms / 1000) * 1000;
}

/** The calendar parts of epoch seconds `v` (milliseconds kept only when `withMs`), or null outside years 1 to 9999. */
function parts(v: number, withMs: boolean): { y: number; m: number; d: number; hh: number; mi: number; ss: number; ms: number; weekday: number } | null {
  if (!Number.isFinite(v) || Math.abs(v) > 1e12) return null;
  const total = wholeMs(v, withMs);
  const days = Math.floor(total / MS_PER_DAY);
  if (days < FIRST_DAY || days >= END_DAY) return null;
  const sod = total - days * MS_PER_DAY;
  const { y, m, d } = civilFromDays(days);
  return {
    y, m, d,
    hh: Math.floor(sod / 3600000),
    mi: Math.floor((sod % 3600000) / 60000),
    ss: Math.floor((sod % 60000) / 1000),
    ms: sod % 1000,
    weekday: ((((days + 4) % 7) + 7) % 7) + 1,
  };
}

function clock(v: number, pattern: string): string {
  const auto = pattern === AUTO; // the legacy clock: milliseconds only when there are some
  const withMs = pattern === "HH:MM:SS.sss" || auto;
  const total = wholeMs(v, withMs);
  const sod = ((total % MS_PER_DAY) + MS_PER_DAY) % MS_PER_DAY; // wraps every 24 h, as the clock axis does
  const hh = Math.floor(sod / 3600000), mi = Math.floor((sod % 3600000) / 60000), ss = Math.floor((sod % 60000) / 1000);
  if (pattern === "HH:MM") return `${p2(hh)}:${p2(mi)}`;
  if (pattern === "h:MM AM/PM") return `${hh % 12 === 0 ? 12 : hh % 12}:${p2(mi)} ${hh < 12 ? "AM" : "PM"}`;
  const frac = String(sod % 1000).padStart(3, "0");
  return `${p2(hh)}:${p2(mi)}:${p2(ss)}${withMs && !(auto && frac === "000") ? `.${frac}` : ""}`;
}

function date(v: number, pattern: string): string {
  const t = parts(v, false);
  if (!t) return String(v);
  const Y = String(t.y).padStart(4, "0");
  const hm = `${p2(t.hh)}:${p2(t.mi)}`;
  switch (pattern) {
    case "YYYY-MM-DD": return `${Y}-${p2(t.m)}-${p2(t.d)}`;
    case "YYYY-MM-DD HH:MM": return `${Y}-${p2(t.m)}-${p2(t.d)} ${hm}`;
    case "DD.MM.YYYY": return `${p2(t.d)}.${p2(t.m)}.${Y}`;
    case "DD/MM/YYYY": return `${p2(t.d)}/${p2(t.m)}/${Y}`;
    case "MM/DD/YYYY": return `${p2(t.m)}/${p2(t.d)}/${Y}`;
    case "D MMM YYYY": return `${t.d} ${MONTHS[t.m - 1].slice(0, 3)} ${Y}`;
    case "MMM YYYY": return `${MONTHS[t.m - 1].slice(0, 3)} ${Y}`;
    case "YYYY": return Y;
    default: {
      const f = parts(v, true) ?? t; // the fraction of a second only when there is one
      return `${Y}-${p2(t.m)}-${p2(t.d)} ${hm}:${p2(f.ss)}${f.ms ? `.${String(f.ms).padStart(3, "0")}` : ""}`;
    }
  }
}

/** One cell in its pattern. A missing value is an em-dash (the grid's own); a value the pattern cannot draw is the number. */
export function formatTimeCell(v: number | undefined, ct: ColumnTime): string {
  if (v == null || !Number.isFinite(v)) return "—";
  if (ct.kind === "date") return date(v, ct.pattern);
  if (ct.kind === "time") return Math.abs(v) > 1e12 ? String(v) : clock(v, ct.pattern);
  const n = ct.kind === "month" ? 12 : 7;
  if (!Number.isInteger(v) || v < 1 || v > n || ct.pattern === "number") return String(v);
  const name = ct.kind === "month" ? MONTHS[v - 1] : WEEKDAYS[v - 1];
  return ct.pattern === "March" ? name : name.slice(0, 3);
}

/** The sample the dialogs show a pattern with: 24 March 2026, 15:04:05 UTC (a day above 12, so day and month cannot be confused). */
export const SAMPLE_INSTANT = 1774364645;

/** `ct` drawn with a fixed sample, for the Format dialog's pattern list. */
export function sampleOf(ct: ColumnTime): string {
  if (ct.kind === "time") return formatTimeCell(15 * 3600 + 4 * 60 + 5.25, ct);
  if (ct.kind === "month") return formatTimeCell(3, ct);
  if (ct.kind === "weekday") return formatTimeCell(3, ct);
  return formatTimeCell(SAMPLE_INSTANT, ct);
}

/** A date as the clipboard carries it: ISO text with the time of day (and milliseconds when there are some), empty for a
 *  missing cell. Every date pattern reads it back (lib/columnTimeParse.ts), so a copy loses nothing. */
export function isoText(v: number | null | undefined): string {
  return v == null || !Number.isFinite(v) ? "" : formatTimeCell(v, { kind: "date", pattern: DEFAULT_PATTERN.date });
}
