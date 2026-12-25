// "Bring this row into the rendered window" without selecting it: a long Library list mounts only the rows in view,
// so a row asked for by key (a just-made folder) has to be scrolled to before it can answer anything.

import { useEffect, useRef } from "react";

const EVENT = "qz:library-scroll-to";

export function scrollLibraryTo(key: string): void {
  window.dispatchEvent(new CustomEvent(EVENT, { detail: key }));
}

/** The list's side: `show(key)` moves its window to the row, if it lists one. */
export function useScrollToRequest(show: (key: string) => void): void {
  const showRef = useRef(show);
  showRef.current = show;
  useEffect(() => {
    const onAsk = (ev: Event): void => showRef.current((ev as CustomEvent<string>).detail);
    window.addEventListener(EVENT, onAsk); // own-document: main-only (an app event, not DOM; the Library is in the main window)
    return () => window.removeEventListener(EVENT, onAsk); // own-document: main-only (pairs with the line above)
  }, []);
}
