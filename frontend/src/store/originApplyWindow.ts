// The row window of an imported Origin page (F-480): Origin plots rows i to j of a column, and a page whose curves
// all share one such window opens with `PlotView.rowRange` set to it (ROW_RANGE_CONTRACT 3.3), so the plot draws the
// rows Origin does. The backend (`opju_curve_window.py`) states `OriginFigure.row_range` only for a page that stays ONE
// figure, on one sheet, with no stat or filtered curve.
//
// Applying a window is all or nothing: the plot's own rule is "a range past the sheet is not applied and every row
// draws" (lib/plotRowWindow), which for an imported page would draw rows Origin does not. So every case this cannot
// honour REFUSES, and the page opens empty with the reason (the same fail-closed stance as an unresolved curve).
// Lazy with its only importer, `store/originApplyRun`.

import { rowRangeRefusal, type RowRange } from "../lib/rowRange";
import type { Dataset, OriginFigure } from "../lib/types";

export interface FigureWindow {
  rowRange?: RowRange;
  refusal?: string;
}

/** Does the sheet's own X hold a number in the window? A text X has none: the plain stage draws no point of it, and a plot
 *  that looks empty must say why. (The overlay of a page with several X columns reads each curve's own X: this only
 *  refuses more, never draws a wrong row.) */
function hasX(ds: Dataset, range: RowRange): boolean {
  return ds.data.time.slice(range.from, range.to + 1).some((v) => Number.isFinite(v));
}

/** The one window of a double-Y / top-X pair: its layers draw as ONE overlay, so they must state the same window (or none). */
export function pairWindow(figs: OriginFigure[], ds: Dataset | undefined): FigureWindow {
  const [first, ...rest] = figs;
  if (!first) return {};
  const same = rest.every((f) => JSON.stringify(f.row_range ?? null) === JSON.stringify(first.row_range ?? null));
  return same ? figureWindow(first, ds, false) : { refusal: `${first.name}: the layers of this page plot different row ranges, which one overlay cannot draw — showing one layer, not guessed` };
}

/** The window `fig` states and whether it can be applied to `ds`, the dataset the plain apply stages.
 *  `ownX`: a curve draws against its recorded X through the overlay, which has no window. */
export function figureWindow(fig: OriginFigure, ds: Dataset | undefined, ownX: boolean): FigureWindow {
  const win = fig.row_range;
  if (!win) return {};
  const range: RowRange = { from: win.from, to: win.to };
  const why = !ds
    ? "its worksheet was not imported"
    : ds.pending != null
      ? "its worksheet has not finished loading"
      : ownX
        ? "a curve is drawn against its own X column, which has no row window"
        : (fig.curves ?? []).some((c) => c.rowFilter)
          ? "a worksheet filter and a row range apply together"
          : rowRangeRefusal(range, ds.data.time.length) ?? (hasX(ds, range) ? null : "its X column holds no number in those rows (text categories)");
  return why ? { refusal: `${fig.name}: Origin plots only ${win.from + 1}-${win.to + 1} of its rows, which cannot be drawn here (${why}) — left empty, not guessed` } : { rowRange: range };
}
