// Go to Source and Reopen in tool on a saved result's RECORDED row range (the pure half: lib/recordedRangeNav.ts).
// Lazy: reached from the result panel and the reopen paths only.

import type { AnalysisResult } from "../lib/analysisResult";
import { planRecordedRanges, type RecordedRangePlan } from "../lib/recordedRangeNav";
import { rowRangeLabel } from "../lib/rowRange";
import { toolSelectionOf, useAnalysisSelection, worksheetOwner, worksheetSelection } from "./analysisSelection";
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

/** The reopen still waiting on its tool's slot (a newer reopen, or the slot arriving, ends it). */
let pending: (() => void) | null = null;

/** Where a tool WITHOUT its own range (Tabulate, Fit Y by X...) reads its row range: the worksheet selection, the slot
 *  of whichever such tool owns it. A range tool's slot is never touched here: its window is its own. */
const sharedSlot = () => worksheetSelection(useAnalysisSelection.getState());

/** Put the recorded windows on the worksheet selection of a tool without its own range, driven by state and never a
 *  timer. A tool that was already open holds its slot now, so the window lands at once. A tool that is opening seeds its
 *  slot when it mounts (which replaces whatever was held, so a window set before would be lost): the window lands the
 *  moment the worksheet selection changes to one that holds the recorded sheets, and goes back once if the mount's seed
 *  then replaces what we filled. It gives up, and says so, when the tool closes before it seeded (`isOpen` false), or,
 *  for a tool whose open state is not known, when the first slot it seeds is not the recorded sheet's. */
function applyToSharedSlot(plans: readonly Okay[], wasOpen: boolean, isOpen: (() => boolean) | undefined): void {
  pending?.();
  const ready = (selection: ReturnType<typeof sharedSlot>) => !!selection && plans.every((p) => selection.items.some((item) => item.datasetId === p.datasetId));
  let seen = sharedSlot();
  let filled = false;
  let busy = false; // updateItem notifies the subscriber below
  const put = (): void => {
    busy = true;
    try {
      const owner = worksheetOwner(useAnalysisSelection.getState()) ?? undefined;
      for (const p of plans) useAnalysisSelection.getState().updateItem(p.datasetId, { rowRange: p.link ?? { from: p.range.from, to: p.range.to } }, owner);
    } finally {
      busy = false;
    }
    seen = sharedSlot();
    filled = true;
  };
  let unsubscribe = (): void => undefined;
  const stop = (): void => {
    unsubscribe();
    if (pending === stop) pending = null;
  };
  const giveUp = (): void => {
    stop();
    useApp.getState().setStatus("the tool did not take the recorded rows: set them in its Input rows", "danger");
  };
  if (wasOpen && ready(seen)) put();
  unsubscribe = useAnalysisSelection.subscribe(() => {
    const now = sharedSlot();
    if (busy || now === seen) return;
    seen = now;
    if (isOpen && !isOpen()) return giveUp();
    if (!filled) {
      if (ready(now)) put();
      else if (!isOpen) giveUp();
      return;
    }
    // The slot was replaced after we filled it: a fresh seed carries no window, an edit does.
    if (ready(now) && plans.every((p) => !now!.items.find((item) => item.datasetId === p.datasetId)?.rowRange)) put();
    stop();
  });
  pending = stop;
}

/** A tool with its own range (RANGE_TOOLS), reopened on a recorded window. Driven by its slot, never a timer: a tool that is
 *  already open has its slot now, so the window lands at once; a tool that is opening seeds its slot when it mounts (which
 *  clears the one before), so the window lands the moment that slot appears. If the mount's seed replaces a slot we already
 *  filled, the next change puts the window back once (a user's own edit after that is left alone). */
function applyToOwnSlot(plans: readonly Okay[], toolId: string): void {
  pending?.();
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
  const stop = (): void => {
    unsubscribe();
    if (pending === stop) pending = null;
  };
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
    stop();
  });
  pending = stop;
}

/** Put the recorded windows where the reopened tool reads them: its own slot (a range tool), else the worksheet selection.
 *  `wasOpen` / `isOpen`: whether the tool was open before this reopen and whether it still is (unknown: both omitted). */
function applyWhenSeeded(plans: readonly Okay[], toolId: string | undefined, wasOpen: boolean, isOpen: (() => boolean) | undefined): void {
  if (toolId) applyToOwnSlot(plans, toolId);
  else applyToSharedSlot(plans, wasOpen, isOpen);
}

/** Run `open` (the tool opener) for `result` on its RECORDED rows. Nothing is opened, and the status says why, when
 *  a recorded range cannot be honoured (the source changed since the save): a tool reopened without its window
 *  would compute on rows the result never read. A result that recorded no range just opens. Returns whether it opened. */
export function reopenOnRecordedRows(
  result: AnalysisResult, outputMetadata: Readonly<Record<string, unknown>> | undefined, open: () => boolean | void,
  /** Whether the tool being reopened is open now: a tool that already was takes the window at once, one that is opening takes it when it seeds. */
  isOpen?: () => boolean,
): boolean {
  const s = useApp.getState();
  const plans = planRecordedRanges(result, outputMetadata, s.datasets, true);
  const refused = plans.find((p) => !p.ok);
  if (refused && !refused.ok) {
    s.setStatus(`Reopen in tool: ${refused.reason}`, "danger");
    return false;
  }
  const wasOpen = isOpen?.() ?? false;
  if (open() === false) return false;
  const oks = plans.filter((p): p is Okay => p.ok);
  if (oks.length) {
    applyWhenSeeded(oks, rangeToolOfProducer(result.producer.id), wasOpen, isOpen);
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
