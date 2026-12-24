// The grid's scroll position and viewport metrics, extracted from
// GridViewport.tsx under the component ceiling: the scroll offsets (mirrored
// into state so the row/column window moves this render), the measured
// viewport size and the density-token row height, re-measured on resize.

import { useContext, useEffect, useLayoutEffect, useState, type RefObject } from "react";

import { listenEachWindow } from "../../../lib/focusedDoc";
import { DEFAULT_ROW_HEIGHT } from "../../../lib/gridwindow";
import { observeResize } from "../../../lib/ownDocument";
import { SurfaceDoc } from "../../../lib/surfaceDoc";

/** The row height token, read once per mount (and on resize, in case a
 *  density change re-runs it) — falls back to a fixed default when the token
 *  isn't defined (a bare test render with no stylesheet loaded). */
export function readRowHeight(el: HTMLElement): number {
  const raw = getComputedStyle(el).getPropertyValue("--row-h");
  const n = parseFloat(raw);
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_ROW_HEIGHT;
}

export function useGridScroll(scrollRef: RefObject<HTMLDivElement | null>) {
  const [scroll, setScroll] = useState({ top: 0, left: 0 });
  const [metrics, setMetrics] = useState({ width: 0, height: 0, rowHeight: DEFAULT_ROW_HEIGHT });
  const measure = () => {
    const el = scrollRef.current;
    if (!el) return;
    const next = { width: el.clientWidth, height: el.clientHeight, rowHeight: readRowHeight(el) };
    setMetrics((m) => (m.width === next.width && m.height === next.height && m.rowHeight === next.rowHeight ? m : next));
  };
  useLayoutEffect(() => {
    measure();
    return listenEachWindow("resize", measure);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reads the ref and stable setters only
  }, [scrollRef]);
  // The sheet may be moved to a window of its own, or back, without mounting again (and one mounted out there is
  // measured above before its frame stands in that window). Measure once it has moved, read the scroll position the
  // move reset, and watch its size there.
  const surface = useContext(SurfaceDoc);
  useEffect(() => {
    measure();
    onScroll();
    if (surface) return observeResize(scrollRef.current, measure);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per move
  }, [surface]);
  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    setScroll({ top: el.scrollTop, left: el.scrollLeft });
  };
  return { scroll, setScroll, metrics, onScroll };
}
