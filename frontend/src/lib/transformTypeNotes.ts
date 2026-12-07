// What a reshape (stack, unstack, transpose, join) does to the column types of a sheet (W13, W22), said BEFORE the
// derived sheet is made. The reshapes rebuild their rows, so the row-indexed sidecar that holds a Text and numbers
// column's text and a missing-value code's number (lib/cellMask.ts) is not carried:
//   - a text cell becomes a blank cell in the result: the warning counts them, per column;
//   - a masked cell, or a cell missing by a code, stays blank in the result; only the hidden number is not carried.
// The result sheet is a new sheet and starts with the type Number and no codes.

import { CELL_MASK_KEY, maskedCount } from "./cellMask";
import { columnTally } from "./cellText";
import type { TransformWarning } from "./transformWarnings";
import type { DataStruct } from "./types";

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

/** Warnings about the text cells and code cells of `ds` that a reshape does not carry. */
export function typeNotes(ds: DataStruct): TransformWarning[] {
  const imag = Object.keys((ds.metadata?.["__quantized_imaginary"] as Record<string, unknown> | undefined) ?? {}).map((c) => ds.labels[Number(c)]).filter(Boolean);
  if (!ds.metadata?.[CELL_MASK_KEY] && imag.length === 0) return [];
  const t = columnTally(ds, undefined);
  const hidden = maskedCount(ds);
  const out: TransformWarning[] = [];
  if (imag.length > 0) out.push({ code: "text-cells-dropped", text: `${imag.join(", ")} ${imag.length === 1 ? "is a complex column" : "are complex columns"}: the imaginary part is not carried, the result holds the real part alone under the same name.`, columns: imag });
  if (t.text > 0) {
    const cols = Object.keys(t.textBy).map((c) => ds.labels[Number(c)]).filter(Boolean);
    out.push({
      code: "text-cells-dropped",
      text: `${plural(t.text, "text cell")} in ${cols.join(", ")} ${t.text === 1 ? "is" : "are"} not carried: the result holds blank cells there (Text and numbers is a property of this sheet).`,
      count: t.text,
      columns: cols,
    });
  }
  if (hidden > 0) {
    out.push({
      code: "text-cells-dropped",
      info: true,
      text: `${plural(hidden, "masked cell")} (a mask, or a missing-value code) stay blank in the result; the hidden numbers and the codes are not carried.`,
      count: hidden,
    });
  }
  return out;
}
