// Point labels that fit (S18 A-6). A plain point label sits up and to the right of its point; on a stick
// spectrum the third strongest line stood at the right edge and its label was cut off by the plot area, and
// "240" was printed across the stem of 241. ONE rule shared with the export (`calc/label_fit.py`, the
// line-for-line twin), pinned by `tests/fixtures/wire/label_fit.json`; each side calls it with its OWN text
// metrics (canvas `measureText`, matplotlib's renderer). Pure. Units are the caller's (device pixels); y grows
// DOWNWARD.
//
// Rules:
//  * Each label is judged alone: which labels exist is the layout's (Top N by |y|, one per grid cell, the
//    strongest first); labels crowding each other stay as they always were (Avoid overlaps places those).
//  * Three slots, in order: up and right of the point (where a plain label always sat), straight above it, then
//    up and left. Above comes before left: a label left of its point can stand against the neighbour there and
//    read as that point's.
//  * The first slot whose box is inside `rect` and crosses no stem wins. A stem is a vertical line from a
//    point down to the bottom of `rect` (drop lines of a stick spectrum), kept `pad` clear.
//  * A label with no such slot is left out (the caller says how many).

export interface FitItem { ax: number; ay: number; w: number; h: number }
export interface FitRect { left: number; top: number; right: number; bottom: number }
/** A stem: x, and the y (downward) where it starts; it runs from there to the bottom of the plot. */
export type FitStem = readonly [number, number];
export interface FitOpts { gap: number; pad: number }
/** Where a fitted label's box starts (its left edge and top), or null when it was left out. */
export type Fitted = { left: number; top: number } | null;

/** A stem of `stems` that runs through `box` (within `pad` of its sides): it starts above the box's bottom. */
function crossesStem(box: FitRect, stems: readonly FitStem[], pad: number): boolean {
  return stems.some(([sx, sy]) => sx > box.left - pad && sx < box.right + pad && sy < box.bottom + pad);
}

export function fitLabels(items: readonly FitItem[], rect: FitRect, opts: FitOpts, stems: readonly FitStem[] = []): Fitted[] {
  return items.map((it) => {
    const top = it.ay - opts.gap - it.h;
    for (const left of [it.ax + opts.gap, it.ax - it.w / 2, it.ax - opts.gap - it.w]) { // up-right, above, up-left
      const box: FitRect = { left, top, right: left + it.w, bottom: top + it.h };
      if (box.left < rect.left || box.right > rect.right || box.top < rect.top || box.bottom > rect.bottom) continue;
      if (crossesStem(box, stems, opts.pad)) continue;
      return { left, top };
    }
    return null;
  });
}
