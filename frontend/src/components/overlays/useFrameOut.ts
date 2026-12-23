// What a tool frame does about being out in a window of its own (plans/MULTI_WINDOW_PLAN.md step 4), beyond drawing
// there (./usePopOutFrame): put a window that sat docked in the side column back there when it returns, and word the
// title bar's hint for where it is.

import { useEffect, useRef } from "react";

import { forgetFloat } from "../../store/toolDock";

/** A dock-capable frame docked in the classic side column leaves the column when it goes out (the column would hold
 *  nothing) and docks again when it comes back. */
export function useRedockOnReturn(id: string, popped: boolean, dock: { docked: boolean; dock: () => void; undock: () => void }): void {
  const was = useRef(false);
  // Closed with the X out there: the frame goes while it is still undocked for the trip, so it must not stay floated.
  useEffect(() => () => { if (was.current) forgetFloat(id); }, [id]);
  useEffect(() => {
    if (popped && dock.docked) {
      was.current = true;
      dock.undock();
    } else if (!popped && was.current) {
      was.current = false;
      dock.dock();
    }
  }, [popped, dock]);

}

/** The title bar's hint: nothing while out (there is nothing to drag there). */
export function titleHint(popped: boolean, docked: boolean, dockable: boolean): string | undefined {
  if (popped) return undefined;
  return docked
    ? "Docked in the side panel. Drag the title bar out, or double-click it, to float it."
    : "Drag or press the arrow keys to move, Shift+arrow keys to resize, double-click to " + (dockable ? "dock." : "collapse.");
}
