// ONE painter for the looks uPlot's own points cannot draw (plan item 55, audit C16 and C26): what a closed symbol shows inside (a dot,
// a plus, an X, a line across it, half of it in the other colour) and the jitter of the symbols. A series that asks for either has its
// native points switched off (`symbolDetails.symbolPoints` returns `qzPaint`) and this plugin draws every symbol of the series from
// ONE sprite: the symbol is painted once into a small canvas (shape, interior, edge, fill, size, device pixel ratio) and stamped at each
// point, so 10,000 two-coloured symbols draw several times faster than 10,000 plain triangles as a path (measured, headless
// Chromium: 22 ms against 177 ms; a path per half and an outline took 350 to 530 ms).
//
// Colours, as in Origin's picture of the interiors (`docs/origin_re/specimens_w52.md` section 2, the contact sheet `interiors/`): the
// body is the FILL colour inside an outline in the EDGE colour; a plus, X, line or dot is drawn over the body in the edge colour; a
// half is the fill colour on the named side and the edge colour on the other. The export twin is `calc/figure_symbol_look.py`.
//
// Jitter moves a symbol by a seeded random share of the plot's width / height, up to `jitterX` / `jitterY`: the same row always moves
// the same way (`jitterUnit`, pinned by the wire fixture `symbol_looks.json`), the line and the data stay.
//
// Lazy: the marks chunk.

import type uPlot from "uplot";

import { markerSubpaths } from "./markers";
import type { MarkerInterior } from "./seriesStyleTypes";
import { KIND_OUTLINE } from "./symbolGeometry";
import { originEdged, validInterior, validJitter, validKind } from "./symbolLook";
import type { SeriesStyle } from "./types";
import { plotRatio } from "./plotRatio";

/** What the painter needs to draw one series. */
export interface PaintSpec {
  shape: string; // an older shape name or a kind
  interior?: MarkerInterior;
  size: number; // CSS px across, before the edge
  edgeW: number; // CSS px
  edge: string;
  fill: string | null; // null = open
  alpha?: number;
  jx: number;
  jy: number;
  every: number;
}

const OPEN_SHAPES: ReadonlySet<string> = new Set(["plus", "cross", "star", "hbar", "vbar"]);
/** The dot of Origin's "dot centre" symbol over the symbol's half size: as wide as its automatic edge, 8 % of the size (F-1800). */
export const SMALL_DOT = 0.08;
/** A shape with an inside. */
export const isClosedShape = (shape: string): boolean => !OPEN_SHAPES.has(shape);

