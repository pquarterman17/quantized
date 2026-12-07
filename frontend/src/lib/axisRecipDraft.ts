// The Axis popup's "Offset reciprocal" type (item 54, P5): its typed offset c is the format key `recipOffset`
// (lib/axisOffsetRecip.ts). The scale itself stays "linear" in the view, so an older release draws a plain linear axis. Pure.

import type { AxisFormat } from "./types";

/** The offset field, and (P29) the NAME of the column the tick labels come from (blank = none). */
export interface RecipDraft { recipOffset: string; labelFrom: string }

/** The draft's offset field for a format. */
export const recipDraft = (fmt: AxisFormat): RecipDraft => ({ recipOffset: fmt.recipOffset === undefined ? "" : String(fmt.recipOffset), labelFrom: fmt.labelFrom ?? "" });

const offsetOf = (s: string): number | null => (s.trim() !== "" && Number.isFinite(Number(s)) ? Number(s) : null);

/** The format key of a draft whose Type is the Offset reciprocal. */
export const recipFmt = (d: RecipDraft & { scale: string }): Pick<AxisFormat, "recipOffset" | "labelFrom"> => {
  const c = d.scale === "offsetRecip" ? offsetOf(d.recipOffset) : null;
  return { ...(c === null ? {} : { recipOffset: c }), ...(d.labelFrom ? { labelFrom: d.labelFrom } : {}) };
};

/** Why the draft cannot be drawn: the offset must be a number, and no limit or tick may sit at or below -c. */
export function recipErrors(d: RecipDraft & { scale: string; from: string; to: string; tickAt: string }, hasBreak: boolean): string[] {
  if (d.scale !== "offsetRecip") return [];
  const c = offsetOf(d.recipOffset);
  if (c === null) return ["Offset reciprocal needs its offset c as a number."];
  const out: string[] = [];
  const bad = [d.from, d.to, ...d.tickAt.split(",")].some((t) => t.trim() !== "" && Number.isFinite(Number(t)) && Number(t) + c <= 0);
  if (bad) out.push(`An Offset reciprocal axis needs limits and tick positions above ${-c} (value + offset must be positive).`);
  if (hasBreak) out.push("An Offset reciprocal axis cannot have a break.");
  return out;
}
