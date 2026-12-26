// The hook a background window reads its series cycle with: only lazy windows (bundle diet).

import { useMemo } from "react";

import type { FigureDocument } from "../../lib/figureDocument";
import { displayPositions, windowCyclesSeriesStyles, type CycleView, type SeriesCycle } from "../../lib/seriesStyleCycle";
import { useApp } from "../../store/useApp";

/**
 * The cycle positions for one plot window's plain single-panel overlay, or
 * `null` when it must not cycle.
 *
 * `lib/figureSpecStage.buildStageFigureSpec` — the export the FOCUSED window
 * produces (Copy figure, Copy figure (vector), Export figure…), and the one a
 * background window produces the moment it is focused — makes the SAME
 * `windowCyclesSeriesStyles` call, so a grouped, faceted, stacked, polar or stat
 * view, a document that sets `publication.seriesStyles`, or an X channel that is
 * also in `yKeys` all cycle on neither side rather than dashing a curve the PDF
 * renders solid.
 *
 * `count` is `plotted.length`, NOT `payload.series.length`: the fit / baseline /
 * peak / derivative overlays are spliced on past the plotted channels and no
 * export draws them at all, so positions stop short and leave them undashed.
 *
 * Memoised because `PlotViewport` keys its uPlot-rebuild effect on this
 * reference — a fresh array every render would tear the plot down every render.
 */
export function useWindowSeriesCycle(
  view: CycleView,
  doc: FigureDocument | undefined,
  count: number,
): SeriesCycle {
  const autoSeriesStyles = useApp((s) => s.autoSeriesStyles);
  const on = windowCyclesSeriesStyles(autoSeriesStyles, view, doc, count);
  return useMemo(() => displayPositions(on, count), [on, count]);
}
