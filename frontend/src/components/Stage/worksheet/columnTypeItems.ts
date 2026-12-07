// The "Type" submenu and "Missing-value code…" of the worksheet column menu (W13, W22). Pure builders: the dialogs
// they open are lazy (the worksheet is a lazy chunk, so none of this is start-up code).

import { columnTypeOf, type ColumnType } from "../../../lib/cellText";
import { codesOf } from "../../../lib/missingCodes";
import type { Dataset } from "../../../lib/types";
import type { ContextMenuItem } from "../../overlays/ContextMenu";
import { changeColumnType } from "./columnTypeDialog";
import { missingCodeDialog } from "./missingCodeDialog";

const TYPES: [ColumnType, string, string][] = [
  ["number", "Number", "Every filled cell is a number"],
  ["text", "Text", "Every filled cell is text; a digit string such as 007 stays as typed"],
  ["mixed", "Text and numbers", "Each cell keeps its own kind: numbers count in plots and statistics, text is left out and counted"],
  ["complex", "Complex", "Each cell is a + bi: the column is named Re(Z) for its real part, and Plot offers the imaginary part, the magnitude and the phase"],
];

/** Type and Missing-value code for the value columns among `targets` (the X and computed columns have neither). */
export function columnTypeItems(ds: Dataset, targets: readonly number[]): ContextMenuItem[] {
  const base = ds.data.labels.length - (ds.formulas?.length ?? 0);
  const cols = targets.filter((c) => c >= 0 && c < base);
  if (cols.length === 0) return [];
  const some = cols.map((c) => codesOf(ds.columnProps, c)).some((k) => k.numbers.length + k.words.length > 0);
  return [
    {
      label: cols.length > 1 ? `Type (${cols.length} columns)` : "Type",
      submenu: TYPES.map(([t, label, title]) => ({
        label,
        title,
        checked: cols.every((c) => columnTypeOf(ds, c) === t),
        run: () => void changeColumnType(ds, cols, t),
      })),
    },
    {
      label: some ? "Missing-value code… (set)" : "Missing-value code…",
      title: "A number such as -9999 or a word such as NA that means no value: left out of every plot, fit and statistic",
      run: () => void missingCodeDialog(ds, cols),
    },
  ];
}
