// Peak labels, placed. Pure: canvas/figure px in, boxes and leaders out; the Python twin is calc/figure_peak_labels.py and the
// shared cases are tests/fixtures/wire/peak_labels.json, so the screen and the export decide the same way.
//
// THE RULE. Every dot is at its peak (the caller puts it there). Only the text moves, and a thin leader line joins dot and text
// when the text is not right beside the dot. Peaks are decided STRONGEST FIRST (height over its own background), so what is left out
// is always the weakest. One orientation for the whole set: horizontal at the usual place when every label is clear so, else all
// vertical, centred on its own X. A vertical label tries, nearest first: at the tip; raised above the curve in its column; shifted
// sideways (an elbow in its leader), keeping to the free space; for a dip below the tip first, else above the curve with the leader
// running down inside the dip, where nothing is drawn. A text box may cross neither the drawn curves, another box, the legend or
// another obstacle (table, inset, note) nor the frame; a leader neither another box, an obstacle nor another leader. READING RULES (a label that reads as another peak's is a
// wrong value, worse than a missing one): no leader passes within a dot radius + 2 px of ANOTHER peak's dot, and no box covers one;
// a label stands at most 2.5 text heights sideways from its own dot; the labels keep the left-to-right order of their peaks; boxes
// whose columns overlap are 0.8 em apart along the text (else "24.09" over "28.11" reads "24.0928.11"); a leader crosses the curve
// only as a short straight run in its own column. No place at all: the label is left out (and counted by the caller).

import { leaderPath, type Pt } from "./noteLeader";
import { InkIndex, type Rect } from "./peakLabelFit";

export { leaderPath };

export interface PeakIn {
  /** The dot: the peak's tip, on the curve. */
  x: number;
  y: number;
  dip: boolean;
  /** Height over its own background, magnitude: decides who is placed first. */
  strength: number;
  /** The text's length along its line and its line height (a turned note's box is `h` wide and `w` tall). */
  w: number;
  h: number;
  /** The font size in px; absent: the line height over 1.3 (the canvas's ratio). */
  em?: number;
}

export interface Scene {
  frame: Rect;
  ink: InkIndex;
  legend?: Rect | null;
  /** Everything else drawn over the plot that text must not cover: a results table, an inset or image, a fit-result box, a note the
   *  user wrote. Same rules as the legend: no text box meets one, no leader crosses one. */
  obstacles?: readonly Rect[];
  /** Clearance from the curve and from other boxes. */
  pad?: number;
  /** Where the ink of a turned note's glyphs sits against its box's right edge, as a share of the font px (centres the ink on X). */
  inkShift?: number;
  font?: number;
}

export interface Placed {
  box: Rect;
  /** The note's pivot (left-bottom of its unrotated box) relative to the dot, px, y UP; with the note turned 90 degrees. */
  dx: number;
  dy: number;
  rot: 0 | 90;
  leader: Pt[] | null;
}

const GAP = 2;
const STEP_Y = 3;
const INK_PAD = 3;
const DOT_CLEAR = 5; // a dot's radius (3 px) + 2
const MAX_SIDEWAYS = 2.5; // text heights
const END_GAP = 0.8; // em, along the text between boxes whose columns overlap
const LINE_PER_EM = 1.3;

/** The legend and every other obstacle. */
const blocks = (s: Scene): readonly Rect[] => (s.legend ? [s.legend, ...(s.obstacles ?? [])] : (s.obstacles ?? []));

const meets = (a: Rect, b: Rect, p = 0): boolean => a.x0 - p < b.x1 && b.x0 - p < a.x1 && a.y0 - p < b.y1 && b.y0 - p < a.y1;
const inside = (r: Rect, f: Rect): boolean => r.x0 >= f.x0 && r.x1 <= f.x1 && r.y0 >= f.y0 && r.y1 <= f.y1;

const segs = (p: readonly Pt[]): [Pt, Pt][] => p.slice(1).map((q, i) => [p[i]!, q]);

