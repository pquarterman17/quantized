// Which date or time-of-day flags an axis of the plot carries: X as `xIsDate` / `xTimePattern`, Y1 as `yIsDate` / `yTimePattern`,
// Y2 and Y3+ in `yTimes` by axis number (lib/plotXTime.ts). The axis is named by its uPlot scale ("x", "y", "y2", "y3" ...).

import type { PlotPayload } from "./plotdata";

type Flags = Pick<PlotPayload, "xIsDate" | "xTimePattern" | "yIsDate" | "yTimePattern" | "yTimes">;

/** `[flag, pattern]` of the axis on scale `scale` (an undefined scale is X when `first`, else Y1); `[undefined, undefined]` for a number axis. */
export function axisTimeOf(p: Flags, scale: string | undefined, first: boolean): [PlotPayload["xIsDate"], string | undefined] {
  const key = scale ?? (first ? "x" : "y");
  if (key === "x") return [p.xIsDate, p.xTimePattern];
  if (key === "y") return [p.yIsDate, p.yTimePattern];
  const t = /^y(\d+)$/.exec(key) ? p.yTimes?.[Number(key.slice(1))] : undefined;
  return [t?.is, t?.pattern];
}
