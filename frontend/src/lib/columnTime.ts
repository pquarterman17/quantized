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

export type TimeKind = "date" | "time" | "month" | "weekday";

/** A column's kind and the pattern it is shown in. `auto` (never saved) is the legacy look of a column that only carries
 *  the importers' flag: a date column reads as dates (date only when every value is midnight), a clock as HH:MM:SS. */
export interface ColumnTime {
  kind: TimeKind;
  pattern: string;
}

export const DATE_PATTERNS = [
  "YYYY-MM-DD",
  "YYYY-MM-DD HH:MM",
  "YYYY-MM-DD HH:MM:SS",
  "DD.MM.YYYY",
  "DD/MM/YYYY",
  "MM/DD/YYYY",
  "D MMM YYYY",
  "MMM YYYY",
  "YYYY",
] as const;
export const TIME_PATTERNS = ["HH:MM", "HH:MM:SS", "HH:MM:SS.sss", "h:MM AM/PM"] as const;
export const NAME_PATTERNS = ["number", "Mar", "March"] as const;

/** The pattern of a column that only carries an importer's flag (see ColumnTime). Never saved. */
export const AUTO = "auto";

export const TIME_KINDS: readonly TimeKind[] = ["date", "time", "month", "weekday"];

/** The patterns of `kind`, in the order the Format dialog lists them. */
export function patternsOf(kind: TimeKind): readonly string[] {
  return kind === "date" ? DATE_PATTERNS : kind === "time" ? TIME_PATTERNS : NAME_PATTERNS;
}

/** What a column of `kind` shows when the user has chosen no pattern. */
export const DEFAULT_PATTERN: Readonly<Record<TimeKind, string>> = {
  date: "YYYY-MM-DD HH:MM:SS",
  time: "HH:MM:SS",
  month: "number",
  weekday: "number",
};

export const isTimeKind = (k: unknown): k is TimeKind => typeof k === "string" && (TIME_KINDS as readonly string[]).includes(k);

/** Is `p` in the closed list of `kind`? (A saved pattern is checked here when it is read.) */
export const isKnownPattern = (kind: TimeKind, p: unknown): p is string => typeof p === "string" && patternsOf(kind).includes(p);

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