/** A reproducible number in [0, 1) for row `i` and a salt (1 = X, 2 = Y): the jitter of a row never moves. */
export function jitterUnit(i: number, salt: number): number {
  let h = Math.imul(i + 1, 0x9e3779b1) ^ Math.imul(salt, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** The unit outline of a shape: one closed polygon, several open segments, or null for the circle. */
function outline(shape: string): [number, number][][] | null {
  if (validKind(shape)) return [KIND_OUTLINE[shape]];
  if (shape === "circle") return null;
  return markerSubpaths(shape as never, 0, 0, 1);
}

/** The paint spec of a series, or null when it asks for neither an interior nor a jitter (and `force`, an edge Origin draws inside the
 *  size, is not set). `shape`, `size` and the resolved colours come from `symbolPoints` (the same values it gives uPlot's own points). */
export function paintSpec(
  style: SeriesStyle,
  shape: string,
  size: number,
  edgeW: number,
  colors: { edge: string; fill: string | null },
  force = false,
): PaintSpec | null {
  const interior = validInterior(style.markerInterior) && isClosedShape(shape) ? style.markerInterior : undefined;
  const jx = validJitter(style.jitterX) ? style.jitterX : 0;
  const jy = validJitter(style.jitterY) ? style.jitterY : 0;
  if (!interior && !jx && !jy && !force) return null;
  const every = typeof style.markerEvery === "number" && style.markerEvery > 1 ? style.markerEvery : 1;
  return { shape, interior, size, edgeW, edge: colors.edge, fill: colors.fill, alpha: style.markerAlpha, jx, jy, every };
}

const cache = new Map<string, HTMLCanvasElement>(); // sprites by value: a memo, never state
const CACHE_MAX = 24;

/** The sprite of `spec` at device pixel ratio `k`, centred in a square canvas; `half` is its half side. */
export function sprite(spec: PaintSpec, k: number): { canvas: HTMLCanvasElement; half: number } {
  const key = JSON.stringify([spec.shape, spec.interior, spec.size, spec.edgeW, spec.edge, spec.fill, spec.alpha, k]);
  const r = (spec.size / 2) * k;
  const ew = spec.edgeW * k;
  const poly = outline(spec.shape);
  const reach = poly ? Math.max(...poly.flat().flatMap(([x, y]) => [Math.abs(x), Math.abs(y)])) * r : r;
  const half = Math.ceil(reach + ew / 2) + 2;
  const hit = cache.get(key);
  if (hit) return { canvas: hit, half };
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 2 * half;
  const c = canvas.getContext("2d")!;
  c.translate(half, half);
  c.lineJoin = "miter";
  const trace = () => {
    c.beginPath();
    if (!poly) c.arc(0, 0, r, 0, Math.PI * 2);
    else for (const sub of poly) sub.forEach(([x, y], i) => (i ? c.lineTo(x * r, y * r) : c.moveTo(x * r, y * r)));
    if (poly && isClosedShape(spec.shape)) c.closePath();
  };
  if (!isClosedShape(spec.shape)) {
    trace();
    c.strokeStyle = spec.edge;
    c.lineWidth = Math.max(ew, 0.0001);
    if (ew > 0) c.stroke();
  } else {
    if (spec.fill) {
      trace();
      c.globalAlpha = spec.alpha != null && spec.alpha < 1 ? spec.alpha : 1;
      c.fillStyle = spec.fill;
      c.fill();
      c.globalAlpha = 1;
    }
    if (spec.interior) {
      c.save();
      trace();
      c.clip();
      c.fillStyle = c.strokeStyle = spec.edge;
      c.lineWidth = Math.max(ew, k);
      const big = 2 * half;
      const line = (x0: number, y0: number, x1: number, y1: number) => { c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); };
      switch (spec.interior) {
        case "halfleft": c.fillRect(0, -big, big, 2 * big); break; // the fill colour is the left half
        case "halfright": c.fillRect(-big, -big, big, 2 * big); break;
        case "halftop": c.fillRect(-big, 0, 2 * big, big); break;
        case "halfbottom": c.fillRect(-big, -big, 2 * big, big); break;
        case "plus": line(-big, 0, big, 0); line(0, -big, 0, big); break;
        case "cross": line(-big, -big, big, big); line(-big, big, big, -big); break;
        case "hline": line(-big, 0, big, 0); break;
        case "vline": line(0, -big, 0, big); break;
        case "dot": c.beginPath(); c.arc(0, 0, r * 0.3, 0, Math.PI * 2); c.fill(); break;
        case "smalldot": c.beginPath(); c.arc(0, 0, Math.max(r * SMALL_DOT, k / 2), 0, Math.PI * 2); c.fill(); break; // Origin's dot centre (F-1800)
      }
      c.restore();
    }
    if (ew > 0) {
      trace();
      c.strokeStyle = spec.edge;
      c.lineWidth = ew;
      c.stroke();
    }
  }
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string);
  cache.set(key, canvas);
  return { canvas, half };
}

/** Does this style need the painter? (the plugin list asks; `symbolPoints` decides the same way through `paintSpec`.) */
export const needsPainter = (s: SeriesStyle | undefined): boolean =>
  !!s && !s.bars && (validInterior(s.markerInterior) || validJitter(s.jitterX) && s.jitterX! > 0 || validJitter(s.jitterY) && s.jitterY! > 0 || originEdged(s));

/** One plugin that stamps every painter series (`points.qzPaint`) after uPlot has drawn the lines. */
export function painterPlugins(styles: readonly (SeriesStyle | undefined)[] | undefined): uPlot.Plugin[] {
  if (!styles?.some(needsPainter)) return [];
  return [{
    hooks: {
      draw: (u: uPlot) => {
        const { ctx } = u;
        const { left, top, width, height } = u.bbox;
        const k = plotRatio(u);
        ctx.save();
        ctx.beginPath();
        ctx.rect(left, top, width, height);
        ctx.clip();
        const xs = u.data[0] as readonly (number | null | undefined)[];
        for (let col = 1; col < u.series.length; col++) {
          const s = u.series[col];
          const spec = (s.points as { qzPaint?: PaintSpec } | undefined)?.qzPaint;
          const ys = u.data[col] as readonly (number | null | undefined)[] | undefined;
          if (!spec || !ys || s.show === false) continue;
          const { canvas, half } = sprite(spec, k);
          const scaleKey = s.scale ?? "y";
          for (let i = 0, n = 0; i < ys.length; i++) {
            const x = xs[i];
            const y = ys[i];
            if (x == null || y == null || !Number.isFinite(x) || !Number.isFinite(y)) continue;
            if (n++ % spec.every) continue;
            const px = u.valToPos(x, "x", true) + (spec.jx ? (2 * jitterUnit(i, 1) - 1) * spec.jx * width : 0);
            const py = u.valToPos(y, scaleKey, true) + (spec.jy ? (2 * jitterUnit(i, 2) - 1) * spec.jy * height : 0);
            if (px < left - half || px > left + width + half || py < top - half || py > top + height + half) continue;
            ctx.drawImage(canvas, Math.round(px - half), Math.round(py - half));
          }
        }
        ctx.restore();
      },
    },
  }];
}
