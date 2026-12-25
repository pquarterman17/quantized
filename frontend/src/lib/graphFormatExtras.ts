// The parts of a graph format Copy / Paste Format never carried: axis limits and
// tick steps, the legend's free position and size, and the page background.
// They travel only when a paste or a theme ticks the part that owns them
// (`lib/formatParts.ts`), so a plain Paste Format is unchanged.
//
// Pure.

import type { LegendXY } from "./legendHand";
import { type HalfLim } from "./axisLim";
import { sanitizeHalfLim } from "./axisLimRead";
import { fontStyleOrNull, legendFrameXYOrNull, legendPlaceOrNull } from "./plotviewDecor";
import { sanitizeLegendSize } from "./plotviewSanitize";
import type { LegendLook } from "./legendLookRead";
import type { PlotBg, PlotView } from "./plotview";
import type { AxisLabelStyle } from "./types";

export interface FormatExtras {
  xLim: HalfLim | null;
  yLim: HalfLim | null;
  y2Lim: [number, number] | null;
  xStep: number | null;
  yStep: number | null;
  y2Step: number | null;
  legendXY: LegendXY | null;
  legendFrameXY: [number, number] | null;
  legendSize: [number, number] | null;
  /** The legend's and the plot title's fonts; null = the template's (an absent PlotView field). */
  legendFont: AxisLabelStyle | null;
  titleFont: AxisLabelStyle | null;
  /** The legend box's look WITHOUT its row lists (which rows are left out, in what order): those name this graph's curves. */
  legendLook: LegendLook | null;
  bg: PlotBg;
}

/** The `PlotView` fields extras carry (everything but `bg`, which is the window's). */
export type FormatExtraViewKey = Exclude<keyof FormatExtras, "bg">;

type ExtrasView = Pick<PlotView, FormatExtraViewKey>;

const PLOT_BGS: readonly PlotBg[] = ["theme", "light", "dark"];

/** A legend look without `hide` / `order`; null when nothing else is left. */
export function lookWithoutRows(look: LegendLook | undefined): LegendLook | null {
  if (!look) return null;
  const { hide: _h, order: _o, ...rest } = look;
  return Object.keys(rest).length ? rest : null;
}

const pair = <T extends readonly (number | null)[] | null>(v: T): T => (v ? ([...v] as unknown as T) : v);

/** Capture `view`'s extras; `bg` is the focused window's background. */
export function captureExtras(view: ExtrasView, bg: PlotBg): FormatExtras {
  return {
    xLim: pair(view.xLim),
    yLim: pair(view.yLim),
    y2Lim: pair(view.y2Lim),
    xStep: view.xStep,
    yStep: view.yStep,
    y2Step: view.y2Step,
    legendXY: pair(view.legendXY),
    legendFrameXY: pair(view.legendFrameXY),
    legendSize: pair(view.legendSize),
    legendFont: view.legendFont ? { ...view.legendFont } : null,
    titleFont: view.titleFont ? { ...view.titleFont } : null,
    legendLook: lookWithoutRows(view.legendLook),
    bg,
  };
}

const step = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null);

/** Validate untrusted (saved theme) extras; undefined when `v` is not an object. */
export function sanitizeExtras(v: unknown): FormatExtras | undefined {
  if (typeof v !== "object" || v === null) return undefined;
  const o = v as Record<string, unknown>;
  const range = (x: unknown): [number, number] | null => {
    const h = sanitizeHalfLim(x);
    return h && h[0] !== null && h[1] !== null ? [h[0], h[1]] : null;
  };
  return {
    xLim: sanitizeHalfLim(o.xLim),
    yLim: sanitizeHalfLim(o.yLim),
    y2Lim: range(o.y2Lim),
    xStep: step(o.xStep),
    yStep: step(o.yStep),
    y2Step: step(o.y2Step),
    legendXY: legendPlaceOrNull(o.legendXY),
    legendFrameXY: legendFrameXYOrNull(o.legendFrameXY),
    legendSize: sanitizeLegendSize(o.legendSize),
    legendFont: fontStyleOrNull(o.legendFont) ?? null,
    titleFont: fontStyleOrNull(o.titleFont) ?? null,
    legendLook: lookWithoutRows(o.legendLook && typeof o.legendLook === "object" ? (o.legendLook as LegendLook) : undefined), // read key by key when used
    bg: PLOT_BGS.includes(o.bg as PlotBg) ? (o.bg as PlotBg) : "theme",
  };
}
