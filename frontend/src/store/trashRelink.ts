// Restore from Trash re-links what the delete cut (store/trashCuts.ts), as Undo would: a surviving sheet's `sheet()`
// references, and the reports, figures, graphs and Origin records that pointed at a restored dataset. A link the user
// changed since the delete is left as they set it, and counted so the restore can say so. A referrer that is itself in
// the Trash is re-linked there, so it comes back whole. Lazy, with the other restore rules.

import { formulaExtension } from "../lib/formulaExt";
import { applyCellEdit, withoutSheets } from "../lib/panelChannelCells";
import type { Dataset } from "../lib/types";
import { recomputeFormulaData } from "./computedColumns";
import type { TrashEntry } from "./trash";
import { cutsOf, type DeletedFrom, type StoredPanelCut } from "./trashCuts";
import type { AppState } from "./useApp";
import { withPlotWindowDocument } from "./windowDocuments";

/** Key order does not matter when asking "is this panel still what the delete left?". */
const canonical = (value: unknown): string =>
  JSON.stringify(value, (_k, v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v));

/** `before` without the sheets in `missing`, as the removal made it. */
const pruned = (before: StoredPanelCut, missing: ReadonlySet<string>): StoredPanelCut =>
  missing.size ? applyCellEdit(before, withoutSheets(before, missing)) : before;

/** `list` with the item `id` replaced by `fn(item)` (undefined = leave it). */
function patchOne<T extends { id: string }>(list: T[], id: string, fn: (item: T) => T | undefined): T[] {
  const i = list.findIndex((x) => x.id === id);
  const next = i < 0 ? undefined : fn(list[i]);
  if (next === undefined) return list;
  const out = [...list];
  out[i] = next;
  return out;
}

/** A panel cut again by a LATER delete remembers only what that delete found. Once `full` is being rebuilt, that later
 *  record takes back the sheets the earlier delete had removed, so restoring in any order rebuilds the whole panel. */
function widen(trash: TrashEntry[], id: string, full: StoredPanelCut, live: ReadonlySet<string>): TrashEntry[] {
  const done = new Map<DeletedFrom, DeletedFrom>();
  const wider = (from: DeletedFrom): DeletedFrom => {
    const panel = from.plotWindows.find((w) => w.id === id)?.panel;
    if (!panel || !panel.datasetIds.every((x) => full.datasetIds.includes(x))) return from;
    const has = new Set([...panel.datasetIds, ...from.ids, ...live]);
    const next = pruned(full, new Set(full.datasetIds.filter((x) => !has.has(x))));
    if (canonical(panel) !== canonical(pruned(next, new Set(next.datasetIds.filter((x) => !panel.datasetIds.includes(x)))))) return from;
    return { ...from, plotWindows: patchOne(from.plotWindows, id, (w) => ({ ...w, panel: next })) };
  };
  return trash.map((e) => {
    if (e.kind !== "dataset" || !e.from) return e;
    let next = done.get(e.from);
    if (!next) done.set(e.from, (next = wider(e.from)));
    return next === e.from ? e : { ...e, from: next };
  });
}

const sheetsRead = (d: Dataset): string[] => d.formulas?.flatMap((f) => f.sheets?.flatMap((b) => (b.id === null ? [] : [b.id])) ?? []) ?? [];

/** Every sheet() formula this restore affects, re-evaluated, sources before readers: the restored sheets' own (they
 *  were captured, or left, with the errors of that time), the readers of a restored sheet, and theirs in turn. The
 *  binding need not have changed: it may have been re-pointed while the reader sat in the Trash. */
function recomputeReaders(datasets: Dataset[], back: ReadonlySet<string>): Dataset[] {
  const due = new Set(datasets.filter((d) => sheetsRead(d).some((id) => back.has(id)) || (back.has(d.id) && sheetsRead(d).length)).map((d) => d.id));
  for (let grew = due.size > 0; grew; ) {
    grew = false;
    for (const d of datasets) {
      if (!due.has(d.id) && sheetsRead(d).some((id) => due.has(id))) {
        due.add(d.id);
        grew = true;
      }
    }
  }
  const byId = new Map(datasets.map((d) => [d.id, d]));
  const order: string[] = [];
  const seen = new Set<string>();
  const visit = (id: string): void => {
    if (!due.has(id) || seen.has(id)) return;
    seen.add(id);
    for (const source of sheetsRead(byId.get(id)!)) visit(source);
    order.push(id);
  };
  due.forEach(visit);
  return order.reduce((list, id) => {
    const run = (): Dataset[] => list.map((d) => (d.id === id ? recomputeFormulaData(d) : d));
    return formulaExtension()?.withSheetDatasets(list, run) ?? run();
  }, datasets);
}

