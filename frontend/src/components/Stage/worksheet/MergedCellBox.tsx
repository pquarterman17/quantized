// The box a merged block of cells is drawn as (W30): the first cell's value over the whole block. It sits inside the one cell of the
// row that draws the block, outside that cell's clipping, and covers the cells below and beside it. The cells keep their own values.

import type { CSSProperties } from "react";

import { labelForCode } from "../../../lib/categorical";
import { fmtCell, type CellFormatter } from "./cellFormat";
import type { MergeDraw } from "./useCellMerges";

export interface MergedSource {
  time: readonly number[];
  values: readonly (readonly number[])[];
  catLevels?: (col: number) => string[] | null;
  masked?: Record<string, (number | string)[]>;
  complexOf?: (col: number, row: number, full?: boolean) => string | undefined;
  fmtOf?: (col: number) => CellFormatter;
}

/** The text the cell at (`row`, `col`) shows on its own: the same choice the grid cell makes. */
export function shownText(s: MergedSource, col: number, row: number): string {
  const v = col < 0 ? s.time[row] : s.values[row]?.[col];
  const levels = s.catLevels?.(col) ?? null;
  const side = col >= 0 ? s.masked?.[col]?.[row] : undefined;
  const blank = Number.isNaN(v ?? Number.NaN);
  const text = (typeof side === "string" && side !== "" && blank ? side : undefined) ?? (col >= 0 ? s.complexOf?.(col, row) : undefined);
  if (levels) return labelForCode(levels, v ?? Number.NaN) ?? "—";
  return text ?? (s.fmtOf?.(col) ?? fmtCell)(typeof side === "number" && blank ? side : v, row);
}

export default function MergedCellBox({ box, source, selected, look }: { box: NonNullable<MergeDraw["box"]>; source: MergedSource; selected: boolean; look?: CSSProperties }) {
  return (
    <div
      className="qzk-merged"
      data-merged-rows={Math.round(box.height)}
      style={{ position: "absolute", left: -1, top: -1, width: box.width, height: box.height, zIndex: 1, boxSizing: "border-box", display: "flex", alignItems: "center", justifyContent: "flex-end", padding: "3px 10px", border: "1px solid var(--border)", background: "var(--surface-0)", ...look, ...(selected ? { backgroundImage: "linear-gradient(var(--accent-soft), var(--accent-soft))" } : {}) }}
      title="merged cells: the first cell's value is shown, every cell keeps its own"
    >
      {shownText(source, box.col, box.row)}
    </div>
  );
}
