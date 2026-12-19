// Figure Page: changing the grid size without losing a panel.
//
// `resizeSlots` (lib/figurepageActions.ts) keeps each slot at its (row, col) when that cell still exists, which is right
// while every filled slot still has a cell. Shrinking a grid under a panel dropped it SILENTLY (four panels in 2x3, columns
// set to 2: panel c sat at column 3 and vanished although 2x2 has room). The rule here: a resize that would drop a FILLED
// slot reflows the filled panels in reading order into the new grid; when the new grid has fewer cells than panels the
// dimension the user did not touch grows (up to PAGE_MAX_GRID), and when even that cannot hold them the resize is REFUSED
// with the reason. A panel is never lost.
//
// A reflowed panel keeps its whole slot record (source, label, title, link groups, pinned frame, free-placement rect,
// block); its span is kept where it still fits at the new cell and dropped (and said) where it does not. Pure; reached only
// from the Figure Page workshop.

import { PAGE_MAX_GRID } from "./figurepage";
import { fitSpans, resizeSlots, type PageSlot } from "./figurepageActions";

export interface GridResize {
  rows: number;
  cols: number;
  slots: PageSlot[];
  /** What the resize did beyond a plain resize (reflowed, grew a dimension, dropped a span); null for a plain one. */
  note: string | null;
  /** Why the resize was refused (nothing changes), or null. */
  refused: string | null;
}

const isFilled = (s: PageSlot): boolean => s.source !== null;

/** Would a position-preserving resize lose a filled panel? */
export function resizeLosesPanel(slots: readonly PageSlot[], oldCols: number, rows: number, cols: number): boolean {
  return slots.some((s, i) => isFilled(s) && (Math.floor(i / oldCols) >= rows || i % oldCols >= cols));
}

interface Placed { slots: PageSlot[]; spansDropped: number }

/** The filled panels in reading order into a rows x cols grid, spans kept where they fit; null when the cells are too few. */
function place(filled: readonly PageSlot[], rows: number, cols: number): Placed | null {
  if (filled.length > rows * cols) return null;
  const out = Array.from({ length: rows * cols }, (): PageSlot => ({ source: null, label: null, title: null }));
  const taken = new Array<boolean>(rows * cols).fill(false);
  let spansDropped = 0;
  let cursor = 0;
  for (const panel of filled) {
    while (cursor < taken.length && taken[cursor]) cursor++;
    if (cursor >= taken.length) return null; // spans ate the cells: cannot happen below, a span that crowds is dropped first
    const r = Math.floor(cursor / cols);
    const c = cursor % cols;
    let span = panel.span;
    if (span) {
      const free = r + span.rows <= rows && c + span.cols <= cols
        && Array.from({ length: span.rows * span.cols }, (_, k) => (r + Math.floor(k / span!.cols)) * cols + c + (k % span!.cols))
          .every((j) => !taken[j]);
      // A span is only worth keeping while the panels still to come keep their cells.
      const covered = span.rows * span.cols - 1;
      const left = filled.length - (out.filter(isFilled).length + 1);
      const room = taken.filter((t) => !t).length - 1 - covered;
      if (!free || room < left) { span = undefined; spansDropped++; }
    }
    out[cursor] = span ? { ...panel, span } : (() => { const { span: _gone, ...rest } = panel; return rest; })();
    taken[cursor] = true;
    if (span) {
      for (let k = 1; k < span.rows * span.cols; k++) taken[(r + Math.floor(k / span.cols)) * cols + c + (k % span.cols)] = true;
    }
  }
  return { slots: out, spansDropped };
}

/** Resize to `rows` x `cols`, never losing a filled panel. `grow`: the dimension the user did not touch, which may grow to fit. */
export function resizeGrid(
  slots: PageSlot[], oldCols: number, rows: number, cols: number, grow: "rows" | "cols",
): GridResize {
  if (!resizeLosesPanel(slots, oldCols, rows, cols)) {
    return { rows, cols, slots: fitSpans(resizeSlots(slots, oldCols, rows, cols), rows, cols), note: null, refused: null };
  }
  const filled = slots.filter(isFilled);
  let r = rows;
  let c = cols;
  while (r * c < filled.length) {
    if (grow === "rows" && r < PAGE_MAX_GRID) r++;
    else if (grow === "cols" && c < PAGE_MAX_GRID) c++;
    else {
      return {
        rows: 0, cols: 0, slots, note: null,
        refused: `${rows} x ${cols} cannot hold the ${filled.length} panels on the page (at most ${PAGE_MAX_GRID} ${grow === "rows" ? "rows" : "columns"}): clear a panel or choose a larger grid`,
      };
    }
  }
  const placed = place(filled, r, c);
  if (!placed) return { rows: 0, cols: 0, slots, note: null, refused: "the panels could not be placed in that grid" };
  const parts = [`${filled.length} panels reflowed in reading order into ${r} x ${c}`];
  if (r !== rows || c !== cols) parts.push(`the grid grew from the requested ${rows} x ${cols} to hold them`);
  if (placed.spansDropped) parts.push(`${placed.spansDropped} span${placed.spansDropped > 1 ? "s" : ""} no longer fit and ${placed.spansDropped > 1 ? "were" : "was"} reset to one cell`);
  return { rows: r, cols: c, slots: placed.slots, note: parts.join("; "), refused: null };
}
