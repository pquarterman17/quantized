// Marks a graph's export request when its plot title is the one its Origin page came with (`overrides.title_imported`): the export then makes
// room for a title its layout pushed off the page (`calc/figure_title_settle.py`, F-1614). A title the user typed is sent as before.

import type { FigureSpec } from "./api/figures";
import { figureLayerFamily, type OriginFigureEntry } from "./originFigures";

/** `pageId`: the page the exported window shows (`PlotWindow.pageId`). */
export function withImportedTitle(spec: FigureSpec, pageId: string, figures: OriginFigureEntry[]): FigureSpec {
  const entry = spec.title ? figures.find((f) => f.id === pageId) : undefined;
  const mine = entry && figureLayerFamily(entry, figures).some((m) => m.figure.plot_title?.trim() === spec.title?.trim());
  return mine ? { ...spec, overrides: { ...spec.overrides, title_imported: true } } : spec;
}
