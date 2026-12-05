// The grid's scroll-into-view for a reveal request (store/worksheetReveal.ts), extracted from GridViewport.tsx under the
// component ceiling. Scrolls once per request key. Reads the live element: rows sit under the sticky header, and the
// gutter + x column are pinned; the result is mirrored into `scroll` so the window moves this render, not after the
// browser's async scroll event.

import { useLayoutEffect, useRef, type RefObject } from "react";

import { revealScrollOffset } from "../../../lib/gridwindow";
import type { TextColumn } from "../../../lib/originTextColumns";
import type { GridReveal } from "./GridViewport";
import type { ColumnAxis } from "./useGridColumnAxis";
import { readRowHeight } from "./useGridScroll";
import { revealColumnStart, type RevealColumnInput } from "./revealColumnStart";

interface RevealInput {
  scrollRef: RefObject<HTMLDivElement | null>;
  reveal: GridReveal | null | undefined;
  band: { k: number };
  textCols: TextColumn[];
  textAnchors: RevealColumnInput["textAnchors"];
  colCount: number;
  colWidth: number;
  colWidths: Record<number, number>;
  axis: ColumnAxis;
  hiddenCols: ReadonlySet<number>;
  pinnedCols: number[];
  setScroll: (s: { top: number; left: number }) => void;
}

export function useGridReveal({ scrollRef, reveal, band, textCols, textAnchors, colCount, colWidth, colWidths, axis, hiddenCols, pinnedCols, setScroll }: RevealInput): void {
  const revealed = useRef<number | null>(null);
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el || !reveal || revealed.current === reveal.key) return;
    revealed.current = reveal.key;
    const rh = readRowHeight(el);
    const headerH = (el.firstElementChild as HTMLElement | null)?.offsetHeight || rh;
    const top = reveal.pos < band.k ? el.scrollTop : revealScrollOffset((reveal.pos - band.k) * rh, rh, el.scrollTop, el.clientHeight - headerH - band.k * rh, true); // below the frozen band
    const c = reveal.column;
    const start = revealColumnStart({ column: c, textCols, textAnchors, hidden: hiddenCols, pinned: pinnedCols, colCount, textWidth: colWidth, startOfCol: axis.startOfCol, startAfterCol: axis.startAfterCol });
    const value = typeof c === "number" && c >= 0 && c < colCount;
    const size = (value && colWidths[c]) || colWidth;
    const avail = el.clientWidth - axis.fixedWidth;
    const left = start == null ? el.scrollLeft : revealScrollOffset(start, size, el.scrollLeft, avail, false);
    el.scrollTop = top;
    el.scrollLeft = left;
    setScroll({ top, left });
  }, [scrollRef, reveal, textCols, textAnchors, colCount, colWidth, colWidths, axis, setScroll, hiddenCols, pinnedCols, band.k]);
}
