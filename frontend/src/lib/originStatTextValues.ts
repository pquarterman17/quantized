// An Origin box / violin / strip page whose plots include a TEXT column of the book as a VALUE (soil deep
// Graph1: plots A, B, C where A is the book's designated X, a text column of "0-10 cm" cells). Origin plots a
// text column on a value axis at its category positions 1..k, in order of first appearance (the same rule a
// text X already follows, `originOverlay.assembleOverlay`), so that plot is a violin of those positions: a
// tall lobe at 1 (the most cells), less at 2, a small one at 3. The book's value channels do not include the
// text column, so the Stat Stage could not draw it, and `figureStatState` fell back to the plain line plot of
// the columns that are channels (B and C), dropping A. This builds the DataStruct the Stage reads instead: one
// channel per plotted column, in plot order, the text ones as their category positions (an empty cell is a
// gap, never a value). LAZY: only the Origin apply body (`store/originApplyStatText.ts`) imports it.

import type { DataStruct, OriginCurve, OriginFigure } from "./types";

/** The Stat plot kinds that read one value channel per plotted column. */
const PER_COLUMN_KINDS: ReadonlySet<string> = new Set(["box", "violin", "strip", "half_violin"]);

function meta(data: DataStruct): Record<string, unknown> {
  return (data.metadata ?? {}) as Record<string, unknown>;
}

function textCells(data: DataStruct, letter: string): string[] | null {
  const text = meta(data).origin_text_columns;
  if (!text || typeof text !== "object" || !Object.prototype.hasOwnProperty.call(text, letter)) return null;
  const cells = (text as Record<string, unknown>)[letter];
  return Array.isArray(cells) ? cells.map(String) : null;
}

/** `cells` as category positions 1..k in order of first appearance; an empty cell is NaN. */
export function categoryPositions(cells: readonly string[], rows: number): number[] {
  const seen = new Map<string, number>();
  const out: number[] = new Array(rows).fill(NaN);
  for (let i = 0; i < rows && i < cells.length; i++) {
    const cell = cells[i];
    if (cell === "") continue;
    if (!seen.has(cell)) seen.set(cell, seen.size + 1);
    out[i] = seen.get(cell) as number;
  }
  return out;
}

/** The dataset a per-column Stat page (`curves` all one kind of `PER_COLUMN_KINDS`, all on `data`'s own book)
 *  reads when at least one plotted column is a text column of the book; null for every other figure (the
 *  caller then keeps the plain path). Channels carry the plotted letters, so the figure's own curves resolve
 *  against it unchanged. A letter that is neither a value channel, nor the book's X, nor a text column makes
 *  the whole page null: it never draws on a guess. */
export function statTextValueData(figure: Pick<OriginFigure, "curves">, data: DataStruct): DataStruct | null {
  const curves: OriginCurve[] = figure.curves ?? [];
  const kind = curves[0]?.plotType;
  if (!kind || !PER_COLUMN_KINDS.has(kind) || curves.some((c) => c.plotType !== kind)) return null;
  const m = meta(data);
  const book = String(m.origin_book ?? "");
  if (curves.some((c) => c.book !== book)) return null;
  const letters = Array.isArray(m.origin_column_names) ? (m.origin_column_names as unknown[]).map(String) : [];
  const rows = data.time.length;
  const columns: { letter: string; label: string; unit: string; values: number[]; text: boolean }[] = [];
  for (const c of curves) {
    const channel = letters.indexOf(c.y);
    if (channel >= 0) {
      columns.push({ letter: c.y, label: data.labels[channel] || c.y, unit: data.units[channel] ?? "", values: data.values.map((row) => row[channel] ?? NaN), text: false });
      continue;
    }
    const cells = textCells(data, c.y);
    if (!cells || !cells.some((cell) => cell !== "")) return null;
    columns.push({ letter: c.y, label: c.y, unit: "", values: categoryPositions(cells, rows), text: true });
  }
  if (!columns.some((col) => col.text) || new Set(columns.map((col) => col.letter)).size !== columns.length) return null;
  return {
    time: data.time.slice(),
    values: Array.from({ length: rows }, (_, i) => columns.map((col) => col.values[i])),
    labels: columns.map((col) => col.label),
    units: columns.map((col) => col.unit),
    metadata: {
      source_format: String(m.source_format ?? "origin_opju"),
      origin_book: book,
      origin_column_names: columns.map((col) => col.letter),
      column_designations: Object.fromEntries(columns.map((col) => [col.letter, "Y"])),
      x_column_name: "",
      x_column_long: String(m.x_column_long ?? ""),
      origin_stat_text_values: columns.filter((col) => col.text).map((col) => col.letter),
    },
  };
}
