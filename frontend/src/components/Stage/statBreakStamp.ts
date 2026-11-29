// The plot's Y-axis breaks (the Axis dialog's "Break" rows, `AxisFormat.breaks`) stamped onto the
// settled draw of the plots whose value axis is the Y axis (`lib/statBreaks.breaksApply`), so the
// canvas and the export request read the same breaks off the same draw. Identity is kept when
// nothing changes (the draw is a memo dependency downstream). A draw the predicate refuses keeps
// no breaks; the controls say so (`variantNotes`).

import { useMemo } from "react";

import { normalizeBreaks } from "../../lib/axisFormat";
import { breaksApply } from "../../lib/statBreaks";
import type { StatDrawData } from "./statRender";

export function withValueBreaks(draw: StatDrawData | null, raw: unknown): StatDrawData | null {
  if (!draw || (draw.mode !== "sideviolin" && draw.mode !== "paired" && draw.mode !== "lollipop" && draw.mode !== "histogram")) return draw;
  const series = draw.mode === "histogram" ? (draw.series?.length ?? 1) : 0;
  const fit = draw.mode === "histogram" && !!(draw.fit || draw.density);
  const want = breaksApply(draw.mode, draw.mode === "lollipop" && !!draw.horizontal, series, fit) ? normalizeBreaks(raw) : undefined;
  const have = draw.yBreaks;
  if (!want && !have) return draw;
  if (want && have && JSON.stringify(want) === JSON.stringify(have)) return draw;
  const { yBreaks: _old, ...rest } = draw;
  return (want ? { ...rest, yBreaks: want } : rest) as StatDrawData;
}

export function useBrokenDraw(draw: StatDrawData | null, raw: unknown): StatDrawData | null {
  return useMemo(() => withValueBreaks(draw, raw), [draw, raw]);
}
