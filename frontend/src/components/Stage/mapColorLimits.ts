// The colour range the 2-D map paints with (split out of `mapRender.ts`, which is at its module ceiling; re-exported there).

// Homed here, NOT in lib/mapView.ts: this is a RENDERER decision, and
// lib/mapView.ts is eagerly reachable (lib/workspaceSerialize.ts) while this
// module is only pulled in with the map itself. Keeping it beside `draw`, its
// one consumer, keeps the eager chunk free of it.
/** The [lo, hi] the heatmap should actually paint with: the user's explicit
 *  limits when they are usable, the payload's own extent otherwise.
 *
 *  In log mode `autoLo` is the grid's smallest POSITIVE cell (what
 *  `mapRender.draw` passes): an explicit non-positive `lo` is raised to that
 *  floor. The raise can push `lo` past the explicit `hi` (enter `-1 … 2` on
 *  data that starts at 7), and the first cut returned null there — a blank
 *  heatmap AND a blank colourbar with nothing to explain either. Any unusable
 *  explicit pair now falls back to the AUTO extent instead, so switching to
 *  log, or typing a range the data cannot honour, never blanks a map that has
 *  something to paint.
 *
 *  Null is reserved for the genuinely empty case: no usable auto extent —
 *  which in log mode means the grid has no positive cell at all, and there is
 *  nothing a log scale could show. */
export function effectiveColorLimits(
  colorLimits: readonly [number | null, number | null] | null, // a null side = auto (lib/axisLim.ts)
  autoLo: number | null,
  autoHi: number | null,
  logZ = false,
): [number, number] | null {
  const auto: [number, number] | null =
    autoLo !== null && autoHi !== null && autoHi > autoLo ? [autoLo, autoHi] : null;
  if (!colorLimits) {
    // Round 4, finding 5: the same non-positive-log-floor rule the explicit
    // branch below applies to `colorLimits` also applies to `auto` here —
    // unreachable from `draw` (which only passes `minPositive`'s
    // null-or-positive result), but this function answers for itself.
    if (logZ && auto && auto[0] <= 0) return null;
    return auto;
  }
  // P2.8 residual (b): a null side is auto for THAT side, filled from `auto` (log mode: the log floor).
  const [typedLo, typedHi] = colorLimits;
  if ((typedLo === null || typedHi === null) && !auto) return null;
  let lo = typedLo ?? auto?.[0] ?? 0; // `?? 0` is unreachable: `auto` is set here
  const hi = typedHi ?? auto?.[1] ?? 0;
  if (logZ && lo <= 0) {
    // No positive floor to raise to: null, not the auto pair. `draw` passes
    // `minPositive(p.zGrid)` here, which is null or strictly positive, so this
    // is unreachable from the canvas — but this function is exported and
    // tested standalone, and returning a NON-POSITIVE auto pair as a log range
    // contradicted the header's own "null is reserved for … no positive cell
    // at all" (P2.8 review round 3, finding 5).
    if (autoLo === null || autoLo <= 0) return null;
    lo = autoLo;
  }
  if (!(hi > lo)) return auto;
  return [lo, hi];
}
