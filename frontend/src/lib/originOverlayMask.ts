// Cells Origin masks, on an imported page (ledger F-550 to F-552). Origin hides a masked cell's point and leaves it out of
// fits; the worksheet keeps the value. The owner decided (B-38, 2026-11-24) that the worksheet stays as it is and that only a
// row masked in EVERY column becomes an exclusion. A row masked in SOME columns only is drawn here, on the page, as Origin
// draws it: the overlay copy of that curve's Y cell is blank. Nothing in a book's dataset changes, no row is excluded and no
// sheet input of a fit changes.
//
// The mask is the row-indexed sidecar `origin_masked_cells` (`{column: [the masked cell's value, "" elsewhere]}`), so a
// sort, insert or delete moves it with its rows (`lib/rowSidecars`), and a mask counts only while its cell still holds the
// recorded value: a worksheet an older release edited (it does not move the sidecar) or a cell the user changed has no
// mask, which draws a plainer page and never hides a point Origin shows. Only a curve's Y cell is read: that Origin also
// hides the point of a masked X cell is not proven, so an X mask is not applied.
//
// This is the third way to say "these rows of this curve" and it adds no fourth: like the plot range (`originOverlayWindow`)
// and the worksheet filter (`originRowFilter`) it works on the overlay, in the block layout `assembleOverlay` builds.
//
// LAZY: only `lib/originOverlayFigure.ts` (the lazy apply body) imports this.

import type { DataStruct, Dataset } from "./types";
import type { OverlayBound } from "./originOverlay";

const KEY = "origin_masked_cells";

/** The 0-based rows of value channel `ch` of `ds` that Origin masks and whose cell still holds the recorded value. */
export function maskedRows(ds: Dataset, ch: number): number[] {
  const meta = (ds.data.metadata ?? {}) as Record<string, unknown>;
  const names = Array.isArray(meta.origin_column_names) ? (meta.origin_column_names as unknown[]).map(String) : [];
  const letter = names[ch];
  const all = meta[KEY];
  if (letter === undefined || names.indexOf(letter) !== names.lastIndexOf(letter) || !all || typeof all !== "object") return [];
  const cells = (all as Record<string, unknown>)[letter];
  const out: number[] = [];
  if (Array.isArray(cells)) {
    cells.forEach((c, r) => {
      if (typeof c === "number" && ds.data.values[r]?.[ch] === c) out.push(r);
    });
  }
  return out;
}

/** Does any bound curve's Y cell carry a mask? */
export function hasMaskedCells(bound: readonly OverlayBound[]): boolean {
  return bound.some((b) => b.designation === "Y" && maskedRows(b.ds, b.yCh).length > 0);
}

/** `overlay` with every masked Y cell of a curve blank, and how many cells that is per Origin column letter. The block
 *  layout is `assembleOverlay`'s (one block per (dataset, X column), in first-curve order); a column only blanks its own
 *  cells, never the X of its block or another curve's. Error-bar columns (designation not "Y") are not masked: a bar
 *  rides its curve's point, which is blank. */
export function maskOverlay(overlay: DataStruct, bound: readonly OverlayBound[]): { overlay: DataStruct; hidden: Record<string, number> } {
  const starts = new Map<string, number>();
  let next = 0;
  const values = overlay.values.map((row) => row.slice());
  const hidden: Record<string, number> = {};
  bound.forEach((b, col) => {
    const key = `${b.ds.id}#${b.xText ? `t:${b.xText}` : b.xCh}`;
    if (!starts.has(key)) {
      starts.set(key, next);
      next += b.ds.data.time.length;
    }
    if (b.designation !== "Y") return;
    const start = starts.get(key) ?? 0;
    const rows = maskedRows(b.ds, b.yCh);
    for (const r of rows) values[start + r][col] = NaN;
    if (rows.length) {
      const names = (b.ds.data.metadata ?? {}).origin_column_names as unknown[];
      const letter = String(names[b.yCh]);
      hidden[letter] = (hidden[letter] ?? 0) + rows.length;
    }
  });
  return { overlay: { ...overlay, values }, hidden };
}
