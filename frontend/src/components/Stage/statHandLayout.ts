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
import { GAP_EM, LABEL_EM, occupiedSlots, raiseClear, type Item } from "./statStackRule";

/** The label of each drawn group, in the draw's group order (a hand bracket's identity of a group). */
export function groupLabels(d: CategoricalDraw): string[] {
  return d.mode === "box" ? d.boxes.map((b) => b.label) : d.mode === "strip" ? d.points.map((g) => g.label)
    : d.mode === "violin" ? d.violins.map((v) => v.label) : d.data.groups.map((g) => g.label);
}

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
  const item = (lo: number, hi: number, y: number, tick: number, text: string, mt: ReturnType<typeof layoutMetrics>, lk: SigLook | undefined, letter = false): Item =>
    ({ lo, hi, y, tick: letter ? 0 : tick, chars: text.length, em: mt.em, px: lk?.size === undefined ? 11 : lk.size * (4 / 3), ...(letter ? { letter } : {}) });
  // every bracket and letter already there is an obstacle, with its own tip and label
  const placed: Item[] = [
    ...kept.map((b) => item(b.a, b.b, b.y, b.tick ?? auto?.tick ?? base.tick, b.label, base, b.look ? { size: b.look.size ?? undefined } : look)),
    ...letters.map((l) => item(l.slot, l.slot, l.y, 0, l.text, base, look, true)),
  ];
  const order = [...mine].sort((p, q) => (p.h.y === undefined ? -Infinity : p.h.y) - (q.h.y === undefined ? -Infinity : q.h.y));
  const added: ComparisonMarks["brackets"] = [];
  let top = auto && Number.isFinite(auto.top) ? auto.top : -Infinity;
  for (const m of order) {
    const lk: SigLook | undefined = m.h.size === undefined && m.h.tip === undefined ? look : { ...look, ...(m.h.size === undefined ? {} : { size: m.h.size }), ...(m.h.tip === undefined ? {} : { tip: m.h.tip }) };
    const mt = lk === look ? base : layoutMetrics(d, lk);
    const probe = item(m.lo, m.hi, 0, mt.tick, m.h.text, mt, lk);
    const [o0, o1] = occupiedSlots(probe, slotCount); // a label wider than its span stands over the groups beside it too
    const spanned = slots.flatMap((sl, g) => (sl >= o0 && sl <= o1 && Number.isFinite(tops[g]) ? [tops[g]] : []));
    if (!spanned.length) continue;
    const floor = Math.max(...spanned) + mt.bracketGap;
    const y = raiseClear({ ...probe, y: Math.max(floor, m.h.y ?? -Infinity) }, placed, slotCount);
    placed.push({ ...probe, y });
  const textLook = m.h.family !== undefined || m.h.size !== undefined || m.h.bold || m.h.color !== undefined || m.h.lineWidth !== undefined;
    const wire = textLook
      ? sigLookWire({ ...look, ...(m.h.family === undefined ? {} : { family: m.h.family }), ...(m.h.size === undefined ? {} : { size: m.h.size }), ...(m.h.bold ? { bold: true } : {}), ...(m.h.color === undefined ? {} : { color: m.h.color }), ...(m.h.lineWidth === undefined ? {} : { lineWidth: m.h.lineWidth }) })
      : null;
    added.push({ a: m.lo, b: m.hi, y, label: m.h.text, hand: m.h.id, ...(m.h.tip === undefined ? {} : { tick: mt.tick }), ...(wire ? { look: wire } : {}) });
    top = Math.max(top, y + Math.max(mt.textH, (LABEL_EM + GAP_EM) * mt.em));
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
