// A curve with its OWN X data on the top X axis (item 54). A sheet whose Ys belong to different X columns (T1, R1, T2, R2) is plotted as its
// segment-concatenated view (lib/perSeriesX.ts): one block of rows per distinct X column, each Y's values only inside its block. A curve flagged
// `topX` reads ITS X column on the top axis, so its whole block is drawn at the bottom coordinate `x * f + o` (lib/topXCurves.ts, the same pair a
// single-X plot uses). The data never change; the read-out takes the pair back off (`PlotPayload.xAff`, `xTop`).
//
// A block holds every curve that uses that X column. When flagged and bottom-axis curves share one, the block cannot be on both axes: the flagged
// ones are LEFT OUT (named in the status line), never drawn at a wrong place. Pure; read by the canvas (components/Stage/usePerSeriesX.ts) and by
// the export request (lib/figureSpecPerSeriesX.ts), so the two draw the same positions.

import { curveX } from "./perSeriesX";
import type { Dataset, DataStruct } from "./types";

type Aff = [number, number];

export interface TopBlocks {
  /** The view's data with each fully flagged block's X mapped. */
  data: DataStruct;
  /** Per x block: the pair its X was drawn with (identity for a bottom-axis block). */
  xAff: Aff[];
  xTop: boolean[];
  /** Flagged curves that share their X column with a bottom-axis curve. */
  leftOut: number[];
  /** Flagged curves whose block was mapped. */
  placed: number[];
}

/** `built` (the segment view of `ds`) with the blocks of the `flagged` curves drawn on the top axis, or null when no shown curve is flagged. */
export function placeTopBlocks(
  ds: Pick<Dataset, "data" | "columnDesignations">,
  xKey: number | null,
  built: { data: DataStruct; blocks: (number | null)[] },
  shown: readonly number[],
  flagged: ReadonlySet<number>,
  aff: Aff,
): TopBlocks | null {
  const mine = shown.filter((c) => flagged.has(c));
  if (!mine.length) return null;
  const own = curveX(ds, xKey);
  const n = ds.data.time.length;
  const time = built.data.time.slice();
  const xAff: Aff[] = [];
  const xTop: boolean[] = [];
  const leftOut: number[] = [];
  const placed: number[] = [];
  built.blocks.forEach((b, i) => {
    const curves = shown.filter((c) => own[c] !== undefined && own[c] === b);
    const fl = curves.filter((c) => flagged.has(c));
    const whole = fl.length > 0 && fl.length === curves.length;
    if (fl.length && !whole) leftOut.push(...fl);
    if (whole) {
      placed.push(...fl);
      for (let r = i * n; r < (i + 1) * n; r++) time[r] = time[r] * aff[0] + aff[1];
    }
    xAff.push(whole ? aff : [1, 0]);
    xTop.push(whole);
  });
  // A flagged curve with no block of its own in the view (its X is not one of the blocks) is not placed either.
  for (const c of mine) if (!placed.includes(c) && !leftOut.includes(c)) leftOut.push(c);
  return { data: { ...built.data, time, metadata: bottomTitle(ds.data, built.data, built.blocks, xTop) }, xAff, xTop, leftOut, placed };
}

/** The view's metadata with the bottom X title naming only the blocks still on the bottom axis (the top axis has its own title); unchanged when none is. */
function bottomTitle(src: DataStruct, data: DataStruct, blocks: (number | null)[], onTop: readonly boolean[]): DataStruct["metadata"] {
  const meta = data.metadata ?? {};
  const sm = src.metadata ?? {};
  const rest = blocks.filter((_, i) => !onTop[i]);
  if (!rest.length || rest.length === blocks.length) return meta;
  const name = (x: number | null) => (x === null ? String(sm.x_column_long || sm.x_column_name || "x") : (data.labels[x] ?? `col ${x + 1}`));
  const unit = (x: number | null) => (x === null ? String(sm.x_column_unit ?? "") : (data.units[x] ?? ""));
  const units = [...new Set(rest.map(unit))];
  return { ...meta, x_column_long: [...new Set(rest.map(name))].join(" / "), x_column_unit: units.length === 1 ? units[0] : "" };
}
