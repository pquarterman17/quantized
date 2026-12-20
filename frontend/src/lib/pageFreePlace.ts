// Free placement on a Figure Page (docs/mixed_content_page.md): the pure rules shared by the window, the numeric fields and
// the export, so what the window shows is the rectangle the export draws. A panel's rect is its PLOT AREA as fractions of the
// page from the page's top left, `[left, top, width, height]`: the export's own `page_rect` (`calc.figure_page`), tick numbers
// and axis titles are drawn outside it.
//
// The page's size is the style preset's own width, and its height is one preset height per grid ROW (as on a grid page), so
// rows still say how tall the page is; both are sent with the request, so the server does not pick a size the window never saw.

import { FIGURE_STYLE_SIZE_CM } from "./figurePresets";
import type { PageLabelFormat } from "./figurepage";
import { panelLabel, type PageSlot } from "./figurepageActions";
import type { PageRect } from "./pageDocument";
import { spanFields } from "./pageSpan";
import { placeIssue } from "./panelPlace";

/** Room left inside a grid cell for the tick numbers and axis titles that sit outside a panel's frame (left, top, width, height shares). */
const INSET: PageRect = [0.14, 0.06, 0.82, 0.74];

/** Where a slot stands before anyone moves it: its grid cell (all the cells its span covers), less the room the axes need. */
export function defaultRect(index: number, rows: number, cols: number, span?: { rows: number; cols: number }): PageRect {
  const r = Math.floor(index / cols);
  const c = index % cols;
  const cw = (span?.cols ?? 1) / cols;
  const ch = (span?.rows ?? 1) / rows;
  return [(c / cols) + cw * INSET[0], (r / rows) + ch * INSET[1], cw * INSET[2], ch * INSET[3]];
}

/** The rect a slot is drawn at: its own, else its grid cell's default. */
export const slotRect = (slot: Pick<PageSlot, "rect" | "span">, index: number, rows: number, cols: number): PageRect => slot.rect ?? defaultRect(index, rows, cols, slot.span);

/** Whether a panel stands at its own rectangle: every panel on a free page, else only one pinned (a grid page's other panels keep
 *  their cells, and a stale `rect` left by switching free and back changes nothing). */
export const isPinned = (slot: Pick<PageSlot, "pinned">, free: boolean): boolean => free || slot.pinned === true;

/** Where a panel stands on a page that may be mixed: its own rect when pinned, else its grid cell's plot area (the same area the
 *  export numbers its labels by, `calc.figure_page_place`). */
export const placedRect = (slot: Pick<PageSlot, "rect" | "span" | "pinned">, index: number, rows: number, cols: number, free: boolean): PageRect =>
  isPinned(slot, free) ? slotRect(slot, index, rows, cols) : defaultRect(index, rows, cols, slot.span);

/** Whether any filled panel is pinned (or the page is free): the page is drawn at a size of its own, not the grid's. */
export const hasPinned = (slots: readonly Pick<PageSlot, "source" | "pinned">[], free: boolean): boolean => slots.some((s) => s.source && isPinned(s, free));

/** The page in inches for a style: the preset's width, and one preset height per row. Null for a style this window does not know. */
export function pageSizeIn(style: string, rows: number): [number, number] | null {
  const cm = FIGURE_STYLE_SIZE_CM[style];
  return cm ? [cm[0] / 2.54, (cm[1] / 2.54) * rows] : null;
}

/** Why the filled slots cannot all be placed freely, or null: the first rect the export would refuse (a panel must start on the
 *  page with at least half of it on it). Panels may overlap, as on an Origin page: the later slot is drawn over the earlier. */
export function freePlacementIssue(slots: readonly PageSlot[], rows: number, cols: number, free = true): string | null {
  for (let i = 0; i < slots.length; i++) {
    if (!slots[i].source || !isPinned(slots[i], free)) continue;
    const why = placeIssue(slotRect(slots[i], i, rows, cols));
    if (why) return `panel ${i + 1}: ${why}`;
  }
  return null;
}

export type Edge = "l" | "r" | "t" | "b";

/** The grid lines of a `rows` x `cols` page, as fractions (0 and 1 are the page's edges). */
export function gridLines(rows: number, cols: number): { x: number[]; y: number[] } {
  return { x: Array.from({ length: cols + 1 }, (_, i) => i / cols), y: Array.from({ length: rows + 1 }, (_, i) => i / rows) };
}

