// An Origin page label ("(b)", "Before") is pinned to a panel of the page (`page_notes`, F-366) and drawn by the page of
// panels only. A page that is drawn as ONE plot (its other layer is hidden in Origin, or its two layers are a double-Y
// pair) has no panel for it, so the label went without a word: say so (F-1548). Rides the Origin apply chunk.

import type { Composition } from "../lib/composition";
import type { OriginFigureEntry } from "../lib/originFigures";
import { pageLabelsFor } from "../lib/panelLayout";

/** The notice for `family`, the layers of the page just applied, or null: it has no labels, or `composition` draws it. */
export function pageLabelNotice(family: readonly OriginFigureEntry[], composition: Composition | null): string | null {
  const ids = family.map((e) => e.id);
  const shown = composition && "panels" in composition
    ? composition.panels.some((p) => (p as { sourceFigureIds?: string[] }).sourceFigureIds?.some((id) => ids.includes(id)))
    : false;
  const texts = shown ? [] : [...new Set(pageLabelsFor(ids, family).map((l) => `"${l.text}"`))];
  if (!texts.length) return null;
  const what = texts.length === 1 ? `page label ${texts[0]} is` : `page labels ${texts.join(", ")} are`;
  return `${family[0].figure.name}: ${what} not shown. Only a page of plot panels draws them.`;
}
