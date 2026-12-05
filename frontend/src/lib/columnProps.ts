// User-set worksheet column properties (`Dataset.columnProps`): the Comments
// header row and the per-column DISPLAY number format of Origin's Column
// Properties dialog. Pure — the store writes go through
// store/worksheetColumns.ts, the grid reads the formatter below.
//
// Keyed by column like every other channel-indexed Dataset field (-1 = the X
// column), so a column insert / delete / move remaps it through
// lib/channelRemap.ts's `remapDatasetChannels` with the rest.
//
// Also here (G27): spec limits and free-text tags (lib/columnSpecs.ts).
//
// A display format never touches the stored number: copy, export, formulas
// and plots keep full precision, exactly as Origin's display format does.

import { cleanSpec, cleanTags, type SpecLimits } from "./columnSpecs";
import { type TimeKind, isKnownPattern, isTimeKind } from "./columnTimeKinds";
import { cleanInterval, type SamplingInterval } from "./samplingInterval";

/** A worksheet column's DISPLAY number format (Origin's Column Properties ›
 *  Display): fixed decimal places, scientific, or significant digits. Only
 *  the grid's text changes, never the stored number. */
export interface NumberFormat {
  kind: "decimal" | "sci" | "sig" | "general" | "eng" | "percent" | "custom" | TimeKind;
  /** Digits for the numeric kinds; 0 for a date, time, month or weekday (whose `pattern` is one of lib/columnTime.ts's closed lists). */
  digits: number;
  /** Thousands separators: kind "decimal" and "percent" only (lib/numberFormatCustom.ts). */
  thousands?: boolean;
  /** Kind "custom": the pattern, a small documented subset (lib/numberFormatCustom.ts). */
  pattern?: string;
}

/** User-set worksheet column properties, keyed by column (-1 = X) in
 *  `Dataset.columnProps`: the Comments header row and the display format. */
export interface ColumnProps {
  comment?: string;
  format?: NumberFormat;
  /** LSL / USL / Target (JMP "Spec Limits"); feeds SPC pre-fill. */
  spec?: SpecLimits;
  /** Free-text tags, in the order typed. */
  tags?: string[];
  /** The column's width in pixels (-1 = X), saved with the sheet; absent = the default width. View only. */
  width?: number;
  /** The column's type when it is not Number: Text, or Text and numbers (lib/cellText.ts). Absent = Number. */
  type?: "text" | "mixed" | "complex";
  /** Missing-value codes (lib/missingCodes.ts): numbers and words that mean "no value" in this column. Absent = none. */
  missing?: (number | string)[];
  /** The column's short name: formulas accept it beside the letter (lib/columnShortNames.ts). Absent = the letter only. */
  short?: string;
  /** The sampling interval of the X column (-1 only; lib/samplingInterval.ts): the X values were written from it. */
  interval?: SamplingInterval;
  /** A part column of a complex column (lib/complexColumn.ts): `of` is the complex column's name Z (its channel is Re(Z)), `part` what this column shows. Kept current by the sweep. */
  part?: { of: string; part: "im" | "abs" | "deg" | "rad" };
  /** DISPLAY ONLY (never saved, never read back): the kept formula of a data column, put here for the header
   *  (components/Stage/worksheet/keptFormulaView.ts); the formula itself is `Dataset.colFormulas`. */
  formula?: string;
}

/** Origin's three numeric display choices; `null` is "Auto" (the grid's own
 *  per-column precision, components/Stage/worksheet/cellFormat.ts). */
export type NumericFormatKind = Exclude<NumberFormat["kind"], TimeKind>;
export const NUMBER_FORMAT_KINDS: readonly NumericFormatKind[] = ["decimal", "sci", "eng", "sig", "general", "percent", "custom"];

/** The largest digit count any kind accepts (toFixed/toPrecision's own limit
 *  is higher, but no lab number has more than double precision's 17). */
export const MAX_FORMAT_DIGITS = 17;

