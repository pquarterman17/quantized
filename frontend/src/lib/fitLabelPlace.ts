// Where a fit-result text goes on its graph by default (pure).
//
// The label is a text box (`corner`) pinned in DATA coordinates to the least
// crowded corner of the fitted data's box, inset a little from the edge. Data
// coordinates are the one frame the screen and the export share: a page
// fraction lands on the y-axis tick labels on screen and above the axes in the
// file, because the two lay their margins out differently. The corner is the
// emptiest of the four (a decay's label goes top right, a rise's top left), so
// the text does not sit on the curve it describes.

import type { TablePoints } from "./tableAutoFit";

export type LabelCorner = true | "tr" | "bl" | "br";

export interface LabelPlace {
  x: number;
  y: number;
  /** The text box's anchor point: `true` = top-left, else that corner of the box. */
  corner: LabelCorner;
}

/** Share of the data box's width and height a label is assumed to cover. */
function boxShare(lines: number, widestLine: number): { w: number; h: number } {
  return {
    w: Math.min(0.62, 0.03 + widestLine * 0.0105),
    h: Math.min(0.5, 0.05 + lines * 0.062),
  };
}

const INSET = 0.03;
// Top corners win a tie (that is where a reader looks first), right before left.
const CORNERS: { corner: LabelCorner; right: boolean; top: boolean }[] = [
  { corner: "tr", right: true, top: true },
  { corner: true, right: false, top: true },
  { corner: "br", right: true, top: false },
  { corner: "bl", right: false, top: false },
];

/** The default spot for `text` over data (`x`, `y`), or null when the data has
 *  no finite box (the caller keeps its page placement). */
export function fitLabelPlace(
  x: readonly number[], y: readonly number[], text: string, avoid: readonly LabelCorner[] = [],
): LabelPlace | null {
  const px: number[] = [];
  const py: number[] = [];
  const n = Math.min(x.length, y.length);
  for (let i = 0; i < n; i++) {
    const xi = x[i]!;
    const yi = y[i]!;
    if (Number.isFinite(xi) && Number.isFinite(yi)) { px.push(xi); py.push(yi); }
  }
  if (px.length === 0) return null;
  const x0 = Math.min(...px), x1 = Math.max(...px), y0 = Math.min(...py), y1 = Math.max(...py);
  const sx = x1 - x0, sy = y1 - y0;
  if (!(sx > 0) || !(sy > 0)) return null;
  const rows = text.split("\n");
  const { w, h } = boxShare(rows.length, Math.max(...rows.map((r) => r.length)));
  let best = CORNERS[0]!;
  let bestCount = Infinity;
  for (const c of CORNERS) {
    if (avoid.includes(c.corner)) continue;
    // The label's box, in unit coordinates of the data box (y up).
    const bx0 = c.right ? 1 - INSET - w : INSET;
    const bx1 = bx0 + w;
    const by1 = c.top ? 1 - INSET : INSET + h;
    const by0 = by1 - h;
    let count = 0;
    for (let i = 0; i < px.length; i++) {
      const u = (px[i]! - x0) / sx, v = (py[i]! - y0) / sy;
      if (u >= bx0 && u <= bx1 && v >= by0 && v <= by1) count++;
    }
    if (count < bestCount) { best = c; bestCount = count; }
  }
  return {
    x: best.right ? x1 - INSET * sx : x0 + INSET * sx,
    y: best.top ? y1 - INSET * sy : y0 + INSET * sy,
    corner: best.corner,
  };
}

/** Clearance (axes fraction) a table keeps from a data point: the symbols, error bars and band edges are wider than the point itself. */
const MARGIN = 0.04;

/** The default `at` ([left, top, width, height], fractions of the AXES box, as
 *  a table layer is placed) of a results table of `size` over the data. A table
 *  must not hide data: the nearest spot to a corner that covers no data point
 *  and none of the fit labels in `avoid` (each taking its own side of the
 *  plot); when the plot has no such spot, the emptiest corner. */
export function fitTableAt(
  x: readonly number[], y: readonly number[], size: readonly [number, number], avoid: readonly LabelCorner[],
  /** The real boxes (shares of the axes) of the fit labels in `avoid`, when known: a narrow label then takes only its own room. */
  boxes?: readonly { x: number; y: number; corner: LabelCorner; w: number; h: number }[],
  /** Boxes (axes fractions left, top, right, bottom) the table must stay off like text: an inset graph or image over the plot. */
  obstacles?: readonly (readonly [number, number, number, number])[],
): [number, number, number, number] | null {
  return fitTableSpot(x, y, size, avoid, boxes, obstacles)?.at ?? null;
}

/** `fitTableAt`, and whether its spot is CLEAR: no data point within `MARGIN` of it and no fit label under it. A plot with no clear spot is
 *  the one whose results table goes beside it (lib/tableBeside; the export's counterpart is calc/figure_table_beside.py). */
