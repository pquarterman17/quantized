// The keys a violin, a strip plot and a paired plot add to the look of a group (plan item 53, S30-S32, S35-S37). They live in the same
// record as the box's (`lib/boxLook`: `statMarks.<mode>.seriesLooks`, keyed by the group's name, `*` = every group), one bucket per mode
// (`violin`, `strip`, `paired`), validated where they are read like the rest of the look. No import from `boxLook` (it imports this file).
//
// - violin: `bandwidth` (the kernel; "scott", "silverman" or a factor as text, the picker of the half violin), `inner` (what stands inside:
//   the inner box as the plot has always drawn it, nothing, the median, the quartiles or both), `innerColor`, `innerWidth` (points).
//   The body (fill, border, width) and the mean marker use the box's own keys (`fillColor`, `edgeWidth`, `width`, `mean`, ...).
// - strip: the box's `points` (shape, size in points, fill, edge, opacity).
// - paired: `lines` (the subject lines on or off), `lineWidth`, and the three direction colours `increase`, `decrease`, `same`.
//
// FORWARD COMPATIBILITY: all of it sits inside `seriesLooks`, which v0.46.0 drops whole (SAFE-DROP, `workspaceForwardCompatStat.ts`).

export const INNER_KINDS = ["box", "none", "median", "quartiles", "both"] as const;
export type InnerKind = (typeof INNER_KINDS)[number];

export interface ModeLookExtra {
  /** Violin kernel bandwidth: a rule or a positive factor spelled as text (the pick of the half violin). */
  bandwidth?: string;
  inner?: InnerKind;
  innerColor?: string;
  /** Points: the bar of the inner box, or the lines of the median and quartiles. */
  innerWidth?: number;
  /** Paired: the lines from each before to its after; absent = drawn. */
  lines?: boolean;
  lineWidth?: number;
  increase?: string;
  decrease?: string;
  same?: string;
}

const HEX = /^#[0-9a-fA-F]{6}$/;
const WIDTH = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0.1 && v <= 10;

/** The factor a bandwidth text spells, or null for a rule / anything else. */
export function bandwidthFactor(bw: string): number | null {
  const n = Number(bw);
  return bw !== "scott" && bw !== "silverman" && Number.isFinite(n) && n >= 0.001 && n <= 100 ? n : null;
}

/** The mode-specific keys of a saved look that validate; the rest are dropped. */
export function cleanModeKeys(o: Record<string, unknown>): ModeLookExtra {
  const out: ModeLookExtra = {};
  if (typeof o.bandwidth === "string" && (o.bandwidth === "scott" || o.bandwidth === "silverman" || bandwidthFactor(o.bandwidth) !== null)) out.bandwidth = o.bandwidth;
  if ((INNER_KINDS as readonly unknown[]).includes(o.inner)) out.inner = o.inner as InnerKind;
  if (typeof o.innerColor === "string" && HEX.test(o.innerColor)) out.innerColor = o.innerColor.toLowerCase();
  if (WIDTH(o.innerWidth)) out.innerWidth = o.innerWidth;
  if (typeof o.lines === "boolean") out.lines = o.lines;
  if (WIDTH(o.lineWidth)) out.lineWidth = o.lineWidth;
  for (const k of ["increase", "decrease", "same"] as const) {
    const c = o[k];
    if (typeof c === "string" && HEX.test(c)) out[k] = c.toLowerCase();
  }
  return out;
}
