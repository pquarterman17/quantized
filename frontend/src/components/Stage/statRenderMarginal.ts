// The Stat Stage's marginal plot canvas (plan item 20): a scatter with the
// distribution of each axis along its top and right. Every vertex comes from
// `lib/statMarginal.marginalGeometry`, which `calc/statplots_marginal.py`
// mirrors for the matplotlib export (`calc/figure_dist2.py`) and the wire
// fixture `tests/fixtures/wire/stat_marginal.json` pins; this file only maps
// data coordinates to pixels. The strips take the same fractions of the plot
// area as the export's grid (`MARGINAL_RATIO`, `MARGINAL_GAP`).

import {
  MARGINAL_BOX_BAND,
  MARGINAL_GAP,
  MARGINAL_RATIO,
  marginalGeometry,
  type MarginalEncodings,
  type MarginalStrip,
  type MarginalWire,
} from "../../lib/statMarginal";
import { DEFAULT_MARKER_PX } from "../../lib/markers";
import { seriesColor } from "../../lib/uplotOpts";
import { drawNumericXAxis, drawValueAxis, type Rect } from "./statRender";
import { axisDomain } from "./statAxisPaint";
import { drawMarginalKey } from "./statRenderMarginalKey";

export interface MarginalDraw {
  mode: "marginal";
  wire: MarginalWire;
  xLabel: string;
  yLabel: string;
  /** The opt-in encodings the wire was asked for (what the export re-sends); empty: none. */
  enc: MarginalEncodings;
}

/** Marker radius (px: the shared default marker size, `markers.DEFAULT_MARKER_PX`, as every
 *  other scatter on the canvas), the points' alpha and the strips' alpha (the export's
 *  `POINT_ALPHA` / `STRIP_ALPHA`; the points' is pinned by `wire/stat_marginal.json`). */
export const POINT_RADIUS = DEFAULT_MARKER_PX / 2;
export const POINT_ALPHA = 0.85;
export const STRIP_ALPHA = 0.55;

/** The scatter and the two strips inside the plot area `rect`. */
export function marginalRects(rect: Rect): { main: Rect; top: Rect; right: Rect; corner: Rect } {
  const r = MARGINAL_RATIO;
  const g = MARGINAL_GAP;
  const mw = rect.w * (1 - r - g);
  const mh = rect.h * (1 - r - g);
  const main = { x: rect.x, y: rect.y + rect.h * (r + g), w: mw, h: mh, t: rect.t };
  return {
    main,
    top: { x: rect.x, y: rect.y, w: mw, h: rect.h * r },
    right: { x: rect.x + rect.w * (1 - r), y: main.y, w: rect.w * r, h: mh },
    corner: { x: rect.x + rect.w * (1 - r), y: rect.y, w: rect.w * r, h: rect.h * r }, // the key's cell
  };
}

