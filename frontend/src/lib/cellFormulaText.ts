// The text of the formula in a cell, read from a dataset's metadata (lib/cellFormulaRefs.ts): what the cell editor opens on.
// Self-contained on purpose: importing lib/cellFormulaRefs here would make that module a chunk shared with the formula module.

import { CELL_FORMULAS_KEY } from "./rowSidecars";

export const formulaTextAt = (metadata: Record<string, unknown> | undefined, row: number, col: number): string | undefined =>
  (metadata?.[CELL_FORMULAS_KEY] as Record<string, Record<string, string>> | undefined)?.[col]?.[row];
