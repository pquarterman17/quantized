// The live plot's per-series X (origin gap audit 2, #2): a sheet with more
// than one X column (T1,R1,T2,R2 -- an Origin X,Y,X,Y book, or a user's
// "Set As X" on T2) draws every Y against the X column before it, Origin's
// nearest-preceding-X rule (lib/ownXSeries.ts). The plot pipeline binds ONE
// X, so the dataset is presented to it as a SEGMENT-CONCATENATED view -- the
// layout lib/originOverlay.ts and lib/quickFigureSeriesX.ts already render:
// one block of rows per distinct X (the shared X first), each Y's values only
// inside its own block, NaN elsewhere. Never a sorted X union, so a
// non-monotonic sweep (a hysteresis loop) keeps its row order.
//
// Unlike those two, the view is DERIVED, not a Library copy: it keeps the
// source's id and CHANNEL INDICES (styles, renames, hidden channels and error
// keys all stay keyed exactly as before), and it is rebuilt from the live
// rows, so a cell edit, a mask or a re-import reaches the plot. Channels that
// are not curves (X columns, error, label, group) are copied into every block:
// an error bar or a colour value only draws where its Y has a point.
//
// Row-indexed state is re-keyed into the view: the source's dropped rows
// (exclusion + filter) become the view's `excludedRows` in every block, and
// `viewRows` repeats a row selection per block. `PlotPayload.blockRows` is
// the inverse (the plot brush maps a view row back with `r % blockRows`).

import { effectiveDesignations } from "./columnmeta";
import { droppedRows } from "./rowstate";
import type { Dataset, DataStruct } from "./types";

/** Each channel's block X: its own X column (nearest preceding "X"), else
 *  the book's first X (`.time`) when the plot's X is itself a designated X
 *  column (a Y before T2 belongs to T1, never to T2), else the plot's X
 *  (`shared`; a plain "plot against this column"). Only curves (a Y, or an
 *  undesignated channel -- ownXSeries' rule) get a block; every other channel
 *  is `undefined` (copied into every block). */
export function curveX(ds: Pick<Dataset, "data" | "columnDesignations">, shared: number | null): (number | null | undefined)[] {
  const designations = effectiveDesignations(ds.data, ds.columnDesignations).slice(0, ds.data.labels.length);
  let lastX: number | null = shared !== null && designations[shared] === "X" ? null : shared;
  // The numbers of a mostly-text X column (F-712) stay a value channel, but the axis is its CATEGORIES (`.time`): that channel is no X.
  const m = ds.data.metadata as { x_column_name?: unknown; origin_text_columns?: object; origin_column_names?: unknown[] } | undefined;
  const textX = (c: number) => m?.x_column_name === "" && !!m.origin_text_columns && String(m.origin_column_names?.[c]) in m.origin_text_columns;
  return designations.map((d, c) => {
    if (d === "X" && !textX(c)) lastX = c;
    return (d === "Y" || d === undefined) && c !== shared ? lastX : undefined;
  });
}

/** The X column a fit/analysis of Y channel `yKey` must read: the curve's OWN X
 *  on a multi-X sheet (T1,R1,T2,R2 -- R2 against T2), else the plot's `xKey`
 *  (null = the time column). The same rule the plot draws by. */
export function ownXKey(ds: Pick<Dataset, "data" | "columnDesignations">, xKey: number | null, yKey: number): number | null {
  const own = curveX(ds, xKey)[yKey];
  return own === undefined ? xKey : own;
}

const cache = new WeakMap<DataStruct, Map<string, { data: DataStruct; blocks: (number | null)[] }>>();

/** The X blocks (shared X first when a shown curve uses it) and the
 *  concatenated DataStruct, or null when every SHOWN curve shares the plot's X
 *  (the source plots unchanged). `shown` = the channels actually drawn (hidden
 *  ones excluded); only they decide the blocks, so a hidden R2 neither widens
 *  the X data nor puts "T1 / T2" in the X title, and the shared X is a block
 *  only when a shown curve or a shown non-curve channel sits on it. A hidden curve's values still go in its
 *  own block, so hiding one whose X stays in use yields the SAME view object.
 *  Omit `shown` to treat every curve as shown. */
