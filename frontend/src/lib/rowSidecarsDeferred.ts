// The half of `./rowSidecars` that only lazy chunks call, moved verbatim so it ships with them and not in
// the startup chunk. `./rowSidecars` re-exports it, so importers name that module.

import { CELL_NOTES_KEY, CELL_LOOKS_KEY, CELL_MERGES_KEY, CELL_GRAPHS_KEY } from "./rowSidecars";

/** Cell formulas, `{ [col]: { [row]: "=..." } }` (lib/cellFormulaRefs.ts; gated at v11). Rows follow the slicer below, which also rewrites
 *  the references in the text; columns follow `relabel` (lib/cellFormulaRows.ts). */
export const CELL_FORMULAS_KEY = "__quantized_cell_formulas";

/** The sidecars keyed by channel, which follow a column change (`lib/channelRemap.ts`, `lib/subsetColumns.ts`). */
export const CHANNEL_KEYED_SIDECARS = [CELL_NOTES_KEY, CELL_LOOKS_KEY, CELL_MERGES_KEY, CELL_GRAPHS_KEY, "__quantized_masked_cells", "__quantized_imaginary"] as const;

/** The private metadata key an OUTPUT worksheet carries when its tool read a row range of its source:
 *  `[{ datasetId, from, to, rows }]`, one entry per ranged source (`lib/inputRowRange.ts`). It describes the
 *  SOURCE's rows (positions on the source sheet when the output was committed), not the output's own rows, so
 *  it is deliberately NOT row-indexed: no slicer, concat or row operation touches it, and a sort or trim of the
 *  output leaves it as written. Historical, never live. Gated at v9 (`lib/workspaceMetadataGate.ts`) and written
 *  into no export (`io/convert_meta.py`). */
export const INPUT_ROW_RANGE_KEY = "__quantized_input_row_range";
