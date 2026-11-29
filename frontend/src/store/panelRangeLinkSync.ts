// Panel row windows that FOLLOW a named range (ROW_RANGE_CONTRACT 3.6 P2 + 5.2). A spatial panel's window is a `RowRange`
// under `PlotView.panelRowRanges[key]`; one with `named` set is a live link whose `from` and `to` are a cache of what the
// name covers now, re-read here exactly as `store/rangeLinkSync` re-reads the plot's window (`lib/rangeLink.resolveRangeLink`).
// The panel's sheet is the one its key names (`panelRowRanges.keyIsOnSheet`): a named range on another sheet refuses, never
// widening. A row edit shifts the named range itself, and `panelRowRangeShift` leaves a link alone, so the cache follows.
// Lazy: imported by `store/rangeLinkSync` and the panel popup's setter only.

import { keyIsOnSheet, plainRange, type PanelRowRanges } from "../lib/panelRowRanges";
import { resolveRangeLink, sameLink } from "../lib/rangeLink";
import type { FigureDocument } from "../lib/figureDocument";
import { plotWindowView, syncPlotWindow } from "./windowDocuments";
import type { AppState } from "./useApp";

const links = (ranges: PanelRowRanges | undefined): [string, PanelRowRanges[string]][] =>
  ranges && typeof ranges === "object" ? Object.entries(ranges).filter(([, r]) => !!plainRange(r).named) : [];

/** A LIVE saved figure's panel windows. A FROZEN document holds its data snapshot, and its cached rows index THAT snapshot,
 *  so it never follows (ROW_RANGE_CONTRACT 3.3, as `store/rangeLinkSync`'s `figureRange`). Optional chaining: a partial
 *  document (an older file, a test fixture) holds no link. */
const figurePanels = (d: FigureDocument): PanelRowRanges | undefined => (d?.data?.mode === "frozen" ? undefined : d?.plot?.view?.panelRowRanges);

/** Is any panel window (the live view's, another window's saved one, or a saved figure's) following a named range? */
export const hasPanelLinks = (s: AppState): boolean =>
  links(s.panelRowRanges).length > 0 ||
  s.plotWindows.some((w) => w.kind === "plot" && w.id !== s.focusedWindowId && links(plotWindowView(w).panelRowRanges).length > 0) ||
  s.editableFigures.some((d) => links(figurePanels(d)).length > 0);

/** `ranges` with every link re-read against the live named ranges and sheets, or the same object when nothing changed. A key
 *  whose sheet is gone is left as it is (the stage drops a window whose panel is gone). */
function reread(ranges: PanelRowRanges, s: AppState): PanelRowRanges {
  let next = ranges;
  for (const [key, held] of links(ranges)) {
    const sheet = s.datasets.filter((d) => keyIsOnSheet(key, d.id)).sort((a, b) => b.id.length - a.id.length)[0];
    const link = plainRange(held);
    if (!sheet || !link.named) continue;
    const now = resolveRangeLink(link.named, sheet.id, s.namedRanges, s.datasets, link.namedAs);
    if (sameLink(link, now)) continue;
    if (next === ranges) next = { ...ranges };
    next[key] = now;
  }
  return next;
}

/** The state patch that brings every panel link current (empty when none changed). */
export function panelLinksPatch(s: AppState): Partial<AppState> {
  const patch: Partial<AppState> = {};
  if (s.panelRowRanges) {
    const live = reread(s.panelRowRanges, s);
    if (live !== s.panelRowRanges) patch.panelRowRanges = live;
  }
  const windows = s.plotWindows.map((w) => {
    if (w.kind !== "plot" || w.id === s.focusedWindowId) return w;
    const view = plotWindowView(w);
    if (!links(view.panelRowRanges).length) return w;
    const next = reread(view.panelRowRanges!, s);
    return next === view.panelRowRanges ? w : syncPlotWindow(w, { ...view, panelRowRanges: next });
  });
  if (windows.some((w, i) => w !== s.plotWindows[i])) patch.plotWindows = windows;
  const figures = s.editableFigures.map((d) => {
    const held = figurePanels(d);
    if (!held || !links(held).length) return d;
    const next = reread(held, s);
    return next === held ? d : { ...d, plot: { ...d.plot, view: { ...d.plot.view, panelRowRanges: next } } };
  });
  if (figures.some((d, i) => d !== s.editableFigures[i])) patch.editableFigures = figures;
  return patch;
}
