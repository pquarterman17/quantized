// A curve's own rows follow row edits (lib/curveRows.ts; ROW_RANGE_CONTRACT 3.2): positions, so insert and delete move them as
// they move a plot window, sort leaves them (the status line says so through `store/rowRangeShift`), and a sheet whose rows were
// REPLACED clears them. The focused plot's live styles and every other window of the worksheet are mapped; the caller records its
// own undo step first, whose snapshot holds both.

import { rowRangeLabel, type RowRange } from "../lib/rowRange";
import { shiftCurveRows } from "../lib/curveRows";
import type { SeriesStyle } from "../lib/types";
import { useApp } from "./useApp";
import { plotWindowDatasetId, plotWindowView, syncPlotWindow } from "./windowDocuments";

type Styles = Record<number, SeriesStyle>;
type Shift = (range: RowRange) => RowRange & { was?: string };

/** `styles` with every curve's rows moved by `shift`; the same object when none has rows. A curve whose rows were all deleted draws
 *  every row again (`lost` names what it was). */
function moved(styles: Styles, shift: Shift, lost: string[]): Styles {
  if (!Object.values(styles).some((st) => st?.rows)) return styles;
  const out: Styles = { ...styles };
  for (const [key, st] of Object.entries(styles)) {
    if (!st?.rows) continue;
    const next = shiftCurveRows(st.rows, shift);
    if (!next) {
      lost.push(rowRangeLabel({ from: st.rows.from ?? 0, to: st.rows.to ?? st.rows.from ?? 0 }));
      const { rows: _gone, ...rest } = st;
      void _gone;
      out[Number(key)] = rest;
    } else out[Number(key)] = { ...st, rows: next };
  }
  return out;
}

/** Move the curve rows of every plot of worksheet `datasetId` by `shift`. */
export function mapCurveRows(datasetId: string, shift: Shift, said = (lost: string[]) => `${lost.join(", ")} no longer exist${lost.length === 1 ? "s" : ""}: the curve's own rows were cleared`): void {
  const app = useApp.getState();
  const lost: string[] = [];
  const live = app.activeId === datasetId ? moved(app.seriesStyles, shift, lost) : app.seriesStyles;
  const windows = app.plotWindows.map((w) => {
    if (w.kind !== "plot" || w.id === app.focusedWindowId || plotWindowDatasetId(w) !== datasetId) return w;
    const view = plotWindowView(w);
    const next = moved(view.seriesStyles, shift, lost);
    return next === view.seriesStyles ? w : syncPlotWindow(w, { ...view, seriesStyles: next });
  });
  if (live === app.seriesStyles && windows.every((w, i) => w === app.plotWindows[i])) return;
  useApp.setState({ ...(live === app.seriesStyles ? {} : { seriesStyles: live }), plotWindows: windows });
  if (lost.length) app.setStatus(said(lost));
}

/** How many curves of worksheet `datasetId` hold rows of their own (a sort leaves them by position: the status line counts them). */
export function curveRowsCount(datasetId: string): number {
  const app = useApp.getState();
  const own = (styles: Styles) => Object.values(styles).filter((st) => st?.rows).length;
  const others = app.plotWindows.filter((w) => w.kind === "plot" && w.id !== app.focusedWindowId && plotWindowDatasetId(w) === datasetId).reduce((n, w) => n + own(plotWindowView(w).seriesStyles), 0);
  return others + (app.activeId === datasetId ? own(app.seriesStyles) : 0);
}
