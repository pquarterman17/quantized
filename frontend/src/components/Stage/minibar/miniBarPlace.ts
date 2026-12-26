// Where a mini-bar goes (GUI redesign 5.3): the free spot nearest the object
// it edits, never on it. Pure over rectangles in stage CSS pixels, so the
// rules are unit-tested without a canvas.
//
// The curve is rasterised onto a coarse grid once per placement; every
// candidate then costs one summed-area lookup, so a long curve stays cheap.

export type Pt = readonly [number, number];
export interface Box { x: number; y: number; w: number; h: number }
export type Side = "bottom" | "left" | "right";

/** Clear space kept between the bar and what it must not cover. */
export const GAP = 8;
const CELL = 6;
const MARGIN = 6;

export interface PlaceInput {
  stage: { w: number; h: number };
  /** The plot area. */
  frame: Box;
  bar: { w: number; h: number };
  /** The curve being edited (runs of points), or none for an axis. */
  runs: readonly (readonly Pt[])[];
  /** More of the object's ink: its bars. */
  ink?: readonly Box[];
  /** Controls and texts over the plot (the legend, a toolbar): covered only when nowhere else is free. */
  avoid: readonly Box[];
  /** The point the bar should sit by. */
  anchor: Pt;
  /** An axis bar runs along the inside of its axis. */
  side?: Side;
  /** Where the bar is now: kept while it is still clear and near, so it does not jump about under the pointer. */
  prev?: Pt | null;
  /** Refuse a spot outside the plot area: a narrower bar may still fit inside it. */
  insideOnly?: boolean;
}

const hit = (a: Box, b: Box, pad = 0) => a.x < b.x + b.w + pad && a.x + a.w > b.x - pad && a.y < b.y + b.h + pad && a.y + a.h > b.y - pad;

/** Counts of curve cells, as a summed-area table over the frame. */
function inkTable(frame: Box, runs: PlaceInput["runs"], ink: readonly Box[]): (b: Box) => number {
  const cols = Math.max(1, Math.ceil(frame.w / CELL));
  const rows = Math.max(1, Math.ceil(frame.h / CELL));
  const cells = new Uint8Array(cols * rows);
  const mark = (px: number, py: number) => {
    const c = Math.floor((px - frame.x) / CELL);
    const r = Math.floor((py - frame.y) / CELL);
    if (c >= 0 && c < cols && r >= 0 && r < rows) cells[r * cols + c] = 1;
  };
  // The curve is clipped to the plot area, so a segment is followed only across it (it may leave far outside).
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  for (const run of runs) {
    run.forEach(([bx, by], i) => {
      if (!Number.isFinite(bx) || !Number.isFinite(by)) return;
      const [ax, ay] = i > 0 && Number.isFinite(run[i - 1]![0]) && Number.isFinite(run[i - 1]![1]) ? run[i - 1]! : [bx, by];
      let [t0, t1] = [0, 1];
      for (const [p, d, lo, hi] of [[ax, bx - ax, frame.x, frame.x + frame.w], [ay, by - ay, frame.y, frame.y + frame.h]] as const) {
        if (d === 0) {
          if (p < lo || p > hi) return;
          continue;
        }
        const [u, v] = [(lo - p) / d, (hi - p) / d];
        t0 = Math.max(t0, Math.min(u, v));
        t1 = Math.min(t1, Math.max(u, v));
      }
      if (t0 > t1) return;
      const len = Math.hypot(bx - ax, by - ay) * (t1 - t0);
      const n = Math.max(1, Math.ceil(len / (CELL / 2)));
      for (let k = 0; k <= n; k++) {
        const t = t0 + ((t1 - t0) * k) / n;
        mark(ax + (bx - ax) * t, ay + (by - ay) * t);
      }
    });
  }
  for (const b of ink) {
    const x1 = clamp(b.x + b.w, frame.x, frame.x + frame.w);
    const y1 = clamp(b.y + b.h, frame.y, frame.y + frame.h);
    for (let y = clamp(b.y, frame.y, y1); y <= y1; y += CELL) for (let x = clamp(b.x, frame.x, x1); x <= x1; x += CELL) mark(x, y);
  }
  const sum = new Uint32Array((cols + 1) * (rows + 1));
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      sum[(r + 1) * (cols + 1) + c + 1] = cells[r * cols + c]! + sum[r * (cols + 1) + c + 1]! + sum[(r + 1) * (cols + 1) + c]! - sum[r * (cols + 1) + c]!;
    }
  }
  return (b) => {
    const c0 = clamp(Math.floor((b.x - GAP - frame.x) / CELL), 0, cols);
    const c1 = clamp(Math.ceil((b.x + b.w + GAP - frame.x) / CELL), 0, cols);
    const r0 = clamp(Math.floor((b.y - GAP - frame.y) / CELL), 0, rows);
    const r1 = clamp(Math.ceil((b.y + b.h + GAP - frame.y) / CELL), 0, rows);
    const at = (r: number, c: number) => sum[r * (cols + 1) + c]!;
    return at(r1, c1) - at(r0, c1) - at(r1, c0) + at(r0, c0);
  };
}

