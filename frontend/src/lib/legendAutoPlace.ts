// The "auto" legend position (plot audit round 2) — loaded on demand by
// `uplotFrameVars` after each draw of the main plot.
//
// A fixed corner legend covered data: ten SIMS profiles start in the top
// right, and a 32-series spectrum fills most of it. `auto` instead:
//
//   - up to eight shown series: the box sits inside the plot frame, in the
//     corner whose box-sized patch covers the fewest drawn points (the
//     matplotlib "best" idea; the export uses "best" itself);
//   - more than eight: a column OUTSIDE the frame's right edge, with the plot
//     narrowed to make room (the export uses "outside right").
//
// The corner is written to the stage as `data-lc` and the column's measured
// width as `--qz-out-w`; shell.css does the placing, so React never
// re-renders for either. The tool readout's frame corner rides along as
// `data-rc` (`pickReadoutCorner`), and the row-window chip's as `data-wc`.

import type uPlot from "uplot";

import { centerCounts, pickCenter } from "./legendCenterPlace";
import { frameObstacles, withObstacles, type Box } from "./legendObstacles";
import { refLabelBoxes } from "./refLabelRows";
import { noteBoxes } from "./uplotAnnotations";
import { barBoxes } from "./uplotBars";

export type Corner = "ne" | "nw" | "se" | "sw";

/** Preference order on a tie: top right first, as the old fixed default. */
const CORNERS: readonly Corner[] = ["ne", "nw", "se", "sw"];
/** The gap (px) shell.css leaves between an auto legend and the frame. */
const INSET = 8;
/** Drawn points examined per plot at most (spread across its series). */
const BUDGET = 6000;
/** A frame narrower than this (CSS px) gets `data-narrow-frame` on the stage,
 *  and shell.css drops the legend's ▲▼ buttons (its row menu keeps them). */
export const NARROW_FRAME = 320;
/** Under this frame width the stage also gets `data-tiny-frame`: shell.css then draws a compact legend (small swatch, text floor) so labels never clip to nothing. */
export const TINY_FRAME = 160;

/** Drawn points (CSS px inside the frame) of every shown series, sampled to
 *  `BUDGET`, with long segments filled in so a sparse line crossing a corner
 *  still counts there. */
export function drawnPoints(u: uPlot): [number, number][] {
  const shown = u.series.slice(1).filter((s) => s.show !== false).length || 1;
  const xs = u.data[0] as ArrayLike<number | null>;
  const stride = Math.max(1, Math.ceil((xs.length * shown) / BUDGET));
  const pts: [number, number][] = [];
  u.series.forEach((s, k) => {
    if (k === 0 || s.show === false) return;
    const ys = u.data[k] as ArrayLike<number | null>;
    let prev: [number, number] | null = null;
    for (let i = 0; i < xs.length; i += stride) {
      const x = xs[i];
      const y = ys[i];
      if (y === undefined) continue; // filler (lib/measuredRows): the line is drawn across it, so it neither counts nor breaks the curve
      if (x == null || y == null || !Number.isFinite(x) || !Number.isFinite(y)) {
        prev = null;
        continue;
      }
      const p: [number, number] = [u.valToPos(x, "x"), u.valToPos(y, s.scale ?? "y")];
      if (prev) {
        const steps = Math.min(8, Math.floor(Math.hypot(p[0] - prev[0], p[1] - prev[1]) / 12));
        for (let j = 1; j <= steps; j++) {
          const t = j / (steps + 1);
          pts.push([prev[0] + (p[0] - prev[0]) * t, prev[1] + (p[1] - prev[1]) * t]);
        }
      }
      pts.push(p);
      prev = p;
    }
  });
  return pts;
}

/** A grid of points over every note the plot draws (CSS px inside the frame): a corner holding a note counts as
 *  occupied, so the auto legend does not land on the note's text. */
export function notePoints(u: uPlot): [number, number][] {
  const boxes = noteBoxes.get(u);
  if (!boxes?.length) return [];
  const k = u.bbox.width / (u.over.getBoundingClientRect().width || 1);
  const out: [number, number][] = [];
  for (const b of boxes) {
    const x0 = (b.left - u.bbox.left) / k, y0 = (b.top - u.bbox.top) / k, w = b.width / k, h = b.height / k;
    for (let x = 0; x <= w; x += 4) for (let y = 0; y <= h; y += 4) out.push([x0 + x, y0 + y]);
  }
  return out;
}

