// The row window a batch of several worksheets reads (owner decision, 2026-12: "rows 11 to 40" of a batch means rows 11
// to 40 of EACH worksheet, as it does for a recorded step or a library recipe: of the sheet it runs on).
//
// The range section edits the ACTIVE worksheet's item only, so a batch that read `item.rowRange` as it stood would read the
// window on one sheet and every row of the others while the section and the saved record said "rows 11-40". The window is
// therefore copied onto every item of the batch BEFORE the batch resolves, runs and records anything: the preflight counts
// it, each tool reads it through its own item, and the saved selection (`rowRuns`) and the recorded input views name the
// rows each sheet actually gave. A sheet too short for it is refused by the one resolver, with the reason; nothing is clamped.
//
// A named range is one block of ONE sheet (ROW_RANGE_CONTRACT 5): it is not carried to the others, they are refused, never
// read on its positions as if it were a plain window. Picked rows (`rowIds`) are rows of one sheet and are never shared.
// An X range stays shared by each tool's own `batchItemRange` (it is in X units, the same on every sheet).
// Pure: no store, no React.

import type { AnalysisSelection, AnalysisSelectionItem } from "./analysisSelection";

const NAMED_REFUSAL = (name: string): string =>
  `The row range follows the named range "${name}", which is a block of one worksheet. Use a plain row range, or Whole data, for a batch.`;

/** `item` with the batch's row window: its own when it has one, else `lead`'s (positions only). */
export function withBatchRowWindow(item: AnalysisSelectionItem, lead: AnalysisSelectionItem | undefined): AnalysisSelectionItem {
  const window = lead?.rowRange;
  if (!window || item.rowRange || item === lead) return item;
  if (window.was !== undefined || window.refused !== undefined) return { ...item, rowRange: { from: window.from, to: window.to, ...(window.was !== undefined ? { was: window.was } : {}), ...(window.refused !== undefined ? { refused: window.refused } : {}) } };
  if (window.named !== undefined) return { ...item, rowRange: { from: window.from, to: window.to, refused: NAMED_REFUSAL(window.namedAs ?? window.named) } };
  return { ...item, rowRange: { from: window.from, to: window.to } };
}

const sameWindow = (a: NonNullable<AnalysisSelectionItem["rowRange"]>, b: NonNullable<AnalysisSelectionItem["rowRange"]>): boolean =>
  a.from === b.from && a.to === b.to && a.named === b.named;

const SEVERAL_REFUSAL = "The worksheets of this batch were given different row ranges. Set one row range (or Whole data) for the batch.";

/** `selection` with the row window its items carry on every item (the same object when it has none to share). The window is
 *  the one the range section set: on the active worksheet's item. Two different windows are not one batch window: the
 *  worksheets without their own are refused with the reason, never read on either. */
export function shareBatchRowWindow(selection: AnalysisSelection): AnalysisSelection {
  if (selection.items.length < 2) return selection;
  const held = selection.items.filter((item) => item.rowRange);
  const lead = held[0];
  if (!lead?.rowRange) return selection;
  const differ = held.some((item) => !sameWindow(item.rowRange!, lead.rowRange!));
  const items = selection.items.map((item) => differ
    ? item.rowRange ? item : { ...item, rowRange: { from: lead.rowRange!.from, to: lead.rowRange!.to, refused: SEVERAL_REFUSAL } }
    : withBatchRowWindow(item, lead));
  return items.every((item, index) => item === selection.items[index]) ? selection : { ...selection, items };
}
