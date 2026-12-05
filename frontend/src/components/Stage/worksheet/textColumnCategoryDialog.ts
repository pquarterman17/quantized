// "Set as category..." on a text column: choose the order of the levels, with the result shown, then make the category column
// (store/textColumnToCategory.ts, one undo step). Reorder levels... changes the order afterwards, one level at a time.

import { categoryFromText, type CategoryOrder } from "../../../lib/categoryFromText";
import { noteDialog } from "../../../lib/dialogReopen";
import { MAX_CATEGORIES } from "../../../lib/catLevels";
import { isRederived } from "../../../lib/rederived";
import type { Dataset } from "../../../lib/types";
import { convertTextColumnToCategory, textCellsOf } from "../../../store/textColumnToCategory";
import { askParams } from "../../overlays/ParamDialog";

const ORDERS: Record<string, CategoryOrder> = { "Alphabetical (2 before 10)": "alphabetical", "As they first appear in the rows": "appearance" };

/** The "Set as category…" entry of a text column's menu: a direct-import text column (`metadata.text_columns`) of a sheet that can be edited. */
export function textColumnCategoryItems(ds: Dataset, textName: string): { label: string; title: string; run: () => void }[] {
  const raw = ds.data.metadata?.["text_columns"] as Record<string, unknown> | undefined;
  if (isRederived(ds) || !Array.isArray(raw?.[textName])) return [];
  return [{ label: "Set as category…", title: "Turn this text column into a category column: choose the order of its levels", run: () => void textColumnCategoryDialog(ds, textName) }];
}

async function textColumnCategoryDialog(ds: Dataset, textName: string): Promise<void> {
  noteDialog("Set as category", ds, [], (d) => textColumnCategoryDialog(d, textName));
  const cells = textCellsOf(ds.id, textName);
  if (!cells) return;
  const labels = Object.keys(ORDERS);
  const shown = (order: CategoryOrder): string => {
    const { levels } = categoryFromText(cells, order);
    const head = levels.slice(0, 8).join(", ");
    return `${levels.length} level${levels.length === 1 ? "" : "s"}: ${head}${levels.length > 8 ? ", …" : ""}${levels.length > MAX_CATEGORIES ? `. More than ${MAX_CATEGORIES} levels cannot be drawn on an axis` : ""}`;
  };
  const p = await askParams(
    `Set as category — ${textName}`,
    [{ key: "order", label: "Order of the levels", type: "select", options: labels, default: labels[0], hint: "The order every plot, legend and table lists them in", preview: (v) => shown(ORDERS[String(v.order)] ?? "alphabetical") }],
    { confirmLabel: "Set as category", message: "The text column becomes a category column of the same name, in one undo step. Reorder levels… changes the order later." },
  );
  if (!p) return;
  convertTextColumnToCategory(ds.id, textName, ORDERS[String(p.order)] ?? "alphabetical");
}
