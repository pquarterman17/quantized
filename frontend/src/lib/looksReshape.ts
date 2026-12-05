// Cell looks through the operations that build a NEW worksheet from an old one (transpose, stack, join): the output
// cell, row or column takes the look its source had (lib/cellLooks.ts). Sort, insert, delete, move, split, filter and
// duplicate keep the same cells and ride the generic row slicer and column remap instead.
//
// Each reshape returns the metadata entry to spread into the output (`{}` when there is nothing to carry), so a source
// without looks costs the caller nothing. A result past MAX_LOOK_RECORDS records is dropped whole rather than cut
// (half a coloured column is a wrong picture); the caller's data is unaffected.

import { CELL_LOOKS_KEY, type LookMap, MAX_LOOK_RECORDS, ROW_LOOKS, WHOLE, looksOf, resolveLook } from "./cellLooks";

type Meta = Record<string, unknown> | undefined;

const entry = (map: LookMap): Record<string, unknown> => {
  const n = Object.values(map).reduce((sum, rows) => sum + Object.keys(rows).length, 0);
  return n > 0 && n <= MAX_LOOK_RECORDS ? { [CELL_LOOKS_KEY]: map } : {};
};

/** Transpose: source cell (row r, channel c) lands at output row c, channel r; a source column look becomes the look of
 *  the output ROW c, a source row look the look of the output COLUMN r. The X column has no place in the output. */
export function transposeLooks(meta: Meta): Record<string, unknown> {
  const src = looksOf(meta);
  const out: LookMap = {};
  for (const [chan, rows] of Object.entries(src)) {
    for (const [key, look] of Object.entries(rows)) {
      if (chan === ROW_LOOKS) (out[key] ??= {})[WHOLE] = look; // row r -> column r
      else if (Number(chan) < 0) continue;
      else if (key === WHOLE) (out[ROW_LOOKS] ??= {})[chan] = look; // column c -> row c
      else (out[key] ??= {})[chan] = look; // cell (r, c) -> (row c, column r)
    }
  }
  return entry(out);
}

/** Stack: output row `row * n + j` is source row `row` of `selected[j]`, in output column 1 ("Value"). Every look is
 *  resolved (cell over row over column) into a record of that column; the "Source channel" column carries the row looks. */
export function stackLooks(meta: Meta, rowCount: number, selected: readonly number[]): Record<string, unknown> {
  const src = looksOf(meta);
  if (!Object.keys(src).length) return {};
  const out: LookMap = {};
  const n = selected.length;
  let count = 0;
  for (let row = 0; row < rowCount && count <= MAX_LOOK_RECORDS; row += 1) {
    selected.forEach((col, j) => {
      const look = resolveLook(src, row, col);
      if (!look) return;
      (out["1"] ??= {})[String(row * n + j)] = look;
      count += 1;
    });
  }
  return entry(out);
}

/** One side of a join: output row k reads source row `rowOf[k]` (undefined: no match), and source channel `cols[i]`
 *  lands in output column `at + i`. Column looks stay column looks; row and cell looks become cell records. */
export interface JoinSide {
  meta: Meta;
  rowOf: readonly (number | undefined)[];
  cols: readonly number[];
  at: number;
}

export function joinLooks(sides: readonly JoinSide[]): Record<string, unknown> {
  const out: LookMap = {};
  for (const { meta, rowOf, cols, at } of sides) {
    const src = looksOf(meta);
    if (!Object.keys(src).length) continue;
    cols.forEach((col, i) => {
      const column = src[col]?.[WHOLE];
      if (column) (out[at + i] ??= {})[WHOLE] = column;
    });
    const line = src[ROW_LOOKS] ?? {};
    rowOf.forEach((row, k) => {
      if (row === undefined) return;
      cols.forEach((col, i) => {
        const look = { ...line[row], ...src[col]?.[row] };
        if (Object.keys(look).length) (out[at + i] ??= {})[k] = look;
      });
    });
  }
  return entry(out);
}
