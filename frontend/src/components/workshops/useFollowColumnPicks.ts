// Keep a workshop's column picks on THEIR columns when the active dataset's
// columns change under it (a removed or added formula, a column-changing
// reimport). The workshops' own effects re-derive their picks only when the
// dataset ID changes, so a removed column used to slide every later pick onto
// its neighbour with no notice (crossRefOpenGaps.test.ts). One shared rule:
// follow the recorded column shift (lib/columnLineage.ts) or, for a change that
// recorded none (rename, reimport, undo), the pick's label to its new index; when that label is gone (or now
// ambiguous) the caller resets the pick and ONE short toast says so.

import { useEffect, useEffectEvent, useRef } from "react";

import { remapChannel } from "../../lib/channelRemap";
import { columnShiftsBetween } from "../../lib/columnLineage";
import type { Dataset } from "../../lib/types";
import { toast } from "../../store/toasts";

/** Where pick `col` belongs after the labels went `prev` -> `next`: its new
 *  index, or null when its column is gone. An in-place rename (same column
 *  count) keeps the index; the time axis (-1) never moves. */
export function followColumn(prev: readonly string[], next: readonly string[], col: number): number | null {
  const label = prev[col];
  if (col < 0 || label === undefined) return col;
  const shifts = columnShiftsBetween(prev, next);
  if (shifts) return shifts.reduce<number | null>((c, shift) => (c === null ? null : remapChannel(c, shift)), col);
  const unique = (labels: readonly string[]) => labels.indexOf(label) === labels.lastIndexOf(label);
  const at = next.indexOf(label);
  if (at >= 0 && unique(next) && unique(prev)) return at;
  return next.length === prev.length ? col : null;
}

/** Calls `apply(follow)` once each time `active`'s column labels change
 *  (same dataset id); `follow(col)` returns the pick's new index, or null —
 *  the caller then resets that pick, and one toast names the lost column. */
export function useFollowColumnPicks(
  active: Dataset | null | undefined,
  apply: (follow: (col: number) => number | null) => void,
): void {
  const seen = useRef(active);
  // `apply` is new each render; as an effect event it does not re-run the effect.
  const follow = useEffectEvent((prev: Dataset, next: Dataset) => {
    const before = prev.data.labels;
    const after = next.data.labels;
    let lost: string | undefined;
    apply((col) => {
      const at = followColumn(before, after, col);
      if (at === null) lost ??= before[col];
      return at;
    });
    if (lost !== undefined) toast(`Column "${lost}" is gone, so its pick was reset.`, "info");
  });
  useEffect(() => {
    const prev = seen.current;
    seen.current = active;
    if (!prev || !active || prev.id !== active.id || prev.data.labels === active.data.labels) return;
    follow(prev, active);
  }, [active]);
}
