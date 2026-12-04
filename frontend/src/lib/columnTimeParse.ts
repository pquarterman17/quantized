// Reading a date, a time of day, a month or a weekday back: what a user types or pastes into a cell of such a column
// (lib/columnTime.ts), and the conversion of plain numbers that mean something else (Excel days, Origin day numbers,
// a fraction of a day). Pure, UTC, and FAIL CLOSED: a text that cannot be read is refused with the reason, never
// guessed. 31 February is refused; a two-digit year is refused (one rule, stated in the message).
//
// What reads, for a date column: ISO (`2026-03-01`, `2026-03-01 12:30`, `T`, an offset) ALWAYS, plus the form of the
// column's own pattern (`DD.MM.YYYY` reads `24.03.2026`; the pattern's order decides between day and month). A bare
// number is NOT a date, except a four-digit year in a `YYYY` column. For a time column: `H:MM[:SS[.fff]]` and
// `h:MM[:SS] AM/PM`, and a bare number is seconds since midnight (the column's own unit). Month and weekday: a number
// (1 to 12, 1 to 7), a full name or its three-letter form.

import { type ColumnTime, MONTHS, WEEKDAYS, formatTimeCell, SAMPLE_INSTANT } from "./columnTime";
import { daysFromCivil, makeEpoch, parseIsoDate } from "./formulaCalendar";

export type TimeParse = { value: number } | { error: string };

const MISSING: TimeParse = { value: Number.NaN };
const TIME_PART = String.raw`(?:[ T](\d{1,2}):(\d{2})(?::(\d{2})(?:[.,](\d{1,3}))?)?)?`;
const RE_DOT = new RegExp(String.raw`^(\d{1,2})\.(\d{1,2})\.(\d{4})${TIME_PART}$`);
const RE_SLASH = new RegExp(String.raw`^(\d{1,2})/(\d{1,2})/(\d{4})${TIME_PART}$`);
const RE_NAMED = new RegExp(String.raw`^(\d{1,2})[ -]([A-Za-z]{3,9})\.?[ -](\d{4})${TIME_PART}$`);
const RE_MONTH_YEAR = /^([A-Za-z]{3,9})\.?[ -](\d{4})$/;
const RE_SHORT_YEAR = /^\d{1,2}[./-]\d{1,2}[./-]\d{2}(?:\D.*)?$/;
const RE_CLOCK = /^(\d{1,2}):(\d{2})(?::(\d{2})(?:[.,](\d{1,3}))?)?(?:\s*([AaPp])\.?[Mm]\.?)?$/;

const EXAMPLE_INSTANT = (p: string): string => formatTimeCell(SAMPLE_INSTANT, { kind: "date", pattern: p });

/** Index (1-based) of a month or weekday given by its name, or 0. Names are English, full or the first three letters. */
function nameIndex(text: string, names: readonly string[]): number {
  const t = text.toLowerCase();
  const i = names.findIndex((n) => n.toLowerCase() === t || n.slice(0, 3).toLowerCase() === t);
  return i + 1;
}

function withTime(m: RegExpExecArray, from: number, y: number, mo: number, d: number): TimeParse {
  const [hh, mi, ss] = [Number(m[from] ?? 0), Number(m[from + 1] ?? 0), Number(m[from + 2] ?? 0)];
  const frac = m[from + 3] ? Number(`0.${m[from + 3]}`) : 0;
  if (m[from] !== undefined && (hh > 23 || mi > 59 || ss > 59)) return { error: "the time is not real (hours 0 to 23, minutes and seconds 0 to 59)" };
  const t = makeEpoch(y, mo, d, hh, mi, ss);
  if (Number.isNaN(t)) return { error: mo >= 1 && mo <= 12 && d >= 1 && d <= 31 ? "that day does not exist in that month" : "the day or month is out of range" };
  return { value: t + frac };
}

function parseDate(s: string, pattern: string): TimeParse {
  const iso = parseIsoDate(s);
  if (Number.isFinite(iso)) return { value: iso };
  let m: RegExpExecArray | null;
  if (pattern === "DD.MM.YYYY" && (m = RE_DOT.exec(s))) return withTime(m, 4, Number(m[3]), Number(m[2]), Number(m[1]));
  if (pattern === "DD/MM/YYYY" && (m = RE_SLASH.exec(s))) return withTime(m, 4, Number(m[3]), Number(m[2]), Number(m[1]));
  if (pattern === "MM/DD/YYYY" && (m = RE_SLASH.exec(s))) return withTime(m, 4, Number(m[3]), Number(m[1]), Number(m[2]));
  if (pattern === "D MMM YYYY" && (m = RE_NAMED.exec(s))) {
    const mo = nameIndex(m[2], MONTHS);
    return mo ? withTime(m, 4, Number(m[3]), mo, Number(m[1])) : { error: `"${m[2]}" is not a month name` };
  }
  if (pattern === "MMM YYYY" && (m = RE_MONTH_YEAR.exec(s))) {
    const mo = nameIndex(m[1], MONTHS);
    return mo ? withTime(m, 3, Number(m[2]), mo, 1) : { error: `"${m[1]}" is not a month name` };
  }
  if (pattern === "YYYY" && /^\d{4}$/.test(s)) return withTime([] as unknown as RegExpExecArray, 0, Number(s), 1, 1);
  if (RE_SHORT_YEAR.test(s)) return { error: "write the year with four digits (two-digit years are not guessed)" };
  if (Number.isFinite(Number(s))) return { error: `a number is not a date: type a date such as ${EXAMPLE_INSTANT(pattern === "YYYY" ? "YYYY-MM-DD" : pattern)}` };
  const own = pattern.startsWith("YYYY-MM-DD") ? "YYYY-MM-DD" : pattern;
  return { error: `not a date: write it as ${own === "YYYY-MM-DD" ? "YYYY-MM-DD" : `${EXAMPLE_INSTANT(own)} or YYYY-MM-DD`}` };
}