export function segmentHitsRect(a: Pt, b: Pt, r: Rect): boolean {
  let t0 = 0;
  let t1 = 1;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  for (const [p, q] of [[-dx, a.x - r.x0], [dx, r.x1 - a.x], [-dy, a.y - r.y0], [dy, r.y1 - a.y]] as [number, number][]) {
    if (p === 0) { if (q < 0) return false; } else {
      const t = q / p;
      if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t; } else { if (t < t0) return false; if (t < t1) t1 = t; }
    }
  }
  return true;
}

const orient = (a: Pt, b: Pt, c: Pt): number => Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
/** Do segments ab and cd cross or touch? */
export function segmentsCross(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const o1 = orient(a, b, c), o2 = orient(a, b, d), o3 = orient(c, d, a), o4 = orient(c, d, b);
  if (o1 !== o2 && o3 !== o4) return true;
  const on = (p: Pt, q: Pt, r: Pt): boolean => Math.min(p.x, q.x) <= r.x && r.x <= Math.max(p.x, q.x) && Math.min(p.y, q.y) <= r.y && r.y <= Math.max(p.y, q.y);
  return (o1 === 0 && on(a, b, c)) || (o2 === 0 && on(a, b, d)) || (o3 === 0 && on(c, d, a)) || (o4 === 0 && on(c, d, b));
}

/** Whether the leader meets the curve. Ink touching it from the dot onward is the dot's own peak (a dip's walls beside a leader
 *  running down inside it): skipped while it lasts, and for the first 16 px; any ink met after that is another curve being crossed. */
function leaderHitsInk(path: readonly Pt[], ink: InkIndex): boolean {
  let first = true;
  let own = true;
  for (const [a, b] of segs(path)) {
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const n = Math.max(1, Math.ceil(len / 2));
    for (let i = 1; i < n; i++) { // the far end is the text
      const x = a.x + ((b.x - a.x) * i) / n;
      const y = a.y + ((b.y - a.y) * i) / n;
      const hit = ink.hits({ x0: x, x1: x, y0: y, y1: y }, 2.5); // the ink is sampled every 4 px along a line
      if (first && own) {
        if (hit || (len * i) / n < 16) continue;
        own = false;
      }
      if (hit) return true;
    }
    first = false;
  }
  return false;
}

const pathLen = (p: readonly Pt[]): number => p.slice(1).reduce((n, q, j) => n + Math.hypot(q.x - p[j]!.x, q.y - p[j]!.y), 0);

function distToSegment(p: Pt, a: Pt, b: Pt): number {
  const vx = b.x - a.x, vy = b.y - a.y;
  const l2 = vx * vx + vy * vy;
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / l2));
  return Math.hypot(a.x + t * vx - p.x, a.y + t * vy - p.y);
}

/** The dots of every peak but `skip`, placed or not: a leader or a text over one reads as that peak's label. A WEAKER peak whose dot lies
 *  within a dot's clearance of this one's (two dots on top of each other) does not block it: the stronger is placed, and the weaker is
 *  then left out, its dot not drawn, so nothing can be misread. A dot further away still blocks. */
function othersDots(peaks: readonly PeakIn[], skip: number): Pt[] {
  const p = peaks[skip]!;
  return peaks.flatMap((q, j) => {
    if (j === skip) return [];
    const weaker = q.strength < p.strength || (q.strength === p.strength && q.x > p.x); // the order peaks are placed in
    if (weaker && Math.hypot(q.x - p.x, q.y - p.y) <= DOT_CLEAR) return [];
    return [{ x: q.x, y: q.y }];
  });
}

interface Taken { boxes: Rect[]; leaders: Pt[][]; cols: { x: number; c: number }[]; dots: Pt[] }

