// The eager half of point labels (gap audit 8, LBL): the layout types, the empty
// layout and the label text of a row. lib/pointLabelLayout.ts (the layout itself)
// and lib/figurePointLabels.ts are LAZY chunks for the eager-bundle budget; the live
// plot and the hover readout need only these.

import { categoricalLevels, labelForCode } from "./categorical";
import { textColumnCells } from "./originTextColumnCells";
import type { LabelLook } from "./curveLabels";
import type { LabelAvoid } from "./pointLabelAvoid";
import { MAX_LABEL_CHARS } from "./pointLabels";
import type { DataStruct } from "./types";

/** One labelled point: data coordinates, the text, the dataset row (0-based),
 *  the dataset channel and its index among the shown curves. */
export interface LabelPoint {
  x: number; y: number; text: string; row: number; ch: number; s: number;
  /** The curve's own look (position, size, colour ...), absent for a label as it always was. */
  look?: LabelLook;
  /** Set only where some curves ask for "Avoid overlaps" and others do not: this point is one of the placed ones. */
  av?: true;
}
export interface LabelLayout {
  points: LabelPoint[]; note: string | null; refusal: string | null;
  /** The spec's "Avoid overlaps" option, carried to the drawing code; absent = off. */
  avoid?: LabelAvoid;
  /** Dataset channels drawn with drop lines down to the X axis (a stick spectrum): a plain label stays off their stems (lib/labelFit.ts). */
  stems?: number[];
  /** The same curves as indices among the drawn series (what the export names them by). */
  stemSeries?: number[];
}
export const NO_LABELS: LabelLayout = { points: [], note: null, refusal: null };

/** The label text of one dataset row (a category name, or the number to 6
 *  significant digits), or null when blank / not a number. */
export function labelText(data: DataStruct, key: number, row: number, text?: string): string | null {
  return labelTexter(data, key, text)(row);
}

/** `labelText` for many rows of one column: the category table is read once. A `text` column name reads the
 *  sidecar cell of the row verbatim (trimmed), the same cell text the encodings use (`encodingData`). */
export function labelTexter(data: DataStruct, key: number, text?: string): (row: number) => string | null {
  if (text !== undefined) {
    const cells = textColumnCells(data, text);
    return (row) => cutLabel(cells?.[row] == null ? "" : String(cells[row]).trim());
  }
  const levels = categoricalLevels(data, key);
  return (row) => {
    const v = data.values[row]?.[key];
    if (v === undefined || !Number.isFinite(v)) return null;
    const raw = levels ? labelForCode(levels, v) : String(Number(v.toPrecision(6)));
    return cutLabel(raw?.trim() ?? "");
  };
}

export const cutLabel = (t: string): string | null => (!t ? null : t.length > MAX_LABEL_CHARS ? `${t.slice(0, MAX_LABEL_CHARS - 1)}…` : t);
