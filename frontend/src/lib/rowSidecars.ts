// Row-indexed metadata sidecars, and the one place that knows which keys those
// are (BUG-006).
//
// Most of `DataStruct.metadata` is structural or file-level and survives a row
// operation untouched. THREE keys are not: they hold one cell per ROW, so any
// operation that keeps a subset of rows has to keep the same subset of their
// cells or every cell describes a different measurement than the one beside it.
// A sample id, an operator, an Origin report reference — read against the wrong
// row, silently.
//
// Its own module rather than a helper inside `lib/datasetsplit.ts` for a
// concrete reason: `datasetsplit` is ~3.5 kB of splitting math that is
// deliberately LAZY (see `store/split.ts`), while two of the three callers here
// (`lib/rowstate.pruneExcluded`, `lib/facet.facetSlices`) are eager. Importing
// the big module to reach a small helper would drag it all back into the eager
// bundle.
//
// The keys are ENUMERATED, not inferred. "Slice anything shaped like
// `{name: array}`" would also hit the channel-indexed collections and be the
// mirror-image bug: `label_rows`' `cells` are per-CHANNEL, `all_column_names`
// is the column roster, `comments`/`source` are file-level. Adding a row-indexed
// sidecar to a parser means adding it here too.

import type { DataStruct, Dataset } from "./types";

/** `text_columns` and `origin_text_columns` are the two spellings of the
 *  inline-text sidecar (`lib/columnmeta.ts` reads `text_columns ??
 *  origin_text_columns`). `origin_report_sheets` is the same
 *  `{name: [cell per row]}` shape — Origin report-sheet reference strings
 *  (`io/origin_project/opj.py`) — and was missed by the first version of this
 *  fix, which asserted in its own comment that nothing else was row-indexed.
 *  `origin_complex_imaginary` is the same shape once more: the imaginary part
 *  of each complex Origin column, one number (or null) per row. */
export const ROW_INDEXED_SIDECARS = [
  "text_columns",
  "origin_text_columns",
  "origin_report_sheets",
  "origin_complex_imaginary",
  "origin_masked_cells", // Origin's masked cells: the cell's own value where masked, "" elsewhere (lib/originOverlayMask)
  "__quantized_masked_cells", // the worksheet's masked cells, `CELL_MASK_KEY` (lib/cellMask.ts, which owns the model); keyed by channel index
  "__quantized_imaginary", // a complex column's imaginary part, `IMAG_KEY` (lib/complexColumn.ts); numbers or null per row, keyed by channel index
] as const;

/** What a gap in one row-indexed sidecar reads as. The text sidecars hold
 *  strings, so a gap is `""`, the blank the worksheet renders. The imaginary
 *  parts are NUMBERS, one per row, where the backend writes a blank as `null`
 *  (JSON's NaN); a `""` there would be a string in a numeric column. */
export function sidecarBlank(key: string): "" | null {
  return key.includes("imaginary") ? null : ""; // origin_complex_imaginary and __quantized_imaginary: numbers, blank = null
}

/** Slice ONE column's cells to `rowIndexes`.
 *
 *  A gap inside the kept range yields `blank` (`sidecarBlank`: `""` for the
 *  text sidecars) — a blank, which is what the
 *  worksheet renders for a missing cell — rather than `undefined`, which would
 *  serialize to `null` and read back as a hole. `??` not `||`, so a legitimate
 *  `0` or empty-string cell survives as itself.
 *
 *  TRAILING misses are dropped instead of materialized. A column shorter than
 *  the grid already reads as blank for the rows it doesn't cover, so padding it
 *  out changes nothing on screen while growing the SAVED dataset on every row
 *  edit — and `insertRows` at the end would otherwise append a blank cell to
 *  every text column forever. This also gives the whole module one checkable
 *  invariant: a sliced column is never longer than it needs to be. */
function sliceCells(
  cells: readonly unknown[],
  rowIndexes: readonly number[],
  blank: "" | null,
): unknown[] {
  const hit = (i: number): boolean => i >= 0 && i < cells.length;
  let end = rowIndexes.length;
  while (end > 0 && !hit(rowIndexes[end - 1])) end -= 1;
  const out: unknown[] = [];
  for (let i = 0; i < end; i += 1) out.push(cells[rowIndexes[i]] ?? blank);
  return out;
}