function parseClock(s: string): TimeParse {
  const m = RE_CLOCK.exec(s);
  if (!m) return Number.isFinite(Number(s)) ? { value: Number(s) } : { error: "not a time of day: write it as 15:04 or 15:04:05" };
  let hh = Number(m[1]);
  const [mi, ss] = [Number(m[2]), Number(m[3] ?? 0)];
  if (m[5]) {
    if (hh < 1 || hh > 12) return { error: "with AM or PM the hour is 1 to 12" };
    hh = (hh % 12) + (m[5].toLowerCase() === "p" ? 12 : 0);
  }
  if (hh > 23 || mi > 59 || ss > 59) return { error: "the time is not real (hours 0 to 23, minutes and seconds 0 to 59)" };
  return { value: hh * 3600 + mi * 60 + ss + (m[4] ? Number(`0.${m[4]}`) : 0) };
}

function parseNamed(s: string, n: number, names: readonly string[], what: string): TimeParse {
  if (/^\d+$/.test(s)) {
    const v = Number(s);
    return v >= 1 && v <= n ? { value: v } : { error: `a ${what} number is 1 to ${n}` };
  }
  const i = nameIndex(s, names);
  return i ? { value: i } : { error: `"${s}" is not a ${what} name or a number from 1 to ${n}` };
}

/** What a typed or pasted `text` means in a column shown as `ct`: `{ value }` (NaN for a blank: a missing cell), or
 *  `{ error }` with the reason in a sentence. */
export function parseTimeCell(text: string, ct: ColumnTime): TimeParse {
  const s = text.trim();
  if (s === "") return MISSING;
  if (ct.kind === "date") return parseDate(s, ct.pattern);
  if (ct.kind === "time") return parseClock(s);
  return ct.kind === "month" ? parseNamed(s, 12, MONTHS, "month") : parseNamed(s, 7, WEEKDAYS, "weekday");
}

// ---- Numbers that mean something else ----------------------------------------------------------------------------

/** What the plain numbers of a column are, when the user turns the column into a date or a time. `as-is` changes nothing. */
export type NumberUnit = "as-is" | "epoch-seconds" | "excel-days" | "origin-days" | "midnight-seconds" | "fraction-of-day";

export const UNIT_LABELS: Record<NumberUnit, string> = {
  "as-is": "Already right (no conversion)",
  "epoch-seconds": "Seconds since 1970",
  "excel-days": "Days (Excel)",
  "origin-days": "Day numbers (Origin)",
  "midnight-seconds": "Seconds since midnight",
  "fraction-of-day": "Fraction of a day",
};

/** Excel's day 1 is 1900-01-01 and day 60 is a 29 February that never existed, so only days from 61 (1 March 1900) are certain. */
const EXCEL_EPOCH_DAY = 25569; // 1970-01-01
const EXCEL_FIRST_SAFE = 61;
/** Origin's day number of 1970-01-01 (io/origin_project/opj_books.py: ORIGIN_DAY_NUMBER_OF_UNIX_EPOCH). */
const ORIGIN_EPOCH_DAY = 2440587;
const FIRST_SECOND = daysFromCivil(1, 1, 1) * 86400;
const END_SECOND = daysFromCivil(10000, 1, 1) * 86400;

/** Seconds to the millisecond: a day number times 86400 carries rounding noise that would make equal times unequal. */
const toMs = (sec: number): number => Math.round(sec * 1000) / 1000;

/** The stored number for plain number `v` read as `unit`, for a column of `kind` (date: epoch seconds; time: seconds since
 *  midnight). Missing cells stay missing. A number that is no date is refused with the reason. */
export function convertNumber(v: number, unit: NumberUnit, kind: "date" | "time"): TimeParse {
  if (!Number.isFinite(v)) return MISSING;
  if (kind === "time") {
    if (unit === "as-is" || unit === "midnight-seconds") return { value: v };
    if (unit === "fraction-of-day") return { value: toMs(v * 86400) };
    const day = unit === "epoch-seconds" ? v / 86400 : v; // a date's time of day: its fraction of a day (Excel and Origin days start at midnight too)
    return { value: toMs((day - Math.floor(day)) * 86400) % 86400 };
  }
  let sec: number;
  if (unit === "as-is" || unit === "epoch-seconds") sec = v;
  else if (unit === "excel-days") {
    if (v < EXCEL_FIRST_SAFE) return { error: "an Excel day below 61 is in early 1900, where Excel counts a 29 February that did not exist" };
    sec = toMs((v - EXCEL_EPOCH_DAY) * 86400);
  } else if (unit === "origin-days") sec = toMs((v - ORIGIN_EPOCH_DAY) * 86400);
  else return { error: `${UNIT_LABELS[unit].toLowerCase()} is a time of day, not a date` };
  return sec >= FIRST_SECOND && sec < END_SECOND ? { value: sec } : { error: "that is outside the years 1 to 9999" };
}
