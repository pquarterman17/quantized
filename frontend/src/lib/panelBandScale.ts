// The ONE scaling rule for a framed multi-panel page, shared by the screen (uPlot, `components/Stage/
// useMultiPanelStage.ts`) and the export (matplotlib, `calc/figure_page_bands.py`). The Python port is pinned to
// this file by the wire fixture `tests/fixtures/wire/panel_band_scale.json`: both sides read the same cases.
//
// A decoded Origin frame is the PLOT area; tick labels and axis titles sit OUTSIDE it, in the gap to the next
// frame. The bands are fixed (in px on screen, in points in the export), so when a window is narrow or the page
// small, a gap is smaller than the bands that must fit in it and the texts land on each other. The rule: shrink
// the bands, the tick fonts, the title fonts and the markers TOGETHER by one scale `s` (never below
// `BAND_FLOOR`, the smallest readable size). Below the floor, drop the tick labels of the offending axis first,
// then its title: two texts are never drawn over each other. A page whose gaps already hold its bands gets
// `null` (nothing changes), which also covers every single-panel figure.
//
// Units are CSS px; the export converts inches at 96 per inch, so the same numbers decide both sides.
import type { PixelRect } from "./panelLayout";

/** Smallest scale at which text stays readable: a 12 px tick -> 7.8 px, a 14 px title -> 9.1 px. */
export const BAND_FLOOR = 0.65;
/** `s` is quantised to this step, so a window drag does not rebuild every panel on every pixel. */
export const BAND_STEP = 0.05;
/** An axis band narrower than this holds no text (a suppressed shared axis, an unused side): it never collides. */
export const MIN_BAND_PX = 6;
/** Average glyph width, as a fraction of the font size, for sizing a title without measuring it. */
export const GLYPH_EM = 0.58;

/** How a band shrinks with the text: bands carry slack the text does not need, so they shrink faster than the
 *  text (`s ** k`, k > 1). uPlot's default bands are generous (k = 1.5); a matplotlib band is the text plus its
 *  pads, with no slack (k = 1). The two sides pass their own k and share everything else. */
export const SCREEN_K = 1.5;
export const EXPORT_K = 1;
export const bandRatio = (s: number, k: number = SCREEN_K): number => s ** k;

export interface Outsets4 {
  l: number;
  t: number;
  r: number;
  b: number;
}

/** One panel as the rule sees it, at scale 1. */
export interface BandFrame {
  /** The plot-area (frame) rect. */
  rect: PixelRect;
  /** An inset sits inside its parent and has its own compact bands: never a neighbour. */
  inset: boolean;
  /** The measured axis bands around the frame. */
  out: Outsets4;
  /** The share (0..1) of the x band (bottom) and of the y band (left) that is tick labels; the rest is the title. */
  xTick: number;
  yTick: number;
  /** The y title's length along the frame at scale 1 (0 = no title). */
  yTitleLen: number;
  /** The x title's length along the frame at scale 1 (0 = no title). */
  xTitleLen: number;
}

export interface BandPlan {
  /** The one scale for fonts, bands and markers, in [BAND_FLOOR, 1). */
  scale: number;
  /** Per panel, the x axis (bottom) and y axis (left): 0 = whole, 1 = tick labels dropped, 2 = title dropped too. */
  xLevel: number[];
  yLevel: number[];
}

export function samePlan(a: BandPlan | null, b: BandPlan | null): boolean {
  return a === b || (!!a && !!b && a.scale === b.scale && a.xLevel.join() === b.xLevel.join() && a.yLevel.join() === b.yLevel.join());
}

export const quantise = (s: number): number => Math.max(BAND_FLOOR, Math.floor(s / BAND_STEP + 1e-9) * BAND_STEP);

/** The scale and drop level for ONE pair: `gap` px must hold a band whose tick part is `tick` and title part `title`. */
export function pairPlan(gap: number, tick: number, title: number, k: number = SCREEN_K): { scale: number; level: number } {
  const total = tick + title;
  if (total <= 0 || gap >= total) return { scale: 1, level: 0 };
  const fit = (Math.max(gap, 0) / total) ** (1 / k);
  if (fit >= BAND_FLOOR) return { scale: fit, level: 0 };
  const r = bandRatio(BAND_FLOOR, k);
  return { scale: BAND_FLOOR, level: gap >= title * r ? 1 : 2 };
}