/** Clamp a requested digit count into the kind's valid range: 0..17 decimals,
 *  0..17 mantissa decimals, 1..17 significant digits. */
export function clampDigits(kind: NumberFormat["kind"], digits: number): number {
  const d = Number.isFinite(digits) ? Math.round(digits) : 0;
  return Math.max(kind === "sig" || kind === "general" ? 1 : 0, Math.min(MAX_FORMAT_DIGITS, d));
}

/** "General": `digits` significant digits with trailing zeros dropped, plain from 1e-3 up to 1e5 and an exponent outside
 *  it (the Inspector's and the fit panel's rule, fixed here so a saved sheet reads the same everywhere): 13, 1.98735,
 *  0.0199978, 1.973e-23. Display only. An older release does not know the kind and draws the default. */
export function formatGeneral(v: number, digits: number): string {
  const a = Math.abs(v);
  if (a !== 0 && (a < 1e-3 || a >= 1e5)) return v.toExponential(digits - 1).replace(/\.?0+e/, "e");
  return String(Number(v.toPrecision(digits)));
}

/** Format one cell under an explicit format; em-dash for missing, like the
 *  grid's automatic formatter. */
export function formatNumber(v: number | undefined, f: NumberFormat): string {
  if (v == null || !Number.isFinite(v)) return "—";
  const digits = clampDigits(f.kind, f.digits);
  if (f.kind === "decimal") return v.toFixed(digits);
  if (f.kind === "sci") return v.toExponential(digits);
  if (f.kind === "sig") return v.toPrecision(digits);
  if (f.kind === "general") return formatGeneral(v, digits);
  return "—"; // eng, percent and custom are drawn by lib/numberFormatCustom.ts (the grid's formatter)
}

/** `props` with column `col`'s entry patched; a field set to `undefined` is
 *  removed, an emptied entry is dropped, and an emptied map is `undefined`
 *  (the store's "absent rather than empty" convention). */
export function patchColumnProps(
  props: Record<number, ColumnProps> | undefined,
  col: number,
  patch: Partial<ColumnProps>,
): Record<number, ColumnProps> | undefined {
  const next: ColumnProps = { ...props?.[col], ...patch };
  if (next.comment === undefined || next.comment === "") delete next.comment;
  if (next.format === undefined) delete next.format;
  if (next.width === undefined) delete next.width;
  if (next.type === undefined) delete next.type;
  if (next.interval === undefined) delete next.interval;
  if (!next.missing?.length) delete next.missing;
  if (!next.short) delete next.short;
  if (next.part === undefined) delete next.part;
  const spec = cleanSpec(next.spec);
  if (spec) next.spec = spec;
  else delete next.spec;
  const tags = cleanTags(next.tags);
  if (tags) next.tags = tags;
  else delete next.tags;
  const out = { ...props };
  if (Object.keys(next).length) out[col] = next;
  else delete out[col];
  return Object.keys(out).length ? out : undefined;
}

/** Load-time sanitizer for a `.dwk`'s `columnProps`: integer keys in
 *  `[-1, width)`, a string comment, a known format kind with a numeric digit
 *  count (clamped). `undefined` when nothing valid remains. */
