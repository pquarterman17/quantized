// A tool frame that can stand in a desktop window of its own (plans/MULTI_WINDOW_PLAN.md step 4). The frame is
// always drawn into one stable host element: right after an empty anchor, in place, while it is in the main window,
// and in the pop-out's document while it is out. Moving that ONE element between documents keeps every React tree and
// every typed value inside it (nothing remounts), where a portal that changed container would remount.
//
// The anchor comes BEFORE the portal in the same fragment, so its ref (which puts the host in the page) runs before
// the frame's own layout effects: the frame mounts in the same commit as its caller, measures a live page, and its
// effects keep their order against the caller's (a hook in the caller and one in the frame still run child first).

import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { markFocused } from "../../lib/focusedDoc";
import { SurfaceDoc } from "../../lib/surfaceDoc";
import { popOutOf, usePopOut, type PopOut } from "../../store/popouts";

/** `out`: the window this frame is in, or undefined in the main window. `wrap` draws the frame where it belongs. */
export function usePopOutFrame(id: string, title: string): { out: PopOut | undefined; wrap: (frame: ReactNode) => ReactNode } {
  const out = usePopOut(id);
  const [host] = useState(() => {
    const el = document.createElement("div");
    el.style.display = "contents";
    return el;
  });
  const anchor = useRef<HTMLSpanElement | null>(null);
  const place = useCallback(
    (el: HTMLSpanElement | null) => {
      anchor.current = el;
      if (el && !popOutOf(id)) el.after(host);
    },
    [host, id],
  );
  // Move the host when the window comes or goes.
  useLayoutEffect(() => {
    const a = anchor.current;
    if (!a) return;
    const home = !out;
    if (home ? host.previousSibling === a : host.parentNode === out.body) {
      if (out) out.holder = host;
      return;
    }
    const moved = host.parentNode !== null;
    if (home) a.after(host);
    else {
      out.body.appendChild(host);
      out.holder = host;
    }
    // Giving the window the keyboard is the user's move: out, the new window; back, the main one.
    if (moved) {
      markFocused(host.ownerDocument);
      host.querySelector<HTMLElement>("[data-tool-window]")?.focus({ preventScroll: true });
    }
  }, [out, host]);
  useLayoutEffect(() => {
    if (out) out.doc.title = title;
  }, [out, title]);
  // The tool closes while it is out: its window goes with it. A cleanup that a mount straight after undoes (StrictMode's
  // simulated unmount) must leave the host in the page, so the removal waits one microtask and looks again.
  const alive = useRef(false);
  useLayoutEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      queueMicrotask(() => {
        if (alive.current) return;
        host.remove();
        const cur = popOutOf(id);
        if (cur && cur.holder === host) cur.close(); // only the frame shown there closes it; a frame handing over does not
      });
    };
  }, [host, id]);
  const wrap = (frame: ReactNode): ReactNode => (
    <>
      <span ref={place} hidden />
      {createPortal(<SurfaceDoc.Provider value={out?.doc ?? null}>{frame}</SurfaceDoc.Provider>, host)}
    </>
  );
  return { out, wrap };
}
