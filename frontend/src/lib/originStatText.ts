// An imported Origin Pareto page's text sizes as the Stat Stage's own size fields (F-995, F-1210). Origin states them in POINTS OF
// ITS PAGE (`fig.pareto_text_pt`: `io/origin_project/opju_pareto_text.py`, each size proven against Origin's own read-back).
// Owner decision 2026-12-15: an imported text is FIXED, anchored to the app's tick size (`lib/originTextSize.ts`): the Stage's own
// tick size (16 px at 900 px or wider, `fitTickPx`) times the text's ratio to Origin's tick size, clamped, whatever the page's size.
// So the tick numbers stay the Stage's own and the axis title and the plot title keep their ratio to them; only a size that differs
// from the Stage's own by more than a px is written, into the fields the Axis popup (title size) and the Title popup (plot title font) already edit.
// Lazy only: the Origin apply body reads it.

import type { OriginFigure } from "./originFigureTypes";
import { ratioOf, tickOf } from "./originTextSize";
import { SCREEN_TICK_PX } from "./plotTemplates";
import type { PlotView } from "./plotview";

/** The Stage's own sizes at a plot 900 px or wider: tick labels, axis titles (3 px over the ticks) and the plot title (`StatStagePlot`). */
export const STAT_DEFAULT_PX = { tick: SCREEN_TICK_PX, title: SCREEN_TICK_PX + 3, plotTitle: 14 } as const;
/** A size outside this range is drawn at its end: smaller is unreadable, larger does not fit. The ceilings are what the export's
 *  6 in page holds without text touching (looked at, `tests/test_stat_pareto_text_export.py`): a longer axis title or plot title runs
 *  out of its band. */
export const STAT_TEXT_MIN_PX = 8;
export const STAT_TEXT_MAX_PX = { tick: 22, title: 28, plotTitle: 36 } as const;

type SizedView = Pick<PlotView, "axisLabelStyles" | "titleFont">;

/** The px a text of `pt` points draws at beside Origin's `tick` points: the Stage's tick size times the ratio, within the Stage's range, or null (no size). */
export function fixedPx(pt: number | undefined, tick: number | undefined, max: number): number | null {
  if (!pt || !(pt > 0) || !tick || !(tick > 0)) return null;
  return Math.min(max, Math.max(STAT_TEXT_MIN_PX, Math.round(STAT_DEFAULT_PX.tick * ratioOf(pt, tick))));
}

/** The size of an imported plot title (F-1614): its ratio to Origin's tick numbers, by the same rule and ceiling; undefined where the file states no size. */
export const plotTitlePx = (fig: Pick<OriginFigure, "plot_title" | "text_pt">): number | undefined =>
  (fig.plot_title && fixedPx(fig.text_pt?.plot_title, tickOf(fig.text_pt), STAT_TEXT_MAX_PX.plotTitle)) || undefined;

/** The size fields of `view` a Pareto page's text sizes change, or null when none differs from the Stage's own sizes. */
export function paretoTextPatch(fig: Pick<OriginFigure, "pareto_text_pt">, view: SizedView): Partial<SizedView> | null {
  const pt = fig.pareto_text_pt;
  if (!pt) return null;
  const out: Partial<SizedView> = {};
  const title = fixedPx(pt.axis_title, pt.tick, STAT_TEXT_MAX_PX.title);
  if (title !== null && Math.abs(title - STAT_DEFAULT_PX.title) > 1) out.axisLabelStyles = { ...view.axisLabelStyles, y: { ...view.axisLabelStyles?.y, size: title } };
  const head = fixedPx(pt.plot_title, pt.tick, STAT_TEXT_MAX_PX.plotTitle);
  if (head !== null && head !== STAT_DEFAULT_PX.plotTitle) out.titleFont = { ...view.titleFont, size: head };
  return Object.keys(out).length ? out : null;
}
