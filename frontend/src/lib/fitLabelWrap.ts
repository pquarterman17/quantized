// Where a fit-result label goes when it can be wrapped narrower (pure).
//
// `fitLabelPlace` scores the four corners for ONE text. A label as wide as 60 % of
// the plot lands on a centred peak in every corner, and text over data is a
// readability defect in the figure. Here the label has several wraps (widest
// first, down to one term per line); each is tried in the four corners and then
// anywhere on a grid, and the first wrap with a spot that covers no data and no
// line between points wins. Only when no wrap has a free spot does the least
// covered one win. The spot is pinned in data coordinates like `fitLabelPlace`'s,
// so the screen and the export agree.

import type { LabelCorner, LabelPlace } from "./fitLabelPlace";

/** Occupancy grid over the data's box. */
const G = 48;
const INSET = 0.03;
/** Width share per character and height share per line of a note (measured on the exports). */
const CHAR_W = 0.0088;
const LINE_H = 0.062;

/** The share of the data box a note of `text` covers. */
export function labelShare(text: string): { w: number; h: number } {
  const rows = text.split("\n");
  const widest = Math.max(...rows.map((r) => r.replace(/\\[a-zA-Z]+/g, "x").replace(/[${}^_\\]/g, "").length));
  return { w: Math.min(0.9, 0.03 + widest * CHAR_W), h: Math.min(0.9, 0.05 + rows.length * LINE_H) };
}

/** Weight of the data in each cell of the unit box: points, and the cells the
 *  line between consecutive points crosses (weight 1). */
function occupancy(x: readonly number[], y: readonly number[]): { cells: Float32Array; x0: number; y0: number; sx: number; sy: number } | null {
  const n = Math.min(x.length, y.length);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < n; i++) {
    if (!Number.isFinite(x[i]) || !Number.isFinite(y[i])) continue;
    x0 = Math.min(x0, x[i]!); x1 = Math.max(x1, x[i]!); y0 = Math.min(y0, y[i]!); y1 = Math.max(y1, y[i]!);
  }
  const sx = x1 - x0, sy = y1 - y0;
  if (!(sx > 0) || !(sy > 0)) return null;
  const cells = new Float32Array(G * G); // index: row (v) * G + col (u), v up
  const cell = (u: number, v: number) => Math.min(G - 1, Math.max(0, Math.floor(u * G))) + G * Math.min(G - 1, Math.max(0, Math.floor(v * G)));
  const stride = Math.max(1, Math.ceil(n / 4000));
  let pu = NaN, pv = NaN;
  for (let i = 0; i < n; i += stride) {
    if (!Number.isFinite(x[i]) || !Number.isFinite(y[i])) { pu = NaN; continue; }
    const u = (x[i]! - x0) / sx, v = (y[i]! - y0) / sy;
    if (Number.isFinite(pu)) {
      const steps = Math.ceil(Math.max(Math.abs(u - pu), Math.abs(v - pv)) * G * 2);
      for (let k = 1; k < steps; k++) {
        const c = cell(pu + ((u - pu) * k) / steps, pv + ((v - pv) * k) / steps);
        if (cells[c] === 0) cells[c] = 1;
      }
    }
    cells[cell(u, v)] += stride; // a sampled point stands for `stride` rows
    pu = u; pv = v;
  }
  return { cells, x0, y0, sx, sy };
}

const CORNERS: { corner: LabelCorner; right: boolean; top: boolean }[] = [
  { corner: "tr", right: true, top: true },
  { corner: true, right: false, top: true },
  { corner: "br", right: true, top: false },
  { corner: "bl", right: false, top: false },
];

/** A box [u0,u1] x [v0,v1] of the unit data box, plus the anchor that pins it. */
interface Spot { u0: number; v1: number; corner: LabelCorner; right: boolean; top: boolean }

/** The best wrap and spot for the `texts` (widest first) over data (`x`, `y`): the
 *  index of the text and its place, or null when the data has no finite box.
 *  `avoid` corners (taken by another label) are skipped. */
