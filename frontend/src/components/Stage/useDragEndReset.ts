// Clear a drop highlight when its drag ends WITHOUT a drop on its own element.
// Enter/leave counting (AxisDropZones' depth) misses the ways a drag stops: Esc
// cancels it with one `dragleave` for the element last under the pointer (the
// nested enters are never balanced). The source element's `dragend` fires
// however the drag ends (a drop anywhere, Esc -- key events are not delivered
// during a native drag -- or the pointer released outside the window) and
// reaches the document. (No `dragleave` rule: Chromium leaves its
// `relatedTarget` null.)

import { useEffect, useRef } from "react";
import { listenEachDocument } from "../../lib/focusedDoc";

/** While `active`, call the latest `reset` when the drag ends or is cancelled. */
export function useDragEndReset(active: boolean, reset: () => void): void {
  const latest = useRef(reset);
  latest.current = reset;
  useEffect(() => {
    if (!active) return;
    return listenEachDocument("dragend", () => latest.current(), true); // a drag begun in a tool's own window ends in that window's document
  }, [active]);
}
