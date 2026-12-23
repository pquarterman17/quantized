// The size of the element a pane's plots must fill (ResizeObserver; a fixed
// fallback where there is none, as in jsdom).

import { useEffect, useRef, useState } from "react";
import { observeResize } from "../../../lib/ownDocument";

export function usePaneBox(fallback: { width: number; height: number }): [React.RefObject<HTMLDivElement | null>, { width: number; height: number }] {
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const read = (): void => {
      const w = Math.round(el.clientWidth);
      const h = Math.round(el.clientHeight);
      if (w > 0 && h > 0) setBox((b) => (b.width === w && b.height === h ? b : { width: w, height: h }));
    };
    read();
    return observeResize(el, read); // the observer of the window that shows the pane (a window of its own has its own)
  }, []);
  return [ref, box];
}
