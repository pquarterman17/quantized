// The number looks of a decimal ("fixed") axis format, beyond decimal places: commas in the integer digits
// (`thousands`), percent (`percent`: the value times 100 and a "%": 0.5 reads "50%") and a custom pattern
// (`pattern`: the worksheet's own pattern language, lib/columnProps.ts, one module). Screen half of
// `calc/number_pattern.py`; both load `tests/fixtures/wire/number_formats.json`.
//
// A label is made from its VALUE and the axis' tick spacing, never from its place in the list. A decimal format
// floors its digits at what the spacing needs (two ticks never share a label); a pattern is exact: it is what the
// user typed. A value that is not a number is blank. Loaded with the axis extras (lib/axisExtras.ts).

import type uPlot from "uplot";

import { fixedText, formatPattern, group, parseNumberPattern, type ParsedPattern } from "./columnProps";
import type { AxisFormat } from "./axisFormat";
import { splitsIncrement } from "./autoTickValues";
import { decimalsForIncrement } from "./ticks";

export type NumberLook = Pick<AxisFormat, "digits" | "thousands" | "percent" | "pattern">;

/** The pattern of `fmt`, parsed; undefined when there is none or it does not parse (the decimal format stands). */
export function patternOf(fmt: Pick<AxisFormat, "pattern">): ParsedPattern | undefined {
  const p = typeof fmt.pattern === "string" ? parseNumberPattern(fmt.pattern) : undefined;
  return typeof p === "object" ? p : undefined;
}

/** Does this format carry a number look of its own (it applies to the decimal mode only)? */
export const hasNumberLook = (fmt: AxisFormat | null | undefined): boolean =>
  !!fmt && fmt.mode === "fixed" && (fmt.thousands === true || fmt.percent === true || patternOf(fmt) !== undefined);

/** One tick label. `incr` is the tick spacing (the digits floor). */
export function tickNumberText(look: NumberLook, v: number, incr: number): string {
  if (!Number.isFinite(v)) return "";
  const pat = patternOf(look);
  if (pat) return formatPattern(v, pat);
  const scale = look.percent ? 100 : 1;
  const x = v * scale;
  const d = Math.min(20, Math.max(Math.round(look.digits), decimalsForIncrement(incr * scale)));
  let body = fixedText(Math.abs(x), d);
  const neg = x < 0 && Number(body) !== 0;
  if (look.thousands) body = group(body);
  return `${neg ? "-" : ""}${body}${look.percent ? "%" : ""}`;
}

/** The uPlot `values` callback of an axis whose format carries a number look. */
export const numberLookValues = (fmt: AxisFormat) => (_u: uPlot, splits: number[], _i: number, _space: number, foundIncr: number): (string | null)[] => {
  const incr = splitsIncrement(splits, foundIncr);
  return splits.map((v) => (v == null ? null : tickNumberText(fmt, v, incr)));
};
