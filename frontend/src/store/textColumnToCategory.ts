// "Set as category..." on a TEXT column: the text column is a read-only sidecar, so its levels go in a new categorical channel of
// the same name, in the file's own column order, and the sidecar entry goes (one undo step brings the text back). The channel's
// codes follow the chosen order, so the order shows everywhere at once; "Reorder levels..." changes it later. Loaded with the
// worksheet pane (a lazy chunk).

import { categoryFromText, type CategoryOrder } from "../lib/categoryFromText";
import { editRefusalNotice, isRederived } from "../lib/rederived";
import { insertColumnEdit, newColumnName } from "../lib/worksheetColumnOps";
import { resolvePendingEdit } from "./pendingEdit";
import { useApp } from "./useApp";
import { commitSteps, withColumnEdit } from "./worksheetColumns";

const get = useApp.getState;

/** The text cells of sidecar column `textName` of dataset `id`, or null. */
export function textCellsOf(id: string, textName: string): string[] | null {
  const raw = get().datasets.find((d) => d.id === id)?.data.metadata?.["text_columns"] as Record<string, unknown> | undefined;
  return raw && Array.isArray(raw[textName]) ? (raw[textName] as unknown[]).map((c) => (c == null ? "" : String(c))) : null;
}

/** Say why nothing was done. */
function refuse(why: string): null {
  get().setStatus(why);
  return null;
}

/** Returns the new channel's index, or null when refused (the status line says why). */
export function convertTextColumnToCategory(id: string, textName: string, order: CategoryOrder): number | null {
  const ds = get().datasets.find((d) => d.id === id);
  if (!ds) return null;
  if (isRederived(ds)) return refuse(editRefusalNotice(ds));
  if (resolvePendingEdit(get, ds, "setting a column as a category", () => void convertTextColumnToCategory(id, textName, order))) return null;
  const cells = textCellsOf(id, textName);
  if (!cells) return refuse(`the text column "${textName}" is no longer in this worksheet`);
  if (cells.length > ds.data.time.length) return refuse(`"${textName}" has more rows than the sheet's numbers: it cannot become a column`);
  const made = categoryFromText(ds.data.time.map((_, r) => cells[r] ?? ""), order);
  if (made.levels.length === 0) return refuse(`"${textName}" has no text in it: nothing to make categories of`);
  const base = ds.data.labels.length - (ds.formulas?.length ?? 0);
  const taken = [...ds.data.labels, String(ds.data.metadata?.["x_column_name"] ?? "")];
  const name = taken.includes(textName) ? newColumnName(taken) : textName; // the same name keeps the file's column order
  const edit = insertColumnEdit(base, base);
  commitSteps(id, "set text as category", [
    (d) => {
      const next = withColumnEdit(d, edit, name);
      const values = next.data.values.map((row, r) => {
        const out = row.slice();
        out[base] = made.codes[r] ?? Number.NaN;
        return out;
      });
      const { [textName]: _gone, ...rest } = (next.data.metadata?.["text_columns"] ?? {}) as Record<string, unknown>;
      const metadata: Record<string, unknown> = { ...next.data.metadata, text_columns: rest };
      if (Object.keys(rest).length === 0) delete metadata["text_columns"];
      return [{ ...next, data: { ...next.data, values, metadata, cat_levels: { ...next.data.cat_levels, [base]: made.levels } } }, edit.shift];
    },
  ]);
  get().setStatus(`"${textName}" is now a category column with ${made.levels.length} level${made.levels.length === 1 ? "" : "s"} — Undo restores the text`);
  return base;
}