/** A plain `{key: value}` object: not null, not a list. */
export const isRecord = (raw: unknown): raw is Record<string, unknown> => !!raw && typeof raw === "object" && !Array.isArray(raw);

/** Slice one `{column: [cell per row]}` sidecar to `rowIndexes`.
 *
 *  A non-`{name: array}` value is a corrupted sidecar and is returned
 *  UNTOUCHED: without the `Array.isArray` rejection `Object.entries` walks an
 *  array's indices and hands back an object, silently reshaping data we failed
 *  to understand instead of leaving it alone. */
function sliceOneSidecar(raw: unknown, rowIndexes: readonly number[], blank: "" | null, rows?: number): unknown {
  if (Array.isArray(raw) && raw.length === rows) return rowIndexes.map((r) => raw[r]); // one plain list per point (sliceRowMetadata)
  if (!isRecord(raw)) return raw;
  const out: Record<string, unknown> = {};
  for (const [name, cells] of Object.entries(raw)) {
    if (!Array.isArray(cells)) {
      out[name] = cells;
      continue;
    }
    const sliced = sliceCells(cells, rowIndexes, blank);
    // A column the slice emptied is REMOVED, not kept as `[]`. Keeping it made
    // the key non-empty for no rows, and several readers test only for
    // presence: `columnmeta.hasOriginReportSheets` gates the worksheet's "see
    // Inspector" pointer on `Object.keys(raw).length > 0`,
    // `OriginProvenanceCard` counts it, and `GridHeader` renders an empty
    // read-only column for it. This completes the module's invariant — a sliced
    // column is never longer than it needs to be, and never zero-length either.
    if (sliced.length) out[name] = sliced;
  }
  return out;
}

/** The metadata key a lazily-loaded book's PREVIEW carries its row map under:
 *  for each preview row `r`, WHICH source row it is (`LazyBookEntry.preview_rows`
 *  on the wire -> `preview.metadata.preview_source_rows` on the DataStruct, put
 *  there by `store/importDatasets.ts`). Present whenever the preview's rows do
 *  not already stand one-for-one against the book's: for a SAMPLED preview the
 *  backend sends the map, and for a merely padding-TRIMMED one the importer
 *  SYNTHESIZES the identity map the backend deliberately omits (the trim leaves a
 *  strict PREFIX whose row r IS source row r —
 *  `io/origin_project/preview.py::decimate_with_alignment` — so the wire needs no
 *  map, but a reader with only a length comparison cannot tell that prefix from a
 *  sample, and the identity map is what lets it stop guessing). ABSENT, therefore,
 *  in two cases: a preview that is the whole book (nothing to explain), and a
 *  payload whose `preview_sampled` is missing entirely — an older backend cannot
 *  vouch for the prefix, so its readers keep degrading rather than be handed a
 *  map nobody stands behind.
 *
 *  Deliberately NOT in `ROW_INDEXED_SIDECARS`, and the reasons are worth writing
 *  down because "one rule, one place" is this module's whole point:
 *    * different SHAPE. Those keys hold `{column: [cell per row]}`; this is a
 *      bare `number[]`, which `sliceOneSidecar` returns UNTOUCHED (its
 *      `Array.isArray` rejection). Registering it would buy no slicing at all,
 *      only the false impression that slicing handles it.
 *    * different INDEX SPACE. Those are indexed by SOURCE row; this is indexed
 *      by PREVIEW row and its cells ARE source-row numbers, so a row operation
 *      has to COMPOSE it, not slice it.
 *  What each row operation does with it is therefore stated at that operation,
 *  and stated because the first version of this note instead argued that no
 *  operation could mislabel — while one of them already was:
 *    * `sliceRowSidecars` COMPOSES it and leaves the source-space sidecars alone
 *      (see there). Slicing a source-space column with preview-row indices was
 *      the defect: on the 6-row fixture in `lib/barlayout.test.ts`, faceting by
 *      the text column's own channel captioned the panels correctly and then
 *      labelled the level-2 panel's box `B1`.
 *    * `withoutRowSidecars` DROPS it, so a caller that rebuilds the sidecars in
 *      its own row space (`mergeDatasets`) cannot leave a map from a different
 *      row space standing over them.
 *  A genuinely ROW-INDEXED sidecar added by a parser still belongs in the list
 *  above — this exemption is about this key's shape, not a loosening. */
