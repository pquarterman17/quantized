// Origin's tick-label "Divide by" (Tick Labels > Display) on an imported
// graph: the axis labels read value / factor and NO "×factor" text is drawn —
// the axis title carries the unit (Moke.opj Graph10: H stored in Oe, ticks
// read -600..600 under "H (mT)"). Decoded per layer and axis side by
// `io/origin_project/opj_tick_divide.py` (`.opj` only) as `tick_label_divide`.
// Screen (`lib/axisExtras.ts`) and export (`calc/axis_extras.py`) both honour
// `AxisFormat.divideMark: false`.

import type { AxisFormat } from "./axisFormat";
import { figureHiddenLabels, type HiddenLabels, originLabelsFmt } from "./originTickLabels";
import type { OriginFigure } from "./types";

/** The decoded figure field: tick labels read value / factor, per axis side. */
export type TickLabelDivide = Partial<Record<"bottom" | "top" | "left" | "right", number>>;
const sides = (fig: OriginFigure): TickLabelDivide =>
  (fig as OriginFigure & { tick_label_divide?: TickLabelDivide }).tick_label_divide ?? {};

/** The axis start of a layer whose X is a date, else undefined (`x_is_date`, written by `io/origin_dates_figures.py`). */
export const dateAnchor = (fig: OriginFigure): number | undefined => ((fig as OriginFigure & { x_is_date?: boolean }).x_is_date === true && Number.isFinite(fig.x_from) ? fig.x_from : undefined);

/** Factors for the plot's X, Y and Y2 axes (absent = labels undivided). */
export interface OriginDivides {
  /** A date X (the importer converted it): its ticks start at the axis start, as Origin's do (`AxisFormat.anchor`). */
  xAnchor?: number;
  x?: number;
  y?: number;
  y2?: number;
  /** The axes whose numbers Origin hides (`lib/originTickLabels.ts`). */
  hidden?: HiddenLabels;
}

/** `fmt` dividing by `divide` the way Origin does; without a factor, the
 *  factor an earlier applied Origin graph set is removed (a user's own
 *  Axis-dialog divide, which shows its mark, is kept). */
export function originDivideFmt(fmt: AxisFormat, divide: number | undefined): AxisFormat {
  if (divide !== undefined && Number.isFinite(divide) && divide > 0 && divide !== 1) {
    return { ...fmt, divide, divideMark: false };
  }
  if (fmt.divideMark !== false) return fmt;
  const { divide: _divide, divideMark: _mark, ...rest } = fmt;
  return rest;
}

/** The X format with the ticks of a date X anchored at the axis start; an earlier page's anchor does not follow to a page without a date X. */
export function withDateAnchor(fmt: AxisFormat, anchor: number | undefined): AxisFormat {
  if (anchor !== undefined) return { ...fmt, anchor };
  if (fmt.anchor === undefined) return fmt;
  const { anchor: _drop, ...rest } = fmt;
  return rest;
}

const hiddenPart = (main: OriginFigure, upper?: OriginFigure | null): { hidden?: HiddenLabels } => {
  const hidden = figureHiddenLabels(main, upper);
  return Object.keys(hidden).length ? { hidden } : {};
};

/** The decoded factors of one Origin layer — or a double-Y pair, whose upper
 *  layer's own Y axis is the plot's right axis. */
export function figureDivides(main: OriginFigure, upper?: OriginFigure | null): OriginDivides {
  const own = sides(main);
  const right = upper ? sides(upper) : own;
  return { xAnchor: dateAnchor(main), x: own.bottom, y: own.left, y2: upper ? right.right ?? right.left : own.right, ...hiddenPart(main, upper) };
}

type PanelFmt = { x?: Partial<AxisFormat>; y?: Partial<AxisFormat>; y2?: Partial<AxisFormat> };
const divideBy = (v: number): Partial<AxisFormat> => ({ divide: v, divideMark: false });

/** A spatial panel's own format overrides (`SpatialPanel.fmt`) for one
 *  layer's factors. `y2` is set whenever a Y factor is: `{}` keeps the right
 *  axis on the plot's own Y format instead of inheriting this panel's. */
export function originPanelFmt(fig: OriginFigure): PanelFmt | undefined {
  const d = figureDivides(fig);
  const noNumbers: Partial<AxisFormat> = { lines: { labels: { show: false } } }; // Origin draws no numbers on this axis (F-1066)
  const x = { ...(d.x ? divideBy(d.x) : {}), ...(d.xAnchor !== undefined ? { anchor: d.xAnchor } : {}), ...(d.hidden?.x ? noNumbers : {}) };
  const y = { ...(d.y ? divideBy(d.y) : {}), ...(d.hidden?.y ? noNumbers : {}) };
  if (!Object.keys(x).length && !Object.keys(y).length) return undefined;
  return { ...(Object.keys(x).length ? { x } : {}), ...(Object.keys(y).length ? { y, y2: {} } : {}) };
}

/** `fmt` with the right axis of a merged frame-coincident layer `upper`. */
export function withY2PanelFmt(fmt: PanelFmt | undefined, upper: OriginFigure): PanelFmt | undefined {
  const own = sides(upper);
  const v = own.right ?? own.left;
  return v ? { ...fmt, y2: divideBy(v) } : fmt;
}

interface Fmts {
  xFmt: AxisFormat;
  yFmt: AxisFormat;
  y2Fmt: AxisFormat | null;
}

/** The store patch applying `d` to the plot's three axis formats. `xFmt`
 *  defaults to the store's own (pass the top-axis-patched one when there is
 *  one). Y2 is set explicitly only when a factor is involved: a null y2Fmt
 *  inherits yFmt, which would otherwise divide the right axis by the left
 *  axis' factor. */
export function originDividePatch(s: Fmts, d: OriginDivides, xFmt: AxisFormat = s.xFmt): Fmts {
  const yFmt = originLabelsFmt(originDivideFmt(s.yFmt, d.y), d.hidden?.y);
  const involved = d.y !== undefined || d.y2 !== undefined || s.y2Fmt?.divideMark === false || d.hidden?.y2 !== undefined || s.y2Fmt?.lines?.labels?.show === false;
  const y2Fmt = involved ? originLabelsFmt(originDivideFmt(s.y2Fmt ?? originDivideFmt(s.yFmt, undefined), d.y2), d.hidden?.y2) : s.y2Fmt;
  return { xFmt: originLabelsFmt(withDateAnchor(originDivideFmt(xFmt, d.x), d.xAnchor), d.hidden?.x), yFmt, y2Fmt };
}