function drawStrip(
  ctx: CanvasRenderingContext2D,
  r: Rect,
  axis: "x" | "y",
  strip: MarginalStrip,
  domain: [number, number],
  color: string,
  muted: string,
  frame = true,
) {
  const span = domain[1] - domain[0];
  // `a` along the strip in data units, `c` across it from the scatter's edge.
  const at = (a: number, c: number): [number, number] =>
    axis === "x"
      ? [r.x + ((a - domain[0]) / span) * r.w, r.y + r.h - c * r.h]
      : [r.x + c * r.w, r.y + r.h - ((a - domain[0]) / span) * r.h];
  const poly = (a0: number, a1: number, c0: number, c1: number) => {
    ctx.beginPath();
    [at(a0, c0), at(a1, c0), at(a1, c1), at(a0, c1)].forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
  };
  const seg = (a0: number, c0: number, a1: number, c1: number) => {
    ctx.moveTo(...at(a0, c0));
    ctx.lineTo(...at(a1, c1));
  };
  if (frame) {
    ctx.strokeStyle = muted;
    ctx.strokeRect(r.x + 0.5, r.y + 0.5, r.w, r.h);
  }
  ctx.save();
  ctx.beginPath();
  ctx.rect(r.x, r.y, r.w, r.h);
  ctx.clip();
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  if (strip.kind === "histogram") {
    ctx.globalAlpha = STRIP_ALPHA;
    for (const [a0, a1, h] of strip.bars) {
      poly(a0, a1, 0, h);
      ctx.fill();
    }
  } else if (strip.kind === "density" || strip.kind === "violin") {
    ctx.globalAlpha = STRIP_ALPHA;
    if (strip.polygon.length) {
      ctx.beginPath();
      strip.polygon.forEach(([a, c], i) => {
        const [px, py] = at(a, c);
        if (i) ctx.lineTo(px, py);
        else ctx.moveTo(px, py);
      });
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.stroke();
    }
  } else if (strip.kind === "box") {
    const [lo, hi] = strip.band ?? MARGINAL_BOX_BAND;
    const mid = (lo + hi) / 2;
    ctx.globalAlpha = STRIP_ALPHA;
    poly(strip.box[0], strip.box[1], lo, hi);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.stroke();
    ctx.beginPath();
    seg(strip.median, lo, strip.median, hi);
    seg(strip.whiskers[0], mid, strip.box[0], mid);
    seg(strip.box[1], mid, strip.whiskers[1], mid);
    ctx.stroke();
    ctx.beginPath();
    for (const v of strip.fliers) {
      const [x, y] = at(v, mid);
      ctx.moveTo(x + 2, y);
      ctx.arc(x, y, 2, 0, 2 * Math.PI);
    }
    ctx.stroke();
  } else {
    ctx.globalAlpha = STRIP_ALPHA;
    ctx.beginPath();
    for (const [a, c0, c1] of strip.ticks) seg(a, c0, a, c1);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawMarginal(ctx: CanvasRenderingContext2D, rect: Rect, d: MarginalDraw, ink: string, muted: string) {
  const geo = marginalGeometry(d.wire);
  const xd = axisDomain("x", geo.domain.x); // the page's typed range and reversal
  const yd = axisDomain("y", geo.domain.y);
  const { main, top, right, corner } = marginalRects(rect);
  const color = seriesColor(0);
  const groupColor = (id: number) => seriesColor(id);
  drawNumericXAxis(ctx, main, xd, d.xLabel, ink, muted);
  drawValueAxis(ctx, { ...main }, yd, d.yLabel, ink, muted);
  ctx.strokeStyle = muted;
  ctx.lineWidth = 1;
  ctx.strokeRect(main.x + 0.5, main.y + 0.5, main.w, main.h);

  ctx.save();
  ctx.beginPath();
  ctx.rect(main.x, main.y, main.w, main.h);
  ctx.clip();
  ctx.globalAlpha = POINT_ALPHA;
  ctx.fillStyle = color;
  const at = (x: number, y: number): [number, number] => [
    main.x + ((x - xd[0]) / (xd[1] - xd[0])) * main.w,
    main.y + main.h - ((y - yd[0]) / (yd[1] - yd[0])) * main.h,
  ];
  if (geo.fills || geo.diameters || geo.point_group || geo.point_color) {
    // an encoded scatter: each point its own fill (colour column, else its group's colour) and size
    geo.points.forEach(([x, y], i) => {
      const [px, py] = at(x, y);
      const rad = geo.diameters ? geo.diameters[i] / 2 : POINT_RADIUS;
      const level = geo.point_group ?? geo.point_color; // a group's or a categorical column's level
      ctx.fillStyle = geo.fills ? geo.fills[i] : level ? groupColor(level[i]) : color;
      ctx.beginPath();
      ctx.arc(px, py, rad, 0, 2 * Math.PI);
      ctx.fill();
    });
  } else {
    ctx.beginPath();
    for (const [x, y] of geo.points) {
      const [px, py] = at(x, y);
      ctx.moveTo(px + POINT_RADIUS, py);
      ctx.arc(px, py, POINT_RADIUS, 0, 2 * Math.PI);
    }
    ctx.fill();
  }
  ctx.restore();

  if (geo.group_strips) {
    for (const [r, axis, dom] of [[top, "x", xd], [right, "y", yd]] as const) {
      geo.group_strips[axis].forEach((s, g) => s && drawStrip(ctx, r, axis, s, dom, groupColor(g), muted, false));
      ctx.strokeStyle = muted;
      ctx.strokeRect(r.x + 0.5, r.y + 0.5, r.w, r.h);
    }
  } else {
    drawStrip(ctx, top, "x", geo.strips!.x, xd, color, muted);
    drawStrip(ctx, right, "y", geo.strips!.y, yd, color, muted);
  }
  if (geo.key) drawMarginalKey(ctx, corner, geo.key, groupColor, ink, muted);
}
