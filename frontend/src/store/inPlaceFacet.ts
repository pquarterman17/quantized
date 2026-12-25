// Type-in-place editing of a facet panel's title on the Statistics stage (plans/OBJECT_EDITOR_CONTRACT.md, "In-place text"). A
// panel is titled by its level of the facet column, so renaming it renames THAT LEVEL in the column's level table, the edit the
// tick labels and the Level order panel make (`store/levelRename`: one undo step, the row codes and the data cells untouched).
// Only a column with a level table of its own has a level to rename; the rest say where the names come from.

import { categoryLevels, resolveCategoryLabels } from "../lib/barlayout";
import { TEXT_FACET_BASE } from "../lib/textFacet";
import type { DataStruct } from "../lib/types";
import { onLoadFailure, runLazy } from "../lib/runLazy";
import { openInPlaceText } from "./inPlaceText";
import { toast } from "./toasts";

/** What a panel title's level is looked up from: the dataset and its facet column. */
export type FacetSource = { datasetId: string; col: number; data: DataStruct };

export const FACET_NOTICE = "Only the levels of one categorical column are renamed on the graph. Use the Level order panel for this facet.";

/** The code of the level of `col` that panel `label` stands for, or null when the column has no such level to rename. */
export function facetLevelCode(data: DataStruct, col: number, label: string): number | null {
  if (col < 0 || col >= TEXT_FACET_BASE) return null;
  const levels = categoryLevels(data, col);
  const i = resolveCategoryLabels(data, col, levels).indexOf(label);
  return i < 0 ? null : levels[i];
}

/** Double-click on the panel title element `el`, whose text is `label`. */
export function editFacetTitle(el: Element, label: string, src: FacetSource | null | undefined): void {
  const code = src ? facetLevelCode(src.data, src.col, label) : null;
  if (!src || code === null) {
    toast(FACET_NOTICE, "info");
    return;
  }
  const r = el.getBoundingClientRect();
  const cs = el.ownerDocument.defaultView?.getComputedStyle(el);
  openInPlaceText({
    box: { left: r.left, top: r.top, width: r.width, height: r.height },
    text: label,
    label: `Name of facet level ${label}`,
    font: { family: cs?.fontFamily, size: cs ? parseFloat(cs.fontSize) : undefined, weight: cs?.fontWeight, italic: cs?.fontStyle === "italic", color: cs?.color },
    onCommit: (typed) => void runLazy("Renaming the level…", () => import("./levelRename")).then((m) => m.renameLevel(src.datasetId, src.col, code, typed), onLoadFailure),
  });
}
