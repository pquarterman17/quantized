import { CELL_GRAPHS_KEY, CELL_LOOKS_KEY, CELL_MERGES_KEY, PREVIEW_SOURCE_ROWS, ROW_INDEXED_SIDECARS } from "./rowSidecars";
import { stackLooks, transposeLooks } from "./looksReshape";
import type { DataStruct } from "./types";
import { joinKeyColumn, type JoinKey } from "./worksheetJoin";

export { joinWorksheets, type JoinMode } from "./worksheetJoin";
export type AggregateMode = "mean" | "first" | "last";

const column = (ds: DataStruct, key: number): number[] =>
  key < 0 ? ds.time : ds.values.map((row) => row[key]);

function finiteKey(value: number): string | null {
  return Number.isFinite(value) ? String(value) : null;
}

function provenance(ds: DataStruct, operation: string): Record<string, unknown> {
  // NB `joinWorksheets` (lib/worksheetJoin.ts) does NOT call this — it builds its own metadata with the
  // two sides nested under `left_metadata`/`right_metadata`, where no reader
  // looks (every sidecar reader is top-level only), so nothing there is
  // misaligned and nothing is lost. The "stack/unstack/join" list below is
  // therefore about the other three; join's datetime metadata is likewise not
  // stripped, which is pre-existing and out of scope here.
  //
  // Every reshape REPLACES the X axis (transpose -> channel index;
  // stack/unstack -> a different key column), so X-axis-identity metadata
  // carried from the source is stale. Dropping `time_is_datetime` in
  // particular stops the Inspector's date-format gate (TickFormat keys on it)
  // from re-opening on a provably-non-date axis — which would also feed the
  // date tick formatter out-of-range values. Fails closed: a reshaped datetime
  // dataset just won't offer date formatting until re-imported.
  //
  // The ROW-INDEXED sidecars go too (BUG-006's sixth site) — a DELIBERATE
  // fail-closed choice, which is not the same as "impossible", and an earlier
  // draft of this comment claimed the latter. Being precise about which:
  //   * unstack genuinely aggregates rows away (many source rows -> one
  //     key/category cell), so there is no mapping to slice to at all.
  //   * transpose maps source row -> output CHANNEL, and there is no
  //     channel-indexed text-sidecar contract to land it in.
  //   * stack DOES have a recoverable mapping — output row k comes from source
  //     row floor(k / selected.length), i.e. [0,0,1,1,2,2,...], which
  //     `sliceRowSidecars` consumes as-is (repeated indices included). Carrying
  //     it is a real improvement and is booked, not done here: stack already
  //     writes its own `origin_text_columns: {Source}`, so the two would have
  //     to be merged, and that is more than a review round should take on.
  // Until then, dropping beats carrying at the old length against a grid the
  // cells no longer describe.
  // Dropping also unshadows `stackWorksheet`'s OWN fresh
  // `origin_text_columns`: a stale `text_columns` surviving here beat it
  // outright, since `lib/columnmeta.ts` reads
  // `text_columns ?? origin_text_columns`.
  // `PREVIEW_SOURCE_ROWS` goes with them, and it is not decoration: `stack`
  // writes its OWN row-space `origin_text_columns: {Source}` below, so a
  // surviving preview->source map would sit over a sidecar it knows nothing
  // about — and a later slice of that output (facet, exclude) would compose the
  // map and index Source through it. Every transform here rebuilds or discards
  // the rows the map described, so none of them can carry it.
  const rest: Record<string, unknown> = { ...ds.metadata };
  for (const k of [
    "time_is_datetime",
    "time_timezone",
    "time_is_clock", // the HH:MM:SS axis of a time-of-day X
    "time_columns", // date / clock columns by LABEL: a reshape renames and reorders them
    "x_column_name",
    "x_column_unit",
    "x_category_labels", // an Origin text X's cells name the OLD axis's positions
    PREVIEW_SOURCE_ROWS,
    CELL_MERGES_KEY, // a merged block does not survive a reshape
    CELL_GRAPHS_KEY, // nor does a picture of a graph
    CELL_LOOKS_KEY, // rebuilt by transpose and stack (lib/looksReshape.ts); dropped by the others
    ...ROW_INDEXED_SIDECARS,
  ]) {
    delete rest[k];
  }
  return { ...rest, worksheet_transform: operation };
}