export const PREVIEW_SOURCE_ROWS = "preview_source_rows";

/** Sparse private row identities installed for rows in a saved fit subset.
 * Keys are worksheet row numbers and values are opaque tokens. Sparse storage
 * keeps a 10-row selection on a million-row file to 10 entries, not a million. */
export const FIT_ROW_IDENTITIES = "__quantized_fit_row_ids";

/** A materialised subset's link back to its source rows: `{ source: datasetId, rows: { childRow: identity } }`
 *  (`lib/sourceRowLink.ts`). The identities are the SOURCE's `FIT_ROW_IDENTITIES` tokens, so Go to Source finds
 *  the rows after the source was sorted, grown or shrunk. Row-indexed in the child, so sliced with its rows.
 *  UNGATED on purpose (`lib/workspaceMetadataGate.ts`): an older release loses only the link. */
export const SOURCE_ROWS_KEY = "__quantized_source_rows";

/** Keep the entries of a sparse `{row: value}` record that `rowIndexes` selects, renumbered; `null` when
 *  `raw` is not a record. `ok` decides which values are real (the rest are dropped, never carried). */
function sliceSparse(raw: unknown, rowIndexes: readonly number[], ok: (v: unknown) => boolean): Record<string, unknown> | null {
  if (!isRecord(raw)) return null;
  const out: Record<string, unknown> = {};
  for (let next = 0; next < rowIndexes.length; next += 1) {
    const v = raw[rowIndexes[next]];
    if (ok(v)) out[String(next)] = v;
  }
  return out;
}

/** The private metadata key of the cell-notes sidecar, `{ [col]: { [row]: text } }` (sparse; `col` -1 is X).
 *  Sliced here with the rows and remapped with the columns (`lib/channelRemap.ts`); the model, limits and
 *  editing live in `lib/cellNotes.ts`. Gated at v9 (`lib/workspaceMetadataGate.ts`). */
export const CELL_NOTES_KEY = "__quantized_cell_notes";

/** Cell formulas, `{ [col]: { [row]: "=..." } }` (lib/cellFormulaRefs.ts; gated at v11). Rows follow the slicer below, which also rewrites
 *  the references in the text; columns follow `relabel` (lib/cellFormulaRows.ts). */
export const CELL_FORMULAS_KEY = "__quantized_cell_formulas";

/** The lazy halves the eager code reaches, registered by lib/formulaRefs.ts when it loads. A slot, not an import of lib/formulaExt: that edge re-split the chunk graph (+1.3 kB of preload map). */
export const cellFormulaHooks: {
  rows?: (metadata: Record<string, unknown>, rowIndexes: readonly number[]) => Record<string, unknown>;
  /** The ids of the worksheets a dataset's cell formulas read. */
  reads?: (d: Dataset, datasets: readonly Dataset[]) => string[];
} = {};

/** The private metadata key of the cell-looks sidecar (fill, font colour, bold, italic, alignment), shaped like the notes
 *  (`{ [col]: { [row | "*"]: look } }`; "*" is a whole-column look, channel -3 holds the row looks). Sliced with the rows
 *  below, remapped with the columns, gated at v9; the model and editing live in `lib/cellLooks.ts`. */
export const CELL_LOOKS_KEY = "__quantized_cell_looks";

/** The private metadata key of the merged-cells sidecar, shaped like the notes (`{ [col]: { [row]: block id } }`, one entry per
 *  merged cell). Sliced with the rows below, remapped with the columns, gated at v11; the model lives in `lib/cellMerges.ts`. */
export const CELL_MERGES_KEY = "__quantized_cell_merges";

/** The private metadata key of the graphs placed in a sheet (`{ [col]: { [row]: "<rows>x<cols>:<kind>:<id>" } }`, one entry at the anchor cell).
 *  Sliced with the rows below, remapped with the columns, gated at v11; the model lives in `lib/cellGraphs.ts`. */
export const CELL_GRAPHS_KEY = "__quantized_cell_graphs";

/** The sidecars keyed by channel, which follow a column change (`lib/channelRemap.ts`, `lib/subsetColumns.ts`). */
export const CHANNEL_KEYED_SIDECARS = [CELL_NOTES_KEY, CELL_LOOKS_KEY, CELL_MERGES_KEY, CELL_GRAPHS_KEY, "__quantized_masked_cells", "__quantized_imaginary"] as const;

