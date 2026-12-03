// A violin LAYER of a multi-layer Origin page as the Stat stage reads it (F-560). The importer marks it
// (`figure.stat_layer`: kind, book, plotted columns); the picks come from the SAME `figureStatState` the page's full-page
// Statistics view uses, so a panel and that view cannot differ in groups, value column, axis range or ticks. LAZY.

import { figureStatState } from "./originFigureSelection";
import type { StatPicks } from "./plotviewSanitize";
import type { Dataset, OriginCurve, OriginFigure } from "./types";

/** The Stat picks of `fig`'s violin layer over `ds` (its book), or null when `fig` is no such layer or `ds` is another book:
 *  a layer that cannot be read is never drawn on a guess. */
export function statLayerPicks(fig: OriginFigure, ds: Dataset | undefined): StatPicks | null {
  const layer = fig.stat_layer;
  if (!layer || !ds || String((ds.data.metadata ?? {}).origin_book ?? "") !== layer.book) return null;
  const curves = layer.ys.map((y) => ({ book: layer.book, x: "", y, plotType: layer.kind }) as OriginCurve);
  const state = figureStatState({ ...fig, curves }, ds);
  return state.statMode && state.statPicks?.mode === layer.kind ? state.statPicks : null;
}
