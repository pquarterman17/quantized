// Where the significance brackets / compact letters go on a categorical draw
// (gap audit 8 lane SIG). Pure: turns a `StatComparisonsResult` (which pairs,
// which letters) and the draw (where each group sits, how high it reaches)
// into `ComparisonMarks` — brackets and letters in the plot's own units (axis
// slot, data-value y). The canvas paints that (`statDrawComparisons`) and the
// export posts it verbatim (`calc.figure_stat_comparisons` draws it), so the
// layout exists once and screen and figure cannot disagree.
//
// LAYOUT (all heights are fractions of the draw's own value span, taken from
// its value domain BEFORE comparisons are added, so adding them is not
// circular):
//   * every bracket sits `GAP` above the tallest group it spans; where it
//     overlaps (shares an axis slot with) an already placed bracket it goes
//     one `STEP` above that one. Shorter spans are placed first, so the
//     nested ones stay inside the wide ones;
//   * a bracket's label sits above its line (`TEXT` of headroom);
//   * letters sit `GAP` above their own group's top.
// The value domain grows to `top` (`statDrawMarks` folds it in), so nothing
// is ever clipped.

import {
  starsOf, bracketLabel, type ComparisonMarks, type StatComparisonsResult,
} from "../../lib/statComparisons";
import {
  barDomain, barErrorHalf, boxValueDomain, drawMarks, stripValueDomain, summaryExtents, violinValueDomain,
} from "./statDrawMarks";
import type { StatDrawData } from "./statRender";
import { slotPlan } from "./statRenderSlots";
import { labelRise, type LabelRise } from "./statBarLabelRise";
import { curveExtents } from "./statCurveExtent";
import { GAP_EM, LABEL_EM, occupiedSlots, raiseClear, type Item } from "./statStackRule";
import { SIG_LINE_EM, SIG_REFERENCE_AXIS_PT, SIG_STACK_REFERENCE_AXIS_PT, SIG_TYPED_STACK_REFERENCE_AXIS_PT, sigLookWire, type SigLook } from "../../lib/sigLook";

export type CategoricalDraw = Extract<StatDrawData, { mode: "box" | "strip" | "violin" | "bar" }>;

const GAP = 0.03;
const STEP = 0.075;
const TEXT = 0.06;
const TICK = 0.02;

export function isCategorical(d: StatDrawData | null): d is CategoricalDraw {
  return !!d && (d.mode === "box" || d.mode === "strip" || d.mode === "violin" || d.mode === "bar");
}

/** The draw as it was before comparisons were added. */
function bare(d: CategoricalDraw): CategoricalDraw {
  return { ...d, comparisons: null } as CategoricalDraw;
}

/** One entry per DRAWN group (the draw's own group order): the highest value
 *  the group reaches, or NaN. */
export function groupTops(d: CategoricalDraw): number[] {
  const m = drawMarks(d);
  const max = (v: number[]) => Math.max(-Infinity, ...v.filter(Number.isFinite));
  const top = (v: number[]) => { const t = max(v); return t === -Infinity ? NaN : t; };
  if (d.mode === "box") return d.boxes.map((b) => top([b.whishi, ...b.fliers, ...summaryExtents(b, m)]));
  if (d.mode === "strip") {
    return d.points.map((g, i) => top([...g.points.map((p) => p.value), ...(d.boxes[i] ? summaryExtents(d.boxes[i], m) : [])]));
  }
  if (d.mode === "violin") {
    return d.violins.map((v, i) => top([v.x[v.x.length - 1] ?? NaN, ...(d.boxes?.[i] ? summaryExtents(d.boxes[i], m) : [])]));
  }
  return d.data.groups.map((g) => {
    const s = g.series[0];
    if (!s || !Number.isFinite(s.mean)) return NaN;
    return top([s.mean, s.mean + barErrorHalf(d, s, m), ...(s.raw && m.points !== "none" ? s.raw.points.map((p) => p.value) : [])]);
  });
}

/** The axis slot of each drawn group. */
export function groupSlots(d: CategoricalDraw): number[] {
  if (d.mode === "bar") return d.data.groups.map((_, i) => i);
  const labels = d.mode === "box" ? d.boxes.map((b) => b.label) : d.mode === "strip" ? d.points.map((g) => g.label) : d.violins.map((v) => v.label);
  return slotPlan(d.slots, labels).groupSlot;
}

