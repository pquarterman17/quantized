// The Axis popup's "Decimal style" (item 54, P25): plain decimals, commas in the integer digits, percent, or a
// custom pattern. It belongs to the decimal ("fixed") Number format only and is stored beside it as
// `thousands` / `percent` / `pattern` (lib/axisFormat.ts); the labels are drawn by lib/tickFormats.ts and
// `calc/number_pattern.py`. Pure.
//
// `recipOffset` (Offset reciprocal's typed c, lib/axisOffsetRecip.ts) is SAFE-DROP the same way: v0.46.0 draws a plain linear axis with the true tick labels.
//
// SAFE-DROP against v0.46.0 (`git show v0.46.0:frontend/src/lib/axisFormat.ts`): its sanitizeAxisExtras copies known keys
// only, and these three ride on mode "fixed", which it knows. So a file saved here opens there with the labels as plain
// decimals of the TRUE values (0.5 reads 0.50, never a wrong number) and every neighbour in the same format kept. Were
// they a new `mode` value, its isAxisFormat would refuse the whole format (probability scale, divide and breaks lost).

import type { AxisFormat, TickMode } from "./types";
import { parseNumberPattern } from "./columnProps";

export type NumLook = "plain" | "thousands" | "percent" | "pattern";
export interface NumLookDraft { numLook: NumLook; pattern: string }

export const NUM_LOOKS: { value: NumLook; label: string }[] = [
  { value: "plain", label: "Plain" },
  { value: "thousands", label: "Thousands separators (1,000)" },
  { value: "percent", label: "Percent (0.5 reads 50%)" },
  { value: "pattern", label: "Custom pattern" },
];

export function numLookDraft(fmt: AxisFormat): NumLookDraft {
  if (fmt.mode !== "fixed") return { numLook: "plain", pattern: "" };
  if (typeof fmt.pattern === "string") return { numLook: "pattern", pattern: fmt.pattern };
  return { numLook: fmt.percent ? "percent" : fmt.thousands ? "thousands" : "plain", pattern: "" };
}

/** The format keys of a draft (none unless the mode is the decimal one). */
export function numLookFmt(d: NumLookDraft & { mode: TickMode }): Pick<AxisFormat, "thousands" | "percent" | "pattern"> {
  if (d.mode !== "fixed") return {};
  return d.numLook === "thousands" ? { thousands: true } : d.numLook === "percent" ? { percent: true } : d.numLook === "pattern" && d.pattern ? { pattern: d.pattern } : {};
}

/** Why the pattern cannot be used (the worksheet dialog's wording), or none. */
export function numLookErrors(d: NumLookDraft & { mode: TickMode }): string[] {
  if (d.mode !== "fixed" || d.numLook !== "pattern") return [];
  const p = parseNumberPattern(d.pattern);
  return typeof p === "string" ? [`Number pattern: ${p}.`] : [];
}
