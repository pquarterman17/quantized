// The ONE stacking rule of the significance brackets, automatic and by hand (plan item 53; the owner's text rule: no text meets a line).
// Pure. Heights are in value units; widths along the axis in slot units. Every bracket is a line over its span with a tip hanging from each
// end, and a label standing on the line; a letter is a label alone; an "n=" caption is room added to the group's top (`layoutMetrics`).
//   * a label's BOX is its width (an estimate on a reference plot width: the layout has no pixel sizes) by one line height plus a gap
//     of 0.3 em above it;
//   * no label box meets another bracket's line or tip, and no two lines of overlapping spans lie closer than a gap, so a level stands
//     at least one label height plus the gap above the previous level's label TOP, and a tip never passes through a label.
// The client lays out once and posts the result verbatim (`statCompareLayout`, `statHandLayout`); the export re-places nothing
// (`tests/fixtures/wire/sig_hand.json`, `sig_marks.json`).

/** The reference plot width the label widths are taken on, px (a window is wider, an export figure about as wide). */
export const REFERENCE_WIDTH_PX = 500;
const CHAR_EM = 0.62;
/** Line height of a label, in em, and the clear gap above it. */
export const LABEL_EM = 1.15;
export const GAP_EM = 0.3;

export interface Item {
  /** The slot span of the line; a letter has lo = hi and no line. */
  lo: number;
  hi: number;
  /** Height of the line (a letter: the foot of its label). */
  y: number;
  /** Tip length, value units (0 for a letter). */
  tick: number;
  chars: number;
  /** One em of the label's text, in value units, and in px (the width). */
  em: number;
  px: number;
  letter?: boolean;
}

/** x extent of a label, slot units. */
function labelX(a: Item, slotCount: number): [number, number] {
  const half = (a.chars * a.px * CHAR_EM) / 2 / (REFERENCE_WIDTH_PX / Math.max(1, slotCount));
  const mid = (a.lo + a.hi) / 2;
  return [mid - half, mid + half];
}

/** The slots a bracket and its label occupy: its span, widened to the label's width. */
export const occupiedSlots = (a: Item, slotCount: number): [number, number] => {
  const [x0, x1] = labelX(a, slotCount);
  return [Math.min(a.lo, x0), Math.max(a.hi, x1)];
};

const overlap = (a0: number, a1: number, b0: number, b1: number): boolean => a0 <= b1 && b0 <= a1;

/** Does the label box of `p` (padded by the gap above) meet the line or a tip of `q`? */
function labelMeets(p: Item, q: Item, slotCount: number): boolean {
  if (q.letter) return false;
  const [x0, x1] = labelX(p, slotCount);
  const [y0, y1] = [p.y, p.y + (LABEL_EM + GAP_EM) * p.em];
  const line = overlap(x0, x1, q.lo, q.hi) && q.y >= y0 && q.y <= y1;
  const tip = [q.lo, q.hi].some((x) => x >= x0 && x <= x1 && overlap(q.y - q.tick, q.y, y0, y1));
  return line || tip;
}

/** Two items touch when a label meets the other's line or tip, two letters or labels overlap, or two lines of overlapping spans lie within a gap. */
export function touches(p: Item, q: Item, slotCount: number): boolean {
  if (labelMeets(p, q, slotCount) || labelMeets(q, p, slotCount)) return true;
  const [p0, p1] = labelX(p, slotCount);
  const [q0, q1] = labelX(q, slotCount);
  const h = (LABEL_EM + GAP_EM) * Math.max(p.em, q.em);
  if (overlap(p0, p1, q0, q1) && Math.abs(p.y - q.y) < h * (1 - 1e-9)) return true; // two labels
  return !p.letter && !q.letter && overlap(p.lo, p.hi, q.lo, q.hi) && Math.abs(p.y - q.y) < GAP_EM * Math.max(p.em, q.em);
}

/** `item` raised (never lowered) to the first height where it touches none of `placed`. */
export function raiseClear(item: Item, placed: readonly Item[], slotCount: number): number {
  const stepBy = 0.05 * item.em;
  let y = item.y;
  for (let n = 0; n < 4000; n++) {
    const hit = placed.some((o) => touches({ ...item, y }, o, slotCount));
    if (!hit) break;
    y += stepBy;
  }
  return y;
}
