// The worksheet's display number formats beyond Origin's plain three (decimal places, scientific, significant
// digits, which stay in lib/columnProps.ts): engineering, percent, thousands separators and a custom pattern.
// Display only, like the rest: the stored number, copies' source, plots and fits keep full precision.
//
// THE CUSTOM PATTERN is a small documented subset (Excel's number-format language, never evaluated as code; it
// is parsed by one regular expression):
//
//   [prefix] integer-part [. decimals] [E+0 | E+00 ...] [%] [suffix]
//
//   integer part   `0`s (zero-padded to that many digits), optionally led by `#`s; `#,##0` adds thousands
//                  separators. A bare `#` or `#.##` is not allowed: at least one `0` is required.
//   decimals       one or more `0`: that many fixed decimal places.
//   E+0            scientific with that many exponent digits (at least), the sign always shown.
//   %              multiplies by 100 and appends `%`.
//   prefix/suffix  any text without `0` or `#`, shown as is ("$", " K", " Oe"). It must not contain a `0` or `#`.
//
// Examples: `0.00`, `#,##0.0`, `$#,##0.00`, `0.0%`, `0.00E+00`, `0.000 K` (quotes are not part of the language).
// A pattern that does not parse gives a reason, never a guessed format.

import type { NumberFormat } from "./columnProps";

/** The menu wording for each kind (the format dialog's select). */
export const NUMBER_FORMAT_LABELS: Record<NumberFormat["kind"] | "auto", string> = {
  auto: "Auto",
  decimal: "Decimal places",
  sci: "Scientific",
  eng: "Engineering",
  sig: "Significant digits",
  percent: "Percent",
  custom: "Custom pattern",
};

const MAX_PATTERN = 40;
const MAX_DECIMALS = 17;
const PATTERN = /^([^0#]*)((?:#,)?#*0+)(?:\.(0+))?(?:E\+(0+))?(%?)([^0#]*)$/;

export interface ParsedPattern {
  prefix: string;
  suffix: string;
  thousands: boolean;
  minInt: number;
  decimals: number;
  expDigits: number;
  percent: boolean;
}

/** `pattern` parsed, or the reason it cannot be. */
export function parseNumberPattern(pattern: string): ParsedPattern | string {
  if (pattern.length === 0) return "type a pattern, for example #,##0.00";
  if (pattern.length > MAX_PATTERN) return `a pattern holds at most ${MAX_PATTERN} characters`;
  const m = PATTERN.exec(pattern);
  if (!m) return "not a pattern this sheet knows: use 0 and #, one dot, E+0 and % (for example #,##0.00 or 0.0E+00)";
  const int = m[2];
  const decimals = (m[3] ?? "").length;
  if (decimals > MAX_DECIMALS) return `at most ${MAX_DECIMALS} decimal places`;
  return {
    prefix: m[1],
    suffix: m[6],
    thousands: int.startsWith("#,"),
    minInt: (int.match(/0/g) ?? []).length,
    decimals,
    expDigits: (m[4] ?? "").length,
    percent: m[5] === "%",
  };
}

/** Group the integer digits of an unsigned fixed-notation string in threes. */
function group(fixed: string): string {
  const [int, frac] = fixed.split(".");
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return frac === undefined ? grouped : `${grouped}.${frac}`;
}

/** Engineering notation: the exponent a multiple of 3, `digits` decimals in the mantissa (1 <= |m| < 1000). */
export function formatEngineering(v: number, digits: number): string {
  if (v === 0) return `${(0).toFixed(digits)}e+0`;
  let exp = Math.floor(Math.log10(Math.abs(v)) / 3) * 3;
  let mant = v / 10 ** exp;
  // Rounding can carry the mantissa to 1000 ("999.9996" at 3 decimals): renormalize.
  if (Math.abs(Number(mant.toFixed(digits))) >= 1000) {
    exp += 3;
    mant = v / 10 ** exp;
  }
  return `${mant.toFixed(digits)}e${exp < 0 ? "-" : "+"}${Math.abs(exp)}`;
}

function formatPattern(v: number, p: ParsedPattern): string {
  const x = p.percent ? v * 100 : v;
  const neg = x < 0 && Number(Math.abs(x).toFixed(p.decimals)) !== 0;
  const a = Math.abs(x);
  let body: string;
  if (p.expDigits > 0) {
    const [mant, e] = a.toExponential(p.decimals).split("e");
    const sign = e.startsWith("-") ? "-" : "+";
    body = `${mant}E${sign}${e.replace(/^[+-]/, "").padStart(p.expDigits, "0")}`;
  } else {
    const [int, frac] = a.toFixed(p.decimals).split(".");
    const padded = int.padStart(p.minInt, "0");
    body = frac === undefined ? padded : `${padded}.${frac}`;
    if (p.thousands) body = group(body);
  }
  return `${neg ? "-" : ""}${p.prefix}${body}${p.percent ? "%" : ""}${p.suffix}`;
}

const MISSING = "—";

/** Format one cell under any display format (the three plain kinds delegate to `plain`, columnProps.formatNumber). */
export function formatCellNumber(
  v: number | undefined,
  f: NumberFormat,
  plain: (v: number | undefined, f: NumberFormat) => string,
): string {
  if (v == null || !Number.isFinite(v)) return MISSING;
  const digits = Math.max(0, Math.min(MAX_DECIMALS, Math.round(Number.isFinite(f.digits) ? f.digits : 0)));
  switch (f.kind) {
    case "eng":
      return formatEngineering(v, digits);
    case "percent": {
      const out = (v * 100).toFixed(digits);
      return `${f.thousands ? group(out) : out}%`;
    }
    case "custom": {
      const p = parseNumberPattern(f.pattern ?? "");
      return typeof p === "string" ? MISSING : formatPattern(v, p);
    }
    case "decimal":
      return f.thousands ? group(v.toFixed(digits)) : plain(v, f);
    default:
      return plain(v, f);
  }
}
