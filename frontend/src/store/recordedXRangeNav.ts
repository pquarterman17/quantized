// Reopen in tool for a saved Time series result that read an X window (the pure half: lib/recordedXRangeReplay.ts).
// Lazy: reached from the result panel only. Wraps `reopenOnRecordedRows` (the row window) so one call covers both kinds.
//
// The tool's own slot takes the window, driven by state and never a timer (the same rule as recordedRangeNav's own-slot
// path): a tool that is open has its slot now; one that is opening seeds a `result-rerun` handoff first, so it never
// computes on other points; if the mount's seed replaces the slot, the window goes back once.

import type { AnalysisResult } from "../lib/analysisResult";
import { planRecordedXRange, type RecordedXPlan, type RecordedXRowsPlan } from "../lib/recordedXRangeReplay";
import { recordedRowsCurrent } from "../lib/recordedRangeNav";
import { seedAnalysisSelection, toolSelectionOf, useAnalysisSelection } from "./analysisSelection";
import { reopenOnRecordedRows } from "./recordedRangeNav";
import { rangeToolOfProducer } from "./savedRowRange";
import { useApp } from "./useApp";
import { openWorksheet } from "./worksheetOpen";

type Okay = Extract<RecordedXPlan, { ok: true }>;

/** The reopen still waiting on its tool's slot (a newer one, or the slot arriving, ends it). */
let pending: (() => void) | null = null;

function applyXToSlot(plan: Okay, toolId: string, opening: boolean): void {
  pending?.();
  const read = () => toolSelectionOf(useAnalysisSelection.getState(), toolId);
  const ready = (selection: ReturnType<typeof read>) => !!selection && selection.items.some((item) => item.datasetId === plan.datasetId);
  const has = (selection: ReturnType<typeof read>) => !!selection?.items.find((item) => item.datasetId === plan.datasetId)?.range;
  let applied: ReturnType<typeof read> = null;
  let busy = false; // updateItem notifies the subscriber below
  const put = (): void => {
    busy = true;
    try {
      // Whatever the slot's shape (a handoff, an open tool's own), the recorded window REPLACES its picked rows: the
      // tool reads exactly this window, as the status below says (a saved snapshot never records picks).
      const window = { range: { lo: plan.range.lo, hi: plan.range.hi, source: "typed" as const }, rowRange: null, rowIds: null };
      useAnalysisSelection.getState().updateItem(plan.datasetId, window, toolId);
    } finally {
      busy = false;
    }
    applied = read();
    useApp.getState().setStatus(`reopened on the recorded ${plan.label} of “${plan.sourceName}” (when saved), not the live X range`);
  };
  let unsubscribe = (): void => undefined;
  const stop = (): void => {
    unsubscribe();
    if (pending === stop) pending = null;
  };
  if (!ready(read()) && opening) {
    busy = true;
    try {
      seedAnalysisSelection(toolId, "result-rerun");
    } finally {
      busy = false;
    }
  }
  if (ready(read())) put();
  unsubscribe = useAnalysisSelection.subscribe(() => {
    const now = read();
    if (busy || now === applied) return;
    if (applied === null) {
      if (ready(now)) put(); // the tool just mounted and seeded: this is the slot to fill
      return;
    }
    // The slot was replaced after we filled it: a fresh seed carries no window, an edit does.
    if (ready(now) && !has(now)) put();
    stop();
  });
  pending = stop;
}

/** `reopenOnRecordedRows`, and the recorded X window put back in the tool. Nothing is opened, and the status says why,
 *  when the window cannot be honoured. A result with no recorded X window behaves exactly as before. */
export function reopenOnRecordedWindow(
  result: AnalysisResult, open: () => boolean | void, isOpen?: () => boolean,
  /** The committed output worksheet's metadata (its recorded row range); a snapshot result has none. */
  outputMetadata?: Readonly<Record<string, unknown>>,
): boolean {
  const s = useApp.getState();
  const plan = planRecordedXRange(result, s.datasets, recordedRowsCurrent(result, s.datasets));
  if (plan && !plan.ok) {
    s.setStatus(`Reopen in tool: ${plan.reason}`, "danger");
    return false;
  }
  const opening = isOpen?.() === false; // read BEFORE the opener runs: a tool that was closed mounts on this open
  const opened = reopenOnRecordedRows(result, outputMetadata, open, isOpen);
  const tool = rangeToolOfProducer(result.producer.id);
  if (opened && plan && tool) applyXToSlot(plan, tool, opening);
  return opened;
}

/** Select the rows an OUTPUT worksheet read over its recorded X window in the source (the same open-with-rows path as Go to
 *  source rows); the plan is `planRecordedXRows`. */
export function goToRecordedXRows(plan: Extract<RecordedXRowsPlan, { ok: true }>): void {
  openWorksheet({ datasetId: plan.datasetId, rowIds: plan.rows });
  useApp.getState().setStatus(`selected the ${plan.rows.length.toLocaleString()} rows of “${plan.sourceName}” inside the recorded ${plan.label}, the rows this result read when it was saved`);
}