/** The draw's value span before comparisons. */
export function span(d: CategoricalDraw): number {
  const b = bare(d);
  const m = drawMarks(b);
  const [lo, hi] =
    b.mode === "box" ? boxValueDomain(b.boxes, m, curveExtents(b, m)) : b.mode === "strip" ? stripValueDomain(b)
      : b.mode === "violin" ? violinValueDomain(b, m) : barDomain(b, m);
  return hi - lo;
}

function meanMatches(m: number, v: readonly number[]): boolean {
  const mean = v.reduce((a, b) => a + b, 0) / v.length;
  return Math.abs(m - mean) <= 1e-9 * (1 + Math.abs(mean));
}

/** Which drawn group each COMPARED group is (`values.length` / label check
 *  against the draw), or null when the draw is not the one these statistics
 *  were computed for. Fail closed: a mismatch draws nothing. */
export function alignGroups(
  d: CategoricalDraw, groups: readonly { label: string; values: readonly number[] }[],
): number[] | null {
  if (d.mode !== "bar") {
    const ns = d.mode === "box" || d.mode === "strip" ? (d.mode === "box" ? d.boxes.map((b) => b.n) : d.points.map((g) => g.points.length))
      : d.violins.map((v) => v.n);
    // n AND mean (where the draw carries box stats) must agree group by group: a reordered or
    // different set of the same sizes is refused rather than marked on the wrong boxes.
    const means = d.mode === "violin" ? d.boxes?.map((b) => b.mean) : d.boxes.map((b) => b.mean);
    const ok = ns.length === groups.length && ns.every((n, i) => n === groups[i].values.length) &&
      (!means || means.every((m, i) => meanMatches(m, groups[i].values)));
    return ok ? groups.map((_, i) => i) : null;
  }
  // Bar category labels are the bar matrix's own ("A"), the tested groups' the
  // grouping's ("grp = A"), so match the non-empty categories IN ORDER on what
  // the two compute independently: n and mean. Any disagreement refuses.
  const drawn = d.data.groups.flatMap((x, i) => ((x.series[0]?.n ?? 0) > 0 ? [i] : []));
  if (drawn.length !== groups.length) return null;
  const same = drawn.every((at, k) => {
    const s = d.data.groups[at].series[0];
    return s.n === groups[k].values.length && meanMatches(s.mean, groups[k].values);
  });
  return same ? drawn : null;
}

/** The heights both layouts (automatic and by hand) stack with, in value units, for the look's gap, tip and text size. */
export function layoutMetrics(d: CategoricalDraw, look?: SigLook) {
  const s = span(d);
  const gap = look?.gap === undefined ? GAP * s : (look.gap / 100) * s; // `SIG_GAP_DEFAULT` percent is `GAP`
  const tick = look?.tip === undefined ? TICK * s : (look.tip / 100) * s;
  // A size the user typed reserves room for its own line height (both sides draw from this layout); the tips never hang into the data;
  // a bracket stacked over another clears that one's label and its own tips. An untouched look keeps the shares above.
  const textH = look?.size === undefined ? TEXT * s : Math.max(TEXT * s, ((look.size * SIG_LINE_EM) / SIG_REFERENCE_AXIS_PT) * s);
  const step = look?.size === undefined && look?.tip === undefined ? STEP * s : Math.max(STEP * s, textH + tick + 0.01 * s);
  // a bar's "n=" caption stands above its error bar: every look leaves it room (a line of text and its gap), so the tips and letters do not land on it
  const em = (((look?.size ?? 9)) / (look?.size === undefined ? SIG_STACK_REFERENCE_AXIS_PT : SIG_TYPED_STACK_REFERENCE_AXIS_PT)) * s;
  // a value written on the bars stands over that caption (`lib/statBarValueRule`): one more line of its own size
  const written = d.mode === "bar" ? Math.max(0, ...Object.values(drawMarks(d).seriesLooks ?? {}).map((l) => (l.barValue ? l.barValueSize ?? 9 : 0))) : 0;
  const caption = d.mode === "bar" ? (d.showN !== false ? (LABEL_EM + GAP_EM) * em : 0) + (written ? (LABEL_EM + GAP_EM) * em * (written / 9) : 0) : 0;
  return { s, gap, tick, textH, step, caption, em, px: look?.size === undefined ? 11 : look.size * (4 / 3), bracketGap: Math.max(gap, tick) + caption };
}

