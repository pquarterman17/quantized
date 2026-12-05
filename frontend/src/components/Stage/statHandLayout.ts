// Where the brackets placed by hand go on a categorical statistics draw (plan item 53, S25). Pure. The automatic brackets and letters are
// already laid out (`statCompareLayout`); the hand brackets (`lib/sigHand`) are added to that SAME `ComparisonMarks`, so the canvas paints
// them (`statDrawComparisons`) and the export posts them verbatim: one layout, screen and figure cannot disagree
// (`tests/fixtures/wire/sig_hand.json`).
//
// ONE STACKING RULE for every bracket, automatic or by hand: a bracket stands above the tallest thing it spans (a whisker, a flier, a
// point, an error bar, a bar's caption, a letter) by the look's gap, and above every bracket whose span or label shares an axis slot with
// its own by one step. A dragged bracket keeps the height it was dropped at, but is lifted to that floor and past any bracket it would
// touch, so nothing lies on a box, a whisker, a caption or another bracket. The value axis grows to hold the top of the highest label
// (`ComparisonMarks.top`), so nothing is clipped by the frame.
//
// A hand bracket on the same two groups as an automatic one replaces it (that is what "detach" does).

import type { ComparisonMarks } from "../../lib/statComparisons";
import { sigLookWire, type SigLook } from "../../lib/sigLook";
import type { HandBracket } from "../../lib/sigHand";
import { groupSlots, groupTops, layoutMetrics, type CategoricalDraw } from "./statCompareLayout";

/** The label of each drawn group, in the draw's group order (a hand bracket's identity of a group). */
export function groupLabels(d: CategoricalDraw): string[] {
  return d.mode === "box" ? d.boxes.map((b) => b.label) : d.mode === "strip" ? d.points.map((g) => g.label)
    : d.mode === "violin" ? d.violins.map((v) => v.label) : d.data.groups.map((g) => g.label);
}

/** The reference width of the plot used to reserve the room a label takes along the axis (a window is wider and an export figure about as wide). */
const REFERENCE_WIDTH_PX = 500;
const CHAR_EM = 0.62;

interface Placed { lo: number; hi: number; y: number }

/** The slots a bracket and its label occupy: the span, widened to the label's width. */
function occupied(lo: number, hi: number, chars: number, px: number, slotCount: number): [number, number] {
  const half = (chars * px * CHAR_EM) / 2 / (REFERENCE_WIDTH_PX / Math.max(1, slotCount));
  const mid = (lo + hi) / 2;
  return [Math.min(lo, mid - half), Math.max(hi, mid + half)];
}

const px = (look: SigLook | undefined): number => (look?.size === undefined ? 11 : look.size * (4 / 3));

/** `auto` with the hand brackets added, and how many hand brackets were not drawn because a group they name is not on the plot. */
export function applyHand(
  d: CategoricalDraw, auto: ComparisonMarks | null, hand: readonly HandBracket[], look?: SigLook,
): { marks: ComparisonMarks; skipped: number } {
  const labels = groupLabels(d);
  const slots = groupSlots(d);
  const tops = groupTops(d);
  const slotCount = Math.max(0, ...slots) + 1;
  const base = layoutMetrics(d, look);
  const slotOf = (l: string): number | null => {
    const g = labels.indexOf(l);
    return g < 0 ? null : slots[g];
  };
  const mine = hand.flatMap((h) => {
    const [x, y] = [slotOf(h.a), slotOf(h.b)];
    return x === null || y === null || x === y ? [] : [{ h, lo: Math.min(x, y), hi: Math.max(x, y) }];
  });
  const skipped = hand.length - mine.length;
  const kept = (auto?.brackets ?? []).filter((b) => !mine.some((m) => m.lo === b.a && m.hi === b.b));
  const letters = auto?.letters ?? [];
  const placed: Placed[] = kept.map((b) => {
    const [lo, hi] = occupied(b.a, b.b, b.label.length, px(look), slotCount);
    return { lo, hi, y: b.y };
  });
  const order = [...mine].sort((p, q) => (p.h.y === undefined ? -Infinity : p.h.y) - (q.h.y === undefined ? -Infinity : q.h.y));
  const added: ComparisonMarks["brackets"] = [];
  let top = auto && Number.isFinite(auto.top) ? auto.top : -Infinity;
  for (const m of order) {
    const lk: SigLook | undefined = m.h.size === undefined && m.h.tip === undefined ? look : { ...look, ...(m.h.size === undefined ? {} : { size: m.h.size }), ...(m.h.tip === undefined ? {} : { tip: m.h.tip }) };
    const mt = lk === look ? base : layoutMetrics(d, lk);
    const spanned = slots.flatMap((sl, g) => (sl >= m.lo && sl <= m.hi && Number.isFinite(tops[g]) ? [tops[g]] : []));
    if (!spanned.length) continue;
    let floor = Math.max(...spanned) + mt.bracketGap;
    for (const l of letters) if (l.slot >= m.lo && l.slot <= m.hi) floor = Math.max(floor, l.y + mt.textH + mt.tick);
    let y = Math.max(floor, m.h.y ?? -Infinity);
    const [lo, hi] = occupied(m.lo, m.hi, m.h.text.length, px(lk), slotCount);
    for (let n = 0; n < 400; n++) {
      const hit = placed.find((o) => o.lo <= hi && lo <= o.hi && Math.abs(y - o.y) < mt.step * (1 - 1e-9));
      if (!hit) break;
      y = hit.y + mt.step;
    }
    placed.push({ lo, hi, y });
    const textLook = m.h.family !== undefined || m.h.size !== undefined || m.h.bold || m.h.color !== undefined || m.h.lineWidth !== undefined;
    const wire = textLook
      ? sigLookWire({ ...look, ...(m.h.family === undefined ? {} : { family: m.h.family }), ...(m.h.size === undefined ? {} : { size: m.h.size }), ...(m.h.bold ? { bold: true } : {}), ...(m.h.color === undefined ? {} : { color: m.h.color }), ...(m.h.lineWidth === undefined ? {} : { lineWidth: m.h.lineWidth }) })
      : null;
    added.push({ a: m.lo, b: m.hi, y, label: m.h.text, hand: m.h.id, ...(m.h.tip === undefined ? {} : { tick: mt.tick }), ...(wire ? { look: wire } : {}) });
    top = Math.max(top, y + mt.textH);
  }
  const marks: ComparisonMarks = {
    note: auto?.note ?? "", brackets: [...kept, ...added], letters: [...letters], tick: auto?.tick ?? base.tick,
    top: Number.isFinite(top) ? top : NaN, ...(auto?.look ? { look: auto.look } : look && sigLookWire(look) ? { look: sigLookWire(look) as NonNullable<ComparisonMarks["look"]> } : {}),
  };
  return { marks, skipped };
}

/** The hand record that an automatic bracket (slot span `a`..`b`) becomes when detached: the labels of its two end groups, or null. */
export function detachedEnds(d: CategoricalDraw, a: number, b: number): [string, string] | null {
  const slots = groupSlots(d);
  const labels = groupLabels(d);
  const [x, y] = [slots.indexOf(a), slots.indexOf(b)];
  return x < 0 || y < 0 || x === y ? null : [labels[x], labels[y]];
}
