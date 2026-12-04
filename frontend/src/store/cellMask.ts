// The cell-mask actions (W25). Lazy: the worksheet's cell menu loads this on first use.
//
// A mask is a `datasets` change (the data cell becomes NaN, its number moves to the sidecar), so one undo step
// covers it with no new snapshot field. Refused on a protected or re-derived sheet and deferred on a lazy
// (pending) book, exactly as a cell edit is. The model (and why a masked cell is a NaN cell) is lib/cellMask.ts.

import { asAlreadyComputed } from "../lib/formulaInputs";
import { computeFormulasIncremental } from "../lib/formulaIncremental";
import { noteCellEdit } from "../lib/api/datasetCache";
import { allMasked, type MaskCell, withMask } from "../lib/cellMask";
import { editRefusalNotice, isRederived } from "../lib/rederived";
import { PROTECTED_NOTICE } from "../lib/sheetProtection";
import type { Dataset } from "../lib/types";
import { resolvePendingEdit } from "./pendingEdit";
import { recompute, useApp } from "./useApp";

const get = useApp.getState;

const plural = (n: number) => `${n} cell${n === 1 ? "" : "s"}`;

/** Mask (`mask` true) or unmask `cells` of dataset `id`: one undo step with a status line. Returns how many changed. */
export function setCellsMasked(id: string, cells: readonly MaskCell[], mask: boolean): number {
  const ds = get().datasets.find((d) => d.id === id);
  if (!ds) return 0;
  const why = ds.protectedSheet ? PROTECTED_NOTICE : isRederived(ds) ? editRefusalNotice(ds) : null;
  if (why) {
    get().setStatus(why, "danger");
    return 0;
  }
  if (resolvePendingEdit(get, ds, mask ? "masking cells" : "unmasking cells", () => void setCellsMasked(id, cells, mask))) return 0;
  const baseCols = ds.data.labels.length - (ds.formulas?.length ?? 0);
  const res = withMask(ds.data, cells, mask, baseCols);
  if (res.changed === 0) {
    get().setStatus(res.refused ? `nothing ${mask ? "masked" : "unmasked"}: ${res.refused}` : `no cell to ${mask ? "mask" : "unmask"} (blank cells have nothing to hide)`);
    return 0;
  }
  get().recordHistory(mask ? "mask cells" : "unmask cells");
  useApp.setState((s) => ({
    datasets: s.datasets.map((d) => (d.id === id ? rebuilt(d, res.data, cells) : d)),
  }));
  get().touchDataset(id);
  const left = res.refused ? ` (the rest were left: ${res.refused})` : "";
  get().setStatus(`${mask ? "masked" : "unmasked"} ${plural(res.changed)} — ${mask ? "left out of plots, fits and statistics, still in the sheet" : "back in"}${left}`);
  return res.changed;
}

/** Unmask every masked cell of the sheet ("Unmask all cells"). */
export function unmaskAllCells(id: string): number {
  const ds = get().datasets.find((d) => d.id === id);
  return ds ? setCellsMasked(id, allMasked(ds.data), false) : 0;
}

/** The dataset with `data` swapped in: a saved fit was measured from the old numbers, so its table goes (as for a
 *  typed value); computed columns recalculate over the changed rows; the plot's cell cache is told which cells moved. */
function rebuilt(d: Dataset, data: Dataset["data"], cells: readonly MaskCell[]): Dataset {
  let next: Dataset = { ...d, data, peakTable: undefined };
  if (d.formulas?.length) {
    const rows = [...new Set(cells.map((c) => c.row))];
    const inc = computeFormulasIncremental(asAlreadyComputed(data), d.formulas, rows, d.formulaErrors);
    next = inc
      ? { ...next, data: inc.data, formulaErrors: Object.keys(inc.errors).length ? inc.errors : undefined }
      : recompute(next);
  }
  noteCellEdit(d.data, next.data);
  return next;
}
