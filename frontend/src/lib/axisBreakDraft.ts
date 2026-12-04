// The axis popup's break table as a draft: one row per break (from, to, gap in percent of the axis, the share of the axis the
// part after the break takes, that part's own step), read from and written to `AxisFormat.breaks` + `breakLook`
// (`lib/axisBreakLook.ts`). Pure; the popup's lazy chunk only.

import { MAX_BREAK_GAP, MAX_BREAK_SHARE, MAX_BREAK_TOTAL, readBreakLook } from "./axisBreakLook";
import { MAX_AXIS_BREAKS, normalizeBreaks, type AxisFormat, type BreakLook, type BreakRow } from "./axisFormat";

export interface BreakRowDraft { from: string; to: string; gap: string; share: string; step: string }

export const emptyBreakRow = (): BreakRowDraft => ({ from: "", to: "", gap: "", share: "", step: "" });

const str = (v: number | undefined): string => (v === undefined ? "" : String(v));
const num = (s: string): number | null => {
  const t = s.trim();
  if (t === "") return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
};
const blank = (r: BreakRowDraft): boolean => !r.from.trim() && !r.to.trim() && !r.gap.trim() && !r.share.trim() && !r.step.trim();

/** The rows an axis shows: its valid breaks, each with the typed values saved for it. */
export function breakRowsOf(fmt: AxisFormat): BreakRowDraft[] {
  const breaks = normalizeBreaks(fmt.breaks) ?? [];
  const { rows } = readBreakLook(fmt.breakLook, breaks);
  return breaks.map(([lo, hi], i) => ({ from: String(lo), to: String(hi), gap: str(rows[i]?.gap), share: str(rows[i]?.share), step: str(rows[i]?.step) }));
}

/** True when the draft has a break (any filled row). */
export const hasBreakRows = (rows: readonly BreakRowDraft[]): boolean => rows.some((r) => !blank(r));

/** Messages for the table (empty = valid). */
export function breakRowsErrors(rows: readonly BreakRowDraft[]): string[] {
  const out: string[] = [];
  const filled = rows.filter((r) => !blank(r));
  const label = (i: number) => (filled.length > 1 ? `Break ${i + 1}: ` : "");
  const checked: [number, number][] = [];
  let total = 0;
  filled.forEach((r, i) => {
    for (const [name, v] of [["Break from", r.from], ["Break to", r.to], ["Gap", r.gap], ["Share", r.share], ["Step", r.step]] as const) {
      if (v.trim() !== "" && num(v) === null) out.push(`${label(i)}${name} must be a number.`);
    }
    const lo = num(r.from);
    const hi = num(r.to);
    if (lo === null || hi === null) {
      if (r.from.trim() === "" || r.to.trim() === "") out.push(`${label(i)}${filled.length > 1 ? "an" : "An"} axis break needs both Break from and Break to.`);
    } else if (lo >= hi) out.push(`${label(i)}Break from must be below Break to.`);
    else checked.push([lo, hi]);
    const gap = num(r.gap);
    const share = num(r.share);
    const step = num(r.step);
    if (gap !== null && (gap <= 0 || gap > MAX_BREAK_GAP)) out.push(`${label(i)}Gap must be above 0 and at most ${MAX_BREAK_GAP} percent.`);
    if (share !== null && (share <= 0 || share > MAX_BREAK_SHARE)) out.push(`${label(i)}Share must be above 0 and at most ${MAX_BREAK_SHARE} percent.`);
    if (step !== null && step <= 0) out.push(`${label(i)}Step must be positive.`);
    total += (gap ?? 0) + (share ?? 0);
  });
  if (filled.length > MAX_AXIS_BREAKS) out.push(`At most ${MAX_AXIS_BREAKS} breaks.`);
  checked.sort((a, b) => a[0] - b[0]);
  if (checked.some((b, i) => i > 0 && b[0] < checked[i - 1][1])) out.push("Breaks must not overlap.");
  if (total >= MAX_BREAK_TOTAL) out.push(`The gaps and shares together must stay under ${MAX_BREAK_TOTAL} percent.`);
  return out;
}

/** The `breaks` and `breakLook` a VALID table commits (`one`: the X axis is one broken axis). */
export function breakFmtOf(rows: readonly BreakRowDraft[], one: boolean): { breaks?: [number, number][]; breakLook?: BreakLook } {
  const parsed = rows.filter((r) => !blank(r)).map((r) => ({ lo: num(r.from) as number, hi: num(r.to) as number, r }));
  const breaks = normalizeBreaks(parsed.map((p) => [p.lo, p.hi]));
  if (!breaks) return {};
  const typed: BreakRow[] = [];
  for (const [lo] of breaks) {
    const r = parsed.find((p) => p.lo === lo)?.r;
    const gap = r ? num(r.gap) : null;
    const share = r ? num(r.share) : null;
    const step = r ? num(r.step) : null;
    if (gap !== null || share !== null || step !== null) typed.push({ at: lo, ...(gap !== null ? { gap } : {}), ...(share !== null ? { share } : {}), ...(step !== null ? { step } : {}) });
  }
  return { breaks, ...(one || typed.length ? { breakLook: { ...(one ? { one: true } : {}), ...(typed.length ? { rows: typed } : {}) } } : {}) };
}
