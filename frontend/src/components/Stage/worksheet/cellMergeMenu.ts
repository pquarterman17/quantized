// "Merge cells", "Merge equal neighbours" and "Unmerge cells" of the cell menu (W30, lib/cellMerges.ts). Pure builder; the writes are
// store/worksheetMerges.ts (loaded with the worksheet pane).

import { blocksOf, mergesOf } from "../../../lib/cellMerges";
import { rangeCols, rangeRows } from "../../../lib/gridCursor";
import { editRefusalNotice, isRederived } from "../../../lib/rederived";
import type { Dataset } from "../../../lib/types";
import { mergeCells, mergeEqualNeighbours, unmergeCells } from "../../../store/worksheetMerges";
import type { ContextMenuItem } from "../../overlays/ContextMenu";
import type { LookSelection } from "./lookScope";

export function mergeItems(ds: Dataset, sel: LookSelection | undefined): ContextMenuItem[] {
  const range = sel?.range;
  if (!range) return [];
  const rows = rangeRows(range, sel.order);
  const cols = rangeCols(range, sel.hidden);
  const reason = isRederived(ds) ? editRefusalNotice(ds) : undefined;
  const touched = rows.length * cols.length > 0 && cols.some((c) => rows.some((r) => mergesOf(ds.data.metadata)[c]?.[r]));
  const out: ContextMenuItem[] = [{ separator: true }];
  out.push({
    label: "Merge cells",
    title: reason ?? (rows.length * cols.length < 2 ? "Select two or more cells" : "Show the block as one cell with the first cell's value; every cell keeps its own value (display only; Export worksheet writes every value, and merged ranges only if you tick Merge cells)"),
    disabled: reason !== undefined || rows.length * cols.length < 2,
    run: () => void mergeCells(ds.id, cols, rows),
  });
  if (cols.length === 1 && rows.length >= 2) out.push({ label: "Merge equal neighbours", title: reason ?? "Merge each run of equal cells in this column (display only)", disabled: reason !== undefined, run: () => void mergeEqualNeighbours(ds.id, cols[0]) });
  if (touched || blocksOf(mergesOf(ds.data.metadata)).length > 0) out.push({ label: "Unmerge cells", title: reason ?? "Show every cell of the merged blocks in the selection on its own", disabled: reason !== undefined || !touched, run: () => void unmergeCells(ds.id, cols, rows) });
  return out;
}
