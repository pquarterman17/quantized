// Clear a drop highlight when its drag ends WITHOUT a drop on its own element.
// Enter/leave counting (AxisDropZones' depth) misses the ways a drag stops: Esc
// cancels it with one `dragleave` for the element last under the pointer (the
// nested enters are never balanced). The source element's `dragend` fires
// however the drag ends (a drop anywhere, Esc -- key events are not delivered
// during a native drag -- or the pointer released outside the window) and
// reaches the document. (No `dragleave` rule: Chromium leaves its
// `relatedTarget` null.)

import { useEffect } from "react";
import { listenEachDocument } from "../../lib/focusedDoc";

/** While `active`, call `reset` when the drag ends or is cancelled. `reset` only calls state
 *  setters (stable), so the one captured when `active` turned true is always the right one. */
export function useDragEndReset(active: boolean, reset: () => void): void {
  useEffect(() => {
    if (!active) return;
    return listenEachDocument("dragend", reset, true); // a drag begun in a tool's own window ends in that window's document
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);
}