/** `records`: the delete records of the entries this restore consumed. */
export function relink(
  before: AppState,
  after: AppState,
  records: readonly DeletedFrom[],
): { patch: Partial<AppState>; changed: number } {
  const cuts = records.flatMap(cutsOf);
  const was = new Set(before.datasets.map((d) => d.id));
  const live = new Set(after.datasets.map((d) => d.id));
  const back = new Set([...live].filter((id) => !was.has(id)));
  if (!back.size) return { patch: {}, changed: 0 };
  let { datasets, reports, figureDocs, editableFigures, plotWindows, originFigures, originFidelity, quickPlotTemplates, trash } = after;
  let changed = 0;

  /** A null binding takes the restored id back; one that names something else was re-pointed by the user. */
  const pointer = (current: string | null | undefined, to: string): boolean => {
    if (current && current !== to) changed++;
    return !current;
  };
  /** Apply to the live item, or else to the captured one in the Trash. */
  const referrer = <T extends { id: string }>(list: T[], id: string, fn: (item: T) => T | undefined, held: (e: TrashEntry) => T | undefined, put: (e: TrashEntry, item: T) => TrashEntry): T[] => {
    if (list.some((x) => x.id === id)) return patchOne(list, id, fn);
    trash = trash.map((e) => {
      const item = held(e);
      const next = item?.id === id ? fn(item) : undefined;
      return next ? put(e, next) : e;
    });
    return list;
  };

  for (const cut of cuts) {
    if (cut.t === "formula") {
      if (!back.has(cut.to)) continue;
      datasets = referrer<Dataset>(
        datasets,
        cut.id,
        (d) => {
          const i = d.formulas?.findIndex((f) => f.name === cut.name && f.expr === cut.expr) ?? -1;
          const binding = d.formulas?.[i]?.sheets?.find((b) => b.name === cut.sheet);
          if (!d.formulas || !binding) {
            changed++;
            return undefined;
          }
          if (!pointer(binding.id, cut.to)) return undefined;
          const formulas = d.formulas.map((f, k) => (k === i ? { ...f, sheets: f.sheets!.map((b) => (b === binding ? { ...b, id: cut.to } : b)) } : f));
          return { ...d, formulas };
        },
        (e) => (e.kind === "dataset" ? e.dataset : undefined),
        (e, dataset) => ({ ...e, dataset }) as TrashEntry,
      );
    } else if (cut.t === "report") {
      if (!back.has(cut.to)) continue;
      reports = referrer(reports, cut.id, (r) => (pointer(r.datasetId, cut.to) ? { ...r, datasetId: cut.to } : undefined),
        (e) => (e.kind === "report" ? e.report : undefined), (e, report) => ({ ...e, report }) as TrashEntry);
    } else if (cut.t === "figureDoc") {
      if (!back.has(cut.to)) continue;
      figureDocs = referrer(figureDocs, cut.id, (f) => (pointer(f.datasetId, cut.to) ? { ...f, datasetId: cut.to } : undefined),
        (e) => (e.kind === "figureDoc" ? e.doc : undefined), (e, doc) => ({ ...e, doc }) as TrashEntry);
    } else if (cut.t === "figure") {
      if (!back.has(cut.to)) continue;
      editableFigures = referrer(editableFigures, cut.id, (f) => (pointer(f.bindings.datasetId, cut.to) ? { ...f, bindings: { ...f.bindings, datasetId: cut.to } } : undefined),
        (e) => (e.kind === "editableFigure" ? e.document : undefined), (e, document) => ({ ...e, document }) as TrashEntry);
    } else if (cut.t === "window") {
      if (!back.has(cut.to)) continue;
      plotWindows = patchOne(plotWindows, cut.id, (w) => {
        const document = w.kind === "plot" ? w.document : undefined;
        if (!pointer(document ? document.bindings.datasetId : w.datasetId, cut.to)) return undefined;
        return document ? withPlotWindowDocument(w, { ...document, bindings: { ...document.bindings, datasetId: cut.to } }) : { ...w, datasetId: cut.to };
      });
    } else if (cut.t === "originFigure") {
      if (!back.has(cut.to)) continue;
      originFigures = patchOne(originFigures, cut.id, (f) => (pointer(f.datasetId, cut.to) ? { ...f, datasetId: cut.to } : undefined));
    } else if (cut.t === "override") {
      if (!back.has(cut.to)) continue;
      originFigures = patchOne(originFigures, cut.id, (f) => (pointer(f.sourceOverrides?.[cut.key], cut.to) ? { ...f, sourceOverrides: { ...f.sourceOverrides, [cut.key]: cut.to } } : undefined));
    } else if (cut.t === "fidelity") {
      const { entry } = cut;
      if (!entry.siblingIds.some((id) => back.has(id))) continue;
      const current = originFidelity.find((x) => x.id === entry.id);
      const siblingIds = entry.siblingIds.filter((id) => back.has(id) || current?.siblingIds.includes(id));
      originFidelity = current
        ? patchOne(originFidelity, entry.id, (x) => ({ ...x, siblingIds }))
        : [...originFidelity.slice(0, cut.index), { ...entry, siblingIds }, ...originFidelity.slice(cut.index)];
    } else if (cut.t === "panel") {
      const refs = cut.before.datasetIds;
      if (!refs.some((id) => back.has(id))) continue;
      plotWindows = patchOne(plotWindows, cut.id, (w) => {
        const now = w.panel;
        if (!now || refs.every((id) => now.datasetIds.includes(id))) return undefined;
        const held = new Set(now.datasetIds);
        if (canonical(now) !== canonical(pruned(cut.before, new Set(refs.filter((id) => !held.has(id)))))) {
          changed++;
          return undefined;
        }
        return { ...w, panel: pruned(cut.before, new Set(refs.filter((id) => !held.has(id) && !back.has(id)))) };
      });
      trash = widen(trash, cut.id, cut.before, live);
    } else if (cut.t === "template") {
      const { template } = cut;
      const book = template.scope.kind === "workbook" ? template.scope.workbookId : "";
      const returned = after.workbooks.some((w) => w.id === book) && !before.workbooks.some((w) => w.id === book);
      if (returned && !quickPlotTemplates.some((t) => t.id === template.id)) quickPlotTemplates = [...quickPlotTemplates, template];
    }
  }

  datasets = recomputeReaders(datasets, back);
  return { patch: { datasets, reports, figureDocs, editableFigures, plotWindows, originFigures, originFidelity, quickPlotTemplates, trash }, changed };
}
