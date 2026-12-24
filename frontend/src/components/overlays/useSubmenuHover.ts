// Which flyout of one menu list is open, and when a MOUSE move may change it:
// a short open delay (sweeping down a menu does not flash every flyout) and
// "menu aim" (lib/menuAim.ts: a pointer heading for the open flyout keeps it
// open across sibling rows, for up to a grace period after it stops).
// Keyboard and click opens go through `open` / `close` and have no delay.

import { useCallback, useEffect, useRef, useState } from "react";

import { aimingAt, type Point } from "../../lib/menuAim";

export const OPEN_DELAY_MS = 120;
export const AIM_GRACE_MS = 250;

export interface OpenSub {
  /** The row's label (not its index: rows can arrive while a delay runs). */
  row: string;
  via: "mouse" | "key";
}

export function useSubmenuHover() {
  const [openSub, setOpenSub] = useState<OpenSub | null>(null);
  const flyout = useRef<HTMLDivElement | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const last = useRef<Point | null>(null);
  /** The row waiting behind an aim (undefined: none waiting; null: a plain row). */
  const waiting = useRef<string | null | undefined>(undefined);
  const openRef = useRef(openSub);
  openRef.current = openSub;

  const hold = useCallback(() => {
    clearTimeout(timer.current);
    waiting.current = undefined;
  }, []);
  useEffect(() => hold, [hold]);

  const apply = (row: string | null) => {
    waiting.current = undefined;
    setOpenSub((s) => (row === null ? null : s?.row === row ? s : { row, via: "mouse" }));
  };
  const later = (row: string | null, ms: number) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => apply(row), ms);
  };
  const aiming = (to: Point) => !!openRef.current && !!flyout.current && aimingAt(last.current, to, flyout.current.getBoundingClientRect());

  return {
    openSub,
    /** Attach to the open flyout's box. */
    flyout,
    /** The pointer entered a row: `row` is its label when it has a flyout to open, else null. */
    enter(row: string | null, e: { clientX: number; clientY: number }) {
      hold();
      if (openRef.current?.row === row) return;
      if (row === null && !openRef.current) return;
      if (aiming({ x: e.clientX, y: e.clientY })) {
        waiting.current = row;
        later(row, AIM_GRACE_MS);
      } else later(row, OPEN_DELAY_MS);
    },
    /** Every pointer move over the list: re-test a waiting row and remember where the pointer was. */
    move(e: { clientX: number; clientY: number }) {
      const to = { x: e.clientX, y: e.clientY };
      const row = waiting.current;
      if (row !== undefined) {
        if (aiming(to)) later(row, AIM_GRACE_MS);
        else {
          waiting.current = undefined;
          later(row, OPEN_DELAY_MS);
        }
      }
      last.current = to;
    },
    /** Cancel any pending change (the pointer reached the flyout, or a key was pressed). */
    hold,
    open(row: string) {
      hold();
      // A hover preview of the same row is upgraded, so the flyout then takes focus.
      setOpenSub((s) => (s?.row === row && s.via === "key" ? s : { row, via: "key" }));
    },
    close() {
      hold();
      setOpenSub(null);
    },
  };
}