/** Transpose the numeric Y matrix. The new X is the original channel index;
 * each original row becomes one output channel. Original schema is retained in
 * metadata because per-column units cannot be represented after transposition. */
export function transposeWorksheet(ds: DataStruct): DataStruct {
  const rows = ds.values.length;
  const channels = ds.labels.length;
  if (rows > 2_000) throw new Error("Transpose would create more than 2,000 output columns; filter or subset rows first");
  // Cap the OTHER output axis too: the new time length is `channels`, which is
  // uncapped on its own (a 4096-channel detector scan × 2000 rows = 8.2M
  // cells). Match the 5M-cell budget the sibling transforms enforce.
  if (rows * channels > 5_000_000) {
    throw new Error("Transpose would create more than 5,000,000 cells; filter or subset the source first");
  }
  return {
    time: Array.from({ length: channels }, (_, i) => i),
    values: Array.from({ length: channels }, (_, channel) =>
      Array.from({ length: rows }, (_, row) => ds.values[row]?.[channel] ?? Number.NaN),
    ),
    labels: ds.time.map((x, row) => `Row ${row + 1} (x=${x})`),
    units: Array.from({ length: rows }, () => ""),
    metadata: {
      ...provenance(ds, "transpose"),
      ...transposeLooks(ds.metadata),
      transpose_source_labels: ds.labels,
      transpose_source_units: ds.units,
    },
  };
}

/** Wide-to-long numeric stack. Channel identity is both a numeric column and a
 * searchable text column so categorical plotting can show source labels. */
export function stackWorksheet(ds: DataStruct, channels: readonly number[]): DataStruct {
  const selected = [...new Set(channels)].filter((i) => i >= 0 && i < ds.labels.length);
  if (!selected.length) throw new Error("Select at least one valid channel");
  if (ds.time.length * selected.length > 5_000_000) {
    throw new Error("Stack would create more than 5,000,000 rows; filter or subset the source first");
  }
  const time: number[] = [];
  const values: number[][] = [];
  const sourceLabels: string[] = [];
  for (let row = 0; row < ds.time.length; row += 1) {
    for (const channel of selected) {
      time.push(ds.time[row]);
      values.push([channel, ds.values[row]?.[channel] ?? Number.NaN]);
      sourceLabels.push(ds.labels[channel] ?? `Channel ${channel + 1}`);
    }
  }
  return {
    time,
    values,
    labels: ["Source channel", "Value"],
    units: ["", "mixed"],
    metadata: {
      ...provenance(ds, "stack"),
      ...stackLooks(ds.metadata, ds.time.length, selected),
      stack_source_channels: selected,
      origin_text_columns: { Source: sourceLabels },
    },
  };
}

/** Long-to-wide pivot over numeric key/category/value columns. Duplicate cells
 * use an explicit aggregation rule; missing combinations remain NaN. */