/** The boxes of the notes and of the reference lines' labels in frame px (the same conversion as `notePoints`), for `lib/legendObstacles`. */
export function noteFrameBoxes(u: uPlot): Box[] {
  const boxes = [...(noteBoxes.get(u) ?? []), ...(refLabelBoxes.get(u) ?? [])];
  if (!boxes.length) return [];
  const k = u.bbox.width / (u.over.getBoundingClientRect().width || 1);
  return boxes.map((b) => ({ x0: (b.left - u.bbox.left) / k, y0: (b.top - u.bbox.top) / k, x1: (b.left - u.bbox.left + b.width) / k, y1: (b.top - u.bbox.top + b.height) / k }));
}

/** A grid of points over every bar the shown bar series drew (CSS px inside the frame): a bar covers its whole column,
 *  so a legend on it hides data the top-of-bar point alone does not show. */
export function barPoints(u: uPlot): [number, number][] {
  const mine = barBoxes.get(u);
  if (!mine?.size) return [];
  const k = u.bbox.width / (u.over.getBoundingClientRect().width || 1);
  const out: [number, number][] = [];
  mine.forEach((boxes, idx) => {
    if (u.series[idx]?.show === false) return;
    for (const [l, t, bw, bh] of boxes) {
      const x0 = (l - u.bbox.left) / k, y0 = (t - u.bbox.top) / k, w = bw / k, h = bh / k;
      const sx = Math.max(6, w / 12), sy = Math.max(6, h / 12);
      for (let x = 0; x <= w; x += sx) for (let y = 0; y <= h; y += sy) out.push([x0 + x, y0 + y]);
    }
  });
  return out;
}

/** Points under a `w`×`h` box in each corner of a `W`×`H` frame. */
export function cornerCounts(
  pts: readonly [number, number][],
  W: number,
  H: number,
  w: number,
  h: number,
): Record<Corner, number> {
  const c: Record<Corner, number> = { ne: 0, nw: 0, se: 0, sw: 0 };
  for (const [x, y] of pts) {
    if (x < 0 || x > W || y < 0 || y > H) continue;
    const east = x >= W - w;
    const west = x <= w;
    const north = y <= h;
    const south = y >= H - h;
    if (north && east) c.ne++;
    if (north && west) c.nw++;
    if (south && east) c.se++;
    if (south && west) c.sw++;
  }
  return c;
}

/** The least-covered corner; ties go by `CORNERS` order. The `current`
 *  corner is kept unless another is clearly emptier, so a legend does not hop
 *  between corners on every pan. */
export function pickCorner(counts: Record<Corner, number>, current?: string): Corner {
  let best: Corner = "ne";
  for (const k of CORNERS) if (counts[k] < counts[best]) best = k;
  const cur = CORNERS.find((k) => k === current);
  return cur && counts[cur] <= counts[best] * 1.25 + 2 ? cur : best;
}

/** The tool readout's corner (chrome audit round 4): the least-covered frame
 *  corner other than the legend's, bottom right first on a tie, and sticky
 *  like the legend's. It used to sit at the STAGE's bottom right, which is
 *  the x-axis title once the window is narrow. */
export function pickReadoutCorner(counts: Record<Corner, number>, blocked: readonly string[] = [], current?: string): Corner {
  const all = ["se", "sw", "ne", "nw"] as const;
  const open = all.filter((k) => !blocked.includes(k));
  // Nowhere clear of the legend (a tiny frame): at least not its own corner.
  const free = open.length ? open : all.filter((k) => k !== blocked[0]);
  let best: Corner = free[0];
  for (const k of free) if (counts[k] < counts[best]) best = k;
  const cur = free.find((k) => k === current);
  return cur && counts[cur] <= counts[best] * 1.25 + 2 ? cur : best;
}

/** The row-window chip's corner (`data-wc`): the least-covered frame corner that is not the
 *  legend's, top first (the bottom edge carries the result chips), and sticky. */
export function pickChipCorner(counts: Record<Corner, number>, blocked: readonly string[], current?: string): Corner {
  const open = (["nw", "ne", "sw", "se"] as const).filter((k) => !blocked.includes(k));
  const free = open.length ? open : (["nw", "ne", "sw", "se"] as const);
  let best: Corner = free[0];
  for (const k of free) if (counts[k] < counts[best]) best = k;
  const cur = free.find((k) => k === current);
  return cur && counts[cur] <= counts[best] * 1.25 + 2 ? cur : best;
}

/** Where the bottom result chip (gadget readout, ∫, FWHM) goes so it never sits on the legend:
 *  the legend's own corner when it is a bottom one, else null (the chip keeps the bottom centre).
 *  The chip then anchors to the OPPOSITE bottom corner and is capped to the frame width the
 *  legend leaves free, so its content wraps instead of running under the legend. */