/** The private metadata key an OUTPUT worksheet carries when its tool read a row range of its source:
 *  `[{ datasetId, from, to, rows }]`, one entry per ranged source (`lib/inputRowRange.ts`). It describes the
 *  SOURCE's rows (positions on the source sheet when the output was committed), not the output's own rows, so
 *  it is deliberately NOT row-indexed: no slicer, concat or row operation touches it, and a sort or trim of the
 *  output leaves it as written. Historical, never live. Gated at v9 (`lib/workspaceMetadataGate.ts`) and written
 *  into no export (`io/convert_meta.py`). */
export const INPUT_ROW_RANGE_KEY = "__quantized_input_row_range";

/** `raw` as a usable preview->source row map, or `null` if it is anything else.
 *
 *  ONE validator, shared by the producer (`store/importDatasets.ts`, against the
 *  wire field) and the consumer (`lib/barlayout.ts`'s label resolution, against
 *  the metadata key), because the two must agree on what counts as usable. A map
 *  that passed the producer and then failed the consumer would be worse than no
 *  map: labels silently absent while a key in the file claims otherwise.
 *
 *  FAILS CLOSED on everything — not an array, a non-integer or negative entry, a
 *  REPEATED entry, a length other than `previewRowCount`, or (when
 *  `sourceRowCount` is given) an entry naming a row the source does not have.
 *  This key round-trips into the `.dwk` (`lib/workspaceSerialize.ts` writes
 *  `d.data` whole), and a `.dwk` is hand-editable, so none of that is
 *  hypothetical.
 *
 *  REPEATS are the one malformation that produces confident WRONG names instead
 *  of degradation, which is why they are rejected rather than tolerated: with
 *  `[0,0,0,0]` every preview row reads source row 0's cell, so the per-level
 *  agreement check in `lib/barlayout.ts` sees no contradiction and every level is
 *  labelled from row 0. Distinctness costs an honest producer nothing — the
 *  sampler builds its index list from `sorted(keep)` over a `set`
 *  (`io/origin_project/preview.py::_decimate`).
 *
 *  ORDER is deliberately NOT required. A reader that only looks up
 *  `sidecar[map[r]]` is correct for ANY permutation, so rejecting an unsorted map
 *  would trade a working label source for a guess about the producer.
 *
 *  `sourceRowCount` bounds the entries, and the two call sites mean different
 *  things by it on purpose: the producer passes `book.rows` — the whole book, the
 *  bound the map is actually about — while the consumer passes NONE, because
 *  there the only number to hand is one text column's cell count and an Origin
 *  text column may legitimately be shorter than the book (`io/origin_project/
 *  opj.py` pads only numeric columns). See `lib/barlayout.ts` for what an entry
 *  past that column's end reads as instead. */
export function asPreviewSourceRows(
  raw: unknown,
  previewRowCount: number,
  sourceRowCount?: number,
): number[] | null {
  if (!Array.isArray(raw) || raw.length !== previewRowCount) return null;
  const bound = sourceRowCount ?? Number.POSITIVE_INFINITY;
  for (const i of raw) {
    if (typeof i !== "number" || !Number.isInteger(i) || i < 0 || i >= bound) return null;
  }
  if (new Set(raw as number[]).size !== raw.length) return null;
  return raw as number[];
}

/** `map` composed with `rowIndexes`: the preview->source map a row operation's
 *  OUTPUT rows need, given the map its INPUT rows had. Output row k is input row
 *  `rowIndexes[k]`, which is source row `map[rowIndexes[k]]`.
 *
 *  `null` means DROP the map rather than guess. Three ways to get there: the
 *  input is not a usable map at all; an index falls outside it (an
 *  `insertRowIndexes` `-1` blank slot — an inserted row came from no source row,
 *  and there is no honest entry to write for it); or the composed map would not
 *  itself validate, which today means a repeated index (a stack-shaped
 *  `[0,0,1,1]` list) composing to a repeated source row. Re-validating the
 *  OUTPUT is what keeps this module's stored maps and its validator in
 *  agreement: nothing here writes a map that `asPreviewSourceRows` would refuse.
 *
 *  `asPreviewSourceRows` is reused for its ENTRY checks; its LENGTH check is
 *  satisfied trivially on purpose, by passing the map's own length, because a
 *  slice is not told the preview's row count. The load-bearing check is the
 *  `undefined` test in the loop — every index being sliced must land inside the
 *  map — which is the stronger statement anyway. */
