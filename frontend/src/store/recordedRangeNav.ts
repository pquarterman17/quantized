// Go to Source and Reopen in tool on a saved result's RECORDED row range (the pure half: lib/recordedRangeNav.ts).
// Lazy: reached from the result panel and the reopen paths only.

import type { AnalysisResult } from "../lib/analysisResult";
import { planRecordedRanges, type RecordedRangePlan } from "../lib/recordedRangeNav";
import { rowRangeLabel } from "../lib/rowRange";
import { seedAnalysisSelection, seedWorksheetAnalysisSelection, toolSelectionOf, useAnalysisSelection, worksheetOwner, worksheetSelection } from "./analysisSelection";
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
 *  timer, and at once. Fit Y by X, Variability, Fit Model and Time series never seed a slot of their own, they read this
 *  one, so waiting for them to seed waited for nothing (acceptance pass 22, W1: a tool that was closed read the live
 *  rows while the status said it read the recorded ones). When no worksheet selection holds the recorded sheet, one is
 *  made the way "Use as row range" makes it. A tool that does seed on mount (Tabulate...) replaces the slot, and the
 *  window goes back once if that seed carries none. `landed` runs once the window is written. It stops quietly when
 *  the tool closes (`isOpen` false). */
function applyToSharedSlot(plans: readonly Okay[], isOpen: (() => boolean) | undefined, landed: () => void): void {
  pending?.();
  const holds = (selection: ReturnType<typeof sharedSlot>) => !!selection && plans.every((p) => selection.items.some((item) => item.datasetId === p.datasetId));
  const windowless = (selection: NonNullable<ReturnType<typeof sharedSlot>>) => plans.every((p) => !selection.items.find((item) => item.datasetId === p.datasetId)?.rowRange);
  const rangeOf = (p: Okay) => p.link ?? { from: p.range.from, to: p.range.to };
  let seen = sharedSlot();
  let busy = false; // the writes below notify the subscriber
  const put = (): void => {
    busy = true;
    try {
      if (!holds(sharedSlot())) seedWorksheetAnalysisSelection(plans[0]!.datasetId, [], [], rangeOf(plans[0]!));
      const owner = worksheetOwner(useAnalysisSelection.getState()) ?? undefined;
      for (const p of plans) useAnalysisSelection.getState().updateItem(p.datasetId, { rowRange: rangeOf(p) }, owner);
    } finally {
      busy = false;
    }
    seen = sharedSlot();
  };
  let unsubscribe = (): void => undefined;
  const stop = (): void => {
    unsubscribe();
    if (pending === stop) pending = null;
  };
  put();
  landed();
  unsubscribe = useAnalysisSelection.subscribe(() => {
    const now = sharedSlot();
    if (busy || now === seen) return;
    seen = now;
    if (isOpen && !isOpen()) return stop();
    if (!now) return; // cleared on the way to a fresh seed
    // The slot was replaced: a fresh seed carries no window, an edit does.
    if (holds(now) && windowless(now)) put();
    stop();
  });
  pending = stop;
}

/** A tool with its own range (RANGE_TOOLS), reopened on a recorded window. Driven by its slot, never a timer: a tool that is
 *  already open has its slot now, so the window lands at once; a tool that is opening seeds its slot when it mounts (which
 *  clears the one before), so the window lands the moment that slot appears. If the mount's seed replaces a slot we already
 *  filled, the next change puts the window back once (a user's own edit after that is left alone). */
function applyToOwnSlot(plans: readonly Okay[], toolId: string, opening: boolean, landed: () => void): void {
  pending?.();
  const read = () => toolSelectionOf(useAnalysisSelection.getState(), toolId);
  const ready = (selection: ReturnType<typeof read>) => !!selection && plans.every((p) => selection.items.some((item) => item.datasetId === p.datasetId));
  let applied: ReturnType<typeof read> = null;
  let busy = false; // updateItem notifies the subscriber below
  const put = (): void => {
    busy = true;
    try {
      for (const p of plans) {
        // Whatever the slot's shape (a handoff carrying the plot's own range and picks, or an open tool's own), the recorded
        // rows REPLACE its X range and picked rows: the tool reads exactly the recorded window.
        const window = { rowRange: p.link ?? { from: p.range.from, to: p.range.to }, range: null, rowIds: null };
        useAnalysisSelection.getState().updateItem(p.datasetId, window, toolId);
      }
    } finally {
      busy = false;
    }
    applied = read();
    landed();
  };
  let unsubscribe = (): void => undefined;
  const stop = (): void => {
    unsubscribe();
    if (pending === stop) pending = null;
  };
  // A tool that is NOT open reads its slot the moment it mounts and may compute on it at once (Fit Y by X, Variability...):
  // seed the slot as a handoff, which the mount keeps, so no request is ever made on rows the result never read.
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
    if (ready(now) && plans.every((p) => !now!.items.find((item) => item.datasetId === p.datasetId)?.rowRange)) put();
    stop();
  });
  pending = stop;
}

/** Put the recorded windows where the reopened tool reads them: its own slot (a range tool), else the worksheet selection.
 *  `isOpen`: whether the tool is open (unknown: omitted). `landed` runs once the window is written, so the status never
 *  claims rows the tool is not reading. */
function applyWhenSeeded(plans: readonly Okay[], toolId: string | undefined, isOpen: (() => boolean) | undefined, opening: boolean, landed: () => void): void {
  if (toolId) applyToOwnSlot(plans, toolId, opening, landed);
  else applyToSharedSlot(plans, isOpen, landed);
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
  const opening = isOpen?.() === false; // read BEFORE the opener runs: a tool that was closed mounts on this open
  if (open() === false) return false;
  const oks = plans.filter((p): p is Okay => p.ok);
  if (oks.length) {
    const linked = oks.filter((p) => p.link);
    const recorded = oks.filter((p) => !p.link);
    // Said only once the window is in the slot the tool reads: never claim rows the tool is not reading.
    const say = (): void => useApp.getState().setStatus([
      ...(linked.length ? [`reopened on named range ${linked.map((p) => `${p.range.name ?? ""} (${rowRangeLabel(p.range)} of “${p.sourceName}”)`).join("; ")}, its current rows: it changed since this result was saved, and the tool follows it`] : []),
      ...(recorded.length ? [`reopened on the recorded ${recorded.map((p) => `${rowRangeLabel(p.range)} of “${p.sourceName}”`).join("; ")} (when saved), not the live row range`] : []),
    ].join("; "));
    applyWhenSeeded(oks, rangeToolOfProducer(result.producer.id), isOpen, opening, say);
    if (linked.length) installRangeLinkSync();
  }
  return true;
}