export function chipDodge(held: string | undefined, legendW: number, frameW: number): { side: "e" | "w"; room: number } | null {
  if (!held || held[0] !== "s") return null;
  return { side: held[1] === "e" ? "w" : "e", room: Math.max(160, frameW - legendW - 2 * INSET) };
}

/** What each stage's corner was last chosen FOR: the plotted data and the
 *  frame size. The pick is sticky (`pickCorner`'s `current`) only while both
 *  hold, so a pan never makes the legend hop, but new data, a y2 assignment
 *  or a resized window re-resolves it from scratch (figures audit #12: the
 *  corner chosen for the first draw stayed put over data drawn later). */
const pickedFor = new WeakMap<HTMLElement, { data: unknown; w: number; h: number }>();

/** The sticky corner to keep, or undefined when the data or the frame size
 *  changed since it was picked. Records the current basis. */
function stickyCorner(u: uPlot, stage: HTMLElement, w: number, h: number): string | undefined {
  const prev = pickedFor.get(stage);
  const same = prev !== undefined && prev.data === u.data && Math.abs(prev.w - w) < 1 && Math.abs(prev.h - h) < 1;
  pickedFor.set(stage, { data: u.data, w, h });
  return same ? stage.dataset.lc : undefined;
}

/** Where the auto legend last moved aside FOR: the plotted data and the stage width. */
const asideFor = new WeakMap<HTMLElement, { data: unknown; stageW: number }>();
/** Under this many drawn points under the best spot, the legend stays in the frame (a corner a curve only grazes). */
const CROWDED = 3;

/** A legend that every corner and edge spot would put on a curve goes in a column beside the frame instead (`data-lg-out`,
 *  shell.css), the way an auto legend of more than eight series does. Re-decided only when the data or the stage width changes:
 *  the narrower frame it leaves cannot judge what the whole one would have held. */
export function moveAside(u: uPlot, stage: HTMLElement, box: HTMLElement, whole: number, stageW: number, best: number): void {
  const on = stage.hasAttribute("data-lg-out");
  const prev = asideFor.get(stage);
  if (on) {
    if (prev && prev.data === u.data && Math.abs(prev.stageW - stageW) < 1) return; // the stage's own width: the frame's changes with the column
    stage.removeAttribute("data-lg-out"); // the whole frame is measured again on the next draw
    return;
  }
  const shown = u.series.filter((s, k) => k > 0 && s.show !== false).length;
  if (best < CROWDED || shown < 2 || whole < 520 || box.offsetWidth > 0.4 * whole) return;
  asideFor.set(stage, { data: u.data, stageW });
  stage.setAttribute("data-lg-out", "");
}

/** Place the stage's auto legend (corner), size its outside column, and pick
 *  the tool readout's corner (`data-rc`; shell.css does the placing). Also
 *  records `data-lc-fresh`, the least-covered corner with no stickiness at
 *  all: what an export resolves "auto" to (`lib/liveLegendCorner`). */
