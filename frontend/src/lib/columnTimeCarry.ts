// A sheet made from another with the same columns (Extract rows, a split, a copy) keeps what its date, time, month and
// weekday columns MEAN: without the format the new sheet shows seconds since 1970. Only these formats are carried
// here (the numeric display formats keep the behaviour they always had). Pure.

import type { ColumnProps } from "./columnProps";
import { isTimeKind } from "./columnTime";
import type { Dataset } from "./types";

/** `{ columnProps }` holding just the date / time / month / weekday formats of `source`, or `{}` when it has none. */
export function timeFormatsOf(source: Pick<Dataset, "columnProps">): { columnProps?: Record<number, ColumnProps> } {
  const out: Record<number, ColumnProps> = {};
  for (const [k, p] of Object.entries(source.columnProps ?? {})) {
    if (p.format && isTimeKind(p.format.kind)) out[Number(k)] = { format: { ...p.format } };
  }
  return Object.keys(out).length ? { columnProps: out } : {};
}