export function sanitizeColumnProps(raw: unknown, width: number): Record<number, ColumnProps> | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  let out: Record<number, ColumnProps> | undefined;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const c = Number(k);
    if (!Number.isInteger(c) || c < -1 || c >= width || !v || typeof v !== "object") continue;
    const entry = v as { short?: unknown; comment?: unknown; spec?: unknown; tags?: unknown; width?: unknown; type?: unknown; missing?: unknown; part?: { of?: unknown; part?: unknown }; format?: { kind?: unknown; digits?: unknown; thousands?: unknown; pattern?: unknown } };
    const kind = entry.format?.kind;
    const format =
      isTimeKind(kind) && isKnownPattern(kind, entry.format?.pattern) // an unknown kind or pattern from a file shows the number
        ? { kind, digits: 0, pattern: entry.format.pattern }
        : typeof kind === "string" && (NUMBER_FORMAT_KINDS as readonly string[]).includes(kind) && typeof entry.format?.digits === "number"
        ? {
            kind: kind as NumberFormat["kind"],
            digits: clampDigits(kind as NumberFormat["kind"], entry.format.digits),
            ...(entry.format.thousands === true ? { thousands: true } : {}),
            ...(typeof entry.format.pattern === "string" ? { pattern: entry.format.pattern } : {}), // parsed (and bounded) where it is drawn
          }
        : undefined;
    const comment = typeof entry.comment === "string" && entry.comment !== "" ? entry.comment : undefined;
    const px = typeof entry.width === "number" && entry.width > 0 && entry.width < 1e5 ? Math.round(entry.width) : undefined; // clamped where it is read
    const missing = Array.isArray(entry.missing) ? [...new Set(entry.missing.filter((m) => (typeof m === "number" && Number.isFinite(m)) || (typeof m === "string" && m !== "" && m.length <= 32)))].slice(0, 8) : [];
    const short = typeof entry.short === "string" && entry.short.length <= 31 && /^[A-Za-z][A-Za-z0-9_]*$/.test(entry.short) ? entry.short : undefined; // uniqueness is judged where it is read (lib/columnShortNames.ts)
    out = patchColumnProps(out, c, { short, interval: c === -1 ? cleanInterval((entry as { interval?: unknown }).interval) : undefined, missing, comment, format, width: px, type: entry.type === "text" || entry.type === "mixed" || entry.type === "complex" ? entry.type : undefined, part: typeof entry.part?.of === "string" && (entry.part.part === "im" || entry.part.part === "abs" || entry.part.part === "deg" || entry.part.part === "rad") ? { of: entry.part.of, part: entry.part.part } : undefined, spec: cleanSpec(entry.spec), tags: cleanTags(entry.tags) });
  }
  return out;
}

// ---- Display formats beyond decimal / scientific / significant (formerly lib/numberFormatCustom.ts; one module so the
// formats add no chunk of their own to the start-up map) ------------------------------------------------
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

/** The menu wording for each kind (the format dialog's select). */
export const NUMBER_FORMAT_LABELS: Record<NumericFormatKind | "auto", string> = {
  auto: "Auto",
  decimal: "Decimal places",
  sci: "Scientific",
  eng: "Engineering",
  sig: "Significant digits",
  general: "General",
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
export function group(fixed: string): string {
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

/** `toFixed`, except that from 1e21 up (where `toFixed` itself turns to exponent form with no decimals) the
 *  value reads `1.00e+21` with the same decimals: the rule the export's twin (calc/number_pattern.py) shares. */
export const fixedText = (x: number, d: number): string => (Math.abs(x) >= 1e21 ? x.toExponential(Math.min(d, 20)) : x.toFixed(d));

/** `v` drawn in a parsed pattern: a worksheet cell and an axis label alike (pinned with calc/number_pattern.py). */
export function formatPattern(v: number, p: ParsedPattern): string {
  const x = p.percent ? v * 100 : v;
  const neg = x < 0 && Number(fixedText(Math.abs(x), p.decimals)) !== 0;
  const a = Math.abs(x);
  let body: string;
  if (p.expDigits > 0) {
    const [mant, e] = a.toExponential(p.decimals).split("e");
    const sign = e.startsWith("-") ? "-" : "+";
    body = `${mant}E${sign}${e.replace(/^[+-]/, "").padStart(p.expDigits, "0")}`;
  } else {
    body = fixedText(a, p.decimals);
    if (a < 1e21) {
      const [int, frac] = body.split(".");
      const padded = int.padStart(p.minInt, "0");
      body = frac === undefined ? padded : `${padded}.${frac}`;
      if (p.thousands) body = group(body);
    }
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
