// Constant-argument errors of the element-wise formula functions (plan item 51,
// "Formulas in scripts": the families beyond the signal one). LAZY chunk:
// lib/formulaRefs.ts hands `argumentRefusal` to the eager parser.
//
// An argument that does not depend on the data (a number written in the
// formula) can be invalid for EVERY row: `normpdf(A, 0, -1)` is a blank column
// whatever the sheet holds. That is an argument error (lib/formulaArgError.ts):
// the formula bar and Set Column Values refuse it through
// `constantArgumentRefusal` before anything is added or recorded. The same
// argument read from a column (one bad cell) stays a per-cell blank / badge:
// only an argument that evaluates with NO row, NO column and NO sheet is
// constant here, so a doubt always falls to "not constant" (the old behaviour).
//
// The rules below describe exactly where the function itself gives a blank (or
// throws) for every row, so a refusal never rejects a formula that had a value;
// formulaArgChecks.test.ts pins that premise function by function.

import { daysInMonth } from "./formulaCalendar";
import { argumentError } from "./formulaArgError";
import type { FormulaFn } from "./formulaTypes";

/** Does `fn` evaluate to a number with no row, no column and no sheet? A constant argument. */
export function isConstantArg(fn: FormulaFn): boolean {
  try {
    fn({}, undefined);
    return true;
  } catch {
    return false;
  }
}

/** The error for `msg`: an argument error when `src` is constant, else a plain (per-cell) one. */
export const argErr = (src: FormulaFn, msg: string): Error => (isConstantArg(src) ? argumentError(msg) : new Error(msg));

/** The constant values of a call's arguments (`undefined` where an argument reads data). */
type Known = readonly (number | undefined)[];
type Rule = (a: Known) => string | null;

const blank = (v: number | undefined): v is undefined => v === undefined || Number.isNaN(v);
/** A rule on one argument: refused when it is constant, not blank, and `ok` fails. */
const on =
  (i: number, ok: (v: number) => boolean, msg: string): Rule =>
  (a) =>
    blank(a[i]) || ok(a[i] as number) ? null : msg;

const POS = (i: number, what: string): Rule => on(i, (v) => v > 0, `${what} must be above 0`);
const PROB = (i: number, what: string): Rule => on(i, (v) => v >= 0 && v <= 1, `${what} must be from 0 to 1`);
const WHOLE = (i: number, what: string): Rule => on(i, Number.isInteger, `${what} must be a whole number`);
const TAIL = (i: number): Rule => on(i, (v) => v === 1 || v === 2, "tail must be 1 (upper tail) or 2 (lower tail, the default)");
const P = "the probability";

// ── the distribution functions (lib/formulaDist.ts) ─────────────────────

const LAMBDA = on(1, (v) => v >= 0, "lambda must be 0 or more");
const BINO: Rule[] = [on(1, (v) => Number.isInteger(v) && v >= 0, "n must be a whole number, 0 or more"), PROB(2, "p")];

const DIST: Record<string, Rule[]> = {
  normpdf: [POS(2, "sigma")],
  normcdf: [TAIL(1)],
  norminv: [PROB(0, P)],
  tpdf: [POS(1, "df")],
  tcdf: [POS(1, "df"), TAIL(2)],
  tinv: [PROB(0, P), POS(1, "df")],
  chi2pdf: [POS(1, "df")],
  chi2cdf: [POS(1, "df"), TAIL(2)],
  chi2inv: [PROB(0, P), POS(1, "df")],
  fpdf: [POS(1, "df1"), POS(2, "df2")],
  fcdf: [POS(1, "df1"), POS(2, "df2"), TAIL(3)],
  finv: [PROB(0, P), POS(1, "df1"), POS(2, "df2")],
  gampdf: [POS(1, "shape a"), POS(2, "scale b")],
  gamcdf: [POS(1, "shape a"), POS(2, "scale b"), TAIL(3)],
  gaminv: [PROB(0, P), POS(1, "shape a"), POS(2, "scale b")],
  betapdf: [POS(1, "a"), POS(2, "b")],
  betacdf: [POS(1, "a"), POS(2, "b"), TAIL(3)],
  betainv: [PROB(0, P), POS(1, "a"), POS(2, "b")],
  lognpdf: [POS(2, "sigma")],
  logncdf: [POS(2, "sigma"), TAIL(3)],
  logninv: [PROB(0, P), POS(2, "sigma")],
  wblpdf: [POS(1, "scale a"), POS(2, "shape b")],
  wblcdf: [POS(1, "scale a"), POS(2, "shape b"), TAIL(3)],
  wblinv: [PROB(0, P), POS(1, "scale a"), POS(2, "shape b")],
  exppdf: [POS(1, "the rate lambda")],
  expcdf: [POS(1, "the rate lambda"), TAIL(2)],
  expinv: [PROB(0, P), POS(1, "the rate lambda")],
  poisspdf: [LAMBDA],
  poisscdf: [LAMBDA],
  binopdf: BINO,
  binocdf: BINO,
};

