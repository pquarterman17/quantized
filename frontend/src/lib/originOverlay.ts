// Materialize a cross-book Origin figure as one "overlay dataset" — the
// owner-approved way to restore graphs whose curves span several workbooks
// (e.g. XRD's Graph1 plotting column B of six books). The plot pipeline is
// single-dataset, so the overlay becomes a real Library dataset: one value
// column per curve, labelled "Book: Column".
//
// Layout is SEGMENT CONCATENATION, not a sorted x-union: each source book
// contributes its own x-block (order preserved), and a curve's column holds
// values only inside its book's block (NaN elsewhere). A sorted union would
// scramble non-monotonic x (hysteresis loops); segments keep every curve's
// point order intact and render correctly through the existing loop-safe
// plot machinery (sorted=0 + full-range path builders).
//
// Bundle headroom slice 18: the Origin-figure half (`buildOverlayDataset`,
// `originOverlayDataset`, `overlayBooks` and the style/label read-backs) is
// `lib/originOverlayFigure.ts`. Only the lazy apply body calls it. It is NOT
// re-exported from here: an `export *` kept it in this module's eager chunk.

import type { Dataset, DataStruct, SeriesStyle } from "./types";
import { undedupedLabel } from "./originCurveText";

/** Derived-overlay schema. Increment when construction or binding semantics
 * change so persisted workspaces cannot silently reuse older geometry. */
export const ORIGIN_OVERLAY_VERSION = 4; // 4: a band between plots rides the overlay (F-1380)

/** One resolved overlay curve: which dataset it comes from, its (x, y)
 *  channel binding, and the display/style metadata `assembleOverlay` stamps
 *  into the merged DataStruct. Shared shape for both overlay builders below
 *  — `buildOverlayDataset` resolves these from an Origin figure's curves;
 */
export interface OverlayBound {
  ds: Dataset;
  xCh: number; // -2 = time column; -3 = a recorded TEXT column (`xText`, category positions)
  xText?: string; // the text X column's Origin letter when xCh is -3
  yCh: number;
  label: string;
  unit: string;
  style: SeriesStyle | null; // decoded line/scatter, per curve (null = default)
  designation: string; // the source column's Origin designation (Y / Y-error / …)
  legendLabel: string | undefined; // decoded legend caption (fix #4), if any
}

/** Segment-concatenate resolved overlay curves into one DataStruct — the
 *  core of `buildOverlayDataset` (Origin figure apply).
 *  One x-block per distinct (dataset, x-channel), in first-curve order: a
 *  cross-book Origin figure gets one block per book; a MULTI-X worksheet --
 *  curves in ONE book plotted against DIFFERENT x columns (e.g. Moke's
 *  Graph3, three field sweeps A/E/I) -- gets one block per x column; a
 *  Library multi-select gets one block per selected dataset. Either way a
 *  curve's values live only inside its own block (NaN elsewhere); segment
 *  concatenation (never a sorted union) keeps each loop's point order intact
 *  so a non-monotonic hysteresis sweep renders correctly. Returns null for
 *  fewer than 2 bound curves, or fewer than 2 distinct x-blocks (not a real
 *  overlay — the plain channel-selection path handles those). `ownX`: the
 *  Origin apply's recorded-X rule (A2) -- even ONE curve on one block is
 *  built, because the plain path would redraw it against another X. */
/** Channel `c`'s label without the DataStruct dedupe suffix ("H (2)" -> "H"),
 *  via the pre-dedupe `origin_column_labels`; a genuine "H (2)" survives. */
function undedupe(d: DataStruct, c: number): string {
  return undedupedLabel(d.labels, c, d.metadata?.origin_column_labels as unknown[] | undefined);
}

/** The cells of Origin text column `letter` (`origin_text_columns`), trailing
 *  blank rows dropped: one category per used row. */
export function textColumnLabels(d: DataStruct, letter: string): string[] {
  const cols = (d.metadata ?? {}).origin_text_columns as Record<string, unknown> | undefined;
  const raw = cols && typeof cols === "object" ? cols[letter] : undefined;
  const cells = Array.isArray(raw) ? raw.map(String) : [];
  while (cells.length && cells[cells.length - 1] === "") cells.pop();
  return cells;
}

/** A text X column's axis title: its Long Name (`origin_text_column_labels`), else its letter. */
function textColumnTitle(d: DataStruct, letter: string): string {
  const labels = (d.metadata ?? {}).origin_text_column_labels as Record<string, { long_name?: string }> | undefined;
  return labels?.[letter]?.long_name || letter;
}

/** The bound curve's style with its own rows (`SeriesStyle.rows`, positions on its source sheet) moved to where its block sits
 *  in the overlay: the overlay stacks one block of rows per (book, X column), the resolver reads positions of ITS dataset. */
function ownRows(b: OverlayBound, start: number): SeriesStyle | null {
  const rows = b.style?.rows;
  if (!b.style || !rows) return b.style;
  const last = start + b.ds.data.time.length - 1;
  return { ...b.style, rows: { ...rows, from: start + (rows.from ?? 0), to: Math.min(start + (rows.to ?? Infinity), last) } };
}

