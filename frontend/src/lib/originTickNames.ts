// Tick names an Origin axis takes from a worksheet dataset it does not plot (Axis dialog > Tick Labels > Text from dataset,
// F-1321): "Qwen3 4B C0" at the position 1, the next name at 2. The importer reads the names (`figure.tick_names`); they ride
// the axis format's typed ticks (`custom`, lib/axisFormat.ts), so the canvas and the export draw them with the code they have.
// Applying a page is a whole-view command (as lib/originTickNumber.ts): a page without names drops an earlier page's, but a
// typed list the user wrote (positions that are not 1..n) stays.

import type { AxisFormat } from "./axisFormat";
import type { OriginFigure } from "./types";

export interface NamedAxes {
  x?: readonly string[];
  y?: readonly string[];
}

/** The axes of a layer that carry tick names. */
export function figureTickNames(fig: OriginFigure): NamedAxes {
  const t = fig.tick_names;
  return { ...(t?.x?.length ? { x: t.x } : {}), ...(t?.y?.length ? { y: t.y } : {}) };
}

const isRun = (at: readonly number[]): boolean => at.every((v, i) => v === i + 1);

/** `fmt` with `names` at the positions 1..n, or without the names an earlier page set. */
export function originNamesFmt(fmt: AxisFormat, names: readonly string[] | undefined): AxisFormat {
  if (names?.length) return { ...fmt, custom: { at: names.map((_, i) => i + 1), labels: [...names] } };
  if (!fmt.custom || !fmt.custom.labels || !isRun(fmt.custom.at)) return fmt;
  const { custom: _custom, ...rest } = fmt;
  return rest;
}
