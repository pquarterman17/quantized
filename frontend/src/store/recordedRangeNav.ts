// Go to Source and Reopen in tool on a saved result's RECORDED row range (the pure half: lib/recordedRangeNav.ts).
// Lazy: reached from the result panel and the reopen paths only.

import type { AnalysisResult } from "../lib/analysisResult";
import { planRecordedRanges, type RecordedRangePlan } from "../lib/recordedRangeNav";
import { rowRangeLabel } from "../lib/rowRange";
import { toolSelectionOf, useAnalysisSelection } from "./analysisSelection";
import { rangeToolOfProducer } from "./savedRowRange";
import { installRangeLinkSync } from "./rangeLinkSync";
import { useApp } from "./useApp";
import { openWorksheet } from "./worksheetOpen";

type Okay = Extract<RecordedRangePlan, { ok: true }>;

/** Select the recorded rows of one plan in its source worksheet (the same open-with-rows path as every Go to Source). */
export function goToRecordedRows(plan: Okay): void {
  openWorksheet({ datasetId: plan.datasetId, rowIds: plan.rows });
  useApp.getState().setStatus(`selected ${rowRangeLabel(plan.range)} of “${plan.sourceName}”, the rows this result read when it was saved`);
}

const APPLY_WAIT_MS = 1500;

/** Put the recorded windows on the shared analysis selection once the reopened tool has seeded it. The tool seeds its
 *  selection when it mounts, which replaces whatever was held, so a window set before that would be lost: wait for the
 *  selection to change, and if it never does (a tool already holding its own) apply to the held one. Says so when it
 *  could not. */
function applyWhenSeeded(plans: readonly Okay[], toolId?: string): void {
  if (toolId) return applyToOwnSlot(plans, toolId);
  // A range tool keeps its OWN slot (whichever window owns the shared one): the window lands there.
  const slot = (state: ReturnType<typeof useAnalysisSelection.getState>) => (toolId ? toolSelectionOf(state, toolId) : state.selection);
  const before = slot(useAnalysisSelection.getState());
  let finished = false;
  let unsubscribe = (): void => undefined;
  let applying = false; // updateItem notifies the subscriber below: do not apply again from inside it
  const tryApply = (): boolean => {
    const state = useAnalysisSelection.getState();
    const { updateItem } = state;
    const selection = slot(state);
    if (applying || !selection || !plans.every((p) => selection.items.some((item) => item.datasetId === p.datasetId))) return false;
    applying = true;
    try {
      for (const p of plans) updateItem(p.datasetId, { rowRange: p.link ?? { from: p.range.from, to: p.range.to } }, toolId);
    } finally {
      applying = false;
    }
    return true;
  };
  const timer = setTimeout(() => finish(tryApply()), APPLY_WAIT_MS);
  function finish(applied: boolean): void {
    if (finished) return;
    finished = true;
    unsubscribe();
    clearTimeout(timer);
    if (!applied) useApp.getState().setStatus("the tool did not take the recorded rows: set them in its Input rows", "danger");
  }
  unsubscribe = useAnalysisSelection.subscribe((state) => {
    if (!finished && slot(state) !== before && tryApply()) finish(true);
  });
}

/** A tool with its own range (RANGE_TOOLS), reopened on a recorded window. Driven by its slot, never a timer: a tool that is
 *  already open has its slot now, so the window lands at once; a tool that is opening seeds its slot when it mounts (which
 *  clears the one before), so the window lands the moment that slot appears. If the mount's seed replaces a slot we already
 *  filled, the next change puts the window back once (a user's own edit after that is left alone). */
function applyToOwnSlot(plans: readonly Okay[], toolId: string): void {
  const read = () => toolSelectionOf(useAnalysisSelection.getState(), toolId);
  const ready = (selection: ReturnType<typeof read>) => !!selection && plans.every((p) => selection.items.some((item) => item.datasetId === p.datasetId));
  let applied: ReturnType<typeof read> = null;
  let busy = false; // updateItem notifies the subscriber below
  const put = (): void => {
    busy = true;
    try {
      for (const p of plans) useAnalysisSelection.getState().updateItem(p.datasetId, { rowRange: p.link ?? { from: p.range.from, to: p.range.to } }, toolId);
    } finally {
      busy = false;
    }
    applied = read();
  };
  let unsubscribe = (): void => undefined;
  if (ready(read())) put();
  unsubscribe = useAnalysisSelection.subscribe(() => {
    const now = read();
    if (busy || now === applied) return;
    if (applied === null) {
      if (ready(now)) put(); // the tool just mounted and seeded: this is the slot to fill
      return;
    }
    // The slot was replaced after we filled it: a fresh seed carries no window, an edit does.
    if (ready(now) && plans.every((p) => !now!.items.find((item) => item.datasetId === p.datasetId)?.rowRange)) put();
    unsubscribe();
  });
}

/** Run `open` (the tool opener) for `result` on its RECORDED rows. Nothing is opened, and the status says why, when
 *  a recorded range cannot be honoured (the source changed since the save): a tool reopened without its window
 *  would compute on rows the result never read. A result that recorded no range just opens. Returns whether it opened. */
export function reopenOnRecordedRows(result: AnalysisResult, outputMetadata: Readonly<Record<string, unknown>> | undefined, open: () => boolean | void): boolean {
  const s = useApp.getState();
  const plans = planRecordedRanges(result, outputMetadata, s.datasets, true);
  const refused = plans.find((p) => !p.ok);
  if (refused && !refused.ok) {
    s.setStatus(`Reopen in tool: ${refused.reason}`, "danger");
    return false;
  }
  if (open() === false) return false;
  const oks = plans.filter((p): p is Okay => p.ok);
  if (oks.length) {
    applyWhenSeeded(oks, rangeToolOfProducer(result.producer.id));
    const linked = oks.filter((p) => p.link);
    if (linked.length) installRangeLinkSync();
    const recorded = oks.filter((p) => !p.link);
    useApp.getState().setStatus([
      ...(linked.length ? [`reopened on named range ${linked.map((p) => `${p.range.name ?? ""} (${rowRangeLabel(p.range)} of “${p.sourceName}”)`).join("; ")}, its current rows: it changed since this result was saved, and the tool follows it`] : []),
      ...(recorded.length ? [`reopened on the recorded ${recorded.map((p) => `${rowRangeLabel(p.range)} of “${p.sourceName}”`).join("; ")} (when saved), not the live row range`] : []),
    ].join("; "));
  }
  return true;
}