export function assembleOverlay(bound: OverlayBound[], figureName = "", ownX = false): DataStruct | null {
  const min = ownX ? 1 : 2;
  if (bound.length < min) return null;

  interface Block {
    ds: Dataset;
    xCh: number; // -2 = the dataset's time column
    xText?: string;
  }
  const blockKey = (b: OverlayBound): string => `${b.ds.id}#${b.xText ? `t:${b.xText}` : b.xCh}`;
  const blocks: Block[] = [];
  const blockIndex = new Map<string, number>();
  for (const b of bound) {
    const key = blockKey(b);
    if (!blockIndex.has(key)) {
      blockIndex.set(key, blocks.length);
      blocks.push({ ds: b.ds, xCh: b.xCh, xText: b.xText });
    }
  }
  if (blocks.length < min) return null;
  const starts: number[] = [];
  let total = 0;
  for (const blk of blocks) {
    starts.push(total);
    total += blk.ds.data.time.length;
  }

  // Each block's x is its own column: the designated time (xCh === -2) or a
  // value channel.
  const time: number[] = new Array(total).fill(NaN);
  blocks.forEach((blk, bi) => {
    const s = starts[bi];
    const n = blk.ds.data.time.length;
    const cats = blk.xText ? textColumnLabels(blk.ds.data, blk.xText) : [];
    for (let i = 0; i < n; i++) {
      time[s + i] = blk.xText
        ? i < cats.length ? i + 1 : NaN // category i at x = i + 1, as Origin places it
        : blk.xCh === -2 ? blk.ds.data.time[i] : (blk.ds.data.values[i]?.[blk.xCh] ?? NaN);
    }
  });
  const values: number[][] = Array.from({ length: total }, () =>
    new Array(bound.length).fill(NaN),
  );
  bound.forEach((b, col) => {
    const bi = blockIndex.get(blockKey(b)) ?? 0;
    const s = starts[bi];
    const n = b.ds.data.time.length;
    const { from, to } = b.style?.rows ?? {};
    for (let i = 0; i < n; i++) {
      if (from !== undefined && from === to && i !== from) continue; // one point's mark (F-1677): its cell alone, for a panel reads no `rows`
      values[s + i][col] = b.ds.data.values[i]?.[b.yCh] ?? NaN;
    }
  });

  const first = blocks[0].ds.data.metadata ?? {};
  // Every block on ONE text X column: the axis shows its cells at 1..N.
  // Compared by the cells, not the letter: two books' "A" columns may differ.
  const cellsOf = (b: Block) => (b.xText ? JSON.stringify(textColumnLabels(b.ds.data, b.xText)) : null);
  const catLabels = blocks.every((b) => b.xText && cellsOf(b) === cellsOf(blocks[0]))
    ? textColumnLabels(blocks[0].ds.data, blocks[0].xText as string) : [];
  return {
    time,
    values,
    labels: bound.map((b) => b.label),
    units: bound.map((b) => b.unit),
    metadata: {
      ...(catLabels.length ? { x_category_labels: catLabels } : {}),
      source_format: String((first as Record<string, unknown>).source_format ?? "overlay"),
      origin_overlay: true,
      origin_overlay_figure: figureName,
      // Per-column line/scatter styles in column order (null where undecoded),
      // so applyOriginFigure can restore the figure's look — carried in metadata
      // so it survives the overlay-reuse path too.
      origin_curve_styles: bound.map((b) => ownRows(b, starts[blockIndex.get(blockKey(b)) ?? 0])),
      // Per-column decoded legend caption (fix #4), same null-where-undecoded
      // shape as origin_curve_styles — read back via overlayCurveLabels.
      origin_curve_labels: bound.map((b) => b.legendLabel ?? null),
      // Carry each column's source Origin designation (as synthetic per-column
      // keys), so the same error/secondary-X hiding the default view applies runs
      // on the overlay too (setActive → originHiddenChannels): an error column
      // like dSA feeds/whiskers, never a stray line, even in a cross-book figure.
      origin_column_names: bound.map((_, i) => `c${i}`),
      column_designations: Object.fromEntries(bound.map((b, i) => [`c${i}`, b.designation])),
      origin_overlay_books: [
        ...new Set(
          blocks.map((blk) => String((blk.ds.data.metadata ?? {}).origin_book ?? blk.ds.name)),
        ),
      ],
      x_column_name: "A",
      // The x-axis title reads `x_column_long || x_column_name`: a non-Origin
      // source (a QD loop's "Magnetic Field") has only a name, so carry it here.
      // A block on a value-channel X (a multi-X sheet, or a curve's recorded X)
      // is titled by THAT column, not the book's first X.
      // A DataStruct "H (2)" dedupe suffix is not the column's name: titled "H".
      x_column_long: [...new Set(blocks.filter((b, i) => i === 0 || b.xCh >= 0 || b.xText).map(({ ds: { data: d }, xCh, xText }) => String(
        xText ? textColumnTitle(d, xText) : xCh >= 0 ? undedupe(d, xCh) : d.metadata?.x_column_long || d.metadata?.x_column_name || "",
      )))].filter(Boolean).join(" / "),
      // One shared x axis: list every block's unit ("Oe / K") rather than
      // titling a mixed overlay with the first source's unit alone.
      x_column_unit: [...new Set(blocks.map(({ ds: { data: d }, xCh, xText }) =>
        xText ? "" : xCh >= 0 ? d.units[xCh] : d.metadata?.x_column_unit))].filter(Boolean).join(" / "),
    },
  };
}
