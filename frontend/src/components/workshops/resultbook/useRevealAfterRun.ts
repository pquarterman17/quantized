// Bring a docked analysis window's result into view after the user's own click on
// Compute / Refine / Fit / Match. At 1280x720 a docked window is about 380 px high,
// so the result lands below its fold; the window scrolls, but nothing said so.
//
//   const reveal = useRevealAfterRun(result, busy);
//   <Button onClick={() => { reveal.arm(); void compute(); }}>Compute</Button>
//   {result && <div ref={reveal.ref}>…</div>}
//
// Only an armed run reveals (a result restored from a saved one, a reopen, or a typed
// change never does), only when the result is not already wholly in view, and the
// scroll is instant under prefers-reduced-motion. A run that ends without a new
// result (an error) disarms.

import { useCallback, useEffect, useRef } from "react";
import { ownerWin } from "../../../lib/ownDocument";

function scrollParent(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const oy = getComputedStyle(p).overflowY;
    if ((oy === "auto" || oy === "scroll") && p.scrollHeight > p.clientHeight) return p;
  }
  return null;
}

/** Scroll `el` into its scroll parent's view when any of it is outside; true when it scrolled. */
export function revealIfOutOfView(el: HTMLElement): boolean {
  const parent = scrollParent(el);
  const view = parent ? parent.getBoundingClientRect() : { top: 0, bottom: ownerWin(el).innerHeight };
  const box = el.getBoundingClientRect();
  if (box.height === 0 && box.width === 0) return false; // not laid out (hidden, or no layout engine)
  if (box.top >= view.top && box.bottom <= view.bottom) return false;
  const reduced = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  // a result taller than the window starts at its top (the headline number); a shorter one only just fits
  el.scrollIntoView?.({ block: box.height > view.bottom - view.top ? "start" : "nearest", behavior: reduced ? "auto" : "smooth" });
  return true;
}

export interface RevealAfterRun {
  ref: React.RefObject<HTMLDivElement | null>;
  /** Call in the button's click handler, before the run starts. */
  arm: () => void;
}

export function useRevealAfterRun(result: unknown, busy = false): RevealAfterRun {
  const ref = useRef<HTMLDivElement | null>(null);
  const now = useRef(result);
  now.current = result;
  const armed = useRef<{ before: unknown; sawBusy: boolean } | null>(null);
  const arm = useCallback(() => {
    armed.current = { before: now.current, sawBusy: false };
  }, []);
  useEffect(() => {
    const a = armed.current;
    if (!a) return;
    if (busy) {
      a.sawBusy = true;
      return;
    }
    if (result != null && result !== a.before) {
      armed.current = null;
      if (ref.current) revealIfOutOfView(ref.current);
    } else if (a.sawBusy) {
      armed.current = null; // the run ended with nothing new (an error)
    }
  }, [result, busy]);
  return { ref, arm };
}
