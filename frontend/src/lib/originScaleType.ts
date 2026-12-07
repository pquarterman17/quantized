// Origin's axis SCALE TYPE (`layer.x.type`, ledger F-807 / F-831) on an imported graph. The importer sends
// `x_scale_type` / `y_scale_type` for the types the app draws; this maps each to the app's own axis scale
// (`AxisScale` plus the format keys `base`, `prob`), the same state the Axis dialog writes, so the screen
// (`lib/axisScales.ts`) and the export (`calc/axis_scales.py`) draw the one scale. A type it does not send
// opens as before (linear / log from `x_log` / `y_log`).
//
// Origin's probability, probit and logit axes read data as PERCENT (F-693): probability -> prob "percent",
// probit -> "probit", logit -> "logit". ln and log2 are logarithmic axes with majors at powers of e / 2.

import type { AxisFormat } from "./axisFormat";
import type { AxisScale, OriginFigure } from "./types";
import type { OriginScaleType } from "./originFigureTypes";

type Axis = "x" | "y";
const ownType = (fig: OriginFigure, axis: Axis): OriginScaleType | undefined => (axis === "x" ? fig.x_scale_type : fig.y_scale_type);

/** The app's scale for an axis of `fig`: its type when sent, else the old linear / log flag. */
export function originScaleOf(fig: OriginFigure, axis: Axis): AxisScale {
  const t = ownType(fig, axis);
  if (t === "reciprocal") return "reciprocal";
  if (t === "ln" || t === "log2") return "log";
  if (t !== undefined) return "linear"; // probability, probit, logit: the format's `prob` carries them
  return (axis === "x" ? fig.x_log : fig.y_log) ? "log" : "linear";
}

/** `fmt` without an earlier figure's scale keys, then with this type's (identity when nothing changes). */
export function withScaleType(fmt: AxisFormat, type: OriginScaleType | undefined): AxisFormat {
  const prob = type === "probability" ? "percent" : type === "probit" ? "probit" : type === "logit" ? "logit" : undefined;
  const base = type === "ln" ? "e" : type === "log2" ? "2" : undefined;
  if (fmt.prob === prob && fmt.base === base && fmt.recipOffset === undefined) return fmt;
  const { prob: _p, base: _b, recipOffset: _r, ...rest } = fmt;
  return { ...rest, ...(prob ? { prob } : {}), ...(base ? { base } : {}) };
}

/** Types whose tick step Origin stores in a space the app does not share (probability, probit, reciprocal, logit): auto ticks instead. */
const stepless = (t: OriginScaleType | undefined): boolean => t === "probability" || t === "probit" || t === "reciprocal" || t === "logit";

interface DirectionPatch {
  xStep: number | null;
  yStep: number | null;
  y2Step?: number | null;
  xFmt: AxisFormat;
  yFmt: AxisFormat;
  y2Fmt: AxisFormat | null;
}

/** `patch` (from `originDirection`) with the scale of `main`'s axes, and of `upper`'s Y as the right axis. Every
 *  scale key is set or cleared explicitly, so a typed figure never leaves its scale on the next one. */
export function withOriginScales<P extends DirectionPatch>(
  main: OriginFigure,
  upper: OriginFigure | null | undefined,
  patch: P,
): P & { xScale: AxisScale; yScale: AxisScale; y2Scale?: AxisScale; y2Step?: number | null } {
  const out = {
    ...patch,
    xScale: originScaleOf(main, "x"),
    yScale: originScaleOf(main, "y"),
    xFmt: withScaleType(patch.xFmt, main.x_scale_type),
    yFmt: withScaleType(patch.yFmt, main.y_scale_type),
    xStep: stepless(main.x_scale_type) ? null : patch.xStep,
    yStep: stepless(main.y_scale_type) ? null : patch.yStep,
  };
  if (!upper) return { ...out, y2Fmt: patch.y2Fmt && withScaleType(patch.y2Fmt, undefined) };
  // a right axis that inherits the left format (y2Fmt null) must not inherit the left's scale type
  const y2Base = patch.y2Fmt ?? patch.yFmt;
  return {
    ...out,
    y2Scale: originScaleOf(upper, "y"),
    y2Fmt: patch.y2Fmt === null && !main.y_scale_type && !upper.y_scale_type ? null : withScaleType(y2Base, upper.y_scale_type),
    ...(stepless(upper.y_scale_type) ? { y2Step: null } : {}),
  };
}
