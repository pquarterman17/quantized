// A results table BESIDE the plot (pure). An app-placed table (a table layer with `auto`) looks for a place inside the axes
// that covers nothing (lib/fitLabelPlace `fitTableSpot`). A plot with no such place used to get the least-bad one: a table
// over data. The owner's rule instead: the plot narrows and the table sits to its right, on the screen and in the file.
// The file's counterpart is calc/figure_table_beside.py; the two decide from their own geometry with the SAME rule:
//
//   - only an auto table (a user-placed or dragged one never moves) that finds no clear spot inside the axes;
//   - the plot keeps at least `MIN_SHARE` of its width and the table column is no taller than the plot, else nothing
//     changes (today's least-covered spot). The screen's text is a fixed 9 px, so it cannot shrink first as the
//     file's can (down to its 5 pt floor): a narrow window falls back sooner than a file does;
//   - several beside tables stack in one column from the top of the plot.
//
// Nothing is saved: the decision is derived from the layer (`auto`), its rows and the data, so a `.dwk` carries no new key
// (an older release draws the table at the stored `at`, as before). Boxes in CSS px.

import { fitTableSpot, frameTableSpot, type LabelCorner } from "./fitLabelPlace";
import { tableSizeFor, tableSizePx } from "./fitTableSize";
import type { TablePoints } from "./tableAutoFit";

/** The share of its width the plot keeps (the export's `MIN_SHARE`). */
export const MIN_SHARE = 0.6;
/** Between the plot and the table column, and between stacked tables (px). */
export const BESIDE_GAP = 8;

export interface BesideTable { id: string; rows: readonly (readonly string[])[] }
export interface BesideBox { top: number; width: number; height: number }
export interface BesideLayout {
  /** Width the plot host gives up (px): the column and one gap. */
  room: number;
  /** Per table id: its box in the column (top from the frame's top, px). */
  boxes: ReadonlyMap<string, BesideBox>;
}

export interface FitLabelObstacles {
  corners: readonly LabelCorner[];
  boxes?: readonly { x: number; y: number; corner: LabelCorner; w: number; h: number }[];
  /** The labels' boxes as drawn (frame fractions: left, top, right, bottom), for points of the drawn curves. */
  drawn?: readonly (readonly [number, number, number, number])[];
}

/** Whether `rows` finds no clear spot inside a plot of `area` px (its full width, before any narrowing). */
export function noClearSpot(rows: BesideTable["rows"], area: { w: number; h: number }, points: TablePoints, labels?: FitLabelObstacles): boolean {
  if (points.frame) return !frameTableSpot(points, tableSizeFor(rows, area), labels?.drawn).clear;
  const spot = fitTableSpot(points.x, points.y, tableSizeFor(rows, area), labels?.corners ?? [], labels?.boxes);
  return spot !== null && !spot.clear;
}

/** The column for the `tables` (auto tables, layer order) of a plot of `area` px, or null when none belongs beside it or the plot
 *  could not narrow enough (the plot would keep under `MIN_SHARE`, or the column is taller than it). */
export function besideLayout(
  tables: readonly BesideTable[], area: { w: number; h: number }, points: TablePoints | null, labels?: FitLabelObstacles,
  /** Tables that must go beside whether or not a clear spot exists (they would cover the legend), the plot keeping only `share` of its width. */
  forced?: { ids: ReadonlySet<string>; share: number },
  /** The width the plot keeps a share of, when that is wider than `area` (a panel of a row that narrows as a whole: the row's width). */
  extentW?: number,
): BesideLayout | null {
  if (!points || points.x.length === 0 || !(area.w > 0 && area.h > 0)) return null;
  const mine = tables.filter((t) => t.rows.length > 0 && (forced?.ids.has(t.id) || noClearSpot(t.rows, area, points, labels)));
  if (mine.length === 0) return null;
  let width = 0;
  let top = 0;
  const boxes = new Map<string, BesideBox>();
  for (const t of mine) {
    const px = tableSizePx(t.rows);
    boxes.set(t.id, { top, width: px.w, height: px.h });
    width = Math.max(width, px.w);
    top += px.h + BESIDE_GAP;
  }
  const height = top - BESIDE_GAP;
  const room = width + BESIDE_GAP;
  const extent = extentW ?? area.w;
  if (height > area.h || extent - room < (forced && forced.ids.size > 0 ? forced.share : MIN_SHARE) * extent) return null;
  return { room, boxes };
}