function steps(lo: number, hi: number, by: number): number[] {
  if (hi < lo) return [];
  const out: number[] = [];
  for (let v = lo; v < hi; v += by) out.push(v);
  out.push(hi);
  return out;
}

const distance = (b: Box, [px, py]: Pt) => Math.hypot(Math.max(b.x - px, 0, px - b.x - b.w), Math.max(b.y - py, 0, py - b.y - b.h));

/** The bar's top-left corner, or null when the plot is too small to hold it off the object (the bar is then not shown:
 *  the right-click menu and the Format panel have the same settings). */
export function placeMiniBar(p: PlaceInput): Pt | null {
  const { stage, frame, bar } = p;
  if (bar.w + 2 * MARGIN > stage.w || frame.w <= 0 || frame.h <= 0) return null;
  const inkIn = inkTable(frame, p.runs, p.ink ?? []);
  const box = ([x, y]: Pt): Box => ({ x, y, w: bar.w, h: bar.h });
  const covers = (b: Box) => inkIn(b);
  const blocked = (b: Box) => p.avoid.some((a) => hit(b, a, 2));

  if (p.side) {
    // Inside the plot, along the axis: never over the axis' own numbers and title.
    if (bar.h + 2 * GAP > frame.h || bar.w + 2 * GAP > frame.w) return null;
    const xs = steps(frame.x + GAP, frame.x + frame.w - GAP - bar.w, 24);
    const ys = steps(frame.y + GAP, frame.y + frame.h - GAP - bar.h, 12);
    const spots: Pt[] =
      p.side === "bottom" ? xs.map((x) => [x, frame.y + frame.h - GAP - bar.h]) : ys.map((y) => [p.side === "left" ? frame.x + GAP : frame.x + frame.w - GAP - bar.w, y]);
    const [px, py] = p.prev ?? [NaN, NaN];
    const line = spots[0]!;
    const same = p.side === "bottom" ? Math.abs(py - line[1]) < 1 && px >= xs[0]! && px <= xs[xs.length - 1]! : Math.abs(px - line[0]) < 1 && py >= ys[0]! && py <= ys[ys.length - 1]!;
    // The curves are not what is being edited: kept clear when there is room, else as little covered as may be.
    const free = spots.filter((at) => !blocked(box(at)) && covers(box(at)) === 0);
    // A spot remembered from before the curve was drawn there is left only for a free one.
    if (p.prev && same && !blocked(box(p.prev)) && (free.length === 0 || covers(box(p.prev)) === 0)) return p.prev;
    return best(free.length ? free : spots, (at) => (blocked(box(at)) ? 1e6 : 0) + covers(box(at)) * 40 + distance(box(at), p.anchor));
  }

  if (p.prev && covers(box(p.prev)) === 0 && !blocked(box(p.prev)) && inStage(box(p.prev), stage) && distance(box(p.prev), p.anchor) < 90) return p.prev;
  const xs = steps(Math.max(MARGIN, frame.x + GAP), Math.min(stage.w - MARGIN, frame.x + frame.w - GAP) - bar.w, 12);
  const inside: Pt[] = steps(frame.y + GAP, frame.y + frame.h - GAP - bar.h, 6).flatMap((y) => xs.map((x): Pt => [x, y]));
  const wide = xs.length ? xs : [Math.min(Math.max(MARGIN, frame.x), stage.w - MARGIN - bar.w)];
  // Outside the plot area nothing of the curve is drawn: over the title, or over the X axis' numbers, when the plot is full.
  const outside: Pt[] = [frame.y - GAP - bar.h, frame.y + frame.h + GAP].filter((y) => y >= MARGIN && y + bar.h <= stage.h - MARGIN).flatMap((y) => wide.map((x): Pt => [x, y]));
  const cost = (at: Pt) => {
    const b = box(at);
    return (blocked(b) ? 5000 : 0) + distance(b, p.anchor) + 0.05 * Math.abs(b.x + b.w / 2 - p.anchor[0]);
  };
  return best(inside.filter((at) => covers(box(at)) === 0), cost) ?? (p.insideOnly ? null : best(outside, cost));
}

function inStage(b: Box, stage: { w: number; h: number }): boolean {
  return b.x >= MARGIN - 1 && b.y >= MARGIN - 1 && b.x + b.w <= stage.w - MARGIN + 1 && b.y + b.h <= stage.h - MARGIN + 1;
}

function best(spots: readonly Pt[], cost: (at: Pt) => number): Pt | null {
  let found: Pt | null = null;
  let low = Infinity;
  for (const at of spots) {
    const c = cost(at);
    if (c < low) [found, low] = [at, c];
  }
  return found;
}