function composePreviewSourceRows(
  raw: unknown,
  rowIndexes: readonly number[],
): number[] | null {
  if (!Array.isArray(raw)) return null;
  const map = asPreviewSourceRows(raw, raw.length);
  if (map === null) return null;
  const composed: number[] = [];
  for (const r of rowIndexes) {
    const src = map[r];
    if (src === undefined) return null;
    composed.push(src);
  }
  return asPreviewSourceRows(composed, composed.length);
}

/** A copy of `metadata` with every row-indexed sidecar sliced to `rowIndexes`
 *  and everything else carried through unchanged. Cheap and allocation-free-ish
 *  when the dataset carries no such sidecar, which is the common case.
 *
 *  ONE EXCEPTION, and it is the whole reason this function knows about
 *  `PREVIEW_SOURCE_ROWS`: that key says the sidecars are indexed by SOURCE row
 *  while `rowIndexes` names PREVIEW rows. The two index spaces are not
 *  interchangeable, so the sidecars are left ALONE and the MAP is composed
 *  instead — `map'[k] = map[rowIndexes[k]]`. Slicing a source-space column with
 *  preview-row indices does not produce a smaller version of that column, it
 *  produces different cells: measured on the 6-row book in
 *  `lib/barlayout.test.ts` (levels [0,0,1,1,2,2], text A0,A0,B1,B1,C2,C2,
 *  preview keeping rows [0,2,3,5]), faceting by that column's own channel
 *  captioned the panels correctly and labelled the level-2 panel's box `B1`, and
 *  excluding one row of a 3-row preview turned ["A0","B1"] into ["A0","A0"].
 *  Composition gives both the right labels, and the composed map still describes
 *  exactly the rows it travels with.
 *
 *  A map that cannot be composed is DROPPED (see `composePreviewSourceRows`),
 *  which leaves the source-space sidecars standing with no map — the shape every
 *  reader's length check degrades to numbers. Fail closed, the same posture
 *  `rowsAreSampled` takes. */
export function sliceRowSidecars(
  metadata: Record<string, unknown>,
  rowIndexes: readonly number[],
  rows?: number,
): Record<string, unknown> {
  let out: Record<string, unknown> = { ...metadata };
  if (FIT_ROW_IDENTITIES in out) {
    const identities = sliceSparse(out[FIT_ROW_IDENTITIES], rowIndexes, (v) => typeof v === "string" && /^r1:[0-9a-z]{1,10}$/.test(v));
    if (identities === null) delete out[FIT_ROW_IDENTITIES];
    else out[FIT_ROW_IDENTITIES] = identities;
  }
  for (const key of [CELL_NOTES_KEY, CELL_LOOKS_KEY, CELL_MERGES_KEY, CELL_GRAPHS_KEY]) {
    if (!(key in out)) continue;
    // The notes (text) or looks (records) of the kept rows; a malformed sidecar reads as none, and an emptied result is
    // `{}`, which the v9 gate treats as absent (`lib/workspaceMetadataGate.ts`). A looks column keeps its "*" record.
    const kept: Record<string, unknown> = {};
    for (const [col, rows] of Object.entries(Object(out[key]))) {
      const part = sliceSparse(rows, rowIndexes, (v) => !!v && typeof v === (key === CELL_LOOKS_KEY ? "object" : "string"));
      if (part && key === CELL_LOOKS_KEY && Object(rows)["*"]) part["*"] = Object(rows)["*"];
      if (part && Object.keys(part).length) kept[col] = part;
    }
    out[key] = kept;
  }
  out = cellFormulaHooks.rows?.(out, rowIndexes) ?? out; // the cell formulas of the kept rows, their references following the rows they point at (lib/cellFormulaRows.ts; none until that module has loaded: the values stay)
  if (SOURCE_ROWS_KEY in out) {
    // The link of the kept rows; a link left with none is dropped (a malformed one too).
    const link = Object(out[SOURCE_ROWS_KEY]);
    const kept = sliceSparse(link.rows, rowIndexes, (v) => typeof v === "string");
    if (kept && Object.keys(kept).length) out[SOURCE_ROWS_KEY] = { ...link, rows: kept };
    else delete out[SOURCE_ROWS_KEY];
  }
  if (PREVIEW_SOURCE_ROWS in out) {
    const composed = composePreviewSourceRows(out[PREVIEW_SOURCE_ROWS], rowIndexes);
    if (composed === null) delete out[PREVIEW_SOURCE_ROWS];
    else out[PREVIEW_SOURCE_ROWS] = composed;
    return out;
  }
  for (const key of [...ROW_INDEXED_SIDECARS, "counting_times", "attenuation_factors"]) {
    if (key in out) out[key] = sliceOneSidecar(out[key], rowIndexes, sidecarBlank(key), rows);
  }
  return out;
}

