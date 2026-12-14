// The wizard's working segment and the one line that says what it analyses,
// split out of usePeakWizard.ts (500-line module ceiling). Pure: no store.
//
// The rows come from the shared resolver through `resolveFitInputs`
// (lib/fitselection, ROW_POLICY.selection, lean: the counts are not recounted
// per render; the line derives them by subtraction from rows it already has).
// This module adds the wizard's own narrowing: the recipe's fit range and the
// non-finite (gap) row drop, and states both.

import { dropGapRows } from "../../../lib/api/finitePairs";
import { analysisColumnName, inputRuleSentence, rowStateCounts } from "../../../lib/analysisInputs";
import type { AnalysisSelectionItem } from "../../../lib/analysisSelection";
import { fitRangeRecord, fitRangeRefusal, fitRangeText } from "../../../lib/analysisRangeRule";
import { resolveFitInputs } from "../../../lib/fitselection";
import { MIN_PEAK_POINTS } from "../../../lib/peakRangeReplay";
import { cutRange } from "../../../lib/peakwizard";
import type { Dataset } from "../../../lib/types";

/** What the wizard's input line says (rendered by WizardInputLine). */
export interface WizardInputLine {
  /** "Input: sheet · X: … · Y: … · 840 of 1,200 rows · fit range 10–80 · 3 rows with gaps dropped". */
  text: string;
  /** The row policy in one sentence (the shared tools' note, for this policy). */
  note: string;
  /** Set when there is nothing to fit: the resolver's reason (or the empty fit range). */
  refusal: string | null;
}

export interface WizardSegmentResult {
  segment: {
    x: number[]; y: number[]; kept: number[]; yKey: number;
    binding: { yKey: number; xKey: number | null };
    gapCount: number; sourceCount: number;
    /** Set only under a chosen range: the exact source rows the segment reads and the range, as a saved table records them. */
    subset?: { rowIds: number[]; fitRange: ReturnType<typeof fitRangeRecord> };
  } | null;
  /** Null only when no worksheet is active. */
  line: WizardInputLine | null;
}

/** The shared input-rule sentence (lib/analysisInputs `inputRuleSentence`, UX10
 *  P1-12) for the wizard: the analysis view, selected rows not read, and its own
 *  fit range instead of the plot X range. The wizard can afford the counting
 *  pass, the live fit memos cannot. */
function noteFor(dataset: Dataset): string {
  return inputRuleSentence({ exclusions: "drop", selectedRows: "ignore", range: "fit" }, { counts: rowStateCounts(dataset) });
}
const fmt = (value: number) => Number(value.toPrecision(5)).toString();
const rowsWord = (n: number) => `${n.toLocaleString()} row${n === 1 ? "" : "s"}`;

/** What the wizard's range section holds: an X range, a row range and / or picked rows. */
export type WizardSubset = Pick<AnalysisSelectionItem, "rowIds" | "range" | "rowRange">;
export const WIZARD_RANGE_NOUN = "peak range";
const subsetSet = (s: WizardSubset | null | undefined): s is WizardSubset => !!s && (s.range !== null || !!s.rowRange || s.rowIds !== null);

/** The step-1 X window as the range section's header says it ("66–73 (fit range, step ①)"), or null when it is open. */
export function stepWindow(range: { lo: number | null; hi: number | null }): string | null {
  if (range.lo === null && range.hi === null) return null;
  return `${range.lo === null ? "start" : fmt(range.lo)}–${range.hi === null ? "end" : fmt(range.hi)} (fit range, step \u2460)`;
}

/** The PLOTTED X + primary Y over the analysis rows (audit P1 #1), range-cut and
 *  gap-pruned, plus the line that states it. `subset`: the range chosen in the window's
 *  range section, which narrows the rows FIRST (the recipe's fit range then cuts inside it). */
export function wizardSegment(
  active: Dataset | null | undefined,
  xKey: number | null,
  yKeys: number[] | null,
  seriesOrder: number[] | null,
  lo: number | null,
  hi: number | null,
  subset?: WizardSubset | null,
): WizardSegmentResult {
  if (!active) return { segment: null, line: null };
  const chosen = subsetSet(subset) ? subset : null;
  const resolved = resolveFitInputs(active, xKey, yKeys, seriesOrder, chosen ?? undefined);
  const note = noteFor(active) + (chosen ? ` The ${WIZARD_RANGE_NOUN} chosen above narrows the rows first.` : "");
  if (!resolved.ok) {
    return { segment: null, line: { text: `Input: ${active.name} · ${resolved.reason}`, note, refusal: resolved.reason } };
  }
  const sel = resolved.fit;
  const cut = cutRange(sel.x, sel.y, lo, hi);
  const pairs = dropGapRows(cut.x, cut.y);
  // A chosen range that leaves too few points is refused, never widened to the whole data.
  const few = chosen && fitRangeRefusal(chosen, active.data.time.length, { points: sel.x.length, free: MIN_PEAK_POINTS, need: "points" }, WIZARD_RANGE_NOUN);
  if (few) return { segment: null, line: { text: `Input: ${active.name} \u00b7 ${few}`, note, refusal: few } };
  const rows = chosen ? pairs.keep.map((i) => sel.sourceRows![cut.kept[i]!]!) : null;
  const segment = {
    x: pairs.x,
    y: pairs.y,
    kept: pairs.keep.map((i) => cut.kept[i]!),
    yKey: sel.yKey,
    binding: { yKey: sel.yKey, xKey: sel.xKey }, // what every wizard overlay is drawn against
    gapCount: pairs.n - pairs.keep.length,
    sourceCount: pairs.n,
    ...(rows ? { subset: { rowIds: rows, fitRange: fitRangeRecord(chosen) } } : {}),
  };
  const head = [
    `Input: ${active.name}`,
    `X: ${analysisColumnName(active, sel.xKey)}`,
    `Y: ${analysisColumnName(active, sel.yKey)}`,
  ];
  const refusal = segment.x.length === 0 ? "No finite rows fall inside the fit range." : null;
  if (refusal) return { segment, line: { text: `${head.join(" · ")} · ${refusal}`, note, refusal } };
  const parts = [...head, `${segment.x.length.toLocaleString()} of ${active.data.time.length.toLocaleString()} rows`];
  if (chosen) parts.push(`${WIZARD_RANGE_NOUN} ${fitRangeText(chosen) ?? "rows picked"}`);
  if (lo !== null || hi !== null) parts.push(`fit range ${lo === null ? "start" : fmt(lo)}–${hi === null ? "end" : fmt(hi)}`);
  if (segment.gapCount > 0) parts.push(`${rowsWord(segment.gapCount)} with gaps dropped`);
  return { segment, line: { text: parts.join(" · "), note, refusal: null } };
}