export function fitLabelPlaceWrapped(
  x: readonly number[], y: readonly number[], texts: readonly string[], avoid: readonly LabelCorner[] = [],
  /** Tables on the graph, as axes fractions [left, top, width, height] (y down): a label never sits on one. */
  tables: readonly (readonly [number, number, number, number])[] = [],
): { index: number; place: LabelPlace } | null {
  const occ = occupancy(x, y);
  if (!occ || texts.length === 0) return null;
  const { cells, x0, y0, sx, sy } = occ;
  // The axes pad the data box by 5 % each way: a table's rect in the data box's unit coordinates (y up).
  for (const [l, t, w, h] of tables) {
    const u0 = (l - 0.05) / 0.9, u1 = (l + w - 0.05) / 0.9, v1 = 1 - (t - 0.05) / 0.9, v0 = 1 - (t + h - 0.05) / 0.9;
    for (let r = Math.max(0, Math.floor(v0 * G)); r <= Math.min(G - 1, Math.floor(v1 * G)); r++) {
      for (let c = Math.max(0, Math.floor(u0 * G)); c <= Math.min(G - 1, Math.floor(u1 * G)); c++) cells[r * G + c]! += 1e6;
    }
  }
  const covered = (u0: number, v0: number, w: number, h: number): number => {
    let sum = 0;
    for (let r = Math.max(0, Math.floor(v0 * G)); r <= Math.min(G - 1, Math.floor((v0 + h) * G)); r++) {
      for (let c = Math.max(0, Math.floor(u0 * G)); c <= Math.min(G - 1, Math.floor((u0 + w) * G)); c++) sum += cells[r * G + c]!;
    }
    return sum;
  };
  const topTaken = avoid.includes(true) || avoid.includes("tr");
  const bottomTaken = avoid.includes("bl") || avoid.includes("br");
  let best: { index: number; spot: Spot; cost: number; rank: number } | null = null;
  for (let index = 0; index < texts.length; index++) {
    const { w, h } = labelShare(texts[index]!);
    if (w > 1 - 2 * INSET || h > 1 - 2 * INSET) continue;
    const spots: Spot[] = [];
    for (const c of CORNERS) {
      if (avoid.includes(c.corner)) continue;
      spots.push({ u0: c.right ? 1 - INSET - w : INSET, v1: c.top ? 1 - INSET : INSET + h, corner: c.corner, right: c.right, top: c.top });
    }
    // Anywhere else: top-left anchored on a grid, top rows and the right side first.
    const n = 16;
    for (let j = 0; j <= n; j++) {
      for (let i = n; i >= 0; i--) {
        const u0 = INSET + (1 - 2 * INSET - w) * (i / n), v1 = 1 - INSET - (1 - 2 * INSET - h) * (j / n);
        // Another label holds a whole top or bottom band (as `fitLabelCorners` reports it): a grid spot keeps out of it.
        if (topTaken && v1 > 0.68) continue;
        if (bottomTaken && v1 - h < 0.32) continue;
        spots.push({ u0, v1, corner: true, right: false, top: true });
      }
    }
    let rank = 0;
    for (const s of spots) {
      const cost = covered(s.u0, s.v1 - h, w, h);
      if (!best || cost < best.cost) best = { index, spot: s, cost, rank };
      rank++;
    }
    // This wrap has a free spot: a wider wrap that had one was returned already.
    if (best && best.cost === 0 && best.index === index) break;
  }
  if (!best) return null;
  const { spot, index } = best;
  const { w } = labelShare(texts[index]!);
  const u = spot.corner === true ? spot.u0 : spot.right ? spot.u0 + w : spot.u0;
  const v = spot.v1;
  const corner = spot.corner;
  // Corner anchors sit at the box's own corner; a grid anchor is top-left.
  const bottom = corner === "br" || corner === "bl";
  const hh = labelShare(texts[index]!).h;
  return { index, place: { x: x0 + u * sx, y: y0 + (bottom ? v - hh : v) * sy, corner } };
}