/** The metadata of the rows `rowIndexes` of `data`: the sidecars above, and what an importer recorded once per measured point as a plain
 *  list (the count times, and the attenuator factors already in the counts). Combine scans divides by those, so they follow their points
 *  through an exclusion, a sort or a delete. A list that is not as long as the sheet fits no row already, and stays as it is. */
export const sliceRowMetadata = (data: Pick<DataStruct, "time" | "metadata">, rowIndexes: readonly number[]): Record<string, unknown> =>
  sliceRowSidecars(data.metadata, rowIndexes, data.time.length);

/** May a row-indexed sidecar be indexed against this dataset's numbers at all?
 *  True when those numbers are a SAMPLE, so a row index does not name a real row.
 *
 *  ONE predicate, and it lives here because this module owns the
 *  row-indexed-sidecar contract; a separate module for one function was an extra
 *  eager chunk. Shared, and that is the point: the first version of this fix put
 *  the rule in the worksheet's `textColumns.ts` and a SECOND copy in
 *  `store/cellEdit.ts`'s row-edit guard, which gated on `ds.pending` alone — so one
 *  commit both un-hid a text-only book's columns and made that book permanently
 *  un-editable. A third copy then appeared in
 *  `lib/workspaceDatasetParse.parsePending` and was caught the same day. One rule,
 *  one place.
 *
 *  Reads the backend's own answer (`LazyBookEntry.preview_sampled` ->
 *  `BookSource.previewSampled`), because only the backend can give one.
 *  `io/origin_project/preview.py` runs `_trim_trailing_padding` BEFORE its
 *  `n <= target_points` early return, so a preview can be shorter than the book
 *  while still being a strict PREFIX whose row r IS source row r. Only the
 *  bucketed min/max sampler breaks that correspondence.
 *
 *  Which is why the row-count PROXY tried first — `pending.rows >
 *  data.time.length` — was wrong: it cannot tell a trim from a sample, and the
 *  trim is corpus-attested (Book15 drops 19 of 180 rows). It blanked the text
 *  columns of ordinary books, permanently when the fetch failed, which is exactly
 *  the regression it had been written to remove.
 *
 *  FAILS CLOSED: `undefined` counts as sampled, so a `.dwk` predating the field
 *  or a hand-edited one is treated as unsafe to index rather than assumed fine.
 *  `lib/workspaceDatasetParse.parsePending` applies the same `!== false` rule when
 *  reading it back.
 *
 *  NOT SUPERSEDED by `PREVIEW_SOURCE_ROWS` above, though that map does let ONE
 *  path stop refusing: `lib/barlayout.ts` resolves a category LABEL through
 *  `sidecar[map[r]]`, which is a read whose whole answer is the cell's text. The
 *  ONE caller here — the worksheet grid, `worksheet/textColumns.ts:36`, the only
 *  call site in the tree — stays conservative on purpose, because its rows mean
 *  more than their cells do: mapping the grid's cells would put a real cell on a
 *  row whose neighbours are absent, a grid that looks contiguous and is not.
 *  Mapping a label is recoverable if wrong; mapping a grid is a claim about which
 *  rows exist.
 *
 *  A row EDIT does NOT consult this predicate, and the history paragraph above
 *  says why: the `store/cellEdit.ts` copy was removed. `store/pendingEdit.ts`'s
 *  `resolvePendingEdit` defers every edit on a pending dataset until the full
 *  book is installed (BUG-009), which is both stronger and a different question
 *  — it does not care whether the preview was sampled — so `cellEdit.ts`
 *  neither imports this nor needs to. */
export function rowsAreSampled(pending: Dataset["pending"]): boolean {
  return pending != null && pending.previewSampled !== false;
}


export * from "./rowSidecarsConcat";
