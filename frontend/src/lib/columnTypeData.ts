// The data half of a column type change (W13; the reading rule and the plan are lib/columnTypeConvert.ts). Pure: the
// store (store/columnTypeSet.ts) records one undo step around it, so Undo restores the exact numbers (the snapshot holds
// the full-precision doubles, never the text the grid showed).

import { cellTextAt, type ColumnType, type TextEdit, withCellTexts } from "./cellText";
import { complexToMixed, toComplex } from "./complexConvert";
import { type DecimalMark, planToNumbers, readMixedCell } from "./columnTypeConvert";
import type { DataStruct } from "./types";

export interface ConvertOptions {
  /** A number as the grid shows it (the column's own display format): what a number becomes in a Text column. */
  show: (v: number, row: number) => string;
  mark: DecimalMark;
  /** The column's missing-value codes that are words. */
  textCodes: readonly string[];
}

/** `data` with column `col` changed from type `from` to type `to`. */
export function convertColumnData(data: DataStruct, col: number, from: ColumnType, to: ColumnType, o: ConvertOptions): DataStruct {
  if (from === to) return data;
  if (from === "complex") return convertColumnData(complexToMixed(data, col), col, "mixed", to, o); // each cell becomes its number, or its a + bi text
  if (to === "complex") return toComplex(data, col, o);
  const rows = data.values.length;
  const texts: string[] = [];
  const numbers: number[] = [];
  for (let r = 0; r < rows; r++) {
    texts.push(cellTextAt(data, r, col) ?? "");
    numbers.push(data.values[r][col]);
  }
  const values = data.values.slice();
  const put = (r: number, v: number) => {
    values[r] = values[r].slice();
    values[r][col] = v;
  };
  const edits: TextEdit[] = [];
  if (to === "number") {
    const plan = planToNumbers(texts, numbers, o.mark, o.textCodes);
    for (let r = 0; r < rows; r++) if (texts[r] !== "" || !Object.is(plan.numbers[r], numbers[r])) put(r, plan.numbers[r]);
    for (let r = 0; r < rows; r++) if (texts[r] !== "") edits.push({ row: r, col, text: "" });
  } else if (to === "mixed" && from === "text") {
    for (let r = 0; r < rows; r++) {
      const read = texts[r] === "" ? null : readMixedCell(texts[r]);
      if (read && "number" in read) {
        put(r, read.number);
        edits.push({ row: r, col, text: "" });
      }
    }
  } else if (to === "text") {
    for (let r = 0; r < rows; r++) if (Number.isFinite(numbers[r])) edits.push({ row: r, col, text: o.show(numbers[r], r) });
  }
  return withCellTexts({ ...data, values }, edits);
}
