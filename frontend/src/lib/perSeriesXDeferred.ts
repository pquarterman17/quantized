// The half of `./perSeriesX` that only lazy chunks call, moved verbatim so it ships with them and not in
// the startup chunk. `./perSeriesX` re-exports it, so importers name that module.

import type { Dataset } from "./types";
import { perSeriesXData, viewDataset } from "./perSeriesX";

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
