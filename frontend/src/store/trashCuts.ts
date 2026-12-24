// What removing datasets CUT in the things that stayed (store/removeDatasets.removeDatasetsPatch), derived from the
// record each delete files with its Trash entries (DeletedFrom). Lazy, with the other restore rules
// (store/trashRelink.ts re-applies the cuts); the delete itself only keeps references.

import type { QuickPlotTemplate } from "../lib/quickPlotTemplates";
import type { PlotWindow } from "../lib/plotview";
import type { Dataset } from "../lib/types";
import type { OriginFidelityEntry } from "../lib/originFidelity";
import type { AppState } from "./useApp";

export type DeletedFrom = Pick<
  AppState,
  "reports" | "figureDocs" | "editableFigures" | "plotWindows" | "originFigures" | "originFidelity" | "quickPlotTemplates"
> & {
  /** The sheets this delete removed. */
  ids: readonly string[];
  /** Every sheet as it stood: identity, workbook and formula links only. */
  datasets: readonly Pick<Dataset, "id" | "workbookId" | "formulas">[];
};

export type StoredPanelCut = NonNullable<PlotWindow["panel"]>;

export type TrashCut =
  /** A `sheet()` binding of formula column `name` on worksheet `id`. */
  | { t: "formula"; id: string; name: string; expr: string; sheet: string; to: string }
  /** The one dataset a report, publication figure, editable figure, graph window or Origin figure pointed at. */
  | { t: "report" | "figureDoc" | "figure" | "window" | "originFigure"; id: string; to: string }
  | { t: "override"; id: string; key: string; to: string }
  | { t: "fidelity"; entry: OriginFidelityEntry; index: number }
  | { t: "panel"; id: string; before: StoredPanelCut }
  | { t: "template"; template: QuickPlotTemplate };

export function cutsOf(s: DeletedFrom): TrashCut[] {
  const ids = new Set(s.ids);
  const cuts: TrashCut[] = [];
  for (const d of s.datasets) {
    if (ids.has(d.id)) continue; // it goes too, and is captured whole
    for (const f of d.formulas ?? []) {
      for (const b of f.sheets ?? []) {
        if (b.id !== null && ids.has(b.id)) cuts.push({ t: "formula", id: d.id, name: f.name, expr: f.expr, sheet: b.name, to: b.id });
      }
    }
  }
  const one = (t: "report" | "figureDoc" | "figure" | "window" | "originFigure", id: string, to: string | null | undefined): void => {
    if (to && ids.has(to)) cuts.push({ t, id, to });
  };
  for (const r of s.reports) one("report", r.id, r.datasetId);
  for (const f of s.figureDocs) one("figureDoc", f.id, f.datasetId);
  for (const f of s.editableFigures) one("figure", f.id, f.bindings.datasetId);
  for (const w of s.plotWindows) {
    const bound = w.kind === "plot" ? w.document?.bindings.datasetId : undefined;
    one("window", w.id, bound && ids.has(bound) ? bound : w.datasetId);
    if (w.panel?.datasetIds.some((id) => ids.has(id))) {
      cuts.push({ t: "panel", id: w.id, before: w.panel });
    }
  }
  for (const f of s.originFigures) {
    one("originFigure", f.id, f.datasetId);
    for (const [key, to] of Object.entries(f.sourceOverrides ?? {})) if (ids.has(to)) cuts.push({ t: "override", id: f.id, key, to });
  }
  s.originFidelity.forEach((entry, index) => {
    if (entry.siblingIds.some((id) => ids.has(id))) cuts.push({ t: "fidelity", entry, index });
  });
  for (const template of s.quickPlotTemplates) {
    if (template.scope.kind !== "workbook") continue;
    const { workbookId } = template.scope;
    const members = s.datasets.filter((d) => d.workbookId === workbookId);
    if (members.length && members.every((d) => ids.has(d.id))) cuts.push({ t: "template", template });
  }
  return cuts;
}