export function unstackWorksheet(
  ds: DataStruct,
  keyColumn: number,
  // A channel (-1 = X), or a TEXT column by name: a category is matched by
  // its text (a categorical channel by its level text), as a join key is.
  categoryColumn: JoinKey,
  valueColumn: number,
  aggregate: AggregateMode = "mean",
): DataStruct {
  const keys = column(ds, keyColumn);
  const { kind, keys: categories } = joinKeyColumn(ds, categoryColumn);
  const values = column(ds, valueColumn);
  const keyOrder: number[] = [];
  const categoryOrder: string[] = [];
  const keySeen = new Set<string>();
  const categorySeen = new Set<string>();
  // Per-cell accumulators, NOT per-cell arrays. Collecting every duplicate
  // value first (`[...bucket, v]` per row) spread-copies the whole bucket on
  // every hit -- O(n^2) in the rows sharing a cell, which is the COMMON
  // long-form shape (a few setpoints x thousands of samples). The caps below
  // cannot save it: they bound DISTINCT key/category counts and run only
  // AFTER this loop, so even a 1x1 output can take minutes. No mode needs the
  // full list -- mean needs (sum, count), first/last need one slot -- so
  // accumulate in O(1) per row instead.
  const acc = new Map<string, number>();
  const hits = new Map<string, number>();
  for (let i = 0; i < keys.length; i += 1) {
    const key = finiteKey(keys[i]);
    const category = categories[i];
    if (key === null || category === null || !Number.isFinite(values[i])) continue;
    if (!keySeen.has(key)) { keySeen.add(key); keyOrder.push(keys[i]); }
    if (!categorySeen.has(category)) { categorySeen.add(category); categoryOrder.push(category); }
    const cell = `${key}\u0000${category}`;
    const seen = hits.get(cell) ?? 0;
    if (aggregate === "mean") acc.set(cell, (acc.get(cell) ?? 0) + values[i]);
    else if (aggregate === "last" || seen === 0) acc.set(cell, values[i]);
    hits.set(cell, seen + 1);
  }
  const pick = (cell: string): number => {
    const n = hits.get(cell) ?? 0;
    if (!n) return Number.NaN;
    const total = acc.get(cell) ?? Number.NaN;
    return aggregate === "mean" ? total / n : total;
  };
  if (categoryOrder.length > 2_000) {
    throw new Error("Unstack would create more than 2,000 output columns; reduce category levels first");
  }
  // The category count caps columns, but a high-cardinality KEY column would
  // still produce an unbounded number of rows — cap total output cells too
  // (consistent with stack's 5M limit) so the "refuses transforms likely to
  // overwhelm the UI" contract holds on the row axis as well.
  if (keyOrder.length * categoryOrder.length > 5_000_000) {
    throw new Error("Unstack would create more than 5,000,000 cells; reduce key or category levels first");
  }
  // uPlot reads the LAST x value as the axis max (it assumes x ascends --
  // see dropTrailingEmptyRows in lib/plotdata.ts, which exists purely to
  // protect that invariant for imported data). keyOrder is FIRST-APPEARANCE
  // order, so an unsorted key column emitted a non-monotonic x and collapsed
  // the range on first view -- self-inflicting the very artifact we prune
  // imports to avoid. Sort the output x ascending. (Category order stays
  // first-appearance: it picks COLUMN order, which breaks no invariant.)
  const plotOrder = [...keyOrder].sort((a, b) => a - b);
  return {
    time: plotOrder,
    values: plotOrder.map((key) => categoryOrder.map((category) => pick(`${key}\u0000${category}`))),
    // A text category names its own column ("S0"); a number keeps the prefix.
    labels: categoryOrder.map((category) => (kind === "text" ? category : `Category ${category}`)),
    units: categoryOrder.map(() => valueColumn < 0 ? "" : (ds.units[valueColumn] ?? "")),
    metadata: { ...provenance(ds, "unstack"), unstack_aggregate: aggregate },
  };
}

/** How many rows `stackWorksheet(ds, channels)` WOULD produce, without
 *  materializing it — the bounded live preview reports the real result size
 *  next to its truncated table (worksheet audit #16). Same channel filter. */
export function stackRowCount(ds: DataStruct, channels: readonly number[]): number {
  const selected = [...new Set(channels)].filter((i) => i >= 0 && i < ds.labels.length);
  return ds.time.length * selected.length;
}

/** How many rows `unstackWorksheet` WOULD produce (its distinct finite keys
 *  among rows with a finite key, category and value) — the same row filter,
 *  counted without building the pivot (worksheet audit #16). */
export function unstackRowCount(ds: DataStruct, keyColumn: number, categoryColumn: JoinKey, valueColumn: number): number {
  const keys = column(ds, keyColumn);
  const categories = joinKeyColumn(ds, categoryColumn).keys;
  const values = column(ds, valueColumn);
  // levels-allowlist: a COUNT of distinct pivot keys (the result's row count), never a level table.
  const seen = new Set<string>();
  for (let i = 0; i < keys.length; i += 1) {
    const key = finiteKey(keys[i]);
    if (key === null || categories[i] === null || !Number.isFinite(values[i])) continue;
    seen.add(key);
  }
  return seen.size;
}
