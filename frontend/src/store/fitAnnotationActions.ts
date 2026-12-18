// The store-side steps of Curve Fit's "Result on graph" annotation (kept out of
// the React hook so components make no imperative store calls for it).

import { fitLabelPlaceWrapped, labelShare } from "../lib/fitLabelWrap";
import type { LabelCorner } from "../lib/fitLabelPlace";
import type { FitAnnotationOptions } from "../lib/fitAnnotationOptions";
import { clearFitAnnotationLink, fitAnnotationLinkIds, getFitAnnotationLink, setFitAnnotationLink } from "./fitAnnotationLinks";
import { tableBoxes } from "./fitTableLinks";
import { useApp } from "./useApp";

/** Top-left of the page, as canvas fractions (x right, y down). */
const PAGE_X = 0.05;
const PAGE_Y = 0.1;

/** Rewrite an annotation's text as a derived update: no undo step. */
export function writeAnnotationText(id: string, text: string): void {
  useApp.setState((s) => ({ annotations: s.annotations.map((a) => (a.id === id ? { ...a, text } : a)) }));
}

/** Add the annotation (one undo step) and link it to `fitId`. */
export function addFitAnnotation(fitId: string, wraps: readonly { lineMax: number; text: string }[], opts: FitAnnotationOptions, data?: { x: readonly number[]; y: readonly number[] }): void {
  void useApp.getState().withHistoryBatch("add fit to graph", (token) => {
    const s = useApp.getState();
    // Where the label covers no data: the widest wrap with a free spot (data coordinates: the same spot on screen and in the
    // export), else the least covered one; no data = the page's top left at the default wrap.
    const placed = data ? fitLabelPlaceWrapped(data.x, data.y, wraps.map((w) => w.text), fitLabelCorners(), tableBoxes()) : null;
    const { text, lineMax } = wraps[placed?.index ?? 0]!;
    const place = placed?.place ?? null;
    const id = s.addAnnotation(place?.x ?? PAGE_X, place?.y ?? PAGE_Y, text, token);
    s.updateAnnotation(id, place ? { dot: false, corner: place.corner } : { anchor: "page", dot: false, corner: true }, token);
    setFitAnnotationLink(fitId, { annotationId: id, opts, written: [text], fresh: text, lineMax, ...(place ? { placed: { x: place.x, y: place.y } } : {}) });
    return Promise.resolve();
  });
}

/** Delete the linked annotation (undoable) and forget the link. */
export function removeFitAnnotation(fitId: string): void {
  const cur = getFitAnnotationLink(fitId);
  if (cur) useApp.getState().removeAnnotation(cur.annotationId);
  clearFitAnnotationLink(fitId);
}

const OUT_OF_DATE = "  (out of date)";

/** A fit of `prefix`'s dataset has no current result (removed, or back to a guess):
 *  mark each of its annotations out of date, unless the user edited the text. */
export function markFitAnnotationsOutOfDate(prefix: string): void {
  const annotations = useApp.getState().annotations;
  for (const id of fitAnnotationLinkIds()) {
    if (!id.startsWith(prefix)) continue;
    const link = getFitAnnotationLink(id);
    const ann = link && annotations.find((a) => a.id === link.annotationId);
    if (!link || !ann || !link.written.includes(ann.text)) continue;
    const want = `${link.fresh}${OUT_OF_DATE}`;
    if (ann.text === want) continue;
    writeAnnotationText(ann.id, want);
    setFitAnnotationLink(id, { ...link, written: [...link.written, want] });
  }
}

/** Overwrite a hand edit with the generated text again (one undo step). */
export function replaceFitAnnotationText(fitId: string, text: string): void {
  const cur = getFitAnnotationLink(fitId);
  if (!cur) return;
  useApp.getState().recordHistory("replace fit annotation text");
  writeAnnotationText(cur.annotationId, text);
  setFitAnnotationLink(fitId, { ...cur, fresh: text, written: [...cur.written, text] });
}

/** What a fit label keeps once a results table is on the graph (the equation and R²): the table being
 *  placed now will shrink the label to this, so it is the room the label takes from then on. */
const afterTable = (text: string): string =>
  text.split("\n").filter((l) => !l.includes(" ± ") && !/^N = /.test(l)).join("\n") || text;

/** The corner and the share of the plot of each fit-result label on the graph (a narrow label takes little room). */
export function fitLabelBoxes(): { x: number; y: number; corner: LabelCorner; w: number; h: number }[] {
  const notes = useApp.getState().annotations;
  const out: { x: number; y: number; corner: LabelCorner; w: number; h: number }[] = [];
  for (const id of fitAnnotationLinkIds()) {
    const n = notes.find((a) => a.id === getFitAnnotationLink(id)?.annotationId);
    if (n && n.corner !== undefined && n.anchor !== "page") out.push({ x: n.x, y: n.y, corner: n.corner as LabelCorner, ...labelShare(afterTable(n.text)) });
  }
  return out;
}

/** Corners of the data box that fit-result labels already occupy (a label's whole top or bottom half). */
export function fitLabelCorners(): LabelCorner[] {
  const notes = useApp.getState().annotations;
  const out: LabelCorner[] = [];
  for (const id of fitAnnotationLinkIds()) {
    const c = notes.find((n) => n.id === getFitAnnotationLink(id)?.annotationId)?.corner;
    if (c === true || c === "tr") out.push(true, "tr");
    else if (c === "bl" || c === "br") out.push("bl", "br");
  }
  return out;
}
