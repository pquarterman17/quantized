// The metadata-key gate of the `.dwk` version ladder (ROW_RANGE_CONTRACT 9.1), split out of
// `workspaceForwardCompat.ts` to keep that module under its size ceiling. Pure and self-contained.

import { CELL_FORMULAS_KEY, CELL_GRAPHS_KEY, CELL_LOOKS_KEY, CELL_MERGES_KEY } from "./rowSidecars";

/** Private sidecar keys in a dataset's `data.metadata` that an older release would carry but not maintain,
 *  so a file holding one is written as the top rung (ROW_RANGE_CONTRACT 9.1). A key listed here is gated
 *  whether or not code writes it yet. Cell notes (`__quantized_cell_notes`, slice R6): older releases do not
 *  slice them on a row operation, so a note would reattach to the wrong row. The input row range
 *  (`__quantized_input_row_range`, OG20): an output worksheet committed from a tool that read a row range; an older
 *  release would show the output as if it had read every row, and the key is user-visible provenance. DELIBERATELY NOT LISTED:
 *  `__quantized_source_rows` (slice R3, an Extract's link back to its source rows): the contract's review
 *  amendment classifies it as a field older releases may drop, because they lose only the link, never data,
 *  and gating it would refuse every project holding an Extract. Gate it by adding it here. ALSO NOT LISTED:
 *  `matrix_source` (a matrix made from a worksheet range, lib/matrixSource.ts), measured against
 *  `git show v0.46.0:frontend/src/lib/workspaceDatasetParse.ts`: v0.46.0 keeps a dataset's metadata as an opaque object, so it opens
 *  the matrix as the ordinary native-grid map it is, carries the key through a save, and loses only the link to the worksheet. The
 *  row identities it names (`__quantized_fit_row_ids`) are v0.46.0's own sidecar and follow its row operations. Each entry
 *  becomes the feature `Dataset.metadata.<key>` in NEW_SINCE_V045 (v9; frozen, rc2 reads it; see the ladder rule below). */
export const GATED_METADATA_KEYS: readonly string[] = ["__quantized_cell_notes", "__quantized_input_row_range", CELL_LOOKS_KEY, CELL_FORMULAS_KEY, CELL_MERGES_KEY, CELL_GRAPHS_KEY];
/** The gated key of the v11 rung: cell looks (`lib/cellLooks.ts`). v0.46.0 keeps `data.metadata` whole but does not slice this key with the rows,
 *  so a colour would land on another row after a sort there: a file holding one is written as v11 (`NEW_SINCE_V046RC3`), which v0.46.0 refuses.
 *  Measured against `git show v0.46.0:frontend/src/lib/rowSidecars.ts` (its sliceRowSidecars names its keys) and `workspaceDatasetParse.ts` (metadata opaque). */
export const V11_METADATA_KEYS: readonly string[] = [CELL_LOOKS_KEY, CELL_FORMULAS_KEY, CELL_MERGES_KEY, CELL_GRAPHS_KEY]; // the cell formulas (lib/cellFormulaRefs.ts): v0.46.0 keeps the key and the numbers but never recalculates them
/** Merged cells (`lib/cellMerges.ts`) are gated like the looks, in the same v11 rung. v0.46.0 would DRAW them plainly (it knows
 *  nothing of the key), so a plain display alone would allow a safe drop; the gate is for the round trip: it keeps `data.metadata`
 *  whole and does not slice this key with the rows, so after one sort there a re-opened file would show a block over rows its value
 *  does not belong to. Refusing the file is the only way never to show that. */
export const metadataFeature = (k: string): string => `Dataset.metadata.${k}`;

/** The gated features (`Dataset.metadata.<key>`) one serialized dataset holds, in its `data` or `raw` metadata. */
export function metadataFeaturesOf(d: unknown): string[] {
  if (typeof d !== "object" || d === null) return [];
  const out: string[] = [];
  for (const part of [(d as { data?: unknown }).data, (d as { raw?: unknown }).raw]) {
    const md = typeof part === "object" && part !== null ? (part as { metadata?: unknown }).metadata : undefined;
    if (typeof md !== "object" || md === null) continue;
    for (const k of GATED_METADATA_KEYS) {
      const v = (md as Record<string, unknown>)[k];
      // Empty is absent: a sheet whose last note was deleted needs no gate.
      if (v !== undefined && v !== null && v !== false && !(typeof v === "object" && Object.keys(v).length === 0)) out.push(metadataFeature(k));
    }
  }
  return out;
}
