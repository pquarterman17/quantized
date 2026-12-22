// What PlotViewport's create effect keys on for the hidden series, and whether
// the plot's x is ascending (split out of PlotViewport.tsx, at its size ceiling).
import { useMemo } from "react";

import type { PlotPayload } from "../../lib/plotdata";
import { xSortedFast } from "../../lib/uplotXRange";

/** `ascending`: the payload's x is sorted (or absent). `key`: "" while a hide cannot change the y range (an ascending x with no block rows or
 *  extra y axes), else the hidden channels, because a hide then frees or takes a right-axis slot and the range scan skips hidden series. */
export function useHiddenKey(
  payload: PlotPayload | null | undefined,
  hidden: readonly (number | boolean)[] | undefined,
  yAxes: readonly unknown[] | undefined,
): { ascending: boolean; key: string } {
  const ascending = useMemo(() => !payload || xSortedFast(payload.data[0] as (number | null)[]), [payload]);
  const key = ascending && !payload?.blockRows && !yAxes?.length ? "" : (hidden ?? []).map(Number).join("");
  return { ascending, key };
}
