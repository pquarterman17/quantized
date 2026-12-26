// Origin's tick-label "Divide by" (Tick Labels > Display) on an imported
// graph: the axis labels read value / factor and NO "×factor" text is drawn —
// the axis title carries the unit (Moke.opj Graph10: H stored in Oe, ticks
// read -600..600 under "H (mT)"). Decoded per layer and axis side by
// `io/origin_project/opj_tick_divide.py` (`.opj` only) as `tick_label_divide`.
// Screen (`lib/axisExtras.ts`) and export (`calc/axis_extras.py`) both honour
// `AxisFormat.divideMark: false`.

import type { AxisFormat } from "./axisFormat";
import { figureHiddenLabels, type HiddenLabels, originLabelsFmt } from "./originTickLabels";
import { type AxisTicks, type AxisTickMarks, figureTickMarks, originTicksFmt } from "./originTickMarks";
import { type AxisNames, figureTickNames, type NamedAxes, originNamesFmt } from "./originTickNames";
import { figurePercent, originPercentFmt, type PercentAxes } from "./originTickNumber";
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
  /** The axes whose tick marks are not Origin's default (`lib/originTickMarks.ts`, F-1067). */
  ticks?: AxisTickMarks;
  /** The axes whose numbers Origin writes in percent (`lib/originTickNumber.ts`, F-1150). */
  percent?: PercentAxes;
  /** The axes whose tick names come from a dataset (`lib/originTickNames.ts`, F-1321). */
  names?: NamedAxes;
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
  const ticks = figureTickMarks(main, upper);
  const percent = figurePercent(main);
  const names = figureTickNames(main);
  return { xAnchor: dateAnchor(main), x: own.bottom, y: own.left, y2: upper ? right.right ?? right.left : own.right, ...hiddenPart(main, upper), ...(Object.keys(ticks).length ? { ticks } : {}), ...(Object.keys(percent).length ? { percent } : {}), ...(Object.keys(names).length ? { names } : {}) };
}

type PanelFmt = { x?: Partial<AxisFormat>; y?: Partial<AxisFormat>; y2?: Partial<AxisFormat> };
const divideBy = (v: number): Partial<AxisFormat> => ({ divide: v, divideMark: false });
/** One panel axis' overrides: `base` (its factor, anchor) plus no numbers (F-1066) and Origin's tick marks (F-1067),
 *  both merged into the one `lines` object. */
const panelAxis = (base: Partial<AxisFormat>, noNumbers: boolean | undefined, marks: AxisTicks | undefined, percent?: boolean, names?: AxisNames): Partial<AxisFormat> => ({
  ...originTicksFmt(noNumbers ? originLabelsFmt(base as AxisFormat, true) : (base as AxisFormat), marks),
  ...(names ? { custom: originNamesFmt({} as AxisFormat, names).custom } : {}),
  ...(percent ? { mode: "fixed" as const, digits: 0, percent: true } : {}),
});

/** A spatial panel's own format overrides (`SpatialPanel.fmt`) for one
 *  layer's factors. `y2` is set whenever a Y factor is: `{}` keeps the right
 *  axis on the plot's own Y format instead of inheriting this panel's.
 *  `upper`: the layer merged into the panel as its right axis. The two are one
 *  frame, so a side stays when either draws it (F-1527). */
export function originPanelFmt(fig: OriginFigure, upper?: OriginFigure): PanelFmt | undefined {
  const d = { ...figureDivides(fig), ticks: figureTickMarks(fig, upper) };
  const x = panelAxis({ ...(d.x ? divideBy(d.x) : {}), ...(d.xAnchor !== undefined ? { anchor: d.xAnchor } : {}) }, d.hidden?.x, d.ticks.x, d.percent?.x, d.names?.x);
  const y = panelAxis(d.y ? divideBy(d.y) : {}, d.hidden?.y, d.ticks.y, d.percent?.y, d.names?.y);
  if (!Object.keys(x).length && !Object.keys(y).length) return undefined;
  return { ...(Object.keys(x).length ? { x } : {}), ...(Object.keys(y).length ? { y, y2: {} } : {}) };
}

/** `fmt` with the right axis of a merged frame-coincident layer `upper`: its own factor, and the numbers and tick
 *  marks Origin gives that layer's Y axis (the right one of the pair with `host`). */
export function withY2PanelFmt(fmt: PanelFmt | undefined, upper: OriginFigure, host = upper): PanelFmt | undefined {
  const own = sides(upper);
  const v = own.right ?? own.left;
  const y2 = panelAxis(v ? divideBy(v) : {}, figureHiddenLabels(upper).y, figureTickMarks(host, upper).y2);
  return Object.keys(y2).length ? { ...fmt, y2: { ...fmt?.y2, ...y2 } } : fmt;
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
 *  axis' factor (or take the left axis' percent or typed ticks, F-1700, F-1701). */
export function originDividePatch(s: Fmts, d: OriginDivides, xFmt: AxisFormat = s.xFmt): Fmts {
  const yFmt = originNamesFmt(originPercentFmt(originTicksFmt(originLabelsFmt(originDivideFmt(s.yFmt, d.y), d.hidden?.y), d.ticks?.y), d.percent?.y), d.names?.y);
  const marked = (f: AxisFormat | null | undefined): boolean => !!f?.lines?.major?.dir || !!f?.lines?.minor?.dir || f?.minor !== undefined || !!f?.lines?.opposite || f?.lines?.line?.show === false; // an earlier page's ticks
  const involved = d.y !== undefined || d.y2 !== undefined || s.y2Fmt?.divideMark === false || d.hidden?.y2 !== undefined || s.y2Fmt?.lines?.labels?.show === false || d.ticks?.y2 !== undefined || d.percent?.y !== undefined || s.y2Fmt?.percent === true || d.names?.y !== undefined || s.y2Fmt?.custom?.origin === true || marked(s.y2Fmt);
  const y2Fmt = involved ? originNamesFmt(originPercentFmt(originTicksFmt(originLabelsFmt(originDivideFmt(s.y2Fmt ?? originDivideFmt(s.yFmt, undefined), d.y2), d.hidden?.y2), d.ticks?.y2), false), undefined) : s.y2Fmt;
  return { xFmt: originNamesFmt(originPercentFmt(originTicksFmt(originLabelsFmt(withDateAnchor(originDivideFmt(xFmt, d.x), d.xAnchor), d.hidden?.x), d.ticks?.x), d.percent?.x), d.names?.x), yFmt, y2Fmt };
}
