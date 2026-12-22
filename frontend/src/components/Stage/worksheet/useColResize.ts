// Column-header edge drag-resize (MAIN_PLAN #3). The handle's pointerdown
// captures the starting width; window-level pointermove/pointerup listeners
// (attached only for the drag's duration, removed on release — the same
// transient-listener pattern useWorksheetView's Esc handler uses) stream the
// clamped live width through `onResizeCol`, and the release through
// `onResizeEnd`. Width state itself lives in useWorksheetView (a live draft
// while dragging, saved with the sheet on release); this hook is just the
// pointer plumbing, so GridHeader stays presentational.

import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from "react";

import { clampColWidth } from "../../../lib/gridwindow";
import { ownerWin } from "../../../lib/ownDocument";

export interface ColResizeApi {
  /** Start dragging column `col`'s right edge. Call from the handle's
   *  onPointerDown — stops propagation so the header's select-click never
   *  sees the gesture. */
  startResize: (col: number, e: ReactPointerEvent) => void;
}

export function useColResize(
  widthOf: (col: number) => number,
  onResizeCol: (col: number, width: number) => void,
  onResizeEnd?: () => void,
): ColResizeApi {
  // Live listeners survive re-renders via refs; cleanup on unmount guards a
  // drag interrupted by the component going away.
  const cleanup = useRef<(() => void) | null>(null);
  useEffect(() => () => cleanup.current?.(), []);

  const startResize = (col: number, e: ReactPointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    cleanup.current?.(); // a second pointerdown mid-drag restarts cleanly
    const win = ownerWin(e.currentTarget as Node); // the window the handle is shown in
    const startX = e.clientX;
    const startW = widthOf(col);
    let moved = false;
    const move = (ev: PointerEvent) => {
      moved = true;
      onResizeCol(col, clampColWidth(startW + (ev.clientX - startX)));
    };
    const up = () => {
      cleanup.current?.();
      if (moved) onResizeEnd?.(); // the drag is over: the view saves the width as one undo step
    };
    cleanup.current = () => {
      win.removeEventListener("pointermove", move);
      win.removeEventListener("pointerup", up);
      win.removeEventListener("pointercancel", up);
      win.removeEventListener("blur", up);
      cleanup.current = null;
    };
    win.addEventListener("pointermove", move);
    win.addEventListener("pointerup", up);
    // Releasing outside the browser window (or an OS pen/touch cancel) never
    // delivers pointerup - without these the drag stays armed and the column
    // keeps resizing on re-entry with no button held (review 2026-07-11).
    win.addEventListener("pointercancel", up);
    win.addEventListener("blur", up);
  };

  return { startResize };
}