export function fitTableSpot(
  x: readonly number[], y: readonly number[], size: readonly [number, number], avoid: readonly LabelCorner[],
  boxes?: readonly { x: number; y: number; corner: LabelCorner; w: number; h: number }[],
  obstacles: readonly (readonly [number, number, number, number])[] = [],
): { at: [number, number, number, number]; clear: boolean } | null {
  const [w, h] = size;
  const text = "x".repeat(Math.round((w - 0.03) / 0.0105)) + "\n".repeat(Math.round((h - 0.05) / 0.062));
  const corner = fitLabelPlace(x, y, text, avoid);
  if (!corner) return null;
  const px: number[] = [];
  const py: number[] = [];
  for (let i = 0; i < Math.min(x.length, y.length); i++) if (Number.isFinite(x[i]) && Number.isFinite(y[i])) { px.push(x[i]!); py.push(y[i]!); }
  const x0 = Math.min(...px), y0 = Math.min(...py);
  const sx = Math.max(...px) - x0, sy = Math.max(...py) - y0;
  // Data in axes fractions (the axes pad the data box a little: 5 % each way), y down.
  const pts = px.map((v, i) => [0.05 + 0.9 * (v - x0) / sx, 0.05 + 0.9 * (1 - (py[i]! - y0) / sy)] as const);
  // A fit label takes about 0.62 of the width and 0.3 of the height at its corner.
  const labelBoxes = boxes && boxes.length > 0
    ? boxes.map(({ x: bx, y: by, corner: c, w: bw, h: bh }) => {
        // The label's box in the data box's unit coordinates (y up), then in axes fractions (y down).
        const u1 = (bx - x0) / sx, v1 = (by - y0) / sy;
        const left = c === "tr" || c === "br" ? u1 - bw : u1;
        const top = c === "br" || c === "bl" ? v1 + bh : v1;
        // +0.05 below: the export sets the note in a larger font than the estimate, and a table on it is moved there.
        return [0.05 + 0.9 * left, 0.05 + 0.9 * (1 - top), 0.05 + 0.9 * (left + bw) + 0.03, 0.05 + 0.9 * (1 - top + bh) + 0.05] as const;
      })
    : avoid.map((c) => {
        const right = c === "tr" || c === "br";
        const top = c === true || c === "tr";
        return [right ? 0.36 : 0.02, top ? 0.02 : 0.68, right ? 0.98 : 0.64, top ? 0.32 : 0.98] as const;
      });
  const taken = [...labelBoxes, ...obstacles];
  const onText = (l: number, t: number): boolean => taken.some(([a, b, c, d]) => l < c && l + w > a && t < d && t + h > b);
  const covered = (l: number, t: number): number =>
    pts.filter(([u, v]) => u >= l - MARGIN && u <= l + w + MARGIN && v >= t - MARGIN && v <= t + h + MARGIN).length;
  const right = corner.corner === "tr" || corner.corner === "br";
  const top = corner.corner === true || corner.corner === "tr";
  const want: [number, number] = [right ? 1 - w - 0.02 : 0.02, top ? 0.02 : 1 - h - 0.02];
  // Text on text is never allowed; among the spots clear of text, the one covering least data, nearest the corner.
  let best: [number, number] | null = null;
  let bestKey: [number, number] = [Infinity, Infinity];
  const n = 24;
  for (let i = 0; i <= n; i++) {
    for (let j = 0; j <= n; j++) {
      const l = 0.02 + (1 - w - 0.04) * i / n;
      const t = 0.02 + (1 - h - 0.04) * j / n;
      if (onText(l, t)) continue;
      const key: [number, number] = [covered(l, t), (l - want[0]) ** 2 + (t - want[1]) ** 2];
      if (key[0] < bestKey[0] || (key[0] === bestKey[0] && key[1] < bestKey[1])) { best = [l, t]; bestKey = key; }
    }
  }
  const at = best ?? want;
  return { at: [at[0], at[1], w, h], clear: best !== null && bestKey[0] === 0 };
}

type Box = readonly [number, number, number, number];
/** Clearance (px) between a table and a drawn curve. */
const CLEAR_PX = 6;

const inkUnder = (p: TablePoints, l: number, t: number, w: number, h: number): number => {
  const mu = CLEAR_PX / p.frame!.w, mv = CLEAR_PX / p.frame!.h;
  let n = 0;
  for (let i = 0; i < p.x.length; i++) if (p.x[i]! > l - mu && p.x[i]! < l + w + mu && p.y[i]! > t - mv && p.y[i]! < t + h + mv) n++;
  return n;
};

/** Whether a drawn curve (`points.frame`) runs under or right beside the box `at` ([left, top, width, height]). */
export const coversInk = (points: TablePoints, at: Box): boolean => inkUnder(points, ...at) > 0;

/** `fitTableSpot` over the curves as they are DRAWN (`points.frame`, lib/plotInk): the clear place nearest a corner (top right first, as
 *  for a label), off `taken` (boxes left, top, right, bottom); with none, the place over least ink. */
export function frameTableSpot(points: TablePoints, size: readonly [number, number], taken: readonly Box[] = []): { at: [number, number, number, number]; clear: boolean } {
  const [w, h] = size;
  const right = 1 - w - 0.02, low = 1 - h - 0.02;
  const corners = [[right, 0.02], [0.02, 0.02], [right, low], [0.02, low]] as const;
  let best: [number, number] = [corners[0][0], corners[0][1]];
  let bestKey = [Infinity, Infinity];
  const n = 32;
  for (let i = 0; i <= n; i++) {
    for (let j = 0; j <= n; j++) {
      const l = 0.02 + ((right - 0.02) * i) / n;
      const t = 0.02 + ((low - 0.02) * j) / n;
      if (taken.some(([a, b, c, d]) => l < c && l + w > a && t < d && t + h > b)) continue;
      const near = Math.min(...corners.map(([a, b], k) => (l - a) ** 2 + (t - b) ** 2 + k * 1e-3));
      const ink = inkUnder(points, l, t, w, h);
      if (ink < bestKey[0]! || (ink === bestKey[0] && near < bestKey[1]!)) { best = [l, t]; bestKey = [ink, near]; }
    }
  }
  return { at: [best[0], best[1], w, h], clear: bestKey[0] === 0 };
}
