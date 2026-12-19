// The Y axis an analysis overlay is drawn against: the axis of the curve it was computed on.
//
// A fit, a baseline or a set of peak markers belongs to ONE curve (`OverlayBinding.yKey`). Drawn on the primary axis
// whatever that curve's axis, the curve of a right-axis channel sat flat against the wrong scale (a 1e-3 A fit on a
// 0-100 V axis). The axis is read from the plotted series of that channel -- the very field the canvas draws the curve
// with (`PlotSeriesSpec.axis`: Y1, Y2) -- so there is no second copy of the assignment. A Y3+ axis is applied to the
// composed payload afterwards (lib/multiY.withExtraYAxes), which finds the overlay by `of`, the channel it follows.
// Pure: no store.

import type { OverlayBinding } from "./fitTypes";

/** The fields an overlay series takes from the curve it follows: nothing for an overlay on Y1 or with no curve. */
export interface OverlayAxis {
  axis?: number;
  of?: number;
}

/** `plotted` is parallel to the leading `payload.series` (the plotted channels, in draw order); an overlay with no
 *  binding, a binding to no curve (`yKey` < 0) or to a channel that is not plotted follows nothing. */
export function overlayAxis(
  series: readonly { axis?: number; overlay?: boolean }[],
  plotted: readonly number[] | undefined,
  binding: OverlayBinding | null | undefined,
): OverlayAxis {
  const at = binding && plotted ? plotted.indexOf(binding.yKey) : -1;
  const own = at >= 0 ? series[at] : undefined;
  if (!binding || !own || own.overlay) return {};
  return { ...(own.axis ? { axis: own.axis } : {}), of: binding.yKey };
}