function leaderBlocked(path: readonly Pt[], own: Rect, t: Taken, s: Scene, dots: readonly Pt[]): boolean {
  for (const [a, b] of segs(path)) {
    if (dots.some((d) => distToSegment(d, a, b) < DOT_CLEAR)) return true;
    for (const r of blocks(s)) if (segmentHitsRect(a, b, r)) return true;
    for (const r of t.boxes) if (r !== own && segmentHitsRect(a, b, r)) return true;
    for (const l of t.leaders) for (const [c, d] of segs(l)) if (segmentsCross(a, b, c, d)) return true;
  }
  return false;
}

/** A box's boxes-and-leaders conflicts with what is already placed: the text, and the leader against other text and leaders. */
function boxClear(box: Rect, s: Scene, t: Taken, dots: readonly Pt[], gap: { x: number; y: number }): boolean {
  const pad = s.pad ?? 1.5;
  // the curve is sampled every 4 px and snapped to a 4 px grid: a box nearer than that to a sample may still touch the line
  return inside(box, s.frame) && !s.ink.hits(box, Math.max(pad, INK_PAD)) && !blocks(s).some((r) => meets(box, r))
    && !t.boxes.some((o) => o.x0 - gap.x < box.x1 && box.x0 - gap.x < o.x1 && o.y0 - gap.y < box.y1 && box.y0 - gap.y < o.y1)
    && !dots.some((d) => d.x > box.x0 - DOT_CLEAR && d.x < box.x1 + DOT_CLEAR && d.y > box.y0 - DOT_CLEAR && d.y < box.y1 + DOT_CLEAR)
    && !t.leaders.some((l) => segs(l).some(([a, b]) => segmentHitsRect(a, b, box)));
}

/** A peak whose dot lies on a placed (stronger) peak's dot is left out: two labels for one spot cannot both be read. */
const underPlaced = (p: PeakIn, t: Taken): boolean => t.dots.some((d) => Math.hypot(d.x - p.x, d.y - p.y) <= DOT_CLEAR);

/** The usual place for upright text: right of the dot (left when the right leaves the frame), its foot just above the dot. */
export function usualBox(p: PeakIn, s: Scene): Rect {
  const left = p.x + 6 + p.w <= s.frame.x1 ? p.x + 6 : p.x - 6 - p.w;
  return { x0: left, x1: left + p.w, y0: p.y - GAP - p.h, y1: p.y - GAP };
}

export interface HorizontalPlan { placed: (Placed | null)[]; leftOut: number }

/** Every label at its usual place: the horizontal set, or as many as are clear (the caller keeps it only when all are). */
export function placeHorizontal(peaks: readonly PeakIn[], s: Scene): HorizontalPlan {
  const t: Taken = { boxes: [], leaders: [], cols: [], dots: [] };
  const placed: (Placed | null)[] = new Array(peaks.length).fill(null);
  order(peaks).forEach((i) => {
    const p = peaks[i]!;
    if (underPlaced(p, t)) return;
    const box = usualBox(p, s);
    const pad = s.pad ?? 1.5;
    if (!boxClear(box, s, t, othersDots(peaks, i), { x: Math.max(pad, END_GAP * (p.em ?? p.h / LINE_PER_EM)), y: pad })) return;
    t.boxes.push(box);
    t.dots.push({ x: p.x, y: p.y });
    placed[i] = { box, dx: box.x0 - p.x, dy: p.y - box.y1, rot: 0, leader: null };
  });
  return { placed, leftOut: placed.filter((v) => v === null).length };
}

const order = (peaks: readonly PeakIn[]): number[] => peaks.map((_, i) => i).sort((a, b) => peaks[b]!.strength - peaks[a]!.strength || peaks[a]!.x - peaks[b]!.x);

/** The box bottoms to try in one column, nearest to the tip's own place first (alternating above and below it). */
function bottoms(p: PeakIn, f: Rect): number[] {
  const home = p.dip ? p.y + GAP + p.w : p.y - GAP;
  const lo = f.y0 + p.w;
  const out: number[] = [];
  for (let d = 0; d <= f.y1 - f.y0; d += STEP_Y) {
    for (const b of d === 0 ? [home] : [home - d, home + d]) if (b >= lo && b <= f.y1) out.push(b);
  }
  return out;
}