// ── rounding, special and engineering functions ─────────────────────────

const DIGITS: Rule[] = [WHOLE(1, "digits")];
const bothKnown = (a: Known, i: number, j: number): boolean => !blank(a[i]) && !blank(a[j]);
const COMBINATIONS: Rule[] = [
  on(1, (v) => Number.isInteger(v) && v >= 0, "k must be a whole number, 0 or more"),
  (a) => (bothKnown(a, 0, 1) && (!Number.isInteger(a[0]) || (a[0] as number) < 0 || (a[1] as number) > (a[0] as number)) ? "n must be a whole number, 0 or more, and not less than k" : null),
];

// choose(k, …) is NOT here: a position out of range is its documented blank (lib/formulaEngineering.ts), pinned by formulaLookup.test.ts.
const OTHER: Record<string, Rule[]> = {
  floor: DIGITS,
  ceil: DIGITS,
  round: DIGITS,
  besselj: [WHOLE(0, "the order")],
  bessely: [WHOLE(0, "the order")],
  combin: COMBINATIONS,
  permut: COMBINATIONS,
  clamp: [(a) => (bothKnown(a, 1, 2) && (a[1] as number) > (a[2] as number) ? "lo must not be above hi" : null)],
  wrap: [(a) => (bothKnown(a, 1, 2) && (a[2] as number) <= (a[1] as number) ? "hi must be above lo" : null)],
  mod: [on(1, (v) => v !== 0, "the divisor must not be 0")],
};

// -- date functions (lib/formulaDate.ts, lib/formulaDateExtras.ts) --------
// make_date and weeknum give a missing result for every row when a constant part is out of range (formulaCalendar.ts
// makeEpoch, weekNum). monthname / weekdayname are NOT here: an unknown style is Origin's documented EMPTY text, a value.

const range = (i: number, lo: number, hi: number, what: string): Rule => on(i, (v) => Number.isInteger(v) && v >= lo && v <= hi, `${what} must be a whole number from ${lo} to ${hi}`);
const MOST_DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]; // February at its longest: the year is not known here
const notLeapFeb29: Rule = (a) => {
  const [y, m, d] = a;
  if (y === undefined || m !== 2 || d === undefined || !Number.isInteger(y) || !Number.isInteger(d) || y < 1 || y > 9999) return null;
  return d > daysInMonth(y, 2) ? "that year is not a leap year, so February has no 29th" : null;
};
const DATES: Record<string, Rule[]> = {
  make_date: [
    range(0, 1, 9999, "year"), range(1, 1, 12, "month"), range(2, 1, 31, "day"), range(3, 0, 23, "hour"), range(4, 0, 59, "minute"),
    on(5, (v) => Number.isFinite(v) && v >= 0 && v < 60, "second must be 0 or more and below 60"),
    (a) => (bothKnown(a, 1, 2) && Number.isInteger(a[1]) && (a[1] as number) >= 1 && (a[1] as number) <= 12 && (a[2] as number) > MOST_DAYS[(a[1] as number) - 1] ? "that month has no such day" : null),
    // The year is constant too: February's real length is known, so a non-leap 29 February is refused like the other days.
    notLeapFeb29,
  ],
  weeknum: [on(1, (v) => v === 1 || v === 2, "the week start must be 1 (Sunday) or 2 (Monday)"), on(2, (v) => v === 0 || v === 1 || v === 2, "the week-numbering system must be 0, 1 or 2")],
};

const RULES: Record<string, Rule[]> = { ...DIST, ...OTHER, ...DATES };

/** The argument error for `owner` when `arg` is a constant, not NaN (`value`), that its function refuses. For the text
 *  functions (lib/formulaText.ts), which parse their own arguments. A column argument is not constant: one bad cell stays blank. */
export function constantTextArgError(owner: string, arg: FormulaFn, value: number, msg: string): Error | undefined {
  return Number.isNaN(value) || !isConstantArg(arg) ? undefined : argumentError(`${owner}(): ${msg}`);
}

/** The refusal of a call of the plain function `fname` whose constant arguments are invalid for every row, or undefined. */
export function argumentRefusal(fname: string, args: readonly FormulaFn[]): Error | undefined {
  if (!Object.hasOwn(RULES, fname)) return undefined;
  const known = args.map((a) => {
    try {
      return a({}, undefined);
    } catch {
      return undefined;
    }
  });
  for (const rule of RULES[fname]) {
    const why = rule(known);
    if (why) return argumentError(`${fname}(): ${why}`);
  }
  return undefined;
}