export function perSeriesXData(
  ds: Pick<Dataset, "data" | "columnDesignations">,
  xKey: number | null,
  shown?: readonly number[] | null,
): { data: DataStruct; blocks: (number | null)[] } | null {
  const own = curveX(ds, xKey);
  const used = own.filter((x, c) => x !== undefined && (!shown || shown.includes(c)));
  // Shown NON-curve channels (an explicit X-as-Y column, a Z column) are copied
  // into every block on the assumption the shared block exists, so one of them
  // seeds it too.
  const shownNonCurve = !!shown && own.some((x, c) => x === undefined && shown.includes(c));
  const blocks: (number | null)[] = used.includes(xKey) || shownNonCurve ? [xKey] : [];
  for (const x of used) if (x !== undefined && !blocks.includes(x)) blocks.push(x);
  if (blocks.length === 0 || (blocks.length === 1 && blocks[0] === xKey)) return null;
  // undefined (not a curve) and null (the time X) must not collide in the key.
  const code = (x: number | null | undefined) => (x === undefined ? "u" : x === null ? "t" : String(x));
  const key = `${code(xKey)}|${own.map(code).join(",")}|${blocks.map(code).join(",")}`;
  const hit = cache.get(ds.data)?.get(key);
  if (hit) return hit;
  const src = ds.data;
  const n = src.time.length;
  const time: number[] = [];
  const values: number[][] = [];
  for (const x of blocks) {
    for (let r = 0; r < n; r++) {
      const row = src.values[r] ?? [];
      time.push(x === null ? src.time[r] : (row[x] ?? NaN));
      values.push(own.map((b, c) => (b === undefined || b === x ? (row[c] ?? NaN) : NaN)));
    }
  }
  const meta = src.metadata ?? {};
  const xName = (x: number | null) =>
    x === null ? String(meta.x_column_long || meta.x_column_name || "x") : (src.labels[x] ?? `col ${x + 1}`);
  const xUnit = (x: number | null) => (x === null ? String(meta.x_column_unit ?? "") : (src.units[x] ?? ""));
  const names = [...new Set(blocks.map(xName))];
  const units = [...new Set(blocks.map(xUnit))];
  const out = {
    data: {
      ...src,
      time,
      values,
      metadata: { ...meta, x_column_long: names.join(" / "), x_column_unit: units.length === 1 ? units[0] : "" },
    },
    blocks,
  };
  let byKey = cache.get(src);
  if (!byKey) cache.set(src, (byKey = new Map()));
  byKey.set(key, out);
  return out;
}

/** `ds` as the one-X plot must see it under `xKey` (see the module doc), or
 *  null when no per-series X applies. The view's X is always `.time`. */
export function perSeriesXDataset(
  ds: Dataset,
  xKey: number | null,
  shown?: readonly number[] | null,
): { dataset: Dataset; blockRows: number; blocks: (number | null)[] } | null {
  const v = perSeriesXData(ds, xKey, shown);
  return v ? { ...viewDataset(ds, v), blocks: v.blocks } : null;
}

/** The Dataset form of a built view (`perSeriesXData`'s result). */
export function viewDataset(
  ds: Dataset,
  v: { data: DataStruct; blocks: (number | null)[] },
): { dataset: Dataset; blockRows: number } {
  const n = ds.data.time.length;
  const dropped = [...droppedRows(ds)].sort((a, b) => a - b);
  const excludedRows = v.blocks.flatMap((_, b) => dropped.map((r) => b * n + r));
  const { filter: _filter, ...rest } = ds;
  return { dataset: { ...rest, data: v.data, excludedRows }, blockRows: n };
}

/** Source rows repeated into every block of an `n`-row view. */
export function viewRows(rows: readonly number[], blocks: number, n: number): number[] {
  return Array.from({ length: blocks }, (_, b) => rows.map((r) => b * n + r)).flat();
}
