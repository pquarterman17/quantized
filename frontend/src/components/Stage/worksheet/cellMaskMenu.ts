// The cell menu's mask entries (W25): Mask cell(s), Unmask cell(s) and Unmask all cells, over the selected cell
// block, placed beside the row menu's Mask row / Unmask all rows. Pure builder: the operations come from
// ./cellMaskOps.ts, so it is testable without rendering.

import { editRefusalNotice, isRederived } from "../../../lib/rederived";
import type { Dataset } from "../../../lib/types";
import type { ContextMenuItem } from "../../overlays/ContextMenu";
import type { MaskOps } from "./cellMaskOps";

const plural = (n: number) => `${n} cell${n === 1 ? "" : "s"}`;

/** The mask entries for a right-click on a cell, each with the reason it is disabled. A masked cell stays in the sheet. */
export function cellMaskItems(ds: Dataset, ops: MaskOps, hasBlock: boolean): ContextMenuItem[] {
  const { maskable, masked } = hasBlock ? ops.blockMask() : { maskable: 0, masked: 0 };
  const locked = ds.protectedSheet ? "the sheet is protected" : isRederived(ds) ? editRefusalNotice(ds) : undefined;
  const why = (n: number, none: string) => locked ?? (hasBlock ? (n === 0 ? none : undefined) : "select cells first");
  const maskWhy = why(maskable, "no number in the selection to mask");
  const unmaskWhy = why(masked, "no masked cell in the selection");
  const allWhy = locked ?? (ops.sheetMasked === 0 ? "no masked cells" : undefined);
  return [
    {
      label: maskable > 1 ? `Mask ${plural(maskable)}` : "Mask cell",
      title: maskWhy ?? "Leave the cell out of plots, fits and statistics, in its own column only; it stays in the sheet, struck through",
      disabled: maskWhy !== undefined,
      run: () => ops.maskBlock(true),
    },
    {
      label: masked > 1 ? `Unmask ${plural(masked)}` : "Unmask cell",
      title: unmaskWhy ?? "Put the masked cell back into analysis",
      disabled: unmaskWhy !== undefined,
      run: () => ops.maskBlock(false),
    },
    {
      label: ops.sheetMasked > 0 ? `Unmask all cells (${ops.sheetMasked})` : "Unmask all cells",
      title: allWhy ?? "Put every masked cell of this sheet back into analysis",
      disabled: allWhy !== undefined,
      run: ops.unmaskAll,
    },
    { separator: true },
  ];
}
