// Format... on a TEXT column: read its cells as dates, times, months or weekdays and turn it into a numeric column (a text
// column is a read-only sidecar, so the numbers go in a new channel of the same name, in the file's own column order), as
// ONE undo step. The cells come from lib/columnTimePlan.ts (the same parser the typing uses); a cell it cannot read has
// already been listed and confirmed by the dialog, and is missing here. Loaded with the worksheet pane (a lazy chunk).

import { patchColumnProps, type NumberFormat } from "../lib/columnProps";
import { insertColumnEdit, newColumnName } from "../lib/worksheetColumnOps";
import { editRefusalNotice, isRederived } from "../lib/rederived";
import { resolvePendingEdit } from "./pendingEdit";
import { useApp } from "./useApp";
import { commitSteps, withColumnEdit } from "./worksheetColumns";

const get = useApp.getState;

export function convertTextColumnToTime(id: string, textName: string, cells: readonly number[], format: NumberFormat): void {
  const ds = get().datasets.find((d) => d.id === id);
  if (!ds) return;
  if (isRederived(ds)) return void get().setStatus(editRefusalNotice(ds));
  if (resolvePendingEdit(get, ds, "formatting a column", () => convertTextColumnToTime(id, textName, cells, format))) return;
  const text = ds.data.metadata?.["text_columns"] as Record<string, unknown> | undefined;
  if (!text || !Array.isArray(text[textName])) return void get().setStatus(`the text column "${textName}" is no longer in this worksheet`);
  if (cells.length > ds.data.time.length) return void get().setStatus(`"${textName}" has more rows than the sheet's numbers: it cannot become a column`);
  const base = ds.data.labels.length - (ds.formulas?.length ?? 0);
  const taken = [...ds.data.labels, String(ds.data.metadata?.["x_column_name"] ?? "")];
  const name = taken.includes(textName) ? newColumnName(taken) : textName; // the same name keeps the file's column order
  const edit = insertColumnEdit(base, base);
  commitSteps(id, "read text as dates", [
    (d) => {
      const next = withColumnEdit(d, edit, name);
      const values = next.data.values.map((row, r) => {
        const out = row.slice();
        out[base] = cells[r] ?? Number.NaN;
        return out;
      });
      const { [textName]: _gone, ...rest } = (next.data.metadata?.["text_columns"] ?? {}) as Record<string, unknown>;
      const metadata: Record<string, unknown> = { ...next.data.metadata, text_columns: rest };
      if (Object.keys(rest).length === 0) delete metadata["text_columns"];
      return [{ ...next, data: { ...next.data, values, metadata }, columnProps: patchColumnProps(next.columnProps, base, { format }) }, edit.shift];
    },
  ]);
  get().setStatus(`"${textName}" is now a ${format.kind} column (${format.pattern}) — Undo restores the text`);
}