/** Brackets / letters for `r`, `idx[g]` being compared group g's drawn-group index. A bar chart that writes its values lays out against the
 *  value axis the marks will make it draw (`settledRise`): the marks raise the axis, which makes a turned or lifted value taller in value units. */
export function layoutComparisons(d: CategoricalDraw, r: StatComparisonsResult, idx: readonly number[], look?: SigLook): ComparisonMarks {
  if (d.mode !== "bar") return layoutOnce(d, r, idx, look, null);
  const b = bare(d) as Extract<CategoricalDraw, { mode: "bar" }>;
  let marks = layoutOnce(d, r, idx, look, labelRise(b));
  for (let i = 0; i < 12; i++) { // the axis the marks make the chart draw sets how tall its written values stand in value units: settle
    const [lo, hi] = barDomain({ ...b, comparisons: marks }, drawMarks(b));
    const next = layoutOnce(d, r, idx, look, labelRise(b, [lo, hi]));
    const done = Math.abs((next.top - marks.top) / Math.max(1e-12, hi - lo)) < 1e-3;
    marks = next;
    if (done) break;
  }
  return marks;
}

function layoutOnce(d: CategoricalDraw, r: StatComparisonsResult, idx: readonly number[], look: SigLook | undefined, rise: LabelRise | null): ComparisonMarks {
  const tops = groupTops(d);
  const slots = groupSlots(d);
  const { gap, tick, textH, step, caption, bracketGap, em, px } = layoutMetrics(d, look);
  const slotCount = Math.max(0, ...slots) + 1;
  const labelTop = Math.max(textH, (LABEL_EM + GAP_EM) * em);
  // `rise`: a value written on the bars that is turned or lifted over a taller bar stands over other groups too: letters and brackets stand over it
  const brackets: ComparisonMarks["brackets"] = [];
  const letters: ComparisonMarks["letters"] = [];
  let top = -Infinity;
  if (r.display === "brackets") {
    const labelOf = r.label ?? ((p: number) => (starsOf(p) === "" ? null : bracketLabel(p, r.exact)));
    const sig = r.pairs
      .map((p) => ({ text: labelOf(p.p), p: p.p, a: p.a, b: p.b }))
      .filter((p) => p.text !== null)
      .map((p) => ({ text: p.text as string, lo: Math.min(slots[idx[p.a]], slots[idx[p.b]]), hi: Math.max(slots[idx[p.a]], slots[idx[p.b]]) }))
      .filter((p, i, all) => p.lo !== p.hi && all.findIndex((q) => q.lo === p.lo && q.hi === p.hi) === i) // no flat or doubled brackets
      .sort((x, y) => x.hi - x.lo - (y.hi - y.lo) || x.lo - y.lo || x.hi - y.hi);
    const placed: Item[] = [];
    for (const p of sig) {
      const item: Item = { lo: p.lo, hi: p.hi, y: 0, tick, chars: p.text.length, em, px };
      const [o0, o1] = occupiedSlots(item, slotCount); // a label wider than its span stands over the groups beside it too
      const spanned = slots.flatMap((sl, g) => (sl >= o0 && sl <= o1 && Number.isFinite(tops[g]) ? [tops[g]] : []));
      if (!spanned.length) continue;
      let y = Math.max(...spanned) + bracketGap;
      if (rise) y = Math.max(y, rise.over(o0, o1) + gap);
      for (const o of placed) if (o.lo <= p.hi && p.lo <= o.hi) y = Math.max(y, o.y + step);
      y = raiseClear({ ...item, y }, placed, slotCount); // the label of the level below, and every tip, stay clear (`statStackRule`)
      placed.push({ ...item, y });
      brackets.push({ a: p.lo, b: p.hi, y, label: p.text });
      top = Math.max(top, y + labelTop);
    }
  } else if (r.letters) {
    r.letters.forEach((text, g) => {
      const t = tops[idx[g]];
      if (!Number.isFinite(t)) return;
      const y = Math.max(t + gap + caption, rise ? rise.over(slots[idx[g]], slots[idx[g]]) + gap : -Infinity);
      letters.push({ slot: slots[idx[g]], y, text });
      top = Math.max(top, y + labelTop);
    });
  }
  const none = r.display === "brackets" && !brackets.length ? "; no pair significant" : "";
  const wire = sigLookWire(look);
  return { note: r.note + none, brackets, letters, tick, top: Number.isFinite(top) ? top : NaN, ...(wire ? { look: wire } : {}) };
}
