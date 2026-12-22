// The grid's row band (W31 frozen rows, W27 gap marks), split out of GridViewport.tsx (at its size ceiling).
//
// FROZEN ROWS: the first `k` display rows stay in normal flow at the top, wrapped in `position: sticky` boxes that
// sit just under the sticky header (`headerH` is measured), so the windowed rows below start at display position
// `from = max(start, k)` and their leading spacer drops the `k` rows that already occupy the top.
// GAP MARKS: a row that follows hidden rows says how many (`gapOf`), from a prefix count built once per hidden set.

import { useLayoutEffect, useMemo, useState, type ReactNode, type RefObject } from "react";
import { observeResize } from "../../../lib/ownDocument";

export interface RowBand {
  /** Frozen display rows. */
  k: number;
  /** First display position of the windowed rows below the frozen band. */
  from: number;
  /** Height of the spacer above them. */
  leading: number;
  /** Height of the sticky header, where the frozen rows begin. */
  headerH: number;
  /** Hidden rows between the display row before `pos` and row `r` (0 = no gap). */
  gapOf: (pos: number, r: number) => number;
  /** The frozen rows, each drawn by `rowAt(position, sourceRow)` inside its sticky box. */
  frozen: (rowAt: (pos: number, r: number) => ReactNode) => ReactNode;
}

export function useRowBand(
  scrollRef: RefObject<HTMLDivElement | null>,
  order: readonly number[],
  frozenRows: number,
  hiddenRows: ReadonlySet<number>,
  window: { start: number; offset: number },
  rowHeight: number,
): RowBand {
  const k = Math.min(Math.max(0, frozenRows), order.length);
  const [headerH, setHeaderH] = useState(0);
  useLayoutEffect(() => {
    const head = k > 0 ? (scrollRef.current?.firstElementChild as HTMLElement | null) : null;
    if (!head) return setHeaderH(0);
    setHeaderH(head.offsetHeight);
    if (typeof ResizeObserver === "undefined") return;
    const watch = observeResize(head, () => setHeaderH(head.offsetHeight)); // a longer comment makes the header taller
    return watch;
  }, [k, scrollRef]);
  // before[i] = how many hidden rows have a source index below i.
  const before = useMemo(() => {
    if (hiddenRows.size === 0) return null;
    const out = new Int32Array(Math.max(...hiddenRows) + 2);
    for (let i = 1; i < out.length; i++) out[i] = out[i - 1] + (hiddenRows.has(i - 1) ? 1 : 0);
    return out;
  }, [hiddenRows]);
  const upTo = (i: number) => (before ? before[Math.min(i, before.length - 1)] : 0);
  const from = Math.max(window.start, k);
  return {
    k,
    from,
    leading: k > 0 ? (from - k) * rowHeight : window.offset,
    headerH,
    gapOf: (pos, r) => (before ? upTo(r) - upTo(pos > 0 ? order[pos - 1] + 1 : 0) : 0),
    frozen: (rowAt) =>
      order.slice(0, k).map((r, i) => (
        <div key={`frozen-${r}`} role="presentation" className="qzk-frozen-row" style={{ top: headerH + i * rowHeight }}>
          {rowAt(i, r)}
        </div>
      )),
  };
}