const overlap = (a0: number, a1: number, b0: number, b1: number): number => Math.min(a1, b1) - Math.max(a0, b0);

/** The plan for a page, or null when every gap already holds the bands that must fit in it. */
export function framedBandPlan(frames: readonly BandFrame[], k: number = SCREEN_K): BandPlan | null {
  const n = frames.length;
  const xLevel: number[] = new Array(n).fill(0);
  const yLevel: number[] = new Array(n).fill(0);
  let scale = 1;
  const tiled = frames.map((_, i) => i).filter((i) => !frames[i].inset);
  for (const i of tiled) {
    const a = frames[i];
    const ar = { r: a.rect.left + a.rect.width, b: a.rect.top + a.rect.height };
    // The nearest frame BELOW whose columns overlap, and the nearest RIGHT whose rows overlap.
    let below = -1;
    let right = -1;
    for (const j of tiled) {
      if (j === i) continue;
      const b = frames[j];
      if (b.rect.top >= ar.b - 1 && overlap(a.rect.left, ar.r, b.rect.left, b.rect.left + b.rect.width) > 0.5 * Math.min(a.rect.width, b.rect.width)
        && (below < 0 || b.rect.top < frames[below].rect.top)) below = j;
      if (b.rect.left >= ar.r - 1 && overlap(a.rect.top, ar.b, b.rect.top, b.rect.top + b.rect.height) > 0.5 * Math.min(a.rect.height, b.rect.height)
        && (right < 0 || b.rect.left < frames[right].rect.left)) right = j;
    }
    if (below >= 0 && a.out.b > MIN_BAND_PX) {
      const gap = frames[below].rect.top - ar.b;
      const p = pairPlan(gap, a.out.b * a.xTick, a.out.b * (1 - a.xTick), k);
      scale = Math.min(scale, p.scale);
      xLevel[i] = Math.max(xLevel[i], p.level);
    }
    if (right >= 0 && frames[right].out.l > MIN_BAND_PX) {
      const b = frames[right];
      const gap = b.rect.left - ar.r;
      const own = frames[right].out.l;
      const p = pairPlan(gap, a.out.r + own * b.yTick, own * (1 - b.yTick), k);
      scale = Math.min(scale, p.scale);
      yLevel[right] = Math.max(yLevel[right], p.level);
    }
    // Two x titles in one row are centred under their own frames: they collide when their lengths overlap.
    if (right >= 0 && a.xTitleLen > 0 && frames[right].xTitleLen > 0) {
      const b = frames[right];
      const dist = b.rect.left + b.rect.width / 2 - (a.rect.left + a.rect.width / 2);
      const len = a.xTitleLen + b.xTitleLen;
      if (len > 2 * dist) {
        const need = (2 * dist) / len;
        scale = Math.min(scale, need);
        if (need < BAND_FLOOR) xLevel[a.xTitleLen >= b.xTitleLen ? i : right] = 2;
      }
    }
    // Two y titles in one column are centred on their own frames: they collide when their lengths overlap.
    if (below >= 0 && a.yTitleLen > 0 && frames[below].yTitleLen > 0) {
      const b = frames[below];
      const dist = b.rect.top + b.rect.height / 2 - (a.rect.top + a.rect.height / 2);
      const len = a.yTitleLen + b.yTitleLen;
      if (len > 2 * dist) {
        const need = (2 * dist) / len;
        scale = Math.min(scale, need);
        if (need < BAND_FLOOR) yLevel[a.yTitleLen >= b.yTitleLen ? i : below] = 2;
      }
    }
  }
  if (scale >= 1 && !xLevel.some((v) => v) && !yLevel.some((v) => v)) return null;
  return { scale: quantise(scale), xLevel, yLevel };
}

