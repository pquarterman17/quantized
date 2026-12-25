// The half of components/Stage/useDockClearance.ts that the map stage, a lazy
// chunk, uses (bundle diet).

import { useEffect, useState } from "react";
import { observeResize } from "../../lib/ownDocument";
import { DOCK_GAP } from "./useDockClearance";

/** Top inset (px) for a host that must sit below `dock`: the dock's bottom
 *  edge plus `DOCK_GAP`, kept current as the dock wraps or unwraps. `fallback`
 *  while no dock is mounted. */
export function useDockClearance(dock: HTMLElement | null, fallback = 8): number {
  const [top, setTop] = useState(fallback);
  useEffect(() => {
    if (!dock) {
      setTop(fallback);
      return;
    }
    const measure = () => setTop(Math.max(fallback, Math.ceil(dock.offsetTop + dock.offsetHeight + DOCK_GAP)));
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = observeResize(dock, measure);
    return () => ro();
  }, [dock, fallback]);
  return top;
}