/** The vertical set. `placed[i]` null = left out. */
export function placeVertical(peaks: readonly PeakIn[], s: Scene): HorizontalPlan {
  const t: Taken = { boxes: [], leaders: [], cols: [], dots: [] };
  const placed: (Placed | null)[] = new Array(peaks.length).fill(null);
  const inkShift = s.inkShift ?? 0.277; // of the line height: the ink stands this far in from the box's right edge
  for (const i of order(peaks)) {
    const p = peaks[i]!;
    if (underPlaced(p, t)) continue;
    const dots = othersDots(peaks, i);
    const gap = { x: s.pad ?? 1.5, y: Math.max(s.pad ?? 1.5, END_GAP * (p.em ?? p.h / LINE_PER_EM)) };
    const reach = MAX_SIDEWAYS * p.h;
    let best: { cost: number; box: Rect; leader: Pt[] | null } | null = null;
    const tries = bottoms(p, s.frame);
    const step = (p.h + 3) / 6; // columns a sixth of a text height apart: the fine grid packs a crowded plot tighter
    const maxShift = Math.floor(reach / step);
    for (let k = 0; k <= maxShift; k++) {
      if (best && k * step * 1.5 >= best.cost) break; // columns only get farther: nothing later can win
      for (const sign of k === 0 ? [1] : [1, -1]) {
        const shift = sign * k * step;
        const pivotX = p.x + shift + inkShift * p.h;
        for (const bottom of tries) {
          const box: Rect = { x0: pivotX - p.h, x1: pivotX, y0: bottom - p.w, y1: bottom };
          if (!boxClear(box, s, t, dots, gap)) continue;
          const centre = (box.x0 + box.x1) / 2;
          // the labels keep the left-to-right order of their peaks
          if (t.cols.some((o) => (p.x - o.x > 0 && centre < o.c - 0.5) || (p.x - o.x < 0 && centre > o.c + 0.5))) continue;
          const leader = leaderPath({ x: p.x, y: p.y }, box);
          if (leader && leaderBlocked(leader, box, t, s, dots)) continue;
          const crossesInk = !!leader && leaderHitsInk(leader, s.ink);
          const len = leader ? pathLen(leader) : 0;
          // across the curve only as a short straight run in its own column
          if (crossesInk && !(leader!.length === 2 && len <= reach)) continue;
          const cost = len + Math.abs(shift) * 1.5 + (crossesInk ? 50 : 0);
          if (!best || cost < best.cost) best = { cost, box, leader };
          if (!crossesInk) break; // the nearest clear place of this column: farther ones only cost more
        }
      }
    }
    if (!best) continue;
    t.boxes.push(best.box);
    if (best.leader) t.leaders.push(best.leader);
    t.cols.push({ x: p.x, c: (best.box.x0 + best.box.x1) / 2 });
    t.dots.push({ x: p.x, y: p.y });
    placed[i] = { box: best.box, dx: best.box.x1 - p.x, dy: p.y - best.box.y1, rot: 90, leader: best.leader };
  }
  return { placed, leftOut: placed.filter((v) => v === null).length };
}

export interface SetPlan { orientation: "horizontal" | "vertical"; placed: (Placed | null)[]; leftOut: number }

/** Horizontal when every label is clear at its usual place; else vertical (fewer left out wins, vertical on a tie). */
export function placeSet(peaks: readonly PeakIn[], s: Scene): SetPlan {
  const h = placeHorizontal(peaks, s);
  if (h.leftOut === 0) return { orientation: "horizontal", ...h };
  const v = placeVertical(peaks, s);
  return h.leftOut < v.leftOut ? { orientation: "horizontal", ...h } : { orientation: "vertical", ...v };
}
