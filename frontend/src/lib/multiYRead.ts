// Reading stored multi-Y axes (a `.dwk`, a template). Split out of `multiYModel.ts`: only lazy readers call it.

import type { AxisFormat } from "./axisFormat";
import { sanitizeAxisExtras } from "./axisFormatRead";
import type { ExtraYAxis } from "./multiYModel";
import { isAxisScale } from "./plotviewAxis";
import { isRange } from "./plotviewDecor";

/** Validate untrusted `yAxes` (a .dwk, a template). Bad entries keep their
 *  slot (so later axis numbers do not shift) with bad fields at defaults.
 *  `isFmt` is the caller's AxisFormat check (lib/plotview.ts's). */
export function sanitizeYAxes(v: unknown, isFmt: (f: unknown) => f is AxisFormat): ExtraYAxis[] {
  return (Array.isArray(v) ? v.slice(0, 6) : []).map((raw) => {
    const { lim, scale, step, fmt, label, color } = (raw ?? {}) as Record<string, unknown>;
    return {
      lim: isRange(lim) && lim[0] < lim[1] ? [lim[0], lim[1]] : null,
      scale: isAxisScale(scale) ? scale : null,
      step: typeof step === "number" && step > 0 && step < Infinity ? step : null,
      fmt: isFmt(fmt) ? sanitizeAxisExtras(fmt) : null, // what a right axis cannot draw is dropped when resolved
      label: typeof label === "string" ? label.slice(0, 500) : "",
      color: typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color) ? color : null,
    };
  });
}

/** Validate an untrusted `yAxisOf`: integer channel -> integer axis 3..8.
 *  An axis number past the saved `yAxes` is KEPT (an orphan, reported). */
export function sanitizeYAxisOf(v: unknown): Record<number, number> {
  const out: Record<number, number> = {};
  if (!v || typeof v !== "object") return out;
  for (const [k, n] of Object.entries(v)) if (/^\d+$/.test(k) && [3, 4, 5, 6, 7, 8].includes(n as number)) out[+k] = n as number;
  return out;
}
