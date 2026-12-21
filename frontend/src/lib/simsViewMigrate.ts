// SAVED VIEWS OF A SIMS SHEET FROM BEFORE ITS SPARSE ELEMENTS SHOWED THEIR POINTS (#1932), migrated where they are read.
//
// A new view of a sheet whose elements have their own depths opens with markers on every element with few measured points
// (`store/windowDefaults`, `lib/measuredRows.sparseChannels`): a line alone hides where the points are. That default is applied
// when a view is CREATED, so a graph window or a Library figure saved before it reopened as a bare line. `parseWorkspace` passes
// every saved plot window and editable figure through here: such a curve gets `marker: true`.
//
// The user's own styling always wins. Only a curve whose style has NO marker choice is touched (`marker` absent); `marker: false`
// (the curve was switched to a line) and every other field (colour, width, symbol, rows...) are kept exactly. The drawing through
// each element's measured points needs no migration: it is read from the sheet's `sims_own_depths` record at render time. A sheet
// saved without that record (imported before the record existed) cannot say which rows were measured, so nothing is changed.
// Idempotent: a migrated record is left alone the second time.

import type { FigureDocument } from "./figureDocument";
import { sparseChannels } from "./measuredRows";
import type { PlotWindow } from "./plotview";
import { withMigratedDocument } from "./windowDocumentPersistence";
import type { SeriesStyle } from "./seriesStyleTypes";
import type { Dataset, DataStruct } from "./types";

type Styles = Record<number, SeriesStyle>;

/** `styles` with `marker: true` on each sparse SIMS element that has no marker choice, or the same object when none needs it. */
export function withSparseMarkers(styles: Styles | undefined, data: DataStruct | null | undefined): Styles | undefined {
  let out: Styles | undefined;
  for (const c of sparseChannels(data)) {
    const style = styles?.[c];
    if (style && style.marker !== undefined) continue; // the user's own choice
    out ??= { ...(styles ?? {}) };
    out[c] = { ...style, marker: true };
  }
  return out ?? styles;
}

const sheetOf = (doc: FigureDocument | undefined, datasetId: string | null, byId: ReadonlyMap<string, Dataset>): DataStruct | null =>
  doc?.data.mode === "frozen" ? (doc.data.snapshot ?? null) : datasetId ? (byId.get(datasetId)?.data ?? null) : null;

function migrateDocument(doc: FigureDocument, data: DataStruct | null): FigureDocument {
  const styles = withSparseMarkers(doc.plot.view.seriesStyles, data);
  return styles === doc.plot.view.seriesStyles ? doc : { ...doc, plot: { ...doc.plot, view: { ...doc.plot.view, seriesStyles: styles ?? {} } } };
}

/** A saved editable figure (Library), migrated against its own sheet. */
export function migrateSimsFigure(doc: FigureDocument, datasets: readonly Dataset[]): FigureDocument {
  const byId = new Map(datasets.map((d) => [d.id, d]));
  return migrateDocument(doc, sheetOf(doc, doc.bindings.datasetId, byId));
}

/** Saved plot windows, migrated against each window's sheet: the live view and its canonical document stay in step. */
export function migrateSimsWindows(windows: PlotWindow[], datasets: readonly Dataset[]): PlotWindow[] {
  const byId = new Map(datasets.map((d) => [d.id, d]));
  return windows.map((w) => {
    if (w.kind !== "plot") return w;
    const data = sheetOf(w.document, w.datasetId, byId);
    const styles = withSparseMarkers(w.view.seriesStyles, data);
    const migrated = withMigratedDocument(w, (doc) => migrateDocument(doc, data)); // the canonical document (its write seam)
    return styles === w.view.seriesStyles ? migrated : { ...migrated, view: { ...w.view, seriesStyles: styles ?? {} } };
  });
}
