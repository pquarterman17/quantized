// Tick names an Origin axis takes from a worksheet dataset it does not plot (Axis dialog > Tick Labels > Text from dataset,
// F-1321): "Qwen3 4B C0" at the position 1, the next name at 2. The importer reads the names (`figure.tick_names`); they ride
// the axis format's typed ticks (`custom`, lib/axisFormat.ts), so the canvas and the export draw them with the code they have.
// Applying a page is a whole-view command (as lib/originTickNumber.ts): a page without names drops an earlier page's, but a
// typed list the user wrote (positions that are not 1..n) stays.

import type { AxisFormat, CustomTicks } from "./axisFormat";
import type { OriginFigure } from "./types";

/** Names at the positions 1..n, or the ticks an author typed one by one (`figure.typed_ticks`, F-1701). */
export type AxisNames = readonly string[] | CustomTicks;

export interface NamedAxes {
  x?: AxisNames;
  y?: AxisNames;
}

/** The axes of a layer that carry tick names. */
export function figureTickNames(fig: OriginFigure): NamedAxes {
  const t = fig.tick_names;
  const axis = (k: "x" | "y"): AxisNames | undefined => (t?.[k]?.length ? t[k] : fig.typed_ticks?.[k]);
  const x = axis("x");
  const y = axis("y");
  return { ...(x ? { x } : {}), ...(y ? { y } : {}) };
}

const isRun = (at: readonly number[]): boolean => at.every((v, i) => v === i + 1);

/** `fmt` with `names` at the positions 1..n, or without the names an earlier page set. */
export function originNamesFmt(fmt: AxisFormat, names: AxisNames | undefined): AxisFormat {
  if (names && !Array.isArray(names)) {
    const typed = names as CustomTicks;
    return { ...fmt, custom: { at: [...typed.at], labels: [...(typed.labels ?? [])], origin: true } };
  }
  const list = names as readonly string[] | undefined;
  if (list?.length) return { ...fmt, custom: { at: list.map((_, i) => i + 1), labels: [...list] } };
  if (!fmt.custom || !(fmt.custom.origin || (fmt.custom.labels && isRun(fmt.custom.at)))) return fmt;
  const { custom: _custom, ...rest } = fmt;
  return rest;
}
