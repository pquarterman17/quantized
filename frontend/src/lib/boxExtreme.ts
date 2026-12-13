// Origin's EXTREME outliers (F-1012): a value beyond 3 IQR of the box, measured from the nearer quartile, wears the Extreme node's symbol
// (`BoxLook.extreme`); the other outliers wear `BoxLook.outliers`. Specimens `box_fence`: with the whisker coefficient at 0.5, 1, 1.5 and 3 the
// fence did not move (Q3 9, IQR 4: 20.5 an outlier, 21.5 an extreme one; the low tail agrees). The export twin is
// `calc/figure_box_look.is_extreme`.

/** The IQR multiple beyond which an outlier is an extreme one. */
export const EXTREME_IQR = 3;

/** True when `v` lies beyond `EXTREME_IQR` x IQR of the box `[q1, q3]`. */
export function isExtremeOutlier(q1: number, q3: number, v: number): boolean {
  const iqr = q3 - q1;
  return v > q3 + EXTREME_IQR * iqr || v < q1 - EXTREME_IQR * iqr;
}
