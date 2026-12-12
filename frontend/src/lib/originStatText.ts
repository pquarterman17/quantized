// An imported Origin Pareto page's text sizes as the Stat Stage's own size fields (F-995). Origin states them in POINTS OF
// ITS PAGE (`fig.pareto_text_pt`: `io/origin_project/opju_pareto_text.py`, each size proven against Origin's own read-back).
// The Stage draws text at a size fitted to the plot's width (`lib/niceTicks.textSizes`: 16 px ticks, 19 px axis titles at
// 900 px or wider), so a size is kept as Origin keeps it, a share of the PAGE'S WIDTH: the same proportion the page export of
// an X-Y plot scales by (`originPageScale.originFactor`, refFrac 1), taken at the width the Stage's default sizes are full
// size (`STAT_TEXT_REF_W`). Origin's 14 pt ticks and 16 pt titles on its 10.7 in page then come out at the Stage's own
// 16 / 19 px, so a page that kept Origin's defaults changes nothing; only a size that differs is written, into the fields the
// Axis popup (tick size on the owner axis, title size) and the Title popup (plot title font) already edit.
// Lazy only: the Origin apply body reads it.

import type { OriginFigure } from "./originFigureTypes";
import { SCREEN_TICK_PX } from "./plotTemplates";
import type { PlotView } from "./plotview";

/** The plot width, px, at which the Stage's default text is full size (`fitTickPx`). */
export const STAT_TEXT_REF_W = 900;
/** The Stage's own sizes at that width: tick labels, axis titles (3 px over the ticks) and the plot title (`StatStagePlot`). */
export const STAT_DEFAULT_PX = { tick: SCREEN_TICK_PX, title: SCREEN_TICK_PX + 3, plotTitle: 14 } as const;
/** A size outside this range is drawn at its end: smaller is unreadable, larger does not fit. The ceilings are what the export's
 *  6 in page holds without text touching (looked at, `tests/test_stat_pareto_text_export.py`): eight names under the bars touch from
 *  24 px ticks up, and a longer axis title or plot title runs out of its band. */
export const STAT_TEXT_MIN_PX = 8;
export const STAT_TEXT_MAX_PX = { tick: 22, title: 28, plotTitle: 36 } as const;

type SizedView = Pick<PlotView, "yFmt" | "axisLabelStyles" | "titleFont">;

/** `pt` points of Origin's page as px of a Stage `STAT_TEXT_REF_W` wide, or null (no page width, no size). */
function pagePx(pt: number | undefined, fig: Pick<OriginFigure, "page">, max: number): number | null {
  const p = fig.page;
  if (!pt || !(pt > 0) || !p?.resx || !(p.width > 0)) return null;
  const px = Math.round((pt / ((p.width / p.resx) * 72)) * STAT_TEXT_REF_W);
  return Number.isFinite(px) ? Math.min(max, Math.max(STAT_TEXT_MIN_PX, px)) : null;
}

/** The size fields of `view` a Pareto page's text sizes change, or null when none differs from the Stage's own sizes. */
export function paretoTextPatch(fig: Pick<OriginFigure, "page" | "pareto_text_pt">, view: SizedView): Partial<SizedView> | null {
  const pt = fig.pareto_text_pt;
  if (!pt) return null;
  const out: Partial<SizedView> = {};
  const tick = pagePx(pt.tick, fig, STAT_TEXT_MAX_PX.tick);
  if (tick !== null && tick !== STAT_DEFAULT_PX.tick) out.yFmt = { ...view.yFmt, size: tick * 0.75 }; // pt: the popup's unit (`statAxisView` reads it back x 4/3)
  const title = pagePx(pt.axis_title, fig, STAT_TEXT_MAX_PX.title);
  if (title !== null && title !== STAT_DEFAULT_PX.title) out.axisLabelStyles = { ...view.axisLabelStyles, y: { ...view.axisLabelStyles?.y, size: title } };
  const head = pagePx(pt.plot_title, fig, STAT_TEXT_MAX_PX.plotTitle);
  if (head !== null && head !== STAT_DEFAULT_PX.plotTitle) out.titleFont = { ...view.titleFont, size: head };
  return Object.keys(out).length ? out : null;
}