/** The marker scale a panel's own size asks for: a marker is a fixed size on screen, but an export's panel is
 *  inches, and a 7 pt marker on a 3 in frame is three times the screen's share of it. `refPx` is the frame size
 *  (geometric mean of width and height) at which a marker keeps its full size. */
export const MARKER_FLOOR = 0.5;
export const MARKER_REF_PX = 288; // 3 in
export function markerScale(width: number, height: number): number {
  const m = Math.sqrt(Math.max(width, 0) * Math.max(height, 0)) / MARKER_REF_PX;
  return Math.min(1, Math.max(MARKER_FLOOR, m));
}

// ---- applying a plan to a uPlot panel ------------------------------------------------------------------------

const px = (font: unknown): number | null => {
  const m = /([\d.]+)px/.exec(String(font ?? ""));
  return m ? parseFloat(m[1]) : null;
};
const scaleFont = (font: unknown, s: number): string | undefined => {
  const v = px(font);
  return v == null ? undefined : String(font).replace(/[\d.]+px/, `${Math.max(6, Math.round(v * s * 10) / 10)}px`);
};

/** The share of an axis band that is tick labels, from the sizes `buildOpts` gave it (tick band vs title band). */
export function tickShare(axis: { size?: unknown; labelSize?: number } | undefined): number {
  const size = typeof axis?.size === "number" ? axis.size : 0;
  const title = axis?.labelSize ?? 0;
  return size + title > 0 ? size / (size + title) : 1;
}

/** What the rule needs of a panel's built options: the tick share of each band and the y title's length. */
export function panelBandInfo(opts: { axes?: unknown[] }): { xTick: number; yTick: number; yTitleLen: number; xTitleLen: number } {
  const [x, y] = (opts.axes ?? []) as ({ size?: unknown; labelSize?: number; label?: string; labelFont?: unknown } | undefined)[];
  const titlePx = px(y?.labelFont) ?? 14;
  const xTitlePx = px(x?.labelFont) ?? 14;
  return { xTick: tickShare(x), yTick: tickShare(y), yTitleLen: (y?.label?.length ?? 0) * GLYPH_EM * titlePx, xTitleLen: (x?.label?.length ?? 0) * GLYPH_EM * xTitlePx };
}

/** One axis scaled by `s` at drop `level`; the pure part of `scalePanelAxes`. */
export function scaledAxis<A extends { size?: unknown; gap?: number; labelGap?: number; labelSize?: number; font?: unknown; labelFont?: unknown; ticks?: { size?: number }; label?: string; values?: unknown }>(
  axis: A,
  s: number,
  level: number,
): A {
  const r = bandRatio(s);
  const size = typeof axis.size === "number" ? axis.size : null;
  const out: A = { ...axis };
  if (size !== null) out.size = level >= 1 ? 4 : Math.max(8, Math.round(size * r));
  if (axis.labelSize != null) out.labelSize = level >= 2 ? 0 : Math.max(8, Math.round(axis.labelSize * r));
  if (axis.gap != null) out.gap = Math.round(axis.gap * s);
  if (axis.labelGap != null) out.labelGap = Math.round(axis.labelGap * s);
  const font = scaleFont(axis.font, s);
  if (font) out.font = font;
  const labelFont = scaleFont(axis.labelFont, s);
  if (labelFont) out.labelFont = labelFont;
  if (axis.ticks) out.ticks = { ...axis.ticks, ...(axis.ticks.size != null ? { size: Math.round(axis.ticks.size * s) } : {}) };
  if (level >= 1) (out as { values?: unknown }).values = (_u: unknown, splits: unknown[]) => splits.map(() => "");
  if (level >= 2) out.label = undefined;
  return out;
}

/** `opts` with every axis scaled by the plan's scale; `xLevel`/`yLevel` are this panel's drop levels. */
export function scalePanelAxes<O extends { axes?: unknown[] }>(opts: O, s: number, xLevel: number, yLevel: number): O {
  if (!opts.axes || (s >= 1 && !xLevel && !yLevel)) return opts;
  opts.axes = opts.axes.map((a, i) => scaledAxis(a as Parameters<typeof scaledAxis>[0], s, i === 0 ? xLevel : yLevel));
  return opts;
}