function pull(v: number, lines: readonly number[], tol: number): number {
  let best = v;
  let d = tol;
  for (const l of lines) {
    if (Math.abs(l - v) <= d) {
      d = Math.abs(l - v);
      best = l;
    }
  }
  return best;
}

/** The smallest move that puts one of the edges `edges` on a line within `tol`, or 0 when none is that near. */
function snapDelta(edges: readonly number[], lines: readonly number[], tol: number): number {
  let best: number | null = null;
  for (const e of edges) {
    const line = pull(e, lines, tol);
    if (line !== e && (best === null || Math.abs(line - e) < Math.abs(best))) best = line - e;
  }
  return best ?? 0;
}

/** `start` moved by (`dx`, `dy`) page fractions, whichever edge of each axis is nearest a grid line snapped onto it (within `tol`, a share of the page). */
export function snapMoveToGrid(start: PageRect, dx: number, dy: number, lines: { x: number[]; y: number[] }, tol: { x: number; y: number }): PageRect {
  const [l, t, w, h] = [start[0] + dx, start[1] + dy, start[2], start[3]];
  return [l + snapDelta([l, l + w], lines.x, tol.x), t + snapDelta([t, t + h], lines.y, tol.y), w, h];
}

/** The edges `edges` of `start` moved by (`dx`, `dy`), each moving edge snapped to a grid line within `tol`; never smaller than `min`. */
export function snapResizeToGrid(start: PageRect, edges: readonly Edge[], dx: number, dy: number, lines: { x: number[]; y: number[] }, tol: { x: number; y: number }, min = 0.005): PageRect {
  let l = start[0];
  let t = start[1];
  let r = start[0] + start[2];
  let b = start[1] + start[3];
  if (edges.includes("l")) l = pull(l + dx, lines.x, tol.x);
  if (edges.includes("r")) r = pull(r + dx, lines.x, tol.x);
  if (edges.includes("t")) t = pull(t + dy, lines.y, tol.y);
  if (edges.includes("b")) b = pull(b + dy, lines.y, tol.y);
  if (r - l < min) {
    if (edges.includes("l")) l = r - min;
    else r = l + min;
  }
  if (b - t < min) {
    if (edges.includes("t")) t = b - min;
    else b = t + min;
  }
  return [l, t, r - l, b - t];
}

/** Round a rect to 0.01 % of the page, so a dragged rect stores as the number the fields show. */
export const roundRect = (r: PageRect): PageRect => r.map((v) => Math.round(v * 1e4) / 1e4) as PageRect;

/** The label each slot previews on a free or mixed page: the export numbers panels top to bottom, then left to right (the larger
 *  first on a tie), by where each stands, not by grid slot, so the window must too. Explicit labels win, as on a grid page; empty
 *  slots preview "". */
export function freeSlotLabels(slots: readonly PageSlot[], fmt: PageLabelFormat, rows: number, cols: number, free = true): string[] {
  const order = slots
    .map((s, i) => ({ s, i, r: placedRect(s, i, rows, cols, free) }))
    .filter((e) => e.s.source)
    .sort((a, b) => a.r[1] - b.r[1] || a.r[0] - b.r[0] || b.r[2] * b.r[3] - a.r[2] * a.r[3]);
  const out = slots.map(() => "");
  order.forEach((e, k) => {
    out[e.i] = e.s.label !== null ? e.s.label : panelLabel(k, fmt);
  });
  return out;
}

type Placed = Pick<PageSlot, "rect" | "span" | "pinned" | "rectAuto" | "linkX" | "linkY">;

/** The placement and link fields of one panel's wire spec: its grid cell (and span), or its own rect when pinned; and its link
 *  groups. ONE function for the window's export and the Library's export of a saved page, so the two cannot disagree. */
export function panelPlaceFields(p: Placed, index: number, rows: number, cols: number, free: boolean) {
  const cell = { row: Math.floor(index / cols), col: index % cols };
  return {
    ...cell,
    ...(isPinned(p, free) ? { page_rect: slotRect(p, index, rows, cols) } : spanFields(p)),
    // a box nobody placed (the default, or one the app gave on going free): the export fits its frame to the text
    ...(free && (p.rectAuto || !p.rect) ? { rect_auto: true } : {}),
    ...(p.linkX ? { link_x: p.linkX } : {}),
    ...(p.linkY ? { link_y: p.linkY } : {}),
  };
}
