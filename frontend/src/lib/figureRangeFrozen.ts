// A FROZEN saved figure that was made from a plot following a named range (ROW_RANGE_CONTRACT 3.3: "a frozen figure
// document already holds its snapshot, so the range is resolved when it is frozen"). Pure: no store, no React.
//
// Frozen on purpose: its cached rows index the SNAPSHOT it holds, so nothing re-reads them (store/rangeLinkSync.ts skips
// it). What it owes the user is to SAY so, and to offer the way back: "Re-link to range", which makes it a live figure
// that follows the range again. That is never done silently, and it fails closed (the plan below says why not).

import type { FigureDocument } from "./figureDocument";
import { namedRangeIssue, type NamedRange } from "./namedRanges";
import type { Dataset } from "./types";

/** "rows frozen from range Base", or null when `doc` is not a frozen figure made from a named range. The wording the
 *  Library shows beside the figure. */
export function frozenRangeNote(doc: FigureDocument): string | null {
  // `?.`: a Library fixture or a hand-built node may carry a partial document; none is "frozen from a range".
  const range = (doc.data as FigureDocument["data"] | undefined)?.mode === "frozen" ? doc.plot.view.rowRange : undefined;
  if (!range?.named) return null;
  const on = frozenOnDate(doc);
  return `rows frozen from range ${range.namedAs ?? "(unnamed)"}${on ? ` on ${on}` : ""}`;
}

/** The calendar day (the viewer's LOCAL day, YYYY-MM-DD) a frozen figure was frozen, or null when it is live or
 *  carries no date. A stamp is an instant: the day it names depends on the time zone, and the user remembers
 *  freezing on THEIR day (the UTC day read a day ahead after a local evening). A bare date has no instant and
 *  is shown as written. */
export function frozenOnDate(doc: FigureDocument): string | null {
  const data = (doc.data as FigureDocument["data"] | undefined);
  const at = data?.mode === "frozen" ? data.frozenAt : undefined;
  if (!at || !Number.isFinite(Date.parse(at))) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(at)) return at;
  const d = new Date(at);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

/** What the Library says beside a frozen saved figure: where its rows came from and when it was frozen, or null for a
 *  live figure and for a frozen one that has neither a range nor a date (nothing is invented). */
export function frozenFigureNote(doc: FigureDocument): string | null {
  const ranged = frozenRangeNote(doc);
  if (ranged) return ranged;
  const on = frozenOnDate(doc);
  return on ? `frozen on ${on}` : null;
}

export type RelinkPlan =
  | { ok: true; range: NamedRange; dataset: Dataset }
  | { ok: false; reason: string };

/** Can the frozen figure `doc` follow its named range again? Only when the very range it was frozen from (by id, never by
 *  name) still exists, reads, and sits on a worksheet whose columns are the snapshot's own: otherwise the figure's
 *  channel numbers would mean other columns. `windowOpen`: a window holds its own copy of the document, so re-linking
 *  under it would leave two figures with one id. */
export function relinkPlan(doc: FigureDocument, ranges: readonly NamedRange[], datasets: readonly Dataset[], windowOpen: boolean): RelinkPlan {
  const link = doc.data.mode === "frozen" ? doc.plot.view.rowRange : undefined;
  if (doc.data.mode !== "frozen" || !link?.named) return { ok: false, reason: "this figure is not a frozen figure made from a named range" };
  const range = ranges.find((r) => r.id === link.named);
  if (!range) return { ok: false, reason: `named range ${link.namedAs ?? ""} was removed, so there is nothing to follow` };
  const dataset = datasets.find((d) => d.id === range.target.datasetId);
  if (!dataset) return { ok: false, reason: `the worksheet of named range ${range.name} no longer exists` };
  if (dataset.pending != null) return { ok: false, reason: `${dataset.name} is still loading: open it, then try again` };
  const issue = namedRangeIssue(range, datasets);
  if (issue) return { ok: false, reason: issue };
  const frozen = doc.data.snapshot!;
  if (frozen.labels.length !== dataset.data.labels.length || frozen.labels.some((l, i) => l !== dataset.data.labels[i])) {
    return { ok: false, reason: `${dataset.name} no longer has the columns this figure was frozen from, so following ${range.name} would plot other data` };
  }
  if (windowOpen) return { ok: false, reason: "close the window showing this figure first" };
  return { ok: true, range, dataset };
}
