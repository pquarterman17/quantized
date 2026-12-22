// A press on a legend row of an UNFOCUSED plot window must be able to start a drag. The frames focus a window on
// pointerdown, and focusing swaps the read-only background legend for the interactive one: the pressed row is unmounted
// before the pointer moves, so the browser never starts the drag (the first drag in a tile did nothing). So a press on a
// draggable row defers the focus: a plain click still focuses the window on release; a drag starts from the row (whose
// drop focuses the source window, store/legendMoveDrop).

import { ownerDoc } from "../../lib/ownDocument";

const ROW = ".qzk-legend .it[draggable=true]";
const ENDS = ["pointerup", "pointercancel", "dragstart"];

/** True when `e` pressed a draggable legend row and `focus` is now left to the release; the caller then skips its own focus. */
export function deferFocusOnLegendPress(e: { target: EventTarget | null }, focus: () => void): boolean {
  if (!(e.target as Element | null)?.closest?.(ROW)) return false;
  const doc = ownerDoc(e.target as Node);
  const end = (ev: Event): void => {
    for (const t of ENDS) doc.removeEventListener(t, end, true);
    if (ev.type === "pointerup") focus();
  };
  for (const t of ENDS) doc.addEventListener(t, end, true);
  return true;
}