export function placeLegend(u: uPlot, stage: HTMLElement): void {
  const r = u.over.getBoundingClientRect();
  const out = stage.querySelector<HTMLElement>(":scope > .qzk-legend.out");
  // The compact legend is chosen from the frame the plot has with NO column taken from it: the frame measured now plus what the outside
  // legend (shell.css `--qz-plot-right`) and a results table beside the plot (`--qz-table-room`) took, as they stood when it was measured.
  // That is the stage's own size, so it does not move with this decision. Read from the frame itself, a compact (narrower) outside
  // legend widened the frame past the threshold, the full legend narrowed it again, and the plot was rebuilt for ever.
  const aside = out ?? (stage.hasAttribute("data-lg-out") ? stage.querySelector<HTMLElement>(":scope > .qzk-legend.auto") : null); // an auto legend that moved aside (below) takes the column the same way
  const taken = (aside ? (parseFloat(stage.style.getPropertyValue("--qz-out-w")) || 200) + 16 : 0) + (parseFloat(stage.style.getPropertyValue("--qz-table-room")) || 0);
  const whole = r.width + taken;
  // A plot just rebuilt has no frame yet (width 0): that says nothing about the stage, and acting on it set "tiny", which resized the
  // legend column, which rebuilt the plot, which measured 0 again.
  if (r.width > 0) {
    stage.toggleAttribute("data-narrow-frame", whole < NARROW_FRAME);
    stage.toggleAttribute("data-tiny-frame", whole < TINY_FRAME);
  }
  const pts = drawnPoints(u);
  pts.push(...notePoints(u), ...barPoints(u));
  if (aside) stage.style.setProperty("--qz-out-w", `${aside.offsetWidth}px`);
  // A legend above the frame (`legend_above`): the plot gives up its height at the top (shell.css `--qz-plot-top`).
  const over = stage.querySelector<HTMLElement>(':scope > .qzk-legend[style*="--lg-a"]');
  if (over) {
    stage.style.setProperty("--qz-out-h", `${over.offsetHeight}px`);
    over.style.marginTop = `-${u.over.offsetTop}px`; // over what stands above the frame: an axis factor, a turned layer's top axis
  }
  // Any in-frame legend: a fixed corner keeps `data-lc` current for a later switch to auto.
  const box = stage.querySelector<HTMLElement>(":scope > .qzk-legend:not(.out)");
  // The readout may not be showing yet (it appears on hover): size it from its rows.
  const ro = stage.querySelector<HTMLElement>(":scope > .qzk-readout");
  const rows = u.series.filter((s, k) => k > 0 && s.show !== false).length + 1;
  const w = (ro?.offsetWidth || 190) + INSET;
  const h = (ro?.offsetHeight || 8 + 16 * rows) + INSET;
  // The legend's corner, then each neighbour the two boxes cannot share.
  const blocked: string[] = [];
  if (box) {
    const lw = box.offsetWidth + INSET;
    const lh = box.offsetHeight + INSET;
    // A note, a fit label or a graph layer (the results table) is text the legend never sits on (lib/legendObstacles).
    const obstacles = frameObstacles(stage, u.over, noteFrameBoxes(u));
    const counts = withObstacles(cornerCounts(pts, r.width, r.height, lw, lh), obstacles, r.width, r.height, lw, lh);
    const corner = pickCorner(counts, stickyCorner(u, stage, r.width, r.height));
    const cfresh = pickCorner(counts);
    // Every corner crossed by a curve or covered by the table: the middle of an edge, when it is clear (lib/legendCenterPlace).
    const mid = withObstacles(centerCounts(pts, r.width, r.height, lw, lh), obstacles, r.width, r.height, lw, lh);
    const lc: string = stage.dataset.lgPin ?? pickCenter(mid, counts[corner]) ?? corner; // a pin: where a results table's fit put it (Stage/tableLegendLive)
    if (box.classList.contains("auto") && !stage.dataset.lgPin) moveAside(u, stage, box, whole, stage.clientWidth, Math.min(counts[corner], ...Object.values(mid)));
    if (stage.dataset.lc !== lc) stage.dataset.lc = lc;
    const fresh: string = pickCenter(mid, counts[cfresh]) ?? cfresh;
    if (stage.dataset.lcFresh !== fresh) stage.dataset.lcFresh = fresh;
    const held = box.classList.contains("auto") ? lc : CORNERS.find((k) => box.classList.contains(k));
    if (held === "er" || held === "el") {
      // a mid-edge legend leaves the corners to the readout and chips
    } else if (held?.[1] === "c") blocked.push(held[0] + "e", held[0] + "w"); // an edge-centre legend takes both corners of its edge
    else if (held) {
      const wide = lw + w + INSET > r.width;
      const tall = lh + h + INSET > r.height;
      const v = held[0] === "n" ? "s" : "n";
      const hz = held[1] === "e" ? "w" : "e";
      blocked.push(held);
      if (wide) blocked.push(held[0] + hz);
      if (tall) blocked.push(v + held[1]);
      if (wide && tall) blocked.push(v + hz);
    }
  }
  const dodge = box ? chipDodge(blocked[0], box.offsetWidth + INSET, r.width) : null;
  if (dodge) {
    stage.dataset.chip = dodge.side;
    stage.style.setProperty("--qz-chip-room", `${dodge.room}px`);
  } else {
    delete stage.dataset.chip;
    stage.style.removeProperty("--qz-chip-room");
  }
  // The standing row-window chip picks before the hover-only readout does.
  const wc = pickChipCorner(cornerCounts(pts, r.width, r.height, 170, 36), blocked, stage.dataset.wc);
  if (stage.dataset.wc !== wc) stage.dataset.wc = wc;
  const rc = pickReadoutCorner(cornerCounts(pts, r.width, r.height, w, h), [...blocked, wc], stage.dataset.rc);
  if (stage.dataset.rc !== rc) stage.dataset.rc = rc;
}
