// A tool frame that can stand in a desktop window of its own (plans/MULTI_WINDOW_PLAN.md step 4). The frame is
// always drawn into one stable host element: in place (inside a `display: contents` slot) while it is in the main
// window, and in the pop-out's document while it is out. Moving that ONE element between documents keeps every React
// tree and every typed value inside it (nothing remounts), where a portal that changed container would remount.

import { useCallback, useLayoutEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { SurfaceDoc } from "../../lib/surfaceDoc";
import { markFocused } from "../../lib/focusedDoc";
import { popOutOf, usePopOut, type PopOut } from "../../store/popouts";

const CONTENTS = { display: "contents" } as const;

/** `out`: the window this frame is in, or undefined in the main window. `wrap` draws the frame where it belongs. */
export function usePopOutFrame(id: string, title: string): { out: PopOut | undefined; wrap: (frame: ReactNode) => ReactNode } {
  const out = usePopOut(id);
  const [host] = useState(() => {
    const el = document.createElement("div");
    el.style.display = "contents";
    return el;
  });
  const [slot, setSlot] = useState<HTMLDivElement | null>(null);
  // The host stands in its slot before anything is drawn into it, so the frame's own layout effects measure a live page.
  const place = useCallback((el: HTMLDivElement | null) => {
    if (el && !out) el.appendChild(host);
    setSlot(el);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the slot is placed once; a move is the effect below
  }, [host]);
  const target = out ? out.body : slot;
  // Move the host before the frame's own effects look at its geometry or focus.
  useLayoutEffect(() => {
    if (!target || host.parentNode === target) return;
    const moved = host.parentNode !== null;
    target.appendChild(host);
    // Giving the window the keyboard is the user's move: out, the new window; back, the main one.
    if (moved) {
      const doc = target.ownerDocument;
      markFocused(doc);
      host.querySelector<HTMLElement>("[data-tool-window]")?.focus({ preventScroll: true });
    }
  }, [target, host]);
  useLayoutEffect(() => {
    if (out) out.doc.title = title;
  }, [out, title]);
  // The tool closes while it is out: its window goes with it.
  useLayoutEffect(() => () => {
    host.remove();
    popOutOf(id)?.close();
  }, [host, id]);
  const wrap = (frame: ReactNode): ReactNode => ( // the frame itself mounts one commit after the slot, with its host in place
    <div ref={place} style={CONTENTS}>
      {slot && createPortal(<SurfaceDoc.Provider value={out?.doc ?? null}>{frame}</SurfaceDoc.Provider>, host)}
    </div>
  );
  return { out, wrap };
}
