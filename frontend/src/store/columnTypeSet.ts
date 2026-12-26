// Change the type of worksheet columns (W13): Number, Text, or Text and numbers. One undo step; the exact numbers come
// back with it (the history snapshot holds the doubles, not the text the grid showed). Lazy: the column menu loads it.
// What the change does to every cell is planned and confirmed in components/Stage/worksheet/columnTypeDialog.ts.

import { keptRefusal } from "../lib/columnFormulas";
import { noteCellEdit } from "../lib/api/datasetCache";
import { patchColumnProps } from "../lib/columnProps";
import { columnTypeOf, type ColumnType } from "../lib/cellText";
import { complexBase, realLabel } from "../lib/complexColumn";
import { convertColumnData, type ConvertOptions } from "../lib/columnTypeData";
import { editRefusalNotice, isRederived } from "../lib/rederived";
import { PROTECTED_NOTICE } from "../lib/sheetProtection";
import { categoricalLevels } from "../lib/categorical";
import type { Dataset } from "../lib/types";
import { resolvePendingEdit } from "./pendingEdit";
import { recompute } from "./recompute";
import { useApp } from "./useApp";

const get = useApp.getState;

export const TYPE_LABELS: Record<ColumnType, string> = { number: "Number", text: "Text", mixed: "Text and numbers", complex: "Complex" };

/** Why `cols` of `ds` cannot change type, or null. */
export function typeRefusal(ds: Dataset, cols: readonly number[]): string | null {
  if (ds.protectedSheet) return PROTECTED_NOTICE;
  if (isRederived(ds)) return editRefusalNotice(ds);
  const base = ds.data.labels.length - (ds.formulas?.length ?? 0);
  for (const c of cols) {
    if (c < 0) return "the X column keeps its type";
    if (c >= base) return "a computed column follows its formula";
    if (categoricalLevels(ds.data, c)) return `"${ds.data.labels[c]}" is a category column: use Recode`;
  }
  return keptRefusal(ds, cols, "changing its type");
}

/** Make `cols` of dataset `id` columns of type `to`. Returns how many changed type. */
export function setColumnsType(id: string, cols: readonly number[], to: ColumnType, o: (col: number, ds: Dataset) => ConvertOptions): number {
  const ds = get().datasets.find((d) => d.id === id);
  if (!ds) return 0;
  const why = typeRefusal(ds, cols);
  if (why) {
    get().setStatus(`type not changed: ${why}`, "danger");
    return 0;
  }
  if (resolvePendingEdit(get, ds, "changing a column type", () => void setColumnsType(id, cols, to, o))) return 0;
  const todo = cols.filter((c) => columnTypeOf(ds, c) !== to);
  if (todo.length === 0) return 0;
  get().recordHistory("column type");
  useApp.setState((s) => ({
    datasets: s.datasets.map((d) => {
      if (d.id !== id) return d;
      let data = d.data;
      let props = d.columnProps;
      for (const c of todo) {
        const was = columnTypeOf({ data, columnProps: props }, c);
        data = convertColumnData(data, c, was, to, o(c, d));
        if (to === "complex" || was === "complex") {
          // The channel IS the real part, so its label says so: Re(Z) for the complex column Z, and Z again when it is not complex.
          const base = complexBase(data.labels[c]);
          data = { ...data, labels: data.labels.map((l, k) => (k === c ? (to === "complex" ? realLabel(base) : base) : l)) };
        }
        props = patchColumnProps(props, c, { type: to === "number" ? undefined : to });
      }
      let next: Dataset = { ...d, data, columnProps: props, peakTable: undefined };
      if ((d.formulas?.length || d.colFormulas) && data !== d.data) next = recompute(next);
      noteCellEdit(d.data, next.data);
      return next;
    }),
  }));
  get().touchDataset(id);
  // What the plot does with it: a Text column cannot be drawn, and text cells of a Text and numbers column are left out.
  // The status line says so (the legend row of a Text curve says it too: components/Stage/PlotLegend.tsx).
  const { xKey, yKeys } = get();
  const drawn = todo.filter((c) => c === xKey || yKeys === null || yKeys.includes(c));
  const names = drawn.map((c) => `"${ds.data.labels[c]}"`).join(", ");
  const plotNote =
    drawn.length === 0 || to === "number"
      ? ""
      : to === "text"
        ? `; ${names} is text and no longer drawn in the graph`
        : `; the text cells of ${names} are left out of the graph`;
  get().setStatus(`${todo.length === 1 ? `"${ds.data.labels[todo[0]]}"` : `${todo.length} columns`} is now ${TYPE_LABELS[to]} (Undo restores the numbers exactly)${plotNote}`, plotNote ? "warn" : "ok");
  return todo.length;
}
